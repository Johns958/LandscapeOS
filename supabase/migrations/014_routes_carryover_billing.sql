-- Follow-up routes carryover, missed-service, and billing support built on the 012/013 route schema.
begin;

create extension if not exists pgcrypto;

DO $$
BEGIN
  IF to_regclass('public.routes') IS NULL
     OR to_regclass('public.route_days') IS NULL
     OR to_regclass('public.route_day_employees') IS NULL
     OR to_regclass('public.route_day_jobs') IS NULL
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'Migration 014 requires migration 012 (routes weekly management) to be applied first.';
  END IF;

  IF to_regclass('public.route_occurrences') IS NULL
     OR to_regclass('public.route_occurrence_employees') IS NULL
     OR to_regclass('public.route_occurrence_jobs') IS NULL
     OR to_regclass('public.route_occurrence_job_completions') IS NULL
     OR to_regclass('public.snow_events') IS NULL
     OR to_regclass('public.snow_event_rounds') IS NULL
     OR to_regclass('public.snow_event_round_jobs') IS NULL
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'Migration 014 requires migration 013 (routes recurring + snow) to be applied first.';
  END IF;

  IF to_regclass('public.invoices') IS NULL
     OR to_regclass('public.invoice_items') IS NULL
     OR to_regprocedure('public.next_invoice_number()') IS NULL
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'Migration 014 requires migration 009 (invoicing) to be applied first.';
  END IF;
END $$;

alter table public.routes add column if not exists route_type text default 'Standard';
alter table public.routes add column if not exists carry_unfinished_work_into_next_week boolean not null default false;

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

create table if not exists public.route_weeks (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  week_start_date date not null,
  week_end_date date not null,
  status text not null default 'Ready',
  carry_unfinished_work_into_next_week boolean not null default false,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_weeks_unique unique (route_id, week_start_date),
  constraint route_weeks_status_check check (status in ('Ready','In Progress','Partially Completed','Completed','Postponed','Cancelled'))
);

alter table public.route_occurrences add column if not exists route_week_id uuid references public.route_weeks(id) on delete set null;
alter table public.route_occurrences add column if not exists source_occurrence_id uuid references public.route_occurrences(id) on delete set null;
alter table public.route_occurrences add column if not exists source_stop_id uuid;
alter table public.route_occurrences add column if not exists carryover_source_occurrence_id uuid references public.route_occurrences(id) on delete set null;
alter table public.route_occurrences add column if not exists carryover_source_stop_id uuid;
alter table public.route_occurrences add column if not exists route_type text default 'Standard';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrences_route_type_check'
  ) THEN
    ALTER TABLE public.route_occurrences
      ADD CONSTRAINT route_occurrences_route_type_check
      CHECK (route_type in ('Standard', 'Snow'));
  END IF;
END $$;

update public.route_occurrences ro
set route_type = coalesce(r.route_type, 'Standard')
from public.routes r
where r.id = ro.route_id and (ro.route_type is null or ro.route_type not in ('Standard', 'Snow'));

create index if not exists route_occurrences_week_idx on public.route_occurrences(route_week_id);
create index if not exists route_occurrences_source_occurrence_idx on public.route_occurrences(source_occurrence_id);

