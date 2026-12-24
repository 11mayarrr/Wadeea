-- Wadeea migration 005: one item per box, the item sensor decides, admin can empty the box.
-- Run AFTER migration_004_ratelimit.sql. Safe to re-run.
--  1) no deposit code while the box is full (capacity 1) -> request_deposit_code returns {"error":"occupied"}
--     more than one item behind the door?  update lockers set capacity = 5 where id = 'WD-01';
--  2) door closed + sensor says empty                    -> the deposit does not count, item goes back to 'pending'
--  3) pickup door closed + sensor says item still inside -> the item is listed again, the owner can ask for a new code
--  4) admin: open the box with a code, move an item to the university lost property ('moved'), or mark it returned

alter table lockers add column if not exists capacity int not null default 1 check (capacity between 1 and 50);

alter table items drop constraint if exists items_status_check;
alter table items add constraint items_status_check
  check (status in ('pending','depositing','available','claimed','returned','expired','moved'));
alter table deposit_codes drop constraint if exists deposit_codes_purpose_check;
alter table deposit_codes add constraint deposit_codes_purpose_check check (purpose in ('deposit','pickup','admin'));

create or replace view locker_status as
  select l.id, l.name, l.location, l.location_hint,
         coalesce(l.last_seen_at > now() - interval '60 seconds', false) as online,
         l.door_state,
         (exists (select 1 from deposit_codes c where c.locker_id = l.id and c.used_at is null and c.expires_at > now())
          or exists (select 1 from items i where i.locker_id = l.id and i.status = 'depositing')) as busy,
         (select count(*) from items i where i.locker_id = l.id and i.status in ('available','claimed')) >= l.capacity as occupied
  from lockers l;

-- The public list also keeps items the admin moved to the university lost property, so their owners still find them.
create or replace view public_items as
  select id, ref, name, category, found_location, photo_path, deposited_at,
         case when status = 'moved' then 'office' else 'box' end as place
  from items
  where status = 'available' or (status = 'moved' and deposited_at > now() - interval '60 days');

