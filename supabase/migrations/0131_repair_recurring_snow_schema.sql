-- Repair migration for recurring/snow schema when 013 was only partially applied.
begin;

create extension if not exists pgcrypto;

create or replace function public.set_route_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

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

update public.routes
set route_type = 'Standard'
where route_type is null or route_type not in ('Standard', 'Snow');

create table if not exists public.route_templates (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  route_type text not null default 'Standard',
  recurrence_enabled boolean not null default false,
  effective_start_date date,
  effective_end_date date,
  selected_weekdays text[] not null default '{}',
  default_start_time text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.route_templates add column if not exists route_id uuid;
alter table public.route_templates add column if not exists route_type text default 'Standard';
alter table public.route_templates add column if not exists recurrence_enabled boolean not null default false;
alter table public.route_templates add column if not exists effective_start_date date;
alter table public.route_templates add column if not exists effective_end_date date;
alter table public.route_templates add column if not exists selected_weekdays text[] not null default '{}';
alter table public.route_templates add column if not exists default_start_time text;
alter table public.route_templates add column if not exists notes text;
alter table public.route_templates add column if not exists created_at timestamptz not null default now();
alter table public.route_templates add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_templates_route_id_fkey'
  ) THEN
    ALTER TABLE public.route_templates
      ADD CONSTRAINT route_templates_route_id_fkey
      FOREIGN KEY (route_id) references public.routes(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_templates_unique_route'
  ) THEN
    ALTER TABLE public.route_templates
      ADD CONSTRAINT route_templates_unique_route unique (route_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_templates_route_type_check'
  ) THEN
    ALTER TABLE public.route_templates
      ADD CONSTRAINT route_templates_route_type_check
      CHECK (route_type in ('Standard', 'Snow'));
  END IF;
END $$;

create index if not exists route_templates_route_idx on public.route_templates(route_id);

