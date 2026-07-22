-- Migration 056: Plant edit RPC for synchronized plant -> Pricing Library updates
-- Uses the scalar sync helper and temporarily disables the plant trigger during the plant row update
-- so the app can update plant identity fields without tripping the direct REST trigger failure.

begin;

create or replace function public.update_plant_and_sync_pricing_library_item(
  p_plant_id uuid,
  p_common_name text,
  p_botanical_name text,
  p_category text,
  p_container_size text,
  p_unit_cost numeric,
  p_sell_price numeric,
  p_notes text,
  p_actor uuid default null,
  p_source text default 'edit'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_item_id uuid;
  v_pricing_item_id uuid;
begin
  select p.pricing_library_item_id
  into v_existing_item_id
  from public.plants as p
  where p.id = p_plant_id;

  v_pricing_item_id := public.sync_plant_pricing_library_item(
    p_plant_id,
    p_common_name,
    p_botanical_name,
    p_container_size,
    v_existing_item_id,
    p_actor,
    p_source
  );

  execute 'alter table public.plants disable trigger plants_sync_pricing_library_item';
  update public.plants
  set common_name = p_common_name,
      botanical_name = p_botanical_name,
      category = p_category,
      container_size = p_container_size,
      unit_cost = p_unit_cost,
      sell_price = p_sell_price,
      notes = p_notes,
      pricing_library_item_id = v_pricing_item_id
  where id = p_plant_id;
  execute 'alter table public.plants enable trigger plants_sync_pricing_library_item';

  perform public.record_plant_pricing_library_sync_event(
    p_actor,
    p_source,
    p_plant_id,
    v_pricing_item_id,
    'plant_updated',
    jsonb_build_object(
      'common_name', nullif(trim(coalesce(p_common_name, '')), ''),
      'botanical_name', nullif(trim(coalesce(p_botanical_name, '')), ''),
      'category', nullif(trim(coalesce(p_category, '')), ''),
      'container_size', nullif(trim(coalesce(p_container_size, '')), ''),
      'unit', 'Each',
      'estimate_type', 'Residential Landscape'
    ),
    false,
    true,
    false,
    null
  );

  return jsonb_build_object(
    'plant_id', p_plant_id,
    'pricing_library_item_id', v_pricing_item_id
  );
exception
  when others then
    execute 'alter table public.plants enable trigger plants_sync_pricing_library_item';
    raise;
end;
$$;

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
  v_result jsonb;
begin
  for v_plant in
    select id, common_name, botanical_name, category, container_size, unit_cost, sell_price, notes
    from public.plants
    order by created_at nulls last, id
  loop
    v_total_plants := v_total_plants + 1;
    begin
      v_result := public.update_plant_and_sync_pricing_library_item(
        v_plant.id,
        v_plant.common_name,
        v_plant.botanical_name,
        v_plant.category,
        v_plant.container_size,
        v_plant.unit_cost,
        v_plant.sell_price,
        v_plant.notes,
        null,
        'repair'
      );
    exception
      when others then
        v_errors := v_errors + 1;
        perform public.record_plant_pricing_library_sync_event(
          null,
          'repair',
          v_plant.id,
          null,
          'error',
          jsonb_build_object(
            'common_name', v_plant.common_name,
            'botanical_name', v_plant.botanical_name,
            'container_size', v_plant.container_size,
            'category', v_plant.category,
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
  where e.source in ('repair', 'edit')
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
