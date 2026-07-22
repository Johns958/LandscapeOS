-- Immutable snow site visit history with auto-reset behavior for active events.
begin;

create extension if not exists pgcrypto;

create table if not exists public.snow_site_visits (
  id uuid primary key default gen_random_uuid(),
  snow_event_id uuid not null references public.snow_events(id) on delete cascade,
  route_id uuid not null references public.routes(id) on delete cascade,
  round_id uuid references public.snow_event_rounds(id) on delete set null,
  round_stop_id uuid references public.snow_event_round_stops(id) on delete set null,
  job_id uuid not null references public.jobs(id) on delete cascade,
  employee_id uuid references public.employees(id) on delete set null,
  visit_number integer not null check (visit_number > 0),
  site_clock_in_at timestamptz,
  site_clock_out_at timestamptz,
  completed_at timestamptz not null default now(),
  notes text,
  photo_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint snow_site_visits_unique_visit unique (snow_event_id, job_id, visit_number)
);

create index if not exists snow_site_visits_event_idx on public.snow_site_visits(snow_event_id);
create index if not exists snow_site_visits_job_idx on public.snow_site_visits(job_id);
create index if not exists snow_site_visits_round_stop_idx on public.snow_site_visits(round_stop_id);
create index if not exists snow_site_visits_completed_idx on public.snow_site_visits(completed_at);

alter table public.snow_site_visits enable row level security;

drop policy if exists "Development access" on public.snow_site_visits;
create policy "Development access" on public.snow_site_visits for all to anon, authenticated using (true) with check (true);

create or replace function public.complete_snow_site_visit(
  p_round_stop_id uuid,
  p_employee_id uuid,
  p_site_clock_in_at timestamptz default null,
  p_site_clock_out_at timestamptz default null,
  p_completed_at timestamptz default now(),
  p_notes text default null,
  p_photo_urls text[] default '{}'
)
returns table (
  visit_id uuid,
  visit_number integer,
  snow_event_id uuid,
  route_id uuid,
  round_id uuid,
  round_stop_id uuid,
  job_id uuid,
  employee_id uuid,
  completed_at timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_stop public.snow_event_round_stops%rowtype;
  v_round public.snow_event_rounds%rowtype;
  v_event public.snow_events%rowtype;
  v_route_id uuid;
  v_visit_number integer;
  v_visit public.snow_site_visits%rowtype;
begin
  select * into v_stop
  from public.snow_event_round_stops
  where id = p_round_stop_id
  for update;

  if v_stop.id is null then
    raise exception 'Snow site stop % was not found.', p_round_stop_id;
  end if;

  select * into v_round
  from public.snow_event_rounds
  where id = v_stop.round_id;

  if v_round.id is null then
    raise exception 'Snow round for stop % was not found.', p_round_stop_id;
  end if;

  select * into v_event
  from public.snow_events
  where id = v_round.snow_event_id
  for update;

  if v_event.id is null then
    raise exception 'Snow event for stop % was not found.', p_round_stop_id;
  end if;

  if coalesce(v_event.status, '') <> 'Active' then
    raise exception 'Snow event % is not Active. New site visits are blocked.', v_event.id;
  end if;

  v_route_id := v_event.route_id;

  perform pg_advisory_xact_lock(hashtextextended(v_event.id::text || ':' || v_stop.job_id::text, 0));

  select coalesce(max(ssv.visit_number), 0) + 1
  into v_visit_number
  from public.snow_site_visits ssv
  where ssv.snow_event_id = v_event.id
    and ssv.job_id = v_stop.job_id;

  insert into public.snow_site_visits (
    snow_event_id,
    route_id,
    round_id,
    round_stop_id,
    job_id,
    employee_id,
    visit_number,
    site_clock_in_at,
    site_clock_out_at,
    completed_at,
    notes,
    photo_urls
  )
  values (
    v_event.id,
    v_route_id,
    v_round.id,
    v_stop.id,
    v_stop.job_id,
    p_employee_id,
    v_visit_number,
    p_site_clock_in_at,
    p_site_clock_out_at,
    coalesce(p_completed_at, now()),
    nullif(trim(coalesce(p_notes, '')), ''),
    coalesce(p_photo_urls, '{}')
  )
  returning * into v_visit;

  update public.snow_event_round_stops
  set
    status = 'Ready',
    completion_state = 'Not Started',
    site_clock_in_at = null,
    site_clock_out_at = null,
    completed_at = null,
    completed_by_employee_id = null,
    notes = null,
    updated_at = now()
  where id = v_stop.id;

  return query
  select
    v_visit.id,
    v_visit.visit_number,
    v_visit.snow_event_id,
    v_visit.route_id,
    v_visit.round_id,
    v_visit.round_stop_id,
    v_visit.job_id,
    v_visit.employee_id,
    v_visit.completed_at;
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
    'snow_site_visit',
    ssv.id,
    ssv.route_id,
    ssv.round_id,
    j.customer_id,
    j.property_id,
    r.route_name,
    se.event_name,
    ser.round_name,
    coalesce(ssv.completed_at::date, se.event_date),
    ssv.completed_at,
    'Completed',
    'Per-push',
    1,
    coalesce(job_costs.job_total, 0),
    coalesce(job_costs.job_total, 0),
    false,
    ssv.notes
  from public.snow_site_visits ssv
  join public.snow_events se on se.id = ssv.snow_event_id
  left join public.snow_event_rounds ser on ser.id = ssv.round_id
  join public.routes r on r.id = ssv.route_id
  join public.jobs j on j.id = ssv.job_id
  left join lateral (
    select coalesce(sum(ji.line_total), 0) as job_total
    from public.job_items ji
    where ji.job_id = j.id
  ) as job_costs on true
  where ssv.route_id = p_route_id
    and ssv.completed_at >= p_window_start
    and ssv.completed_at < p_window_end
  on conflict (source_kind, source_id) do nothing;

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

commit;
