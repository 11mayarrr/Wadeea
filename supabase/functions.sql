-- Wadeea RPC functions. Run after schema.sql. All security definer; tables are never touched by clients.

-- ---------- helpers (not callable by clients) ----------
create or replace function _hash(v text) returns text
language sql immutable set search_path = public, extensions as
$$ select encode(digest(v, 'sha256'), 'hex') $$;

create or replace function _log(p_item uuid, p_locker text, p_type text, p_data jsonb default '{}')
returns void language sql set search_path = public as
$$ insert into events(item_id, locker_id, type, data) values (p_item, p_locker, p_type, p_data) $$;

create or replace function _check_device(p_locker text, p_secret text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from lockers where id = p_locker and device_secret_hash = _hash(p_secret)) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end $$;

create or replace function _expire_items() returns void
language sql security definer set search_path = public as $$
  update items set status = 'expired'
  where status = 'pending' and created_at < now() - interval '24 hours';
$$;

-- ---------- website ----------
create or replace function create_item(p_name text, p_category text, p_description text, p_found_location text, p_photo_path text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_token text := encode(gen_random_bytes(16), 'hex'); v_id uuid; v_ref text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_category),'') = '' or coalesce(trim(p_description),'') = ''
     or coalesce(trim(p_found_location),'') = '' or coalesce(trim(p_photo_path),'') = '' then
    raise exception 'missing_fields';
  end if;
  if p_category not in ('إلكترونيات','بطاقات ومفاتيح','ملابس وشنط','كتب وأدوات','أخرى') then
    raise exception 'bad_category';
  end if;
  if length(p_name) > 80 or length(p_description) > 500 or length(p_found_location) > 120 then
    raise exception 'too_long';
  end if;
  v_ref := 'LF-' || lpad(nextval('item_ref_seq')::text, 4, '0');
  insert into items(ref, name, category, description, found_location, photo_path, token_hash)
  values (v_ref, trim(p_name), p_category, trim(p_description), trim(p_found_location), p_photo_path, _hash(v_token))
  returning id into v_id;
  perform _log(v_id, 'WD-01', 'item_created', jsonb_build_object('ref', v_ref));
  return jsonb_build_object('item_id', v_id, 'ref', v_ref, 'token', v_token);
end $$;