-- ---------- finder: same as before + 'occupied' ----------
create or replace function request_deposit_code(p_item_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items; v_locker lockers; v_code text; v_exp timestamptz; v_why text;
begin
  perform _expire_items();
  select * into v_item from items where id = p_item_id and token_hash = _hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_item.status <> 'pending' then return jsonb_build_object('error', 'not_pending'); end if;

  select * into v_locker from lockers where id = v_item.locker_id for update;  -- serialises concurrent requests
  if v_locker.last_seen_at is null or v_locker.last_seen_at < now() - interval '60 seconds' then v_why := 'offline';
  elsif v_locker.door_state <> 'closed' then v_why := 'door_open';
  elsif (select count(*) from items where locker_id = v_locker.id and status in ('available','claimed')) >= v_locker.capacity then v_why := 'occupied';
  else
    -- this item's own older code is replaced; anyone else's active code or deposit in progress = busy
    update deposit_codes set expires_at = now() where item_id = p_item_id and used_at is null and expires_at > now();
    if exists (select 1 from deposit_codes where locker_id = v_locker.id and used_at is null and expires_at > now())
       or exists (select 1 from items where locker_id = v_locker.id and status = 'depositing') then v_why := 'busy'; end if;
  end if;
  if v_why is not null then
    perform _log(p_item_id, v_locker.id, 'code_denied', jsonb_build_object('reason', v_why));
    return jsonb_build_object('error', v_why);
  end if;

  v_code := lpad(((get_byte(gen_random_bytes(2),0) * 256 + get_byte(gen_random_bytes(2),1)) % 10000)::text, 4, '0');
  v_exp := now() + interval '5 minutes';
  insert into deposit_codes(item_id, locker_id, code_hash, expires_at)
  values (p_item_id, v_locker.id, _hash(v_locker.id || ':' || v_code), v_exp);
  perform _log(p_item_id, v_locker.id, 'code_issued', jsonb_build_object('expires_at', v_exp));
  return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end $$;

-- ---------- box: p_item is the item sensor (true = something inside). Leave it out if the box has no sensor. ----------
drop function if exists device_door(text,text,text);
create or replace function device_door(p_locker text, p_secret text, p_state text, p_item boolean default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_code deposit_codes; v_item uuid; v_n int;
begin
  perform _check_device(p_locker, p_secret);
  if p_item is not null then update lockers set item_detected = p_item where id = p_locker; end if;

  if p_state = 'open' then
    update lockers set door_state = 'open', last_seen_at = now() where id = p_locker;
    select * into v_code from deposit_codes
     where locker_id = p_locker and used_at is null and verified_at is not null
       and verified_at > now() - interval '60 seconds' and expires_at > now() - interval '15 seconds'
     order by verified_at desc limit 1;
    if not found then
      perform _log(null, p_locker, 'door_open_unexpected', '{}');
      return jsonb_build_object('ok', true);
    end if;
    update deposit_codes set used_at = now() where id = v_code.id;
    if v_code.purpose = 'admin' then
      perform _log(null, p_locker, 'admin_door_open', '{}');
      return jsonb_build_object('ok', true, 'purpose', 'admin');
    elsif v_code.purpose = 'pickup' then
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

  elsif p_state = 'closed' then
    update lockers set door_state = 'closed', last_seen_at = now() where id = p_locker;
    select id into v_item from items where locker_id = p_locker and status = 'depositing' order by created_at desc limit 1;
    if v_item is not null then
      if p_item = false then
        update items set status = 'pending' where id = v_item;
        perform _log(v_item, p_locker, 'deposit_empty', '{}');
        return jsonb_build_object('ok', true, 'item_id', v_item, 'purpose', 'deposit', 'empty', true);
      end if;
      update lockers set photo_request_item = v_item where id = p_locker;
      perform _log(v_item, p_locker, 'door_closed', '{}');
      return jsonb_build_object('ok', true, 'item_id', v_item, 'purpose', 'deposit');
    end if;

    if p_item = true and (select capacity from lockers where id = p_locker) = 1 then
      -- only the most recent opening counts, and only if it was a pickup
      select * into v_code from deposit_codes
       where locker_id = p_locker and used_at is not null order by used_at desc limit 1;
      if found and v_code.purpose = 'pickup' and v_code.used_at > now() - interval '10 minutes' then
        update items set status = 'available', needs_review = true where id = v_code.item_id and status = 'returned';
        get diagnostics v_n = row_count;
        if v_n > 0 then
          update claims set status = 'approved' where id = v_code.claim_id and status = 'picked_up';
          update claims set status = 'pending', admin_note = null, decided_at = null
           where item_id = v_code.item_id and status = 'rejected' and admin_note = 'تم تسليم الغرض لصاحبه';
          perform _log(v_code.item_id, p_locker, 'pickup_not_taken', '{}');
          return jsonb_build_object('ok', true, 'item_id', v_code.item_id, 'purpose', 'pickup', 'left_inside', true);
        end if;
      end if;
    end if;
    perform _log(null, p_locker, 'door_closed', '{}');
    return jsonb_build_object('ok', true);

  elsif p_state = 'left_open' then
    perform _log(null, p_locker, 'door_left_open', '{}');
    return jsonb_build_object('ok', true);
  end if;
  raise exception 'bad_state';
end $$;

-- ---------- admin ----------
create or replace function admin_open_code(p_secret text, p_locker text default 'WD-01')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_locker lockers; v_code text; v_exp timestamptz := now() + interval '5 minutes';
begin
  perform _check_admin(p_secret);
  select * into v_locker from lockers where id = p_locker for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_locker.last_seen_at is null or v_locker.last_seen_at < now() - interval '60 seconds' then return jsonb_build_object('error', 'offline'); end if;
  if v_locker.door_state <> 'closed' then return jsonb_build_object('error', 'door_open'); end if;
  update deposit_codes set expires_at = now() where locker_id = p_locker and purpose = 'admin' and used_at is null and expires_at > now();
  if exists (select 1 from deposit_codes where locker_id = p_locker and used_at is null and expires_at > now())
     or exists (select 1 from items where locker_id = p_locker and status = 'depositing') then
    return jsonb_build_object('error', 'busy');
  end if;
  v_code := lpad(((get_byte(gen_random_bytes(2),0) * 256 + get_byte(gen_random_bytes(2),1)) % 10000)::text, 4, '0');
  insert into deposit_codes(item_id, locker_id, code_hash, expires_at, purpose)
  values (null, p_locker, _hash(p_locker || ':' || v_code), v_exp, 'admin');
  perform _log(null, p_locker, 'admin_code_issued', '{}');
  return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end $$;

-- p_action: 'moved' = taken to the university lost property, 'returned' = handed to its owner by hand, 'reviewed' = checked, keep it listed
create or replace function admin_set_item(p_secret text, p_item_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items;
begin
  perform _check_admin(p_secret);
  if p_action not in ('moved','returned','reviewed') then raise exception 'bad_action'; end if;
  select * into v_item from items where id = p_item_id for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_item.status not in ('available','claimed') then return jsonb_build_object('error', 'not_available'); end if;
  if p_action = 'reviewed' then
    update items set needs_review = false where id = p_item_id;
  else
    update deposit_codes set expires_at = now() where item_id = p_item_id and used_at is null and expires_at > now();
    update items set status = p_action, needs_review = false where id = p_item_id;
    if p_action = 'returned' then
      update claims set status = 'picked_up', decided_at = now() where item_id = p_item_id and status = 'approved';
    end if;
    update claims set status = 'rejected', decided_at = now(),
           admin_note = case when p_action = 'moved' then 'الغرض انتقل لمكتب المفقودات في الجامعة. راجع المكتب ومعك إثبات.' else 'تم تسليم الغرض لصاحبه' end
     where item_id = p_item_id and status in ('pending','approved');
  end if;
  perform _log(p_item_id, v_item.locker_id, 'admin_item_' || p_action, '{}');
  return jsonb_build_object('ok', true);
end $$;

-- ---------- permissions ----------
revoke all on locker_status, public_items from anon, authenticated;
grant select on locker_status, public_items to anon, authenticated;
revoke execute on function request_deposit_code(uuid,text), device_door(text,text,text,boolean), admin_open_code(text,text), admin_set_item(text,uuid,text) from public;
grant execute on function request_deposit_code(uuid,text), device_door(text,text,text,boolean), admin_open_code(text,text), admin_set_item(text,uuid,text) to anon, authenticated;
notify pgrst, 'reload schema';
