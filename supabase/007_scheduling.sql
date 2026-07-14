-- LandscapeOS scheduling fields and indexes.
-- Safe to run more than once. Preserves existing jobs and schedule dates.
-- Run after 006_jobs_schema_upgrade.sql.

begin;

alter table public.jobs
  add column if not exists crew text,
  add column if not exists priority text default 'Normal';

update public.jobs
set priority = 'Normal'
where priority is null or btrim(priority) = '';

alter table public.jobs
  alter column priority set default 'Normal',
  alter column priority set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.jobs'::regclass
      and conname = 'jobs_priority_check'
  ) then
    alter table public.jobs
      add constraint jobs_priority_check
      check (priority in ('Low', 'Normal', 'High', 'Urgent'));
  end if;
end
$$;

create index if not exists jobs_scheduled_start_idx on public.jobs(scheduled_start);
create index if not exists jobs_scheduled_end_idx on public.jobs(scheduled_end);
create index if not exists jobs_crew_idx on public.jobs(crew);
create index if not exists jobs_status_idx on public.jobs(status);

commit;
