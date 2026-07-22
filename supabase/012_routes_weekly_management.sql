-- Create weekly Routes tables for route-based operations without disturbing the legacy crew workflow.
begin;

create extension if not exists pgcrypto;

create table if not exists public.routes (
  id uuid primary key default gen_random_uuid(),
  route_name text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.route_days (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  day_of_week text not null check (day_of_week in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday')),
  status text not null default 'Planned',
  start_time text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_days_unique_route_day unique (route_id, day_of_week)
);

create table if not exists public.route_day_employees (
  id uuid primary key default gen_random_uuid(),
  route_day_id uuid not null references public.route_days(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role text not null default 'Crew',
  created_at timestamptz not null default now(),
  constraint route_day_employees_unique unique (route_day_id, employee_id)
);

create table if not exists public.route_day_jobs (
  id uuid primary key default gen_random_uuid(),
  route_day_id uuid not null references public.route_days(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  created_at timestamptz not null default now(),
  constraint route_day_jobs_unique unique (route_day_id, job_id)
);

create index if not exists route_days_route_idx on public.route_days(route_id);
create index if not exists route_day_employees_day_idx on public.route_day_employees(route_day_id);
create index if not exists route_day_employees_employee_idx on public.route_day_employees(employee_id);
create index if not exists route_day_jobs_day_idx on public.route_day_jobs(route_day_id);
create index if not exists route_day_jobs_job_idx on public.route_day_jobs(job_id);

create or replace function public.set_route_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_routes_updated_at on public.routes;
create trigger set_routes_updated_at
before update on public.routes
for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_days_updated_at on public.route_days;
create trigger set_route_days_updated_at
before update on public.route_days
for each row execute function public.set_route_updated_at();

alter table public.routes enable row level security;
alter table public.route_days enable row level security;
alter table public.route_day_employees enable row level security;
alter table public.route_day_jobs enable row level security;

drop policy if exists "Development access" on public.routes;
drop policy if exists "Development access" on public.route_days;
drop policy if exists "Development access" on public.route_day_employees;
drop policy if exists "Development access" on public.route_day_jobs;

create policy "Development access" on public.routes for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_days for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_day_employees for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_day_jobs for all to anon, authenticated using (true) with check (true);

commit;
