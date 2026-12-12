-- Chicken Roll Ratings: database setup.
-- Paste all of this into Supabase -> SQL Editor -> New query, then click Run.
-- It is safe to run more than once.

-- 1. Display names --------------------------------------------------------
create table if not exists public.profiles (
  id text primary key,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  updated_at timestamptz not null default now()
);

-- 2. Everything people post ------------------------------------------------
-- One row per person per kind of thing (reviews, chat, comments, votes,
-- roll-offs, friends, reports). The app keeps each person's items inside "items".
create table if not exists public.docs (
  coll text not null,
  uid text not null,
  items jsonb not null default '{}'::jsonb
    check (jsonb_typeof(items) = 'object' and octet_length(items::text) < 262144),
  updated_at timestamptz not null default now(),
  primary key (coll, uid)
);
alter table public.docs drop constraint if exists docs_coll_check;
alter table public.docs add constraint docs_coll_check
  check (coll in ('rolls','chat','comments','votes','challenges','friends','reports'));

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before update on public.docs
  for each row execute function public.touch_updated_at();
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- 3. Admins (the app's owner) ---------------------------------------------
-- Nobody can read or change this table from the website.
create table if not exists public.admins (id uuid primary key);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where id = auth.uid())
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- 4. Who can do what (row-level security) ---------------------------------
alter table public.profiles enable row level security;
alter table public.docs enable row level security;

drop policy if exists "profiles: anyone can read" on public.profiles;
create policy "profiles: anyone can read" on public.profiles
  for select using (true);
drop policy if exists "profiles: add your own" on public.profiles;
create policy "profiles: add your own" on public.profiles
  for insert to authenticated with check (id = auth.uid()::text);
drop policy if exists "profiles: edit your own" on public.profiles;
create policy "profiles: edit your own" on public.profiles
  for update to authenticated using (id = auth.uid()::text) with check (id = auth.uid()::text);

drop policy if exists "docs: anyone can read" on public.docs;
-- Reports are private: only the person who reported and the owner see them.
create policy "docs: anyone can read" on public.docs
  for select using (coll <> 'reports' or uid = auth.uid()::text or public.is_admin());
drop policy if exists "docs: add your own" on public.docs;
create policy "docs: add your own" on public.docs
  for insert to authenticated with check (uid = auth.uid()::text or public.is_admin());
drop policy if exists "docs: edit your own" on public.docs;
create policy "docs: edit your own" on public.docs
  for update to authenticated
  using (uid = auth.uid()::text or public.is_admin())
  with check (uid = auth.uid()::text or public.is_admin());
drop policy if exists "docs: delete your own" on public.docs;
create policy "docs: delete your own" on public.docs
  for delete to authenticated using (uid = auth.uid()::text or public.is_admin());

grant select on public.profiles, public.docs to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.docs to authenticated;

-- 5. Live updates ---------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 6. Photos ---------------------------------------------------------------
-- Public to view, 5 MB max each, images only. Signed-in people can upload;
-- only the uploader (or the owner) can delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "photos: anyone can list" on storage.objects;
create policy "photos: anyone can list" on storage.objects
  for select using (bucket_id = 'photos');
drop policy if exists "photos: signed in can upload" on storage.objects;
create policy "photos: signed in can upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos' and name ~ '^[0-9a-f]{32}$');
drop policy if exists "photos: delete your own" on storage.objects;
create policy "photos: delete your own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and (owner_id = auth.uid()::text or public.is_admin()));

-- 7. Make yourself the owner ----------------------------------------------
-- Do this AFTER you've created your account on the website. Put your own
-- email address between the quotes, then run just this line:
--
--   insert into public.admins (id) select id from auth.users where email = 'you@example.com' on conflict do nothing;
