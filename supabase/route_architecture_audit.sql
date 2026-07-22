-- Read-only route setup/execution validation with per-site detail and health status.
with today_ctx as (
  select current_date as service_date,
         trim(to_char(current_date, 'Day')) as weekday_name
),
route_base as (
  select r.id as route_id,
         r.route_name,
         coalesce(r.route_type, 'Standard') as route_type
  from public.routes r
  where r.active = true
),
recurring_days as (
  select rt.route_id,
         array_remove(array_agg(distinct u.day), null) as recurring_days
  from public.route_templates rt
  left join lateral (
    select unnest(rt.selected_weekdays) as day
  ) u on true
  group by rt.route_id
),
setup_employee_counts as (
  select rd.route_id,
         count(distinct rde.employee_id)::int as route_day_employee_count
  from public.route_days rd
  left join public.route_day_employees rde on rde.route_day_id = rd.id
  group by rd.route_id
),
setup_site_counts as (
  select rd.route_id,
         count(distinct rdj.job_id)::int as route_day_site_count
  from public.route_days rd
  left join public.route_day_jobs rdj on rdj.route_day_id = rd.id
  group by rd.route_id
),
setup_sites as (
  select distinct on (rd.route_id, rdj.job_id)
    rd.route_id,
    rdj.job_id,
    j.job_name,
    j.job_number,
    j.property_id,
    p.property_name,
    p.service_address,
    p.city,
    p.state,
    p.zip_code,
    c.id as customer_id,
    c.company_name,
    c.first_name,
    c.last_name
  from public.route_days rd
  join public.route_day_jobs rdj on rdj.route_day_id = rd.id
  left join public.jobs j on j.id = rdj.job_id
  left join public.properties p on p.id = j.property_id
  left join public.customers c on c.id = j.customer_id
  order by rd.route_id, rdj.job_id, rd.day_of_week
),
setup_invalid_site_counts as (
  select ss.route_id,
         count(*)::int as invalid_setup_site_count
  from setup_sites ss
  where ss.property_id is null
     or ss.property_name is null
     or ss.service_address is null
     or ss.customer_id is null
  group by ss.route_id
),
today_occurrence as (
  select rb.route_id,
         ro.id as today_occurrence_id
  from route_base rb
  left join lateral (
    select ro.id
    from public.route_occurrences ro
    join today_ctx t on ro.occurrence_date = t.service_date
    where ro.route_id = rb.route_id
      and coalesce(ro.route_type, 'Standard') = rb.route_type
      and coalesce(ro.status, 'Planned') <> 'Cancelled'
    order by ro.created_at desc
    limit 1
  ) ro on true
),
occurrence_employee_counts as (
  select tocc.route_id,
         count(distinct roe.employee_id)::int as occurrence_employee_count
  from today_occurrence tocc
  left join public.route_occurrence_employees roe on roe.occurrence_id = tocc.today_occurrence_id
  group by tocc.route_id
),
occurrence_site_counts as (
  select tocc.route_id,
         count(distinct ros.job_id)::int as occurrence_site_count
  from today_occurrence tocc
  left join public.route_occurrence_stops ros on ros.occurrence_id = tocc.today_occurrence_id
  group by tocc.route_id
),
occurrence_sites as (
  select
    ro.route_id,
    ros.occurrence_id,
    ros.job_id,
    ros.stop_order,
    ros.service_date,
    ros.is_carried_over,
    ros.carried_over_from_stop_id,
    ros.carried_over_from_occurrence_id,
    source_ro.occurrence_date as carryover_source_date
  from public.route_occurrence_stops ros
  join public.route_occurrences ro on ro.id = ros.occurrence_id
  left join public.route_occurrences source_ro on source_ro.id = ros.carried_over_from_occurrence_id
  join today_ctx t on ro.occurrence_date = t.service_date
),
site_rows as (
  select
    coalesce(ss.route_id, os.route_id) as route_id,
    coalesce(ss.job_id, os.job_id) as site_job_id,
    ss.job_name,
    ss.job_number,
    ss.property_id,
    ss.property_name,
    ss.service_address,
    ss.city,
    ss.state,
    ss.zip_code,
    ss.customer_id,
    coalesce(ss.company_name, nullif(trim(concat_ws(' ', ss.first_name, ss.last_name)), '')) as customer_name,
    os.occurrence_id,
    os.stop_order,
    os.service_date as occurrence_service_date,
    os.is_carried_over,
    os.carried_over_from_stop_id,
    os.carried_over_from_occurrence_id,
    os.carryover_source_date
  from setup_sites ss
  full outer join occurrence_sites os
    on os.route_id = ss.route_id
   and os.job_id = ss.job_id
),
route_health as (
  select
    rb.route_id,
    rb.route_name,
    rb.route_type,
    coalesce(rd.recurring_days, '{}'::text[]) as recurring_days,
    coalesce(sec.route_day_employee_count, 0) as route_day_employee_count,
    coalesce(ssc.route_day_site_count, 0) as route_day_site_count,
    coalesce(invalid.invalid_setup_site_count, 0) as invalid_setup_site_count,
    tocc.today_occurrence_id,
    coalesce(oec.occurrence_employee_count, 0) as occurrence_employee_count,
    coalesce(osc.occurrence_site_count, 0) as occurrence_site_count,
    case
      when coalesce(invalid.invalid_setup_site_count, 0) > 0 then 'SITE_MISSING_PROPERTY_INFORMATION'
      when coalesce(sec.route_day_employee_count, 0) = 0 then 'NO_EMPLOYEES'
      when coalesce(ssc.route_day_site_count, 0) = 0 then 'NO_SITES'
      when tocc.today_occurrence_id is null then 'NO_TODAY_OCCURRENCE'
      when coalesce(oec.occurrence_employee_count, 0) = 0 then 'OCCURRENCE_EMPLOYEES_MISSING'
      when coalesce(ssc.route_day_site_count, 0) > 0 and coalesce(osc.occurrence_site_count, 0) = 0 then 'OCCURRENCE_SITES_MISSING'
      else 'READY'
    end as synchronization_status
  from route_base rb
  left join recurring_days rd on rd.route_id = rb.route_id
  left join setup_employee_counts sec on sec.route_id = rb.route_id
  left join setup_site_counts ssc on ssc.route_id = rb.route_id
  left join setup_invalid_site_counts invalid on invalid.route_id = rb.route_id
  left join today_occurrence tocc on tocc.route_id = rb.route_id
  left join occurrence_employee_counts oec on oec.route_id = rb.route_id
  left join occurrence_site_counts osc on osc.route_id = rb.route_id
)
select
  rh.route_id,
  rh.route_name,
  rh.route_type,
  rh.recurring_days,
  rh.route_day_employee_count,
  rh.route_day_site_count,
  rh.invalid_setup_site_count,
  rh.today_occurrence_id,
  rh.occurrence_employee_count,
  rh.occurrence_site_count,
  sr.site_job_id,
  sr.job_name,
  sr.job_number,
  sr.property_id,
  sr.property_name,
  sr.customer_id,
  sr.customer_name,
  sr.service_address,
  sr.city,
  sr.state,
  sr.zip_code,
  sr.occurrence_id,
  sr.stop_order,
  sr.occurrence_service_date,
  sr.is_carried_over,
  sr.carried_over_from_stop_id,
  sr.carried_over_from_occurrence_id,
  sr.carryover_source_date,
  rh.synchronization_status
from route_health rh
left join site_rows sr on sr.route_id = rh.route_id
order by rh.route_name, sr.stop_order nulls last, sr.site_job_id;
