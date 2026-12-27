-- Run once: Supabase → SQL Editor
create table if not exists public.progress (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;
grant select, insert, update on public.progress to authenticated;
create policy "own progress: read"   on public.progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "own progress: insert" on public.progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own progress: update" on public.progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.progress from anon;
create or replace view public.daily_reports with (security_invoker = true) as
  select p.user_id, r.key::date as day, (r.value->>'completed')::int as completed, (r.value->>'percent')::numeric as percent,
         (r.value->>'english')::int as english, (r.value->>'swahili')::int as swahili, (r.value->>'times')::int as times_typed,
         (r.value->>'today')::int as verses_that_day, (r.value->>'streak')::int as streak, r.value->'books' as books
  from public.progress p, jsonb_each(coalesce(p.data->'reports', '{}'::jsonb)) r;
revoke all on public.daily_reports from anon, authenticated;
grant select on public.daily_reports to authenticated;
