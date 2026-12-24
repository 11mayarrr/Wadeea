-- Wadeea migration 002: owner claims, admin RPCs, pickup codes, optional item sensor.
-- Run in the Supabase SQL editor AFTER schema.sql, functions.sql and seed.sql. Safe to re-run.

create table if not exists claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references items(id) on delete cascade,
  claimant_name text not null, student_id text not null, details text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','picked_up')),
  token_hash text not null,
  admin_note text,
  created_at timestamptz not null default now(), decided_at timestamptz
);
create index if not exists claims_item_idx on claims(item_id, status);
alter table claims enable row level security;
revoke all on claims from anon, authenticated;

alter table deposit_codes add column if not exists purpose text not null default 'deposit' check (purpose in ('deposit','pickup'));
alter table deposit_codes add column if not exists claim_id uuid references claims(id) on delete cascade;
alter table lockers add column if not exists item_detected boolean;

create table if not exists app_secrets (key text primary key, hash text not null);
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;
-- Dev admin password is 'wadeea-admin-dev'. CHANGE IT (see bottom of this file).
insert into app_secrets(key, hash) values ('admin', encode(extensions.digest('wadeea-admin-dev', 'sha256'), 'hex'))
on conflict (key) do nothing;

create or replace function _check_admin(p_secret text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from app_secrets where key = 'admin' and hash = _hash(coalesce(p_secret,''))) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;

-- ---------- owner (website) ----------
create or replace function claim_item(p_ref text, p_name text, p_student_id text, p_details text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items; v_token text := encode(gen_random_bytes(16), 'hex'); v_id uuid;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_student_id),'') = '' or coalesce(trim(p_details),'') = '' then
    raise exception 'missing_fields';
  end if;
  if length(p_name) > 80 or length(p_student_id) > 30 or length(p_details) > 600 then raise exception 'too_long'; end if;
  select * into v_item from items where ref = p_ref and status = 'available';
  if not found then return jsonb_build_object('error', 'not_available'); end if;
  if (select count(*) from claims where item_id = v_item.id and status = 'pending') >= 5 then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into claims(item_id, claimant_name, student_id, details, token_hash)
  values (v_item.id, trim(p_name), trim(p_student_id), trim(p_details), _hash(v_token)) returning id into v_id;
  perform _log(v_item.id, v_item.locker_id, 'claim_created', jsonb_build_object('claim_id', v_id));
  return jsonb_build_object('claim_id', v_id, 'token', v_token, 'ref', v_item.ref);
end $$;

