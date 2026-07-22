-- Migration 059: Make repair trigger-safe by avoiding ALTER TABLE in looped updates.

begin;

create or replace function public.repair_plant_pricing_library_links(
  p_deactivate_orphans boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plant record;
  v_start timestamptz := clock_timestamp();
  v_total_plants integer := 0;
  v_errors integer := 0;
  v_deactivated integer := 0;
  v_orphan_pricing_items integer := 0;
  v_created integer := 0;
  v_reused integer := 0;
  v_skipped_duplicates integer := 0;
begin
  for v_plant in
    select id, common_name, botanical_name, category, container_size, pricing_library_item_id
    from public.plants
    order by created_at nulls last, id
  loop
    v_total_plants := v_total_plants + 1;
    begin
      update public.plants
      set common_name = common_name
      where id = v_plant.id;
    exception
      when others then
        v_errors := v_errors + 1;
        perform public.record_plant_pricing_library_sync_event(
          null,
          'repair',
          v_plant.id,
          v_plant.pricing_library_item_id,
          'error',
          jsonb_build_object(
            'common_name', v_plant.common_name,
            'botanical_name', v_plant.botanical_name,
            'category', v_plant.category,
            'container_size', v_plant.container_size,
            'unit', 'Each',
            'estimate_type', 'Residential Landscape'
          ),
          false,
          false,
          false,
          sqlerrm
        );
    end;
  end loop;

  if p_deactivate_orphans then
    v_deactivated := public.deactivate_orphaned_plant_pricing_items();
  end if;

  select count(*)
  into v_orphan_pricing_items
  from public.estimate_labor_unit_defaults as d
  where exists (
    select 1
    from public.plant_pricing_library_sync_events as e
    where e.pricing_library_item_id = d.id
      and e.source in ('repair', 'trigger', 'edit', 'create')
      and e.occurred_at >= v_start
  )
  and not exists (
    select 1
    from public.plants as p
    where p.pricing_library_item_id = d.id
  )
  and not exists (
    select 1
    from public.estimate_items as ei
    where ei.pricing_library_item_id = d.id
  )
  and not exists (
    select 1
    from public.estimate_template_items as eti
    where eti.pricing_library_item_id = d.id
  );

  select
    coalesce(sum(case when e.action = 'created' then 1 else 0 end), 0),
    coalesce(sum(case when e.action in ('linked_existing', 'relinked_existing', 'updated_linked') then 1 else 0 end), 0),
    coalesce(sum(case when e.skipped_duplicate then 1 else 0 end), 0)
  into v_created, v_reused, v_skipped_duplicates
  from public.plant_pricing_library_sync_events as e
  where e.source = 'repair'
    and e.occurred_at >= v_start;

  return jsonb_build_object(
    'total_plants', v_total_plants,
    'linked_plants', (
      select count(*) from public.plants where pricing_library_item_id is not null
    ),
    'created_records', v_created,
    'reused_records', v_reused,
    'skipped_duplicates', v_skipped_duplicates,
    'errors', v_errors,
    'orphan_pricing_items', v_orphan_pricing_items,
    'deactivated_pricing_items', v_deactivated,
    'plants_without_links', (
      select count(*) from public.plants where pricing_library_item_id is null
    ),
    'pricing_rows_total', (
      select count(*) from public.estimate_labor_unit_defaults
    )
  );
end;
$$;

commit;
