-- Wadeea migration 004: simple global rate limits (no captcha, no extra services). Run after 003. Safe to re-run.
-- Limits are global on purpose: this is one campus locker, and a flood from anywhere should just slow down.

create or replace function _rate_ok(p_type text, p_max int, p_window interval) returns boolean
language sql security definer set search_path = public as $$
  select (select count(*) from events where type = p_type and created_at > now() - p_window) < p_max
$$;
revoke execute on function _rate_ok(text,int,interval) from public, anon, authenticated;

-- at most 20 new items per 10 minutes
create or replace function create_item(p_name text, p_category text, p_description text, p_found_location text, p_photo_path text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_token text := encode(gen_random_bytes(16), 'hex'); v_id uuid; v_ref text;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_category),'') = '' or coalesce(trim(p_description),'') = ''
     or coalesce(trim(p_found_location),'') = '' or coalesce(trim(p_photo_path),'') = '' then raise exception 'missing_fields'; end if;
  if p_category not in ('إلكترونيات','بطاقات ومفاتيح','ملابس وشنط','كتب وأدوات','أخرى') then raise exception 'bad_category'; end if;
  if length(p_name) > 80 or length(p_description) > 500 or length(p_found_location) > 120 then raise exception 'too_long'; end if;
  if p_photo_path !~ '^[0-9a-f-]{36}\.jpg$' then raise exception 'bad_photo_path'; end if;
  if not _rate_ok('item_created', 20, interval '10 minutes') then raise exception 'rate_limited'; end if;
  v_ref := 'LF-' || lpad(nextval('item_ref_seq')::text, 4, '0');
  insert into items(ref, name, category, description, found_location, photo_path, token_hash)
  values (v_ref, trim(p_name), p_category, trim(p_description), trim(p_found_location), p_photo_path, _hash(v_token))
  returning id into v_id;
  perform _log(v_id, 'WD-01', 'item_created', jsonb_build_object('ref', v_ref));
  return jsonb_build_object('item_id', v_id, 'ref', v_ref, 'token', v_token);
end $$;

-- at most 30 new claims per 10 minutes
create or replace function claim_item(p_ref text, p_name text, p_student_id text, p_details text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_item items; v_token text := encode(gen_random_bytes(16), 'hex'); v_id uuid;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_student_id),'') = '' or coalesce(trim(p_details),'') = '' then raise exception 'missing_fields'; end if;
  if length(p_name) > 80 or length(p_student_id) > 30 or length(p_details) > 600 then raise exception 'too_long'; end if;
  if not _rate_ok('claim_created', 30, interval '10 minutes') then return jsonb_build_object('error', 'rate_limited'); end if;
  select * into v_item from items where ref = p_ref and status = 'available';
  if not found then return jsonb_build_object('error', 'not_available'); end if;
  if exists (select 1 from claims where item_id = v_item.id and student_id = trim(p_student_id) and status = 'pending') then
    return jsonb_build_object('error', 'already_claimed');
  end if;
  if (select count(*) from claims where item_id = v_item.id and status = 'pending') >= 5 then return jsonb_build_object('error', 'too_many'); end if;
  insert into claims(item_id, claimant_name, student_id, details, token_hash)
  values (v_item.id, trim(p_name), trim(p_student_id), trim(p_details), _hash(v_token)) returning id into v_id;
  perform _log(v_item.id, v_item.locker_id, 'claim_created', jsonb_build_object('claim_id', v_id));
  return jsonb_build_object('claim_id', v_id, 'token', v_token, 'ref', v_item.ref);
end $$;

revoke execute on function create_item(text,text,text,text,text), claim_item(text,text,text,text) from public;
grant execute on function create_item(text,text,text,text,text), claim_item(text,text,text,text) to anon, authenticated;