create or replace function claim_status(p_claim_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_c claims; v_i items;
begin
  select * into v_c from claims where id = p_claim_id and token_hash = _hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  select * into v_i from items where id = v_c.item_id;
  return jsonb_build_object('status', v_c.status, 'ref', v_i.ref, 'name', v_i.name,
    'note', case when v_c.status = 'rejected' then v_c.admin_note end);
end $$;

create or replace function request_pickup_code(p_claim_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_c claims; v_item items; v_locker lockers; v_code text; v_exp timestamptz;
begin
  select * into v_c from claims where id = p_claim_id and token_hash = _hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_c.status <> 'approved' then return jsonb_build_object('error', 'not_approved'); end if;
  select * into v_item from items where id = v_c.item_id;
  if v_item.status <> 'available' then return jsonb_build_object('error', 'not_available'); end if;

  select * into v_locker from lockers where id = v_item.locker_id for update;
  if v_locker.last_seen_at is null or v_locker.last_seen_at < now() - interval '60 seconds' then
    return jsonb_build_object('error', 'offline');
  end if;
  if v_locker.door_state <> 'closed' then return jsonb_build_object('error', 'door_open'); end if;

  update deposit_codes set expires_at = now() where claim_id = p_claim_id and used_at is null and expires_at > now();
  if exists (select 1 from deposit_codes where locker_id = v_locker.id and used_at is null and expires_at > now())
     or exists (select 1 from items where locker_id = v_locker.id and status = 'depositing') then
    return jsonb_build_object('error', 'busy');
  end if;

  v_code := lpad(((get_byte(gen_random_bytes(2),0) * 256 + get_byte(gen_random_bytes(2),1)) % 10000)::text, 4, '0');
  v_exp := now() + interval '5 minutes';
  insert into deposit_codes(item_id, locker_id, code_hash, expires_at, purpose, claim_id)
  values (v_item.id, v_locker.id, _hash(v_locker.id || ':' || v_code), v_exp, 'pickup', p_claim_id);
  perform _log(v_item.id, v_locker.id, 'pickup_code_issued', jsonb_build_object('expires_at', v_exp));
  return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end $$;

-- ---------- admin ----------
create or replace function admin_list_claims(p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_admin(p_secret);
  return coalesce((select jsonb_agg(r order by r.created_at desc) from (
    select c.id, c.status, c.claimant_name, c.student_id, c.details, c.admin_note, c.created_at,
           i.ref, i.name, i.category, i.description, i.found_location, i.photo_path, i.deposit_photo_path, i.status as item_status
    from claims c join items i on i.id = c.item_id order by c.created_at desc limit 100) r), '[]'::jsonb);
end $$;

create or replace function admin_decide_claim(p_secret text, p_claim_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_c claims;
begin
  perform _check_admin(p_secret);
  select * into v_c from claims where id = p_claim_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_c.status <> 'pending' then return jsonb_build_object('error', 'already_decided'); end if;
  if p_approve then
    if not exists (select 1 from items where id = v_c.item_id and status = 'available') then
      return jsonb_build_object('error', 'not_available');
    end if;
    if exists (select 1 from claims where item_id = v_c.item_id and status = 'approved') then
      return jsonb_build_object('error', 'already_approved');
    end if;
  end if;
  update claims set status = case when p_approve then 'approved' else 'rejected' end,
         admin_note = nullif(trim(coalesce(p_note,'')), ''), decided_at = now() where id = p_claim_id;
  perform _log(v_c.item_id, null, case when p_approve then 'claim_approved' else 'claim_rejected' end, jsonb_build_object('claim_id', p_claim_id));
  return jsonb_build_object('ok', true);
end $$;

create or replace function admin_list_items(p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_admin(p_secret);
  return coalesce((select jsonb_agg(r order by r.created_at desc) from (
    select id, ref, name, category, status, needs_review, found_location, photo_path, deposit_photo_path, created_at, deposited_at
    from items order by created_at desc limit 100) r), '[]'::jsonb);
end $$;

create or replace function admin_events(p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_admin(p_secret);
  return coalesce((select jsonb_agg(r order by r.created_at desc) from (
    select id, item_id, locker_id, type, data, created_at from events order by id desc limit 100) r), '[]'::jsonb);
end $$;

-- ---------- device ----------
-- Replaces device_door from functions.sql: a pickup code opening the door now hands the item over.
create or replace function device_door(p_locker text, p_secret text, p_state text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_code deposit_codes; v_item uuid;
begin
  perform _check_device(p_locker, p_secret);
  if p_state = 'open' then
    update lockers set door_state = 'open', last_seen_at = now() where id = p_locker;
    select * into v_code from deposit_codes
     where locker_id = p_locker and used_at is null and expires_at > now() - interval '15 seconds'
     order by expires_at desc limit 1;
    if found then
      update deposit_codes set used_at = now() where id = v_code.id;
      if v_code.purpose = 'pickup' then
        update items set status = 'returned' where id = v_code.item_id and status = 'available';
        update claims set status = 'picked_up' where id = v_code.claim_id;
        update claims set status = 'rejected', admin_note = 'تم تسليم الغرض لصاحبه', decided_at = now()
         where item_id = v_code.item_id and status in ('pending','approved');
        perform _log(v_code.item_id, p_locker, 'pickup_door_open', '{}');
        return jsonb_build_object('ok', true, 'item_id', v_code.item_id, 'purpose', 'pickup');
      end if;
      update items set status = 'depositing' where id = v_code.item_id and status = 'pending';
      perform _log(v_code.item_id, p_locker, 'door_open', '{}');
      return jsonb_build_object('ok', true, 'item_id', v_code.item_id, 'purpose', 'deposit');
    end if;
    perform _log(null, p_locker, 'door_open_unexpected', '{}');
    return jsonb_build_object('ok', true);
  elsif p_state = 'closed' then
    update lockers set door_state = 'closed', last_seen_at = now() where id = p_locker;
    select id into v_item from items where locker_id = p_locker and status = 'depositing'
     order by created_at desc limit 1;
    if v_item is not null then
      update lockers set photo_request_item = v_item where id = p_locker;
      perform _log(v_item, p_locker, 'door_closed', '{}');
      return jsonb_build_object('ok', true, 'item_id', v_item);
    end if;
    perform _log(null, p_locker, 'door_closed', '{}');
    return jsonb_build_object('ok', true);
  elsif p_state = 'left_open' then
    perform _log(null, p_locker, 'door_left_open', '{}');
    return jsonb_build_object('ok', true);
  end if;
  raise exception 'bad_state';
end $$;

-- Optional presence sensor (IR / load cell). Stored and logged; nothing depends on it yet.
create or replace function device_item_detected(p_locker text, p_secret text, p_detected boolean)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_device(p_locker, p_secret);
  update lockers set item_detected = p_detected, last_seen_at = now() where id = p_locker;
  perform _log(null, p_locker, 'item_detected', jsonb_build_object('detected', p_detected));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- permissions ----------
revoke execute on function _check_admin(text) from public, anon, authenticated;
revoke execute on function
  claim_item(text,text,text,text), claim_status(uuid,text), request_pickup_code(uuid,text),
  admin_list_claims(text), admin_decide_claim(text,uuid,boolean,text), admin_list_items(text), admin_events(text),
  device_item_detected(text,text,boolean), device_door(text,text,text)
from public, anon, authenticated;
grant execute on function
  claim_item(text,text,text,text), claim_status(uuid,text), request_pickup_code(uuid,text),
  admin_list_claims(text), admin_decide_claim(text,uuid,boolean,text), admin_list_items(text), admin_events(text),
  device_item_detected(text,text,boolean), device_door(text,text,text)
to anon, authenticated;

-- Change the admin password:
-- update app_secrets set hash = encode(extensions.digest('كلمة-سر-جديدة','sha256'),'hex') where key = 'admin';
