-- Safe repair for route setup/execution consistency using canonical sync RPC.
begin;

DO $$
BEGIN
  IF to_regprocedure('public.sync_route_occurrence_for_date(uuid,date)') IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '42883',
      MESSAGE = 'Migration 017 requires migration 016 (sync_route_occurrence_for_date) to be applied first.';
  END IF;
END $$;

-- Normalize clearly invalid carryover flags on unstarted, non-historical rows only.
with candidate as (
  select ros.id
  from public.route_occurrence_stops ros
  join public.route_occurrences ro on ro.id = ros.occurrence_id
  left join public.route_occurrences src_ro on src_ro.id = ros.carried_over_from_occurrence_id
  where coalesce(ros.is_carried_over, false) = true
    and coalesce(ros.completion_state, 'Not Started') = 'Not Started'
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
    and (
      (ros.carried_over_from_stop_id is null and ros.carried_over_from_occurrence_id is null)
      or (src_ro.id is not null and src_ro.route_id <> ro.route_id)
    )
), fixed as (
  update public.route_occurrence_stops ros
  set
    is_carried_over = false,
    carried_over_from_stop_id = null,
    carried_over_from_occurrence_id = null,
    updated_at = now()
  where ros.id in (select id from candidate)
  returning ros.id
)
select count(*) from fixed;

-- Re-sync today and this week for active standard routes from authoritative setup.
DO $$
DECLARE
  v_route record;
  v_today date := current_date;
  v_week_start date := current_date - extract(dow from current_date)::integer;
BEGIN
  for v_route in
    select r.id
    from public.routes r
    where r.active = true
      and coalesce(r.route_type, 'Standard') = 'Standard'
  loop
    perform public.sync_route_occurrence_for_date(v_route.id, v_today);
    perform public.sync_route_occurrences_for_week(v_route.id, v_week_start);
  end loop;
END $$;

commit;
