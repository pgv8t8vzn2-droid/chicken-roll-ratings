-- Chicken Roll Ratings upgrade: the Report button.
-- Paste into Supabase -> SQL Editor -> new query (the + tab), then click Run.
-- Safe to run more than once. (Already included in setup.sql for new setups.)

alter table public.docs drop constraint if exists docs_coll_check;
alter table public.docs add constraint docs_coll_check
  check (coll in ('rolls','chat','comments','votes','challenges','friends','reports'));

-- Reports are private: only the person who reported and the owner see them.
drop policy if exists "docs: anyone can read" on public.docs;
create policy "docs: anyone can read" on public.docs
  for select using (coll <> 'reports' or uid = auth.uid()::text or public.is_admin());
