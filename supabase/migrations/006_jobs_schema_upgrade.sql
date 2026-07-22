-- LandscapeOS jobs schema repair and upgrade.
-- Safe to run more than once. Preserves the existing public.jobs table and data.
-- Run after 005_estimate_to_job.sql.

begin;

-- Add fields expected by the Jobs UI and estimate-to-job conversion.
alter table public.jobs
  add column if not exists property_id uuid,
  add column if not exists updated_at timestamptz default now(),
  add column if not exists source_estimate_id uuid,
  add column if not exists project_scope text;

-- Backfill the timestamp before enforcing the current application contract.
update public.jobs
set updated_at = coalesce(updated_at, created_at, now())
where updated_at is null;

alter table public.jobs
  alter column updated_at set default now(),
  alter column updated_at set not null;

-- Add missing relationships without duplicating equivalent foreign keys that
-- may already exist under PostgreSQL-generated or legacy constraint names.
do $$
begin
  if not exists (
    select 1
    from pg_constraint constraint_record
    join pg_attribute column_record
      on column_record.attrelid = constraint_record.conrelid
     and column_record.attnum = any (constraint_record.conkey)
    where constraint_record.conrelid = 'public.jobs'::regclass
      and constraint_record.contype = 'f'
      and column_record.attname = 'customer_id'
      and constraint_record.confrelid = 'public.customers'::regclass
  ) then
    alter table public.jobs
      add constraint jobs_customer_id_fkey
      foreign key (customer_id) references public.customers(id) on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint constraint_record
    join pg_attribute column_record
      on column_record.attrelid = constraint_record.conrelid
     and column_record.attnum = any (constraint_record.conkey)
    where constraint_record.conrelid = 'public.jobs'::regclass
      and constraint_record.contype = 'f'
      and column_record.attname = 'property_id'
      and constraint_record.confrelid = 'public.properties'::regclass
  ) then
    alter table public.jobs
      add constraint jobs_property_id_fkey
      foreign key (property_id) references public.properties(id) on delete set null;
  end if;

  if not exists (
    select 1
    from pg_constraint constraint_record
    join pg_attribute column_record
      on column_record.attrelid = constraint_record.conrelid
     and column_record.attnum = any (constraint_record.conkey)
    where constraint_record.conrelid = 'public.jobs'::regclass
      and constraint_record.contype = 'f'
      and column_record.attname = 'source_estimate_id'
      and constraint_record.confrelid = 'public.estimates'::regclass
  ) then
    alter table public.jobs
      add constraint jobs_source_estimate_id_fkey
      foreign key (source_estimate_id) references public.estimates(id) on delete restrict;
  end if;
end
$$;

create index if not exists jobs_customer_id_idx on public.jobs(customer_id);
create index if not exists jobs_property_id_idx on public.jobs(property_id);
create unique index if not exists jobs_source_estimate_id_unique_idx
  on public.jobs(source_estimate_id)
  where source_estimate_id is not null;

create or replace function public.set_job_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at
before update on public.jobs
for each row execute function public.set_job_updated_at();

commit;
