-- LandscapeOS crew management tables and constraints.
-- Safe to run repeatedly without dropping or recreating existing tables.
begin;

create extension if not exists pgcrypto;

create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  crew_name text not null,
  description text,
  active boolean not null default true,
  foreman_employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint crews_crew_name_not_blank check (btrim(crew_name) <> '')
);

create table if not exists public.crew_members (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete restrict,
  role text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint crew_members_role_not_blank check (role is null or btrim(role) <> '')
);

create table if not exists public.job_crew_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete restrict,
  crew_id uuid not null references public.crews(id) on delete restrict,
  assigned_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint job_crew_assignments_job_id_unique unique (job_id)
);

create unique index if not exists crews_crew_name_lower_idx on public.crews (lower(trim(crew_name)));
create unique index if not exists crew_members_active_unique_idx on public.crew_members (crew_id, employee_id) where active = true;
create index if not exists crews_active_idx on public.crews (active);
create index if not exists crew_members_crew_idx on public.crew_members (crew_id, active);
create index if not exists crew_members_employee_idx on public.crew_members (employee_id, active);
create index if not exists job_crew_assignments_crew_idx on public.job_crew_assignments (crew_id);
create index if not exists job_crew_assignments_assigned_date_idx on public.job_crew_assignments (assigned_date);

insert into public.crews (crew_name, description, active)
select distinct trim(btrim(j.crew)), 'Imported from legacy job crew field', true
from public.jobs j
where nullif(trim(btrim(j.crew)), '') is not null
  and not exists (
    select 1 from public.crews c where lower(trim(c.crew_name)) = lower(trim(j.crew))
  );

insert into public.job_crew_assignments (job_id, crew_id, assigned_date, created_at, updated_at)
select j.id, c.id, current_date, now(), now()
from public.jobs j
join public.crews c on lower(trim(c.crew_name)) = lower(trim(j.crew))
left join public.job_crew_assignments a on a.job_id = j.id
where nullif(trim(btrim(j.crew)), '') is not null
  and a.id is null;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists crews_set_updated_at on public.crews;
create trigger crews_set_updated_at
before update on public.crews
for each row execute function public.set_updated_at();

drop trigger if exists job_crew_assignments_set_updated_at on public.job_crew_assignments;
create trigger job_crew_assignments_set_updated_at
before update on public.job_crew_assignments
for each row execute function public.set_updated_at();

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
