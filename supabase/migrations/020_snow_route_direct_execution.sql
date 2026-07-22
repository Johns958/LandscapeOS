-- Route-driven Snow execution and automatic billing.
begin;

create extension if not exists pgcrypto;

alter table public.snow_site_visits
  alter column snow_event_id drop not null;

create index if not exists snow_site_visits_route_completed_idx on public.snow_site_visits(route_id, completed_at);
create unique index if not exists snow_site_visits_route_job_completed_unique on public.snow_site_visits(route_id, job_id, completed_at);

create or replace function public.record_snow_site_visit(
  p_route_id uuid,
  p_job_id uuid,
  p_employee_id uuid default null,
  p_site_clock_in_at timestamptz default null,
  p_site_clock_out_at timestamptz default null,
  p_completed_at timestamptz default now(),
  p_notes text default null,
  p_photo_urls text[] default '{}'
)
returns table (
  visit_id uuid,
  visit_number integer,
  route_id uuid,
  job_id uuid,
  employee_id uuid,
  completed_at timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_route public.routes%rowtype;
  v_job public.jobs%rowtype;
  v_visit public.snow_site_visits%rowtype;
  v_visit_number integer;
  v_timezone text := 'UTC';
  v_cycle_start time := '00:00:00';
  v_completion_local timestamp;
  v_window_start_local timestamp;
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_report_id uuid;
  v_customer_id uuid;
  v_property_id uuid;
  v_job_total numeric(14,2) := 0;
  v_route_name text;
begin
  if p_route_id is null then
    raise exception using errcode = '22023', message = 'Route id is required.';
  end if;
  if p_job_id is null then
    raise exception using errcode = '22023', message = 'Job id is required.';
  end if;

  select * into v_route
  from public.routes
  where id = p_route_id
    and coalesce(route_type, 'Standard') = 'Snow'
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Snow route not found.';
  end if;

  select * into v_job
  from public.jobs
  where id = p_job_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Snow site not found.';
  end if;

  select
    coalesce(company_timezone, 'UTC'),
    coalesce(snow_billing_cycle_start_time, '00:00:00'::time)
  into v_timezone, v_cycle_start
  from public.workflow_settings
  order by created_at desc
  limit 1;

  perform pg_advisory_xact_lock(hashtextextended(p_route_id::text || ':' || p_job_id::text, 0));

  select coalesce(max(ssv.visit_number), 0) + 1
  into v_visit_number
  from public.snow_site_visits ssv
  where ssv.route_id = p_route_id
    and ssv.job_id = p_job_id;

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
    null,
    p_route_id,
    null,
    null,
    p_job_id,
    p_employee_id,
    v_visit_number,
    p_site_clock_in_at,
    p_site_clock_out_at,
    coalesce(p_completed_at, now()),
    nullif(trim(coalesce(p_notes, '')), ''),
    coalesce(p_photo_urls, '{}')
  )
  on conflict (route_id, job_id, completed_at)
  do update set
    employee_id = excluded.employee_id,
    site_clock_in_at = excluded.site_clock_in_at,
    site_clock_out_at = excluded.site_clock_out_at,
    notes = excluded.notes,
    photo_urls = excluded.photo_urls,
    updated_at = now()
  returning * into v_visit;

  v_completion_local := p_completed_at at time zone v_timezone;
  v_window_start_local := date_trunc('day', v_completion_local) + v_cycle_start;
  if v_completion_local < v_window_start_local then
    v_window_start_local := v_window_start_local - interval '1 day';
  end if;
  v_window_start := v_window_start_local at time zone v_timezone;
  v_window_end := (v_window_start_local + interval '24 hours') at time zone v_timezone;

  select id into v_report_id
  from public.billing_reports
  where report_type = 'Snow'
    and route_id = p_route_id
    and billing_window_start = v_window_start
    and billing_window_end = v_window_end
  order by created_at desc
  limit 1;

  if v_report_id is null then
    v_route_name := coalesce(v_route.route_name, 'Snow Route');
    insert into public.billing_reports (
      report_type,
      report_status,
      report_name,
      route_id,
      billing_window_start,
      billing_window_end,
      company_timezone,
      notes
    )
    values (
      'Snow',
      'Draft',
      v_route_name || ' Snow Billing',
      p_route_id,
      v_window_start,
      v_window_end,
      v_timezone,
      'Automatic 24-hour snow billing window'
    )
    returning id into v_report_id;
  end if;

  select j.customer_id, j.property_id
    into v_customer_id, v_property_id
  from public.jobs j
  where j.id = p_job_id;

  select coalesce(sum(ji.line_total), 0)::numeric(14,2)
    into v_job_total
  from public.job_items ji
  where ji.job_id = p_job_id;

  insert into public.billing_report_lines (
    report_id,
    source_kind,
    source_id,
    route_id,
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
  values (
    v_report_id,
    'snow_site_visit',
    v_visit.id,
    p_route_id,
    v_customer_id,
    v_property_id,
    v_route.route_name,
    null,
    null,
    coalesce((v_visit.completed_at at time zone v_timezone)::date, current_date),
    v_visit.completed_at,
    'Completed',
    'Per-push',
    1,
    v_job_total,
    v_job_total,
    false,
    v_visit.notes
  )
  on conflict (source_kind, source_id) do nothing;

  update public.billing_reports
  set report_status = 'Ready for Review', updated_at = now()
  where id = v_report_id;

  return query
  select v_visit.id, v_visit.visit_number, v_visit.route_id, v_visit.job_id, v_visit.employee_id, v_visit.completed_at;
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
  v_route public.routes%rowtype;
begin
  select * into v_route
  from public.routes
  where id = p_route_id;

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
    coalesce(v_route.route_name, 'Snow Route') || ' Snow Billing',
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
    j.customer_id,
    j.property_id,
    r.route_name,
    null,
    null,
    coalesce(ssv.completed_at::date, current_date),
    ssv.completed_at,
    'Completed',
    'Per-push',
    1,
    coalesce(job_costs.job_total, 0),
    coalesce(job_costs.job_total, 0),
    false,
    ssv.notes
  from public.snow_site_visits ssv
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

  return v_report_id;
end;
$$;

commit;
