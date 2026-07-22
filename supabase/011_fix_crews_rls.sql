-- Fix crew-related RLS policies in a way that is safe to run repeatedly.
begin;

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.job_crew_assignments enable row level security;

drop policy if exists "Development access" on public.crews;
drop policy if exists "Development access" on public.crew_members;
drop policy if exists "Development access" on public.job_crew_assignments;

create policy "Development access" on public.crews for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.crew_members for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.job_crew_assignments for all to anon, authenticated using (true) with check (true);

commit;
