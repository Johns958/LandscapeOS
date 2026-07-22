-- Fix route occurrence stop ordering by normalizing existing rows before syncing configured sites.
begin;

create extension if not exists pgcrypto;

DO $$
BEGIN
  IF to_regclass('public.routes') IS NULL
     OR to_regclass('public.route_days') IS NULL
     OR to_regclass('public.route_day_employees') IS NULL
     OR to_regclass('public.route_day_jobs') IS NULL
     OR to_regclass('public.route_occurrences') IS NULL
     OR to_regclass('public.route_occurrence_employees') IS NULL
     OR to_regclass('public.route_occurrence_stops') IS NULL
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42P01',
      MESSAGE = 'Migration 018 requires route setup and occurrence tables from migrations 012-014.';
  END IF;
END $$;

create or replace function public.sync_route_occurrence_for_date(
  p_route_id uuid,
  p_service_date date
)
returns table (
  occurrence_id uuid,
  employees_synced integer,
  sites_synced integer,
  sites_removed integer,
  had_route_day boolean
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_route public.routes%rowtype;
  v_route_day public.route_days%rowtype;
  v_occurrence_id uuid;
  v_week_start_date date;
  v_week_end_date date;
  v_route_week_id uuid;
  v_employee_count integer := 0;
  v_site_count integer := 0;
  v_sites_removed integer := 0;
  v_weekday text;
  v_desired_site_count integer := 0;
begin
  if p_route_id is null then
    raise exception using errcode = '22023', message = 'Route id is required.';
  end if;
  if p_service_date is null then
    raise exception using errcode = '22023', message = 'Service date is required.';
  end if;

  select * into v_route
  from public.routes
  where id = p_route_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Route not found.';
  end if;

  v_weekday := trim(to_char(p_service_date, 'Day'));

  select * into v_route_day
  from public.route_days rd
  where rd.route_id = p_route_id
    and rd.day_of_week = v_weekday
  limit 1;

  had_route_day := v_route_day.id is not null;

  if not had_route_day then
    return query
    select null::uuid, 0, 0, 0, false;
    return;
  end if;

  v_week_start_date := p_service_date - extract(dow from p_service_date)::integer;
  v_week_end_date := v_week_start_date + 6;

  insert into public.route_weeks (
    route_id,
    week_start_date,
    week_end_date,
    status,
    carry_unfinished_work_into_next_week
  )
  values (
    p_route_id,
    v_week_start_date,
    v_week_end_date,
    'Ready',
    coalesce(v_route.carry_unfinished_work_into_next_week, false)
  )
  on conflict (route_id, week_start_date)
  do update
  set
    week_end_date = excluded.week_end_date,
    carry_unfinished_work_into_next_week = excluded.carry_unfinished_work_into_next_week,
    updated_at = now()
  returning id into v_route_week_id;

  select ro.id into v_occurrence_id
  from public.route_occurrences ro
  where ro.route_id = p_route_id
    and ro.occurrence_date = p_service_date
  order by ro.created_at desc
  limit 1
  for update;

  if v_occurrence_id is null then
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
    )
    values (
      p_route_id,
      null,
      v_route_week_id,
      p_service_date,
      v_weekday,
      coalesce(v_route.route_type, 'Standard'),
      coalesce(v_route.route_type, 'Standard'),
      coalesce(v_route_day.status, 'Planned'),
      v_route_day.start_time,
      v_route_day.notes
    )
    returning id into v_occurrence_id;
  else
    update public.route_occurrences ro
    set
      route_week_id = v_route_week_id,
      occurrence_label = coalesce(ro.occurrence_label, v_weekday),
      occurrence_type = coalesce(ro.occurrence_type, coalesce(v_route.route_type, 'Standard')),
      route_type = coalesce(ro.route_type, coalesce(v_route.route_type, 'Standard')),
      status = coalesce(ro.status, coalesce(v_route_day.status, 'Planned')),
      start_time = coalesce(ro.start_time, v_route_day.start_time),
      notes = coalesce(ro.notes, v_route_day.notes),
      updated_at = now()
    where ro.id = v_occurrence_id;
  end if;

  perform ros.id
  from public.route_occurrence_stops ros
  where ros.occurrence_id = v_occurrence_id
  for update;

  with desired_jobs as (
    select
      rdj.job_id,
      row_number() over (order by coalesce(rdj.stop_order, 0), rdj.job_id) as desired_order
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  ),
  obsolete_rows as (
    select ros.id
    from public.route_occurrence_stops ros
    left join desired_jobs dj on dj.job_id = ros.job_id
    where ros.occurrence_id = v_occurrence_id
      and dj.job_id is null
      and coalesce(ros.completion_state, 'Not Started') = 'Not Started'
      and coalesce(ros.is_carried_over, false) = false
      and ros.carried_over_from_stop_id is null
      and ros.carried_over_from_occurrence_id is null
      and ros.completed_at is null
      and ros.site_clock_in_at is null
      and ros.site_clock_out_at is null
      and nullif(trim(coalesce(ros.notes, '')), '') is null
      and not exists (
        select 1
        from public.billing_report_lines brl
        where brl.source_kind = 'route_occurrence_stop'
          and brl.source_id = ros.id
      )
      and not exists (
        select 1
        from public.route_occurrence_job_completions roc
        where roc.occurrence_id = ros.occurrence_id
          and roc.job_id = ros.job_id
          and coalesce(roc.completed, false) = true
      )
  )
  delete from public.route_occurrence_stops ros
  using obsolete_rows ob
  where ros.id = ob.id;

  get diagnostics v_sites_removed = row_count;

  with existing_rows as (
    select
      ros.id,
      row_number() over (order by coalesce(ros.stop_order, 0), ros.created_at, ros.id) as temp_order
    from public.route_occurrence_stops ros
    where ros.occurrence_id = v_occurrence_id
  )
  update public.route_occurrence_stops ros
  set stop_order = -existing_rows.temp_order,
      updated_at = now()
  from existing_rows
  where ros.id = existing_rows.id;

  with desired_jobs as (
    select
      rdj.job_id,
      row_number() over (order by coalesce(rdj.stop_order, 0), rdj.job_id) as desired_order
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  )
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
  )
  select
    v_occurrence_id,
    dj.job_id,
    dj.desired_order,
    p_service_date,
    'Ready',
    'Not Started',
    null,
    false,
    null,
    null
  from desired_jobs dj
  on conflict on constraint route_occurrence_stops_unique
  do update set
    stop_order = excluded.stop_order,
    service_date = excluded.service_date,
    status = case
      when public.route_occurrence_stops.completion_state = 'Completed' then public.route_occurrence_stops.status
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
  update public.route_occurrence_stops ros
  set stop_order = desired_jobs.desired_order,
      service_date = p_service_date,
      updated_at = now()
  from desired_jobs
  where ros.occurrence_id = v_occurrence_id
    and ros.job_id = desired_jobs.job_id;

  v_desired_site_count := (
    select count(*)::integer
    from public.route_day_jobs rdj
    where rdj.route_day_id = v_route_day.id
  );

  with remaining_rows as (
    select
      ros.id,
      row_number() over (order by coalesce(ros.stop_order, 0), ros.created_at, ros.id) + v_desired_site_count as final_order
    from public.route_occurrence_stops ros
    left join public.route_day_jobs rdj
      on rdj.route_day_id = v_route_day.id
     and rdj.job_id = ros.job_id
    where ros.occurrence_id = v_occurrence_id
      and rdj.job_id is null
  )
  update public.route_occurrence_stops ros
  set stop_order = remaining_rows.final_order,
      updated_at = now()
  from remaining_rows
  where ros.id = remaining_rows.id;

  insert into public.route_occurrence_employees (occurrence_id, employee_id, role)
  select
    v_occurrence_id,
    rde.employee_id,
    case when lower(coalesce(rde.role, '')) = 'foreman' then 'Foreman' else 'Crew Member' end
  from public.route_day_employees rde
  where rde.route_day_id = v_route_day.id
  on conflict on constraint route_occurrence_employees_unique
  do update set role = excluded.role;

  delete from public.route_occurrence_employees roe
  where roe.occurrence_id = v_occurrence_id
    and not exists (
      select 1
      from public.route_day_employees rde
      where rde.route_day_id = v_route_day.id
        and rde.employee_id = roe.employee_id
    );

  select count(*)::integer into v_employee_count
  from public.route_occurrence_employees roe
  where roe.occurrence_id = v_occurrence_id;

  select count(*)::integer into v_site_count
  from public.route_occurrence_stops ros
  where ros.occurrence_id = v_occurrence_id;

  return query
  select v_occurrence_id, v_employee_count, v_site_count, v_sites_removed, true;
end;
$$;

create or replace function public.sync_route_occurrences_for_week(
  p_route_id uuid,
  p_week_start_date date
)
returns table (
  service_date date,
  occurrence_id uuid,
  employees_synced integer,
  sites_synced integer,
  sites_removed integer,
  had_route_day boolean
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_date date;
begin
  if p_week_start_date is null then
    raise exception using errcode = '22023', message = 'Week start date is required.';
  end if;

  for v_date in
    select gs::date
    from generate_series(p_week_start_date, p_week_start_date + 6, interval '1 day') gs
    order by gs::date
  loop
    return query
    select
      v_date,
      s.occurrence_id,
      s.employees_synced,
      s.sites_synced,
      s.sites_removed,
      s.had_route_day
    from public.sync_route_occurrence_for_date(p_route_id, v_date) s;
  end loop;
end;
$$;

commit;
