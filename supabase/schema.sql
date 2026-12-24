-- Wadeea schema: tables, views, RLS, storage. Run first in the Supabase SQL editor.
create extension if not exists pgcrypto with schema extensions;

create sequence if not exists item_ref_seq start 1;

create table if not exists lockers (
  id text primary key,                       -- 'WD-01'
  name text, location text, location_hint text,
  device_secret_hash text not null,          -- sha256 hex of the device secret
  last_seen_at timestamptz,
  door_state text not null default 'closed' check (door_state in ('closed','open')),
  photo_request_item uuid,                   -- set when door closes, cleared by ESP32-CAM
  keypad_locked_until timestamptz,
  keypad_wrong_attempts int not null default 0
);

create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  ref text unique,                           -- 'LF-0142'
  name text not null, category text not null,
  description text not null, found_location text not null,
  photo_path text not null,                  -- bucket item-photos
  status text not null default 'pending'
    check (status in ('pending','depositing','available','claimed','returned','expired')),
  locker_id text references lockers(id) default 'WD-01',
  deposit_photo_path text,                   -- bucket deposit-photos
  needs_review boolean not null default false,
  token_hash text,                           -- sha256 of the browser token from create_item
  photo_fails int not null default 0,
  created_at timestamptz not null default now(),
  deposited_at timestamptz
);
create index if not exists items_status_idx on items(status, created_at);

create table if not exists deposit_codes (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references items(id) on delete cascade,
  locker_id text references lockers(id),
  code_hash text not null,                   -- never store the plain code
  expires_at timestamptz not null,
  used_at timestamptz,
  wrong_attempts int not null default 0
);
create index if not exists deposit_codes_active_idx on deposit_codes(locker_id, expires_at) where used_at is null;

create table if not exists events (
  id bigserial primary key, item_id uuid, locker_id text,
  type text, data jsonb, created_at timestamptz not null default now()
);

-- RLS on everywhere; no policies = anon/authenticated cannot touch tables.
alter table lockers enable row level security;
alter table items enable row level security;
alter table deposit_codes enable row level security;
alter table events enable row level security;
revoke all on lockers, items, deposit_codes, events from anon, authenticated;

-- Public views (owned by postgres, so they read through RLS on purpose).
drop view if exists public_items, locker_status;  -- lets this file run again after a later migration added columns
create or replace view public_items as
  select id, ref, name, category, found_location, photo_path, deposited_at
  from items where status = 'available';

create or replace view locker_status as
  select l.id, l.name, l.location, l.location_hint,
         coalesce(l.last_seen_at > now() - interval '60 seconds', false) as online,
         l.door_state,
         (exists (select 1 from deposit_codes c where c.locker_id = l.id and c.used_at is null and c.expires_at > now())
          or exists (select 1 from items i where i.locker_id = l.id and i.status = 'depositing')) as busy
  from lockers l;

revoke all on public_items, locker_status from anon, authenticated;
grant select on public_items, locker_status to anon, authenticated;

-- Storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', true, 1048576, array['image/jpeg','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deposit-photos', 'deposit-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "anon upload item photos" on storage.objects;
create policy "anon upload item photos" on storage.objects for insert to anon
  with check (bucket_id = 'item-photos');

drop policy if exists "device upload deposit photos" on storage.objects;
create policy "device upload deposit photos" on storage.objects for insert to anon
  with check (bucket_id = 'deposit-photos');
