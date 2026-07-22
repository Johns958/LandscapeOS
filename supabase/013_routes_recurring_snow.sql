-- Upgrade routes to support recurring templates, occurrences, snow events, and snow rounds while preserving the existing route workflow.
begin;

create extension if not exists pgcrypto;

alter table public.routes add column if not exists route_type text default 'Standard';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'routes_route_type_check'
  ) THEN
    ALTER TABLE public.routes
      ADD CONSTRAINT routes_route_type_check
      CHECK (route_type in ('Standard', 'Snow'));
  END IF;
END $$;

update public.routes set route_type = 'Standard' where route_type is null or route_type not in ('Standard','Snow');

create table if not exists public.route_templates (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  route_type text not null default 'Standard' check (route_type in ('Standard','Snow')),
  recurrence_enabled boolean not null default false,
  effective_start_date date,
  effective_end_date date,
  selected_weekdays text[] not null default '{}',
  default_start_time text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_templates_unique_route unique (route_id)
);

create table if not exists public.route_occurrences (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  template_id uuid references public.route_templates(id) on delete set null,
  occurrence_date date,
  occurrence_label text,
  occurrence_type text not null default 'Standard' check (occurrence_type in ('Standard','Snow')),
  status text not null default 'Planned',
  start_time text,
  notes text,
  is_cancelled boolean not null default false,
  is_skipped boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.route_occurrence_employees (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role text not null check (role in ('Foreman','Crew Member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_occurrence_employees_unique unique (occurrence_id, employee_id)
);

create table if not exists public.route_occurrence_jobs (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_occurrence_jobs_unique unique (occurrence_id, job_id),
  constraint route_occurrence_jobs_order_unique unique (occurrence_id, stop_order)
);

create table if not exists public.route_occurrence_job_completions (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by_employee_id uuid references public.employees(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_occurrence_job_completions_unique unique (occurrence_id, job_id)
);

create table if not exists public.snow_events (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  template_id uuid references public.route_templates(id) on delete set null,
  event_date date not null,
  event_name text not null,
  status text not null default 'Planned',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.snow_event_rounds (
  id uuid primary key default gen_random_uuid(),
  snow_event_id uuid not null references public.snow_events(id) on delete cascade,
  round_number integer not null check (round_number > 0),
  round_name text not null,
  planned_start_time text,
  actual_start_time text,
  actual_completion_time text,
  status text not null default 'Planned',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_rounds_unique unique (snow_event_id, round_number)
);

create table if not exists public.snow_event_round_employees (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role text not null check (role in ('Foreman','Crew Member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_round_employees_unique unique (round_id, employee_id)
);

create table if not exists public.snow_event_round_jobs (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_round_jobs_unique unique (round_id, job_id),
  constraint snow_event_round_jobs_order_unique unique (round_id, stop_order)
);

create table if not exists public.snow_event_round_job_completions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by_employee_id uuid references public.employees(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_round_job_completions_unique unique (round_id, job_id)
);

create index if not exists route_templates_route_idx on public.route_templates(route_id);
create index if not exists route_occurrences_route_idx on public.route_occurrences(route_id);
create index if not exists route_occurrences_template_idx on public.route_occurrences(template_id);
create index if not exists route_occurrences_date_idx on public.route_occurrences(occurrence_date);
create index if not exists route_occurrence_employees_occurrence_idx on public.route_occurrence_employees(occurrence_id);
create index if not exists route_occurrence_employees_employee_idx on public.route_occurrence_employees(employee_id);
create index if not exists route_occurrence_jobs_occurrence_idx on public.route_occurrence_jobs(occurrence_id);
create index if not exists route_occurrence_jobs_job_idx on public.route_occurrence_jobs(job_id);
create index if not exists route_occurrence_job_completions_occurrence_idx on public.route_occurrence_job_completions(occurrence_id);
create index if not exists snow_events_route_idx on public.snow_events(route_id);
create index if not exists snow_event_rounds_event_idx on public.snow_event_rounds(snow_event_id);
create index if not exists snow_event_round_employees_round_idx on public.snow_event_round_employees(round_id);
create index if not exists snow_event_round_jobs_round_idx on public.snow_event_round_jobs(round_id);
create index if not exists snow_event_round_job_completions_round_idx on public.snow_event_round_job_completions(round_id);

create or replace function public.set_route_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_routes_updated_at on public.routes;
create trigger set_routes_updated_at before update on public.routes for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_templates_updated_at on public.route_templates;
create trigger set_route_templates_updated_at before update on public.route_templates for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_occurrences_updated_at on public.route_occurrences;
create trigger set_route_occurrences_updated_at before update on public.route_occurrences for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_occurrence_employees_updated_at on public.route_occurrence_employees;
create trigger set_route_occurrence_employees_updated_at before update on public.route_occurrence_employees for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_occurrence_jobs_updated_at on public.route_occurrence_jobs;
create trigger set_route_occurrence_jobs_updated_at before update on public.route_occurrence_jobs for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_occurrence_job_completions_updated_at on public.route_occurrence_job_completions;
create trigger set_route_occurrence_job_completions_updated_at before update on public.route_occurrence_job_completions for each row execute function public.set_route_updated_at();

drop trigger if exists set_snow_events_updated_at on public.snow_events;
create trigger set_snow_events_updated_at before update on public.snow_events for each row execute function public.set_route_updated_at();

drop trigger if exists set_snow_event_rounds_updated_at on public.snow_event_rounds;
create trigger set_snow_event_rounds_updated_at before update on public.snow_event_rounds for each row execute function public.set_route_updated_at();

drop trigger if exists set_snow_event_round_employees_updated_at on public.snow_event_round_employees;
create trigger set_snow_event_round_employees_updated_at before update on public.snow_event_round_employees for each row execute function public.set_route_updated_at();

drop trigger if exists set_snow_event_round_jobs_updated_at on public.snow_event_round_jobs;
create trigger set_snow_event_round_jobs_updated_at before update on public.snow_event_round_jobs for each row execute function public.set_route_updated_at();

drop trigger if exists set_snow_event_round_job_completions_updated_at on public.snow_event_round_job_completions;
create trigger set_snow_event_round_job_completions_updated_at before update on public.snow_event_round_job_completions for each row execute function public.set_route_updated_at();

alter table public.routes enable row level security;
alter table public.route_templates enable row level security;
alter table public.route_occurrences enable row level security;
alter table public.route_occurrence_employees enable row level security;
alter table public.route_occurrence_jobs enable row level security;
alter table public.route_occurrence_job_completions enable row level security;
alter table public.snow_events enable row level security;
alter table public.snow_event_rounds enable row level security;
alter table public.snow_event_round_employees enable row level security;
alter table public.snow_event_round_jobs enable row level security;
alter table public.snow_event_round_job_completions enable row level security;

drop policy if exists "Development access" on public.routes;
drop policy if exists "Development access" on public.route_templates;
drop policy if exists "Development access" on public.route_occurrences;
drop policy if exists "Development access" on public.route_occurrence_employees;
drop policy if exists "Development access" on public.route_occurrence_jobs;
drop policy if exists "Development access" on public.route_occurrence_job_completions;
drop policy if exists "Development access" on public.snow_events;
drop policy if exists "Development access" on public.snow_event_rounds;
drop policy if exists "Development access" on public.snow_event_round_employees;
drop policy if exists "Development access" on public.snow_event_round_jobs;
drop policy if exists "Development access" on public.snow_event_round_job_completions;

create policy "Development access" on public.routes for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_templates for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_occurrences for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_occurrence_employees for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_occurrence_jobs for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_occurrence_job_completions for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_events for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_rounds for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_round_employees for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_round_jobs for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_round_job_completions for all to anon, authenticated using (true) with check (true);

insert into public.route_templates (route_id, route_type, recurrence_enabled, effective_start_date, effective_end_date, selected_weekdays, default_start_time, notes, created_at, updated_at)
select r.id, coalesce(r.route_type, 'Standard'), false, null, null, '{}'::text[], null, r.description, now(), now()
from public.routes r
left join public.route_templates rt on rt.route_id = r.id
where rt.id is null;

insert into public.route_occurrences (route_id, template_id, occurrence_type, occurrence_label, status, start_time, notes, created_at, updated_at)
select rd.route_id, rt.id, coalesce(rt.route_type, 'Standard'), rd.day_of_week, coalesce(rd.status, 'Planned'), rd.start_time, rd.notes, now(), now()
from public.route_days rd
join public.routes r on r.id = rd.route_id
join public.route_templates rt on rt.route_id = r.id
left join public.route_occurrences ro on ro.route_id = rd.route_id and ro.occurrence_label = rd.day_of_week and ro.template_id = rt.id
where ro.id is null;

insert into public.route_occurrence_employees (occurrence_id, employee_id, role, created_at, updated_at)
select ro.id, rde.employee_id, case when lower(coalesce(rde.role, '')) = 'foreman' then 'Foreman' else 'Crew Member' end, now(), now()
from public.route_day_employees rde
join public.route_days rd on rd.id = rde.route_day_id
join public.route_occurrences ro on ro.route_id = rd.route_id and ro.occurrence_label = rd.day_of_week
left join public.route_occurrence_employees roe on roe.occurrence_id = ro.id and roe.employee_id = rde.employee_id
where roe.id is null;

insert into public.route_occurrence_jobs (occurrence_id, job_id, stop_order, created_at, updated_at)
select ro.id, rdj.job_id, rdj.stop_order, now(), now()
from public.route_day_jobs rdj
join public.route_days rd on rd.id = rdj.route_day_id
join public.route_occurrences ro on ro.route_id = rd.route_id and ro.occurrence_label = rd.day_of_week
left join public.route_occurrence_jobs roj on roj.occurrence_id = ro.id and roj.job_id = rdj.job_id
where roj.id is null;

create unique index if not exists routes_active_name_idx on public.routes(route_name) where active = true;

commit;