create or replace function request_deposit_code(p_item_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items; v_locker lockers; v_code text; v_exp timestamptz;
begin
  perform _expire_items();
  select * into v_item from items where id = p_item_id and token_hash = _hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_item.status <> 'pending' then return jsonb_build_object('error', 'not_pending'); end if;

  select * into v_locker from lockers where id = v_item.locker_id for update;  -- serialises concurrent requests
  if v_locker.last_seen_at is null or v_locker.last_seen_at < now() - interval '60 seconds' then
    perform _log(p_item_id, v_locker.id, 'code_denied', '{"reason":"offline"}');
    return jsonb_build_object('error', 'offline');
  end if;
  if v_locker.door_state <> 'closed' then
    perform _log(p_item_id, v_locker.id, 'code_denied', '{"reason":"door_open"}');
    return jsonb_build_object('error', 'door_open');
  end if;

  -- this item's own older code is replaced; anyone else's active code or deposit in progress = busy
  update deposit_codes set expires_at = now() where item_id = p_item_id and used_at is null and expires_at > now();
  if exists (select 1 from deposit_codes where locker_id = v_locker.id and used_at is null and expires_at > now())
     or exists (select 1 from items where locker_id = v_locker.id and status = 'depositing') then
    perform _log(p_item_id, v_locker.id, 'code_denied', '{"reason":"busy"}');
    return jsonb_build_object('error', 'busy');
  end if;

  v_code := lpad(((get_byte(gen_random_bytes(2),0) * 256 + get_byte(gen_random_bytes(2),1)) % 10000)::text, 4, '0');
  v_exp := now() + interval '5 minutes';
  insert into deposit_codes(item_id, locker_id, code_hash, expires_at)
  values (p_item_id, v_locker.id, _hash(v_locker.id || ':' || v_code), v_exp);
  perform _log(p_item_id, v_locker.id, 'code_issued', jsonb_build_object('expires_at', v_exp));
  return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end $$;

create or replace function deposit_status(p_item_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items; v_exp timestamptz;
begin
  perform _expire_items();
  select * into v_item from items where id = p_item_id and token_hash = _hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  select max(expires_at) into v_exp from deposit_codes
   where item_id = p_item_id and used_at is null and expires_at > now();
  return jsonb_build_object('status', v_item.status, 'ref', v_item.ref,
                            'code_expires_at', v_exp, 'needs_review', v_item.needs_review);
end $$;

-- ---------- main ESP32 ----------
create or replace function device_heartbeat(p_locker text, p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_until timestamptz;
begin
  perform _check_device(p_locker, p_secret);
  update lockers set last_seen_at = now() where id = p_locker returning keypad_locked_until into v_until;
  perform _expire_items();
  return jsonb_build_object('ok', true, 'server_time', now(),
                            'keypad_locked', coalesce(v_until > now(), false));
end $$;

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
    update lockers set keypad_wrong_attempts = 0 where id = p_locker;
    perform _log(v_code.item_id, p_locker, 'code_ok', '{}');
    return jsonb_build_object('ok', true, 'unlock_ms', 10000, 'item_id', v_code.item_id);
  end if;

  -- recently expired code typed correctly -> 'expired' (not counted as a wrong try)
  if exists (select 1 from deposit_codes where locker_id = p_locker and used_at is null
             and expires_at <= now() and expires_at > now() - interval '1 hour' and code_hash = v_hash) then
    perform _log(null, p_locker, 'code_expired', '{}');
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  update lockers set keypad_wrong_attempts = keypad_wrong_attempts + 1 where id = p_locker
    returning * into v_locker;
  update deposit_codes set wrong_attempts = wrong_attempts + 1
   where locker_id = p_locker and used_at is null and expires_at > now();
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
      update items set status = 'depositing' where id = v_code.item_id and status = 'pending';
      perform _log(v_code.item_id, p_locker, 'door_open', '{}');
      return jsonb_build_object('ok', true, 'item_id', v_code.item_id);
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

-- ---------- ESP32-CAM ----------
create or replace function device_photo_job(p_locker text, p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item uuid;
begin
  perform _check_device(p_locker, p_secret);
  select photo_request_item into v_item from lockers where id = p_locker;
  if v_item is null then return '{}'::jsonb; end if;
  return jsonb_build_object('item_id', v_item);
end $$;

create or replace function device_photo_saved(p_locker text, p_secret text, p_item_id uuid, p_path text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _check_device(p_locker, p_secret);
  update items set deposit_photo_path = p_path, status = 'available', deposited_at = now()
   where id = p_item_id and locker_id = p_locker and status = 'depositing';
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_depositing'); end if;
  update lockers set photo_request_item = null where id = p_locker and photo_request_item = p_item_id;
  perform _log(p_item_id, p_locker, 'photo_saved', jsonb_build_object('path', p_path));
  return jsonb_build_object('ok', true);
end $$;

create or replace function device_photo_failed(p_locker text, p_secret text, p_item_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_fails int;
begin
  perform _check_device(p_locker, p_secret);
  update items set photo_fails = photo_fails + 1
   where id = p_item_id and locker_id = p_locker and status = 'depositing'
   returning photo_fails into v_fails;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_depositing'); end if;
  perform _log(p_item_id, p_locker, 'photo_failed', jsonb_build_object('fails', v_fails));
  if v_fails >= 3 then
    update items set status = 'available', needs_review = true, deposited_at = now() where id = p_item_id;
    update lockers set photo_request_item = null where id = p_locker and photo_request_item = p_item_id;
    perform _log(p_item_id, p_locker, 'needs_review', '{}');
    return jsonb_build_object('ok', true, 'retry', false);
  end if;
  return jsonb_build_object('ok', true, 'retry', true);
end $$;

-- ---------- permissions ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  create_item(text,text,text,text,text),
  request_deposit_code(uuid,text),
  deposit_status(uuid,text),
  device_heartbeat(text,text),
  device_verify_code(text,text,text),
  device_door(text,text,text),
  device_photo_job(text,text),
  device_photo_saved(text,text,uuid,text),
  device_photo_failed(text,text,uuid)
to anon, authenticated;