create table if not exists public.route_occurrence_stops (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid not null references public.route_occurrences(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  service_date date,
  status text not null default 'Ready',
  completion_state text not null default 'Not Started',
  site_clock_in_at timestamptz,
  site_clock_out_at timestamptz,
  completed_at timestamptz,
  completed_by_employee_id uuid references public.employees(id) on delete set null,
  notes text,
  is_carried_over boolean not null default false,
  carried_over_from_stop_id uuid references public.route_occurrence_stops(id) on delete set null,
  carried_over_from_occurrence_id uuid references public.route_occurrences(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint route_occurrence_stops_unique unique (occurrence_id, job_id),
  constraint route_occurrence_stops_order_unique unique (occurrence_id, stop_order),
  constraint route_occurrence_stops_status_check check (status in ('Ready','In Progress','Partially Completed','Completed','Postponed','Cancelled')),
  constraint route_occurrence_stops_completion_check check (completion_state in ('Not Started','In Progress','Completed','Postponed','Cancelled'))
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'route_occurrences_source_stop_id_fkey'
  ) THEN
    ALTER TABLE public.route_occurrences
      ADD CONSTRAINT route_occurrences_source_stop_id_fkey
      FOREIGN KEY (source_stop_id) references public.route_occurrence_stops(id) on delete set null;
  END IF;
END $$;

create index if not exists route_occurrence_stops_occurrence_idx on public.route_occurrence_stops(occurrence_id);
create index if not exists route_occurrence_stops_job_idx on public.route_occurrence_stops(job_id);
create index if not exists route_occurrence_stops_completion_idx on public.route_occurrence_stops(completion_state);
create index if not exists route_occurrence_stops_carryover_idx on public.route_occurrence_stops(carried_over_from_occurrence_id);

create table if not exists public.snow_event_billing_windows (
  id uuid primary key default gen_random_uuid(),
  snow_event_id uuid not null references public.snow_events(id) on delete cascade,
  window_start timestamptz not null,
  window_end timestamptz not null,
  generated_report_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_billing_windows_unique unique (snow_event_id, window_start, window_end)
);

create table if not exists public.snow_event_round_stops (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.snow_event_rounds(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stop_order integer not null default 1,
  service_date date,
  status text not null default 'Ready',
  completion_state text not null default 'Not Started',
  site_clock_in_at timestamptz,
  site_clock_out_at timestamptz,
  completed_at timestamptz,
  completed_by_employee_id uuid references public.employees(id) on delete set null,
  notes text,
  is_copied_from_previous_round boolean not null default false,
  copied_from_round_stop_id uuid references public.snow_event_round_stops(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_event_round_stops_unique unique (round_id, job_id),
  constraint snow_event_round_stops_order_unique unique (round_id, stop_order),
  constraint snow_event_round_stops_status_check check (status in ('Ready','In Progress','Partially Completed','Completed','Postponed','Cancelled')),
  constraint snow_event_round_stops_completion_check check (completion_state in ('Not Started','In Progress','Completed','Postponed','Cancelled'))
);

create index if not exists snow_event_round_stops_round_idx on public.snow_event_round_stops(round_id);
create index if not exists snow_event_round_stops_job_idx on public.snow_event_round_stops(job_id);
create index if not exists snow_event_round_stops_completion_idx on public.snow_event_round_stops(completion_state);

create table if not exists public.billing_reports (
  id uuid primary key default gen_random_uuid(),
  report_type text not null check (report_type in ('Maintenance','Snow')),
  report_status text not null default 'Draft' check (report_status in ('Draft','Ready for Review','Approved for Billing','Invoiced')),
  report_name text not null,
  route_id uuid references public.routes(id) on delete set null,
  report_month date,
  billing_window_start timestamptz,
  billing_window_end timestamptz,
  company_timezone text not null default 'UTC',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  approved_at timestamptz,
  invoiced_at timestamptz
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'snow_event_billing_windows_generated_report_id_fkey'
  ) THEN
    ALTER TABLE public.snow_event_billing_windows
      ADD CONSTRAINT snow_event_billing_windows_generated_report_id_fkey
      FOREIGN KEY (generated_report_id) references public.billing_reports(id) on delete set null;
  END IF;
END $$;

create index if not exists billing_reports_type_idx on public.billing_reports(report_type);
create index if not exists billing_reports_status_idx on public.billing_reports(report_status);
create index if not exists billing_reports_route_idx on public.billing_reports(route_id);

create table if not exists public.billing_report_lines (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.billing_reports(id) on delete cascade,
  source_kind text not null,
  source_id uuid not null,
  route_id uuid references public.routes(id) on delete set null,
  occurrence_id uuid references public.route_occurrences(id) on delete set null,
  round_id uuid references public.snow_event_rounds(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  route_name text,
  event_name text,
  round_name text,
  service_date date,
  actual_completion_at timestamptz,
  service_status text not null default 'Ready',
  pricing_method text not null,
  quantity numeric(14,3) not null default 1,
  unit_rate numeric(14,2) not null default 0,
  billable_amount numeric(14,2) not null default 0,
  is_exception boolean not null default false,
  review_status text not null default 'Pending' check (review_status in ('Pending','Approved','Rejected')),
  approved_at timestamptz,
  approved_by_employee_id uuid references public.employees(id) on delete set null,
  manual_adjustment_amount numeric(14,2) not null default 0,
  manual_adjustment_reason text,
  invoice_id uuid references public.invoices(id) on delete set null,
  invoiced_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint billing_report_lines_unique_source unique (source_kind, source_id)
);

create index if not exists billing_report_lines_report_idx on public.billing_report_lines(report_id);
create index if not exists billing_report_lines_route_idx on public.billing_report_lines(route_id);
create index if not exists billing_report_lines_occurrence_idx on public.billing_report_lines(occurrence_id);
create index if not exists billing_report_lines_round_idx on public.billing_report_lines(round_id);
create index if not exists billing_report_lines_invoice_idx on public.billing_report_lines(invoice_id);

create table if not exists public.billing_report_adjustments (
  id uuid primary key default gen_random_uuid(),
  billing_report_line_id uuid not null references public.billing_report_lines(id) on delete cascade,
  adjustment_amount numeric(14,2) not null default 0,
  reason text not null,
  created_by_employee_id uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_report_adjustments_line_idx on public.billing_report_adjustments(billing_report_line_id);

create table if not exists public.workflow_settings (
  id uuid primary key default gen_random_uuid(),
  company_timezone text not null default 'UTC',
  weekly_reset_day text not null default 'Sunday',
  weekly_reset_time time not null default '00:00:00',
  carry_unfinished_work_into_next_week boolean not null default false,
  snow_billing_cycle_start_time time not null default '00:00:00',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.workflow_settings (
  company_timezone,
  weekly_reset_day,
  weekly_reset_time,
  carry_unfinished_work_into_next_week,
  snow_billing_cycle_start_time
)
select 'UTC', 'Sunday', '00:00:00', false, '00:00:00'
where not exists (select 1 from public.workflow_settings);

create or replace function public.generate_route_week(p_route_id uuid, p_week_start_date date)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_route public.routes%rowtype;
  v_week_id uuid;
  v_week_end date := p_week_start_date + 6;
  v_previous_week_id uuid;
  v_previous_occurrence_id uuid;
  v_current_occurrence_id uuid;
  v_day record;
  v_route_day_id uuid;
  v_route_day_status text;
  v_route_day_start_time text;
  v_route_day_notes text;
  v_stop record;
  v_employee record;
begin
  select * into v_route
  from public.routes
  where id = p_route_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Route not found.';
  end if;

  insert into public.route_weeks (
    route_id,
    week_start_date,
    week_end_date,
    status,
    carry_unfinished_work_into_next_week
  ) values (
    p_route_id,
    p_week_start_date,
    v_week_end,
    'Ready',
    coalesce(v_route.carry_unfinished_work_into_next_week, false)
  )
  on conflict (route_id, week_start_date)
  do update
    set week_end_date = excluded.week_end_date,
        carry_unfinished_work_into_next_week = excluded.carry_unfinished_work_into_next_week,
        updated_at = now()
  returning id into v_week_id;

  select id into v_previous_week_id
  from public.route_weeks
  where route_id = p_route_id and week_start_date < p_week_start_date
  order by week_start_date desc
  limit 1;

  if v_previous_week_id is not null and coalesce(v_route.carry_unfinished_work_into_next_week, false) then
    select ro.id into v_previous_occurrence_id
    from public.route_occurrences ro
    where ro.route_week_id = v_previous_week_id and ro.route_id = p_route_id
    order by ro.occurrence_date desc nulls last, ro.created_at desc
    limit 1;
  end if;

  for v_day in
    select gs::date as service_date, trim(to_char(gs::date, 'Day')) as weekday_name
    from generate_series(p_week_start_date, v_week_end, interval '1 day') gs
    order by gs::date
  loop
    select rd.id, coalesce(rd.status, 'Planned'), rd.start_time, rd.notes
      into v_route_day_id, v_route_day_status, v_route_day_start_time, v_route_day_notes
    from public.route_days rd
    where rd.route_id = p_route_id and rd.day_of_week = v_day.weekday_name
    limit 1;

    if v_route_day_id is null then
      continue;
    end if;

    select ro.id into v_current_occurrence_id
    from public.route_occurrences ro
    where ro.route_id = p_route_id and ro.occurrence_date = v_day.service_date
    order by ro.created_at desc
    limit 1;

    if v_current_occurrence_id is null then
      insert into public.route_occurrences (
        route_id,
        template_id,
        route_week_id,
        occurrence_date,
        occurrence_label,
        occurrence_type,
        route_type,
        status,
        start_time,
        notes
      ) values (
        p_route_id,
        null,
        v_week_id,
        v_day.service_date,
        v_day.weekday_name,
        coalesce(v_route.route_type, 'Standard'),
        coalesce(v_route.route_type, 'Standard'),
        v_route_day_status,
        v_route_day_start_time,
        v_route_day_notes
      )
      returning id into v_current_occurrence_id;
    else
      update public.route_occurrences
      set route_week_id = v_week_id,
          occurrence_label = coalesce(occurrence_label, v_day.weekday_name),
          occurrence_type = coalesce(occurrence_type, coalesce(v_route.route_type, 'Standard')),
          route_type = coalesce(route_type, coalesce(v_route.route_type, 'Standard')),
          status = coalesce(status, v_route_day_status),
          start_time = coalesce(start_time, v_route_day_start_time),
          notes = coalesce(notes, v_route_day_notes),
          updated_at = now()
      where id = v_current_occurrence_id;
    end if;

    if v_previous_occurrence_id is not null then
      for v_stop in
        select *
        from public.route_occurrence_stops
        where occurrence_id = v_previous_occurrence_id and completion_state <> 'Completed'
        order by stop_order
      loop
        if not exists (
          select 1
          from public.route_occurrence_stops
          where occurrence_id = v_current_occurrence_id and job_id = v_stop.job_id
        ) then
          insert into public.route_occurrence_stops (
            occurrence_id,
            job_id,
            stop_order,
            service_date,
            status,
            completion_state,
            notes,
            is_carried_over,
            carried_over_from_stop_id,
            carried_over_from_occurrence_id
          ) values (
            v_current_occurrence_id,
            v_stop.job_id,
            v_stop.stop_order,
            v_day.service_date,
            'Ready',
            'Not Started',
            coalesce(v_stop.notes, 'Carried over from previous occurrence'),
            true,
            v_stop.id,
            v_previous_occurrence_id
          );
        end if;
      end loop;
    end if;

    for v_employee in
      select employee_id, role
      from public.route_day_employees
      where route_day_id = v_route_day_id
      order by created_at
    loop
      if not exists (
        select 1
        from public.route_occurrence_employees
        where occurrence_id = v_current_occurrence_id and employee_id = v_employee.employee_id
      ) then
        insert into public.route_occurrence_employees (occurrence_id, employee_id, role)
        values (v_current_occurrence_id, v_employee.employee_id, case when lower(coalesce(v_employee.role, '')) = 'foreman' then 'Foreman' else 'Crew Member' end);
      end if;
    end loop;

    insert into public.route_occurrence_stops (
      occurrence_id,
      job_id,
      stop_order,
      service_date,
      status,
      completion_state,
      notes
    )
    select
      v_current_occurrence_id,
      rdj.job_id,
      rdj.stop_order,
      v_day.service_date,
      'Ready',
      'Not Started',
      null
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day_id
      and not exists (
        select 1
        from public.route_occurrence_stops existing
        where existing.occurrence_id = v_current_occurrence_id and existing.job_id = rdj.job_id
      )
    order by rdj.stop_order;

    v_previous_occurrence_id := v_current_occurrence_id;
  end loop;

  return v_week_id;
end;
$$;

create or replace function public.finalize_route_week(p_week_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_week public.route_weeks%rowtype;
  v_has_unfinished boolean;
begin
  select * into v_week
  from public.route_weeks
  where id = p_week_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Route week not found.';
  end if;

  select exists (
    select 1
    from public.route_occurrence_stops ros
    join public.route_occurrences ro on ro.id = ros.occurrence_id
    where ro.route_week_id = p_week_id and ros.completion_state <> 'Completed'
  ) into v_has_unfinished;

  update public.route_weeks
  set status = case when v_has_unfinished then 'Partially Completed' else 'Completed' end,
      closed_at = now(),
      updated_at = now()
  where id = p_week_id;

  perform public.generate_route_week(v_week.route_id, v_week.week_end_date + 1);

  return p_week_id;
end;
$$;

create or replace function public.generate_monthly_maintenance_billing_report(p_month date)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_report_id uuid;
  v_period_start date := date_trunc('month', p_month)::date;
  v_period_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
begin
  insert into public.billing_reports (report_type, report_status, report_name, report_month, notes)
  values (
    'Maintenance',
    'Draft',
    to_char(v_period_start, 'FMMonth YYYY') || ' Maintenance Billing',
    v_period_start,
    'Draft monthly maintenance report'
  )
  returning id into v_report_id;

  insert into public.billing_report_lines (
    report_id,
    source_kind,
    source_id,
    route_id,
    occurrence_id,
    customer_id,
    property_id,
    route_name,
    service_date,
    actual_completion_at,
    service_status,
    pricing_method,
    quantity,
    unit_rate,
    billable_amount,
    is_exception,
    notes
  )
  select
    v_report_id,
    'route_occurrence_stop',
    ros.id,
    ro.route_id,
    ro.id,
    j.customer_id,
    j.property_id,
    r.route_name,
    coalesce(ros.service_date, ro.occurrence_date),
    ros.completed_at,
    ros.completion_state,
    case
      when lower(coalesce(ros.completion_state, '')) = 'completed' then 'Monthly Contract'
      else 'Non-billable service'
    end,
    1,
    case
      when lower(coalesce(ros.completion_state, '')) = 'completed' then coalesce(job_costs.job_total, 0)
      else 0
    end,
    case
      when lower(coalesce(ros.completion_state, '')) = 'completed' then coalesce(job_costs.job_total, 0)
      else 0
    end,
    lower(coalesce(ros.completion_state, '')) <> 'completed',
    ros.notes
  from public.route_occurrence_stops ros
  join public.route_occurrences ro on ro.id = ros.occurrence_id
  join public.routes r on r.id = ro.route_id
  join public.jobs j on j.id = ros.job_id
  left join lateral (
    select coalesce(sum(ji.line_total), 0) as job_total
    from public.job_items ji
    where ji.job_id = j.id
  ) as job_costs on true
  where ro.route_type = 'Standard'
    and coalesce(ros.service_date, ro.occurrence_date) between v_period_start and v_period_end;

  update public.billing_reports
  set report_status = 'Ready for Review', updated_at = now()
  where id = v_report_id;

  return v_report_id;
end;
$$;

create or replace function public.generate_snow_billing_report(
  p_route_id uuid,
  p_window_start timestamptz,
  p_window_end timestamptz
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_report_id uuid;
begin
  insert into public.billing_reports (
    report_type,
    report_status,
    report_name,
    route_id,
    billing_window_start,
    billing_window_end,
    notes
  )
  values (
    'Snow',
    'Draft',
    'Snow Billing Report',
    p_route_id,
    p_window_start,
    p_window_end,
    'Draft snow billing report'
  )
  returning id into v_report_id;

  insert into public.billing_report_lines (
    report_id,
    source_kind,
    source_id,
    route_id,
    round_id,
    customer_id,
    property_id,
    route_name,
    event_name,
    round_name,
    service_date,
    actual_completion_at,
    service_status,
    pricing_method,
    quantity,
    unit_rate,
    billable_amount,
    is_exception,
    notes
  )
  select
    v_report_id,
    'snow_event_round_stop',
    sers.id,
    se.route_id,
    sers.round_id,
    j.customer_id,
    j.property_id,
    r.route_name,
    se.event_name,
    ser.round_name,
    coalesce(sers.service_date, se.event_date),
    sers.completed_at,
    sers.completion_state,
    'Per-push',
    1,
    case
      when lower(coalesce(sers.completion_state, '')) = 'completed' then coalesce(job_costs.job_total, 0)
      else 0
    end,
    case
      when lower(coalesce(sers.completion_state, '')) = 'completed' then coalesce(job_costs.job_total, 0)
      else 0
    end,
    lower(coalesce(sers.completion_state, '')) <> 'completed',
    sers.notes
  from public.snow_event_round_stops sers
  join public.snow_event_rounds ser on ser.id = sers.round_id
  join public.snow_events se on se.id = ser.snow_event_id
  join public.routes r on r.id = se.route_id
  join public.jobs j on j.id = sers.job_id
  left join lateral (
    select coalesce(sum(ji.line_total), 0) as job_total
    from public.job_items ji
    where ji.job_id = j.id
  ) as job_costs on true
  where se.route_id = p_route_id
    and coalesce(sers.service_date, se.event_date)::timestamptz >= p_window_start
    and coalesce(sers.service_date, se.event_date)::timestamptz < p_window_end;

  update public.billing_reports
  set report_status = 'Ready for Review', updated_at = now()
  where id = v_report_id;

  update public.snow_event_billing_windows
  set generated_report_id = v_report_id,
      updated_at = now()
  where snow_event_id in (
      select distinct se.id
      from public.snow_events se
      where se.route_id = p_route_id
    )
    and window_start = p_window_start
    and window_end = p_window_end;

  return v_report_id;
end;
$$;

create or replace function public.create_invoices_from_billing_report(p_report_id uuid)
returns table(invoice_id uuid)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_group record;
  v_invoice_id uuid;
  v_customer public.customers%rowtype;
  v_property public.properties%rowtype;
  v_customer_name text;
  v_customer_email text;
  v_billing_address text;
  v_property_name text;
  v_service_address text;
  v_subtotal numeric(14,2);
  v_line record;
  v_sort_order integer := 1;
begin
  for v_group in
    select distinct customer_id, property_id
    from public.billing_report_lines
    where report_id = p_report_id
      and review_status = 'Approved'
      and invoice_id is null
  loop
    if v_group.customer_id is null then
      continue;
    end if;

    select * into v_customer
    from public.customers
    where id = v_group.customer_id;

    if v_group.property_id is not null then
      select * into v_property
      from public.properties
      where id = v_group.property_id;
    else
      v_property := null;
    end if;

    v_customer_name := coalesce(
      nullif(v_customer.company_name, ''),
      nullif(trim(concat_ws(' ', v_customer.first_name, v_customer.last_name)), ''),
      'Customer'
    );
    v_customer_email := v_customer.email;
    v_billing_address := concat_ws(', ', nullif(v_customer.address, ''), nullif(v_customer.city, ''), nullif(v_customer.state, ''), nullif(v_customer.zip_code, ''));
    v_property_name := v_property.property_name;
    v_service_address := concat_ws(', ', nullif(v_property.service_address, ''), nullif(v_property.city, ''), nullif(v_property.state, ''), nullif(v_property.zip_code, ''));

    select coalesce(sum(greatest(coalesce(billable_amount, 0) + coalesce(manual_adjustment_amount, 0), 0)), 0)
    into v_subtotal
    from public.billing_report_lines
    where report_id = p_report_id
      and review_status = 'Approved'
      and invoice_id is null
      and customer_id is not distinct from v_group.customer_id
      and property_id is not distinct from v_group.property_id;

    if v_subtotal <= 0 then
      continue;
    end if;

    insert into public.invoices (
      invoice_number,
      customer_id,
      property_id,
      customer_name,
      customer_email,
      billing_address,
      property_name,
      service_address,
      subtotal,
      tax_percent,
      tax_amount,
      total,
      balance_due,
      notes
    ) values (
      public.next_invoice_number(),
      v_group.customer_id,
      v_group.property_id,
      v_customer_name,
      v_customer_email,
      v_billing_address,
      v_property_name,
      v_service_address,
      v_subtotal,
      0,
      0,
      v_subtotal,
      v_subtotal,
      'Generated from billing report ' || p_report_id::text
    )
    returning id into v_invoice_id;

    v_sort_order := 1;
    for v_line in
      select *
      from public.billing_report_lines
      where report_id = p_report_id
        and review_status = 'Approved'
        and invoice_id is null
        and customer_id is not distinct from v_group.customer_id
        and property_id is not distinct from v_group.property_id
      order by service_date nulls last, created_at
    loop
      insert into public.invoice_items (
        invoice_id,
        category,
        description,
        quantity,
        unit,
        labor_hours,
        labor_rate,
        material_cost,
        equipment_cost,
        unit_price,
        line_total,
        sort_order
      ) values (
        v_invoice_id,
        'Service',
        coalesce(v_line.route_name, v_line.event_name, v_line.round_name, 'Billing service'),
        coalesce(v_line.quantity, 1),
        'each',
        0,
        0,
        0,
        0,
        coalesce(v_line.billable_amount, 0) + coalesce(v_line.manual_adjustment_amount, 0),
        coalesce(v_line.billable_amount, 0) + coalesce(v_line.manual_adjustment_amount, 0),
        v_sort_order
      );

      update public.billing_report_lines
      set invoice_id = v_invoice_id,
          invoiced_at = now(),
          updated_at = now()
      where id = v_line.id;

      v_sort_order := v_sort_order + 1;
    end loop;

    return query select v_invoice_id;
  end loop;

  update public.billing_reports
  set report_status = 'Invoiced',
      invoiced_at = now(),
      updated_at = now()
  where id = p_report_id
    and not exists (
      select 1
      from public.billing_report_lines
      where report_id = p_report_id
        and review_status = 'Approved'
        and invoice_id is null
    );
end;
$$;

create or replace function public.set_generic_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_route_weeks_updated_at on public.route_weeks;
create trigger set_route_weeks_updated_at before update on public.route_weeks for each row execute function public.set_generic_updated_at();

drop trigger if exists set_route_occurrences_updated_at on public.route_occurrences;
create trigger set_route_occurrences_updated_at before update on public.route_occurrences for each row execute function public.set_route_updated_at();

drop trigger if exists set_route_occurrence_stops_updated_at on public.route_occurrence_stops;
create trigger set_route_occurrence_stops_updated_at before update on public.route_occurrence_stops for each row execute function public.set_generic_updated_at();

drop trigger if exists set_snow_event_billing_windows_updated_at on public.snow_event_billing_windows;
create trigger set_snow_event_billing_windows_updated_at before update on public.snow_event_billing_windows for each row execute function public.set_generic_updated_at();

drop trigger if exists set_snow_event_round_stops_updated_at on public.snow_event_round_stops;
create trigger set_snow_event_round_stops_updated_at before update on public.snow_event_round_stops for each row execute function public.set_generic_updated_at();

drop trigger if exists set_billing_reports_updated_at on public.billing_reports;
create trigger set_billing_reports_updated_at before update on public.billing_reports for each row execute function public.set_generic_updated_at();

drop trigger if exists set_billing_report_lines_updated_at on public.billing_report_lines;
create trigger set_billing_report_lines_updated_at before update on public.billing_report_lines for each row execute function public.set_generic_updated_at();

drop trigger if exists set_billing_report_adjustments_updated_at on public.billing_report_adjustments;
create trigger set_billing_report_adjustments_updated_at before update on public.billing_report_adjustments for each row execute function public.set_generic_updated_at();

drop trigger if exists set_workflow_settings_updated_at on public.workflow_settings;
create trigger set_workflow_settings_updated_at before update on public.workflow_settings for each row execute function public.set_generic_updated_at();

alter table public.route_weeks enable row level security;
alter table public.route_occurrence_stops enable row level security;
alter table public.snow_event_billing_windows enable row level security;
alter table public.snow_event_round_stops enable row level security;
alter table public.billing_reports enable row level security;
alter table public.billing_report_lines enable row level security;
alter table public.billing_report_adjustments enable row level security;
alter table public.workflow_settings enable row level security;

drop policy if exists "Development access" on public.route_weeks;
drop policy if exists "Development access" on public.route_occurrence_stops;
drop policy if exists "Development access" on public.snow_event_billing_windows;
drop policy if exists "Development access" on public.snow_event_round_stops;
drop policy if exists "Development access" on public.billing_reports;
drop policy if exists "Development access" on public.billing_report_lines;
drop policy if exists "Development access" on public.billing_report_adjustments;
drop policy if exists "Development access" on public.workflow_settings;

create policy "Development access" on public.route_weeks for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.route_occurrence_stops for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_billing_windows for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.snow_event_round_stops for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.billing_reports for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.billing_report_lines for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.billing_report_adjustments for all to anon, authenticated using (true) with check (true);
create policy "Development access" on public.workflow_settings for all to anon, authenticated using (true) with check (true);

insert into public.route_weeks (
  route_id,
  week_start_date,
  week_end_date,
  status,
  carry_unfinished_work_into_next_week
)
select
  r.id,
  current_date,
  current_date + 6,
  'Ready',
  coalesce(r.carry_unfinished_work_into_next_week, false)
from public.routes r
where not exists (
  select 1
  from public.route_weeks rw
  where rw.route_id = r.id and rw.week_start_date = current_date
);

insert into public.route_occurrence_stops (
  occurrence_id,
  job_id,
  stop_order,
  service_date,
  status,
  completion_state,
  completed_at,
  completed_by_employee_id,
  notes,
  created_at,
  updated_at
)
select
  ro.id,
  roj.job_id,
  roj.stop_order,
  ro.occurrence_date,
  coalesce(ros.status, 'Ready'),
  coalesce(ros.completion_state, case when roc.completed then 'Completed' else 'Not Started' end),
  roc.completed_at,
  roc.completed_by_employee_id,
  coalesce(ros.notes, roc.notes),
  now(),
  now()
from public.route_occurrences ro
join public.route_occurrence_jobs roj on roj.occurrence_id = ro.id
left join public.route_occurrence_stops ros on ros.occurrence_id = ro.id and ros.job_id = roj.job_id
left join public.route_occurrence_job_completions roc on roc.occurrence_id = ro.id and roc.job_id = roj.job_id
where ros.id is null;

insert into public.snow_event_round_stops (
  round_id,
  job_id,
  stop_order,
  service_date,
  status,
  completion_state,
  notes,
  created_at,
  updated_at
)
select
  ser.id,
  serj.job_id,
  serj.stop_order,
  se.event_date,
  'Ready',
  'Not Started',
  null,
  now(),
  now()
from public.snow_event_rounds ser
join public.snow_events se on se.id = ser.snow_event_id
join public.snow_event_round_jobs serj on serj.round_id = ser.id
left join public.snow_event_round_stops sers on sers.round_id = ser.id and sers.job_id = serj.job_id
where sers.id is null;

create unique index if not exists route_weeks_route_start_unique_idx on public.route_weeks(route_id, week_start_date);
create unique index if not exists billing_reports_report_name_unique_idx on public.billing_reports(report_name, report_type, report_month) where report_month is not null;

revoke all on function public.generate_route_week(uuid, date) from public;
grant execute on function public.generate_route_week(uuid, date) to anon, authenticated;
revoke all on function public.finalize_route_week(uuid) from public;
grant execute on function public.finalize_route_week(uuid) to anon, authenticated;
revoke all on function public.generate_monthly_maintenance_billing_report(date) from public;
grant execute on function public.generate_monthly_maintenance_billing_report(date) to anon, authenticated;
revoke all on function public.generate_snow_billing_report(uuid, timestamptz, timestamptz) from public;
grant execute on function public.generate_snow_billing_report(uuid, timestamptz, timestamptz) to anon, authenticated;
revoke all on function public.create_invoices_from_billing_report(uuid) from public;
grant execute on function public.create_invoices_from_billing_report(uuid) to anon, authenticated;

commit;
