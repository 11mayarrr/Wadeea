-- Wadeea migration 003: security hardening from the code audit. Run AFTER migration_002_claims.sql. Safe to re-run.
-- WARNING: do not re-run functions.sql after this (it restores older versions of device_door / device_verify_code).

-- 1) photo path must be exactly <uuid>.jpg (blocks HTML/JS injection through create_item)
create or replace function create_item(p_name text, p_category text, p_description text, p_found_location text, p_photo_path text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_token text := encode(gen_random_bytes(16), 'hex'); v_id uuid; v_ref text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_category),'') = '' or coalesce(trim(p_description),'') = ''
     or coalesce(trim(p_found_location),'') = '' or coalesce(trim(p_photo_path),'') = '' then
    raise exception 'missing_fields';
  end if;
  if p_category not in ('إلكترونيات','بطاقات ومفاتيح','ملابس وشنط','كتب وأدوات','أخرى') then raise exception 'bad_category'; end if;
  if length(p_name) > 80 or length(p_description) > 500 or length(p_found_location) > 120 then raise exception 'too_long'; end if;
  if p_photo_path !~ '^[0-9a-f-]{36}\.jpg$' then raise exception 'bad_photo_path'; end if;
  v_ref := 'LF-' || lpad(nextval('item_ref_seq')::text, 4, '0');
  insert into items(ref, name, category, description, found_location, photo_path, token_hash)
  values (v_ref, trim(p_name), p_category, trim(p_description), trim(p_found_location), p_photo_path, _hash(v_token))
  returning id into v_id;
  perform _log(v_id, 'WD-01', 'item_created', jsonb_build_object('ref', v_ref));
  return jsonb_build_object('item_id', v_id, 'ref', v_ref, 'token', v_token);
end $$;

-- 2) storage: only well-formed file names can be uploaded
drop policy if exists "anon upload item photos" on storage.objects;
create policy "anon upload item photos" on storage.objects for insert to anon
  with check (bucket_id = 'item-photos' and name ~ '^[0-9a-f-]{36}\.jpg$');
drop policy if exists "device upload deposit photos" on storage.objects;
create policy "device upload deposit photos" on storage.objects for insert to anon
  with check (bucket_id = 'deposit-photos' and name ~ '^[0-9a-f-]{36}-[0-9]+\.jpg$');

-- 3) a keypad-verified code is required before the door can consume it
alter table deposit_codes add column if not exists verified_at timestamptz;

create or replace function device_verify_code(p_locker text, p_secret text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_locker lockers; v_code deposit_codes; v_hash text := _hash(p_locker || ':' || coalesce(p_code,''));
begin
  perform _check_device(p_locker, p_secret);
  select * into v_locker from lockers where id = p_locker for update;
  if v_locker.keypad_locked_until is not null and v_locker.keypad_locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;
  select * into v_code from deposit_codes
   where locker_id = p_locker and used_at is null and expires_at > now() and code_hash = v_hash
   order by expires_at desc limit 1;
  if found then
    update deposit_codes set verified_at = now() where id = v_code.id;
    update lockers set keypad_wrong_attempts = 0 where id = p_locker;
    perform _log(v_code.item_id, p_locker, 'code_ok', '{}');
    return jsonb_build_object('ok', true, 'unlock_ms', 10000, 'item_id', v_code.item_id);
  end if;
  if exists (select 1 from deposit_codes where locker_id = p_locker and used_at is null
             and expires_at <= now() and expires_at > now() - interval '1 hour' and code_hash = v_hash) then
    perform _log(null, p_locker, 'code_expired', '{}');
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  update lockers set keypad_wrong_attempts = keypad_wrong_attempts + 1 where id = p_locker returning * into v_locker;
  update deposit_codes set wrong_attempts = wrong_attempts + 1 where locker_id = p_locker and used_at is null and expires_at > now();
  perform _log(null, p_locker, 'code_wrong', jsonb_build_object('attempts', v_locker.keypad_wrong_attempts));
  if v_locker.keypad_wrong_attempts >= 5 then
    update lockers set keypad_locked_until = now() + interval '2 minutes', keypad_wrong_attempts = 0 where id = p_locker;
    perform _log(null, p_locker, 'keypad_locked', '{}');
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;
  return jsonb_build_object('ok', false, 'reason', 'invalid');
end $$;

create or replace function device_door(p_locker text, p_secret text, p_state text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_code deposit_codes; v_item uuid; v_n int;
begin
  perform _check_device(p_locker, p_secret);
  if p_state = 'open' then
    update lockers set door_state = 'open', last_seen_at = now() where id = p_locker;
    select * into v_code from deposit_codes
     where locker_id = p_locker and used_at is null and verified_at is not null
       and verified_at > now() - interval '60 seconds' and expires_at > now() - interval '15 seconds'
     order by verified_at desc limit 1;
    if found then
      update deposit_codes set used_at = now() where id = v_code.id;
      if v_code.purpose = 'pickup' then
        update items set status = 'returned' where id = v_code.item_id and status = 'available';
        get diagnostics v_n = row_count;
        if v_n > 0 then
          update claims set status = 'picked_up' where id = v_code.claim_id;
          update claims set status = 'rejected', admin_note = 'تم تسليم الغرض لصاحبه', decided_at = now()
           where item_id = v_code.item_id and status in ('pending','approved');
        end if;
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
    select id into v_item from items where locker_id = p_locker and status = 'depositing' order by created_at desc limit 1;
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

-- 4) items stuck in 'depositing' (camera never reported) are released after 10 minutes and flagged for review
create or replace function _expire_items() returns void
language sql security definer set search_path = public as $$
  update items set status = 'expired' where status = 'pending' and created_at < now() - interval '24 hours';
  update items set status = 'available', needs_review = true, deposited_at = now()
   where status = 'depositing'
     and coalesce((select max(used_at) from deposit_codes where item_id = items.id), created_at) < now() - interval '10 minutes';
  update lockers set photo_request_item = null
   where photo_request_item is not null and not exists (select 1 from items where id = lockers.photo_request_item and status = 'depositing');
$$;

-- 5) two admins cannot approve two claims for the same item at once
create or replace function admin_decide_claim(p_secret text, p_claim_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_c claims;
begin
  perform _check_admin(p_secret);
  select * into v_c from claims where id = p_claim_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  perform 1 from items where id = v_c.item_id for update;          -- serialises decisions per item
  select * into v_c from claims where id = p_claim_id for update;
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

-- 6) one open claim per student per item (stops spam filling the 5-slot limit)
create unique index if not exists claims_one_pending_per_student on claims(item_id, student_id) where status = 'pending';

-- permissions (create or replace keeps grants; re-assert to be safe)
revoke execute on function create_item(text,text,text,text,text), device_verify_code(text,text,text), device_door(text,text,text), admin_decide_claim(text,uuid,boolean,text) from public;
grant execute on function create_item(text,text,text,text,text), device_verify_code(text,text,text), device_door(text,text,text), admin_decide_claim(text,uuid,boolean,text) to anon, authenticated;
