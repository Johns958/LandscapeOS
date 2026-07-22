-- Migration 057: Plant create RPC for synchronized plant -> Pricing Library creation/linking
-- Avoids direct REST insert path by performing insert + sync in a DB function.

begin;

create or replace function public.create_plant_and_sync_pricing_library_item(
  p_common_name text,
  p_botanical_name text,
  p_category text,
  p_container_size text,
  p_unit_cost numeric,
  p_sell_price numeric,
  p_notes text,
  p_actor uuid default null,
  p_source text default 'create'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plant_id uuid;
  v_pricing_item_id uuid;
begin
  execute 'alter table public.plants disable trigger plants_sync_pricing_library_item';

  insert into public.plants (
    common_name,
    botanical_name,
    category,
    container_size,
    unit_cost,
    sell_price,
    notes
  )
  values (
    p_common_name,
    p_botanical_name,
    p_category,
    p_container_size,
    p_unit_cost,
    p_sell_price,
    p_notes
  )
  returning id into v_plant_id;

  v_pricing_item_id := public.sync_plant_pricing_library_item(
    v_plant_id,
    p_common_name,
    p_botanical_name,
    p_container_size,
    null,
    p_actor,
    p_source
  );

  update public.plants
  set pricing_library_item_id = v_pricing_item_id
  where id = v_plant_id;

  execute 'alter table public.plants enable trigger plants_sync_pricing_library_item';

  perform public.record_plant_pricing_library_sync_event(
    p_actor,
    p_source,
    v_plant_id,
    v_pricing_item_id,
    'plant_created',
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
    'plant_id', v_plant_id,
    'pricing_library_item_id', v_pricing_item_id
  );
exception
  when others then
    execute 'alter table public.plants enable trigger plants_sync_pricing_library_item';
    raise;
end;
$$;

commit;
