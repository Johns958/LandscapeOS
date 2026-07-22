-- Canonical snow event operations for active event start/close and live site sync.
begin;

create extension if not exists pgcrypto;

DO $$
BEGIN
  IF to_regclass('public.routes') IS NULL
     OR to_regclass('public.route_days') IS NULL
     OR to_regclass('public.route_day_employees') IS NULL
     OR to_regclass('public.route_day_jobs') IS NULL
     OR to_regclass('public.snow_events') IS NULL
     OR to_regclass('public.snow_event_rounds') IS NULL
     OR to_regclass('public.snow_event_round_employees') IS NULL
     OR to_regclass('public.snow_event_round_stops') IS NULL
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'Migration 019 requires route setup and snow event tables from migrations 013-015.';
  END IF;
END $$;

create index if not exists snow_events_status_idx on public.snow_events(status, event_date);
create index if not exists snow_event_rounds_status_idx on public.snow_event_rounds(status, snow_event_id);
create index if not exists snow_event_round_stops_round_order_idx on public.snow_event_round_stops(round_id, stop_order);

create or replace function public.start_snow_event(
  p_route_id uuid,
  p_event_date date default current_date,
  p_event_name text default null
)
returns table (
  snow_event_id uuid,
  route_id uuid,
  round_id uuid,
  employees_synced integer,
  sites_synced integer
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_route public.routes%rowtype;
  v_route_day public.route_days%rowtype;
  v_route_template_id uuid;
  v_event_id uuid;
  v_round_id uuid;
  v_weekday text;
  v_employee_count integer := 0;
  v_site_count integer := 0;
  v_sites_removed integer := 0;
  v_desired_site_count integer := 0;
  v_event_label text;
begin
  if p_route_id is null then
    raise exception using errcode = '22023', message = 'Route id is required.';
  end if;
  if p_event_date is null then
    raise exception using errcode = '22023', message = 'Event date is required.';
  end if;

  select * into v_route
  from public.routes
  where id = p_route_id
    and coalesce(route_type, 'Standard') = 'Snow'
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Snow route not found.';
  end if;

  select id into v_route_template_id
  from public.route_templates
  where route_id = p_route_id;

  v_weekday := trim(to_char(p_event_date, 'Day'));

  select * into v_route_day
  from public.route_days rd
  where rd.route_id = p_route_id
    and rd.day_of_week = v_weekday
  limit 1;

  v_event_label := nullif(trim(coalesce(p_event_name, '')), '');
  if v_event_label is null then
    v_event_label := coalesce(v_route.route_name, 'Snow Route') || ' - ' || to_char(p_event_date, 'YYYY-MM-DD');
  end if;

  select se.id into v_event_id
  from public.snow_events se
  where se.route_id = p_route_id
    and se.event_date = p_event_date
  order by se.created_at desc
  limit 1
  for update;

  if v_event_id is null then
    insert into public.snow_events (
      route_id,
      template_id,
      event_date,
      event_name,
      status,
      notes
    )
    values (
      p_route_id,
      v_route_template_id,
      p_event_date,
      v_event_label,
      'Active',
      'Started via Snow Operations'
    )
    returning id into v_event_id;
  else
    update public.snow_events se
    set
      template_id = coalesce(se.template_id, v_route_template_id),
      event_name = coalesce(nullif(trim(coalesce(p_event_name, '')), ''), se.event_name, v_event_label),
      status = 'Active',
      notes = coalesce(se.notes, 'Started via Snow Operations'),
      updated_at = now()
    where se.id = v_event_id;
  end if;

  insert into public.snow_event_rounds (
    snow_event_id,
    round_number,
    round_name,
    planned_start_time,
    status,
    notes
  )
  values (
    v_event_id,
    1,
    coalesce(v_event_label, 'Snow Round 1'),
    v_route_day.start_time,
    'Active',
    v_route_day.notes
  )
  on conflict (snow_event_id, round_number)
  do update set
    round_name = excluded.round_name,
    planned_start_time = excluded.planned_start_time,
    status = 'Active',
    notes = coalesce(public.snow_event_rounds.notes, excluded.notes),
    updated_at = now()
  returning id into v_round_id;

  insert into public.snow_event_round_employees (round_id, employee_id, role)
  select
    v_round_id,
    rde.employee_id,
    case when lower(coalesce(rde.role, '')) = 'foreman' then 'Foreman' else 'Crew Member' end
  from public.route_day_employees rde
  where rde.route_day_id = v_route_day.id
  on conflict on constraint snow_event_round_employees_unique
  do update set role = excluded.role;

  delete from public.snow_event_round_employees sre
  where sre.round_id = v_round_id
    and not exists (
      select 1
      from public.route_day_employees rde
      where rde.route_day_id = v_route_day.id
        and rde.employee_id = sre.employee_id
    );

  select count(*)::integer into v_employee_count
  from public.snow_event_round_employees sre
  where sre.round_id = v_round_id;

  perform sers.id
  from public.snow_event_round_stops sers
  where sers.round_id = v_round_id
  for update;

  with desired_jobs as (
    select
      rdj.job_id,
      row_number() over (order by coalesce(rdj.stop_order, 0), rdj.job_id) as desired_order
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  ),
  obsolete_rows as (
    select sers.id
    from public.snow_event_round_stops sers
    left join desired_jobs dj on dj.job_id = sers.job_id
    where sers.round_id = v_round_id
      and dj.job_id is null
      and coalesce(sers.completion_state, 'Not Started') = 'Not Started'
      and coalesce(sers.is_copied_from_previous_round, false) = false
      and sers.copied_from_round_stop_id is null
      and sers.completed_at is null
      and sers.site_clock_in_at is null
      and sers.site_clock_out_at is null
      and nullif(trim(coalesce(sers.notes, '')), '') is null
  )
  delete from public.snow_event_round_stops sers
  using obsolete_rows ob
  where sers.id = ob.id;

  get diagnostics v_sites_removed = row_count;

  with existing_rows as (
    select
      sers.id,
      row_number() over (order by coalesce(sers.stop_order, 0), sers.created_at, sers.id) as temp_order
    from public.snow_event_round_stops sers
    where sers.round_id = v_round_id
  )
  update public.snow_event_round_stops sers
  set stop_order = -existing_rows.temp_order,
      updated_at = now()
  from existing_rows
  where sers.id = existing_rows.id;

  with desired_jobs as (
    select
      rdj.job_id,
      row_number() over (order by coalesce(rdj.stop_order, 0), rdj.job_id) as desired_order
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  )
  insert into public.snow_event_round_stops (
    round_id,
    job_id,
    stop_order,
    service_date,
    status,
    completion_state,
    notes,
    is_copied_from_previous_round,
    copied_from_round_stop_id
  )
  select
    v_round_id,
    dj.job_id,
    dj.desired_order,
    p_event_date,
    'Ready',
    'Not Started',
    null,
    false,
    null
  from desired_jobs dj
  on conflict on constraint snow_event_round_stops_unique
  do update set
    stop_order = excluded.stop_order,
    service_date = excluded.service_date,
    status = case
      when public.snow_event_round_stops.completion_state = 'Completed' then public.snow_event_round_stops.status
      else excluded.status
    end,
    updated_at = now();

  with desired_jobs as (
    select
      rdj.job_id,
      row_number() over (order by coalesce(rdj.stop_order, 0), rdj.job_id) as desired_order
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  )
  update public.snow_event_round_stops sers
  set stop_order = desired_jobs.desired_order,
      service_date = p_event_date,
      updated_at = now()
  from desired_jobs
  where sers.round_id = v_round_id
    and sers.job_id = desired_jobs.job_id;

  v_desired_site_count := (
    select count(*)::integer
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  );

  with remaining_rows as (
    select
      sers.id,
      row_number() over (order by coalesce(sers.stop_order, 0), sers.created_at, sers.id) + v_desired_site_count as final_order
    from public.snow_event_round_stops sers
    left join public.route_day_jobs rdj
      on rdj.route_day_id = v_route_day.id
     and rdj.job_id = sers.job_id
    where sers.round_id = v_round_id
      and rdj.job_id is null
  )
  update public.snow_event_round_stops sers
  set stop_order = remaining_rows.final_order,
      updated_at = now()
  from remaining_rows
  where sers.id = remaining_rows.id;

  select count(*)::integer into v_site_count
  from public.snow_event_round_stops sers
  where sers.round_id = v_round_id;

  return query
  select v_event_id, p_route_id, v_round_id, v_employee_count, v_site_count;
end;
$$;

create or replace function public.close_snow_event(
  p_snow_event_id uuid
)
returns table (
  snow_event_id uuid,
  route_id uuid,
  closed_round_count integer
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_route_id uuid;
  v_closed_round_count integer := 0;
begin
  if p_snow_event_id is null then
    raise exception using errcode = '22023', message = 'Snow event id is required.';
  end if;

  update public.snow_events se
  set status = 'Closed', updated_at = now()
  where se.id = p_snow_event_id
  returning se.route_id into v_route_id;

  if v_route_id is null then
    raise exception using errcode = 'P0002', message = 'Snow event not found.';
  end if;

  update public.snow_event_rounds ser
  set status = 'Closed', actual_completion_time = coalesce(actual_completion_time, now()::text), updated_at = now()
  where ser.snow_event_id = p_snow_event_id
    and coalesce(ser.status, 'Planned') <> 'Closed';

  get diagnostics v_closed_round_count = row_count;

  return query
  select p_snow_event_id, v_route_id, v_closed_round_count;
end;
$$;

commit;