create table if not exists public.route_occurrences (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  template_id uuid references public.route_templates(id) on delete set null,
  occurrence_date date,
  occurrence_label text,
  occurrence_type text not null default 'Standard',
  status text not null default 'Planned',
  start_time text,
  notes text,
  is_cancelled boolean not null default false,
  is_skipped boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.route_occurrences add column if not exists route_id uuid;
alter table public.route_occurrences add column if not exists template_id uuid;
alter table public.route_occurrences add column if not exists occurrence_date date;
alter table public.route_occurrences add column if not exists occurrence_label text;
alter table public.route_occurrences add column if not exists occurrence_type text not null default 'Standard';
alter table public.route_occurrences add column if not exists status text not null default 'Planned';
alter table public.route_occurrences add column if not exists start_time text;
alter table public.route_occurrences add column if not exists notes text;
alter table public.route_occurrences add column if not exists is_cancelled boolean not null default false;
alter table public.route_occurrences add column if not exists is_skipped boolean not null default false;
alter table public.route_occurrences add column if not exists created_at timestamptz not null default now();
alter table public.route_occurrences add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrences_route_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrences
      ADD CONSTRAINT route_occurrences_route_id_fkey
      FOREIGN KEY (route_id) references public.routes(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrences_template_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrences
      ADD CONSTRAINT route_occurrences_template_id_fkey
      FOREIGN KEY (template_id) references public.route_templates(id) on delete set null;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrences_occurrence_type_check'
  ) THEN
    ALTER TABLE public.route_occurrences
      ADD CONSTRAINT route_occurrences_occurrence_type_check
      CHECK (occurrence_type in ('Standard', 'Snow'));
  END IF;
END $$;

create index if not exists route_occurrences_route_idx on public.route_occurrences(route_id);
create index if not exists route_occurrences_template_idx on public.route_occurrences(template_id);
create index if not exists route_occurrences_date_idx on public.route_occurrences(occurrence_date);

create table if not exists public.route_occurrence_employees (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.route_occurrence_employees add column if not exists occurrence_id uuid;
alter table public.route_occurrence_employees add column if not exists employee_id uuid;
alter table public.route_occurrence_employees add column if not exists role text not null default 'Crew Member';
alter table public.route_occurrence_employees add column if not exists created_at timestamptz not null default now();
alter table public.route_occurrence_employees add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_employees_occurrence_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_employees
      ADD CONSTRAINT route_occurrence_employees_occurrence_id_fkey
      FOREIGN KEY (occurrence_id) references public.route_occurrences(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_employees_employee_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_employees
      ADD CONSTRAINT route_occurrence_employees_employee_id_fkey
      FOREIGN KEY (employee_id) references public.employees(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_employees_unique'
  ) THEN
    ALTER TABLE public.route_occurrence_employees
      ADD CONSTRAINT route_occurrence_employees_unique unique (occurrence_id, employee_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_employees_role_check'
  ) THEN
    ALTER TABLE public.route_occurrence_employees
      ADD CONSTRAINT route_occurrence_employees_role_check
      CHECK (role in ('Foreman', 'Crew Member'));
  END IF;
END $$;

create index if not exists route_occurrence_employees_occurrence_idx on public.route_occurrence_employees(occurrence_id);
create index if not exists route_occurrence_employees_employee_idx on public.route_occurrence_employees(employee_id);

create table if not exists public.route_occurrence_jobs (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.route_occurrence_jobs add column if not exists occurrence_id uuid;
alter table public.route_occurrence_jobs add column if not exists job_id uuid;
alter table public.route_occurrence_jobs add column if not exists stop_order integer not null default 1;
alter table public.route_occurrence_jobs add column if not exists created_at timestamptz not null default now();
alter table public.route_occurrence_jobs add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_jobs_occurrence_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_jobs
      ADD CONSTRAINT route_occurrence_jobs_occurrence_id_fkey
      FOREIGN KEY (occurrence_id) references public.route_occurrences(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_jobs_job_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_jobs
      ADD CONSTRAINT route_occurrence_jobs_job_id_fkey
      FOREIGN KEY (job_id) references public.jobs(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_jobs_unique'
  ) THEN
    ALTER TABLE public.route_occurrence_jobs
      ADD CONSTRAINT route_occurrence_jobs_unique unique (occurrence_id, job_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_jobs_order_unique'
  ) THEN
    ALTER TABLE public.route_occurrence_jobs
      ADD CONSTRAINT route_occurrence_jobs_order_unique unique (occurrence_id, stop_order);
  END IF;
END $$;

create index if not exists route_occurrence_jobs_occurrence_idx on public.route_occurrence_jobs(occurrence_id);
create index if not exists route_occurrence_jobs_job_idx on public.route_occurrence_jobs(job_id);

create table if not exists public.route_occurrence_job_completions (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by_employee_id uuid references public.employees(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.route_occurrence_job_completions add column if not exists occurrence_id uuid;
alter table public.route_occurrence_job_completions add column if not exists job_id uuid;
alter table public.route_occurrence_job_completions add column if not exists completed boolean not null default false;
alter table public.route_occurrence_job_completions add column if not exists completed_at timestamptz;
alter table public.route_occurrence_job_completions add column if not exists completed_by_employee_id uuid;
alter table public.route_occurrence_job_completions add column if not exists notes text;
alter table public.route_occurrence_job_completions add column if not exists created_at timestamptz not null default now();
alter table public.route_occurrence_job_completions add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_job_completions_occurrence_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_job_completions
      ADD CONSTRAINT route_occurrence_job_completions_occurrence_id_fkey
      FOREIGN KEY (occurrence_id) references public.route_occurrences(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_job_completions_job_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_job_completions
      ADD CONSTRAINT route_occurrence_job_completions_job_id_fkey
      FOREIGN KEY (job_id) references public.jobs(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_job_completions_completed_by_employee_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrence_job_completions
      ADD CONSTRAINT route_occurrence_job_completions_completed_by_employee_id_fkey
      FOREIGN KEY (completed_by_employee_id) references public.employees(id) on delete set null;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrence_job_completions_unique'
  ) THEN
    ALTER TABLE public.route_occurrence_job_completions
      ADD CONSTRAINT route_occurrence_job_completions_unique unique (occurrence_id, job_id);
  END IF;
END $$;

create index if not exists route_occurrence_job_completions_occurrence_idx on public.route_occurrence_job_completions(occurrence_id);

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

alter table public.snow_events add column if not exists route_id uuid;
alter table public.snow_events add column if not exists template_id uuid;
alter table public.snow_events add column if not exists event_date date;
alter table public.snow_events add column if not exists event_name text;
alter table public.snow_events add column if not exists status text not null default 'Planned';
alter table public.snow_events add column if not exists notes text;
alter table public.snow_events add column if not exists created_at timestamptz not null default now();
alter table public.snow_events add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_events_route_id_fkey'
  ) THEN
    ALTER TABLE public.snow_events
      ADD CONSTRAINT snow_events_route_id_fkey
      FOREIGN KEY (route_id) references public.routes(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_events_template_id_fkey'
  ) THEN
    ALTER TABLE public.snow_events
      ADD CONSTRAINT snow_events_template_id_fkey
      FOREIGN KEY (template_id) references public.route_templates(id) on delete set null;
  END IF;
END $$;

create index if not exists snow_events_route_idx on public.snow_events(route_id);

create table if not exists public.snow_event_rounds (
  id uuid primary key default gen_random_uuid(),
  snow_event_id uuid not null references public.snow_events(id) on delete cascade,
  round_number integer not null,
  round_name text not null,
  planned_start_time text,
  actual_start_time text,
  actual_completion_time text,
  status text not null default 'Planned',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.snow_event_rounds add column if not exists snow_event_id uuid;
alter table public.snow_event_rounds add column if not exists round_number integer;
alter table public.snow_event_rounds add column if not exists round_name text;
alter table public.snow_event_rounds add column if not exists planned_start_time text;
alter table public.snow_event_rounds add column if not exists actual_start_time text;
alter table public.snow_event_rounds add column if not exists actual_completion_time text;
alter table public.snow_event_rounds add column if not exists status text not null default 'Planned';
alter table public.snow_event_rounds add column if not exists notes text;
alter table public.snow_event_rounds add column if not exists created_at timestamptz not null default now();
alter table public.snow_event_rounds add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_rounds_snow_event_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_rounds
      ADD CONSTRAINT snow_event_rounds_snow_event_id_fkey
      FOREIGN KEY (snow_event_id) references public.snow_events(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_rounds_round_number_check'
  ) THEN
    ALTER TABLE public.snow_event_rounds
      ADD CONSTRAINT snow_event_rounds_round_number_check
      CHECK (round_number > 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_rounds_unique'
  ) THEN
    ALTER TABLE public.snow_event_rounds
      ADD CONSTRAINT snow_event_rounds_unique unique (snow_event_id, round_number);
  END IF;
END $$;

create index if not exists snow_event_rounds_event_idx on public.snow_event_rounds(snow_event_id);

create table if not exists public.snow_event_round_employees (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.snow_event_round_employees add column if not exists round_id uuid;
alter table public.snow_event_round_employees add column if not exists employee_id uuid;
alter table public.snow_event_round_employees add column if not exists role text not null default 'Crew Member';
alter table public.snow_event_round_employees add column if not exists created_at timestamptz not null default now();
alter table public.snow_event_round_employees add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_employees_round_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_round_employees
      ADD CONSTRAINT snow_event_round_employees_round_id_fkey
      FOREIGN KEY (round_id) references public.snow_event_rounds(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_employees_employee_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_round_employees
      ADD CONSTRAINT snow_event_round_employees_employee_id_fkey
      FOREIGN KEY (employee_id) references public.employees(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_employees_unique'
  ) THEN
    ALTER TABLE public.snow_event_round_employees
      ADD CONSTRAINT snow_event_round_employees_unique unique (round_id, employee_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_employees_role_check'
  ) THEN
    ALTER TABLE public.snow_event_round_employees
      ADD CONSTRAINT snow_event_round_employees_role_check
      CHECK (role in ('Foreman', 'Crew Member'));
  END IF;
END $$;

create index if not exists snow_event_round_employees_round_idx on public.snow_event_round_employees(round_id);

create table if not exists public.snow_event_round_jobs (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.snow_event_round_jobs add column if not exists round_id uuid;
alter table public.snow_event_round_jobs add column if not exists job_id uuid;
alter table public.snow_event_round_jobs add column if not exists stop_order integer not null default 1;
alter table public.snow_event_round_jobs add column if not exists created_at timestamptz not null default now();
alter table public.snow_event_round_jobs add column if not exists updated_at timestamptz not null default now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_jobs_round_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_round_jobs
      ADD CONSTRAINT snow_event_round_jobs_round_id_fkey
      FOREIGN KEY (round_id) references public.snow_event_rounds(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_jobs_job_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_round_jobs
      ADD CONSTRAINT snow_event_round_jobs_job_id_fkey
      FOREIGN KEY (job_id) references public.jobs(id) on delete cascade;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_jobs_unique'
  ) THEN
    ALTER TABLE public.snow_event_round_jobs
      ADD CONSTRAINT snow_event_round_jobs_unique unique (round_id, job_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_round_jobs_order_unique'
  ) THEN
    ALTER TABLE public.snow_event_round_jobs
      ADD CONSTRAINT snow_event_round_jobs_order_unique unique (round_id, stop_order);
  END IF;
END $$;

create index if not exists snow_event_round_jobs_round_idx on public.snow_event_round_jobs(round_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_day_employees_role_check'
  ) THEN
    ALTER TABLE public.route_day_employees
      ADD CONSTRAINT route_day_employees_role_check
      CHECK (role in ('Foreman', 'Crew Member', 'Crew'));
  END IF;
END $$;

insert into public.route_templates (
  route_id,
  route_type,
  recurrence_enabled,
  effective_start_date,
  effective_end_date,
  selected_weekdays,
  default_start_time,
  notes,
  created_at,
  updated_at
)
select
  r.id,
  coalesce(r.route_type, 'Standard'),
  false,
  null,
  null,
  '{}'::text[],
  null,
  r.description,
  now(),
  now()
from public.routes r
left join public.route_templates rt on rt.route_id = r.id
where rt.id is null;

insert into public.route_occurrences (
  route_id,
  template_id,
  occurrence_type,
  occurrence_label,
  status,
  start_time,
  notes,
  created_at,
  updated_at
)
select
  rd.route_id,
  rt.id,
  coalesce(rt.route_type, 'Standard'),
  rd.day_of_week,
  coalesce(rd.status, 'Planned'),
  rd.start_time,
  rd.notes,
  now(),
  now()
from public.route_days rd
join public.routes r on r.id = rd.route_id
join public.route_templates rt on rt.route_id = r.id
left join public.route_occurrences ro
  on ro.route_id = rd.route_id
 and ro.occurrence_label = rd.day_of_week
 and ro.template_id = rt.id
where ro.id is null;

insert into public.route_occurrence_employees (
  occurrence_id,
  employee_id,
  role,
  created_at,
  updated_at
)
select
  ro.id,
  rde.employee_id,
  case when lower(coalesce(rde.role, '')) = 'foreman' then 'Foreman' else 'Crew Member' end,
  now(),
  now()
from public.route_day_employees rde
join public.route_days rd on rd.id = rde.route_day_id
join public.route_occurrences ro
  on ro.route_id = rd.route_id
 and ro.occurrence_label = rd.day_of_week
left join public.route_occurrence_employees roe
  on roe.occurrence_id = ro.id
 and roe.employee_id = rde.employee_id
where roe.id is null;

insert into public.route_occurrence_jobs (
  occurrence_id,
  job_id,
  stop_order,
  created_at,
  updated_at
)
select
  ro.id,
  rdj.job_id,
  rdj.stop_order,
  now(),
  now()
from public.route_day_jobs rdj
join public.route_days rd on rd.id = rdj.route_day_id
join public.route_occurrences ro
  on ro.route_id = rd.route_id
 and ro.occurrence_label = rd.day_of_week
left join public.route_occurrence_jobs roj
  on roj.occurrence_id = ro.id
 and roj.job_id = rdj.job_id
where roj.id is null;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_route_templates_updated_at'
      AND tgrelid = 'public.route_templates'::regclass
  ) THEN
    CREATE TRIGGER set_route_templates_updated_at
    BEFORE UPDATE ON public.route_templates
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_route_occurrences_updated_at'
      AND tgrelid = 'public.route_occurrences'::regclass
  ) THEN
    CREATE TRIGGER set_route_occurrences_updated_at
    BEFORE UPDATE ON public.route_occurrences
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_route_occurrence_employees_updated_at'
      AND tgrelid = 'public.route_occurrence_employees'::regclass
  ) THEN
    CREATE TRIGGER set_route_occurrence_employees_updated_at
    BEFORE UPDATE ON public.route_occurrence_employees
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_route_occurrence_jobs_updated_at'
      AND tgrelid = 'public.route_occurrence_jobs'::regclass
  ) THEN
    CREATE TRIGGER set_route_occurrence_jobs_updated_at
    BEFORE UPDATE ON public.route_occurrence_jobs
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_route_occurrence_job_completions_updated_at'
      AND tgrelid = 'public.route_occurrence_job_completions'::regclass
  ) THEN
    CREATE TRIGGER set_route_occurrence_job_completions_updated_at
    BEFORE UPDATE ON public.route_occurrence_job_completions
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_snow_events_updated_at'
      AND tgrelid = 'public.snow_events'::regclass
  ) THEN
    CREATE TRIGGER set_snow_events_updated_at
    BEFORE UPDATE ON public.snow_events
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_snow_event_rounds_updated_at'
      AND tgrelid = 'public.snow_event_rounds'::regclass
  ) THEN
    CREATE TRIGGER set_snow_event_rounds_updated_at
    BEFORE UPDATE ON public.snow_event_rounds
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_snow_event_round_employees_updated_at'
      AND tgrelid = 'public.snow_event_round_employees'::regclass
  ) THEN
    CREATE TRIGGER set_snow_event_round_employees_updated_at
    BEFORE UPDATE ON public.snow_event_round_employees
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'set_snow_event_round_jobs_updated_at'
      AND tgrelid = 'public.snow_event_round_jobs'::regclass
  ) THEN
    CREATE TRIGGER set_snow_event_round_jobs_updated_at
    BEFORE UPDATE ON public.snow_event_round_jobs
    FOR EACH ROW EXECUTE FUNCTION public.set_route_updated_at();
  END IF;
END $$;

alter table public.route_templates enable row level security;
alter table public.route_occurrences enable row level security;
alter table public.route_occurrence_employees enable row level security;
alter table public.route_occurrence_jobs enable row level security;
alter table public.route_occurrence_job_completions enable row level security;
alter table public.snow_events enable row level security;
alter table public.snow_event_rounds enable row level security;
alter table public.snow_event_round_employees enable row level security;
alter table public.snow_event_round_jobs enable row level security;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'route_templates',
    'route_occurrences',
    'route_occurrence_employees',
    'route_occurrence_jobs',
    'route_occurrence_job_completions',
    'snow_events',
    'snow_event_rounds',
    'snow_event_round_employees',
    'snow_event_round_jobs'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = t
        AND policyname = 'Development access'
    ) THEN
      EXECUTE format(
        'create policy "Development access" on public.%I for all to anon, authenticated using (true) with check (true)',
        t
      );
    END IF;
  END LOOP;
END $$;

commit;
