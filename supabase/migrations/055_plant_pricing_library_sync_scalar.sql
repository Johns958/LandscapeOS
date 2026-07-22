-- Migration 055: Simplify plant sync helper to a scalar function
-- Replaces the table-returning sync helper with a scalar UUID helper to reduce
-- trigger complexity while preserving the same one-way plant -> pricing flow.

begin;

drop function if exists public.sync_plant_pricing_library_item(
  uuid,
  text,
  text,
  text,
  uuid,
  uuid,
  text
);

create or replace function public.sync_plant_pricing_library_item(
  p_plant_id uuid,
  p_common_name text,
  p_botanical_name text,
  p_container_size text,
  p_existing_item_id uuid default null,
  p_actor uuid default null,
  p_source text default 'trigger'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service text := nullif(trim(coalesce(p_common_name, '')), '');
  v_description text := nullif(trim(coalesce(p_botanical_name, '')), '');
  v_specification text := nullif(trim(coalesce(p_container_size, '')), '');
  v_unit text := 'Each';
  v_estimate_type text := 'Residential Landscape';
  v_match_id uuid;
  v_action text := 'skipped_duplicate';
  v_created boolean := false;
  v_linked boolean := false;
  v_skipped_duplicate boolean := false;
  v_fields jsonb := jsonb_build_object(
    'common_name', nullif(trim(coalesce(p_common_name, '')), ''),
    'botanical_name', nullif(trim(coalesce(p_botanical_name, '')), ''),
    'container_size', nullif(trim(coalesce(p_container_size, '')), ''),
    'unit', v_unit,
    'estimate_type', v_estimate_type
  );
begin
  if v_service is null then
    perform public.record_plant_pricing_library_sync_event(
      p_actor,
      p_source,
      p_plant_id,
      null,
      v_action,
      v_fields,
      false,
      false,
      true,
      'Plant common name is required.'
    );
    return null;
  end if;

  select d.id
  into v_match_id
  from public.estimate_labor_unit_defaults as d
  where d.estimate_type = v_estimate_type
    and d.normalized_service = public.normalize_text(v_service)
    and d.normalized_description = public.normalize_text(v_description)
    and d.normalized_specification = public.normalize_text(v_specification)
    and d.normalized_unit = public.normalize_text(v_unit)
  order by d.active desc, d.updated_at desc, d.created_at desc, d.id desc
  limit 1;

  if v_match_id is not null then
    if p_existing_item_id is null then
      v_action := 'linked_existing';
      v_skipped_duplicate := true;
    elsif p_existing_item_id = v_match_id then
      v_action := 'updated_linked';
      v_linked := true;
      update public.estimate_labor_unit_defaults
      set estimate_type = v_estimate_type,
          service = v_service,
          description = v_description,
          specification = v_specification,
          unit = v_unit,
          active = true,
          is_active = true,
          updated_at = now()
      where id = v_match_id;
    else
      v_action := 'relinked_existing';
      v_linked := true;
      v_skipped_duplicate := true;
    end if;

    perform public.record_plant_pricing_library_sync_event(
      p_actor,
      p_source,
      p_plant_id,
      v_match_id,
      v_action,
      v_fields,
      false,
      true,
      v_skipped_duplicate,
      null
    );

    return v_match_id;
  end if;

  if p_existing_item_id is not null then
    update public.estimate_labor_unit_defaults
    set estimate_type = v_estimate_type,
        service = v_service,
        description = v_description,
        specification = v_specification,
        unit = v_unit,
        active = true,
        is_active = true,
        updated_at = now()
    where id = p_existing_item_id
    returning id into v_match_id;

    if v_match_id is not null then
      v_action := 'updated_linked';
      v_linked := true;
      perform public.record_plant_pricing_library_sync_event(
        p_actor,
        p_source,
        p_plant_id,
        v_match_id,
        v_action,
        v_fields,
        false,
        true,
        false,
        null
      );
      return v_match_id;
    end if;
  end if;

  insert into public.estimate_labor_unit_defaults (
    estimate_type,
    item_code,
    service,
    description,
    specification,
    unit,
    labor_hours_per_unit,
    labor_rate,
    material_cost_per_unit,
    equipment_cost_per_unit,
    unit_price,
    favorite,
    active,
    is_active,
    pricing_status
  )
  values (
    v_estimate_type,
    null,
    v_service,
    v_description,
    v_specification,
    v_unit,
    0,
    0,
    0,
    0,
    0,
    false,
    true,
    true,
    'Needs Review'
  )
  returning id into v_match_id;

  v_action := 'created';
  v_created := true;
  v_linked := true;

  perform public.record_plant_pricing_library_sync_event(
    p_actor,
    p_source,
    p_plant_id,
    v_match_id,
    v_action,
    v_fields,
    v_created,
    v_linked,
    v_skipped_duplicate,
    null
  );

  return v_match_id;
end;
$$;

create or replace function public.sync_plant_pricing_library_item_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.pricing_library_item_id := public.sync_plant_pricing_library_item(
    new.id,
    new.common_name,
    new.botanical_name,
    new.container_size,
    new.pricing_library_item_id,
    auth.uid(),
    'trigger'
  );

  return new;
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
begin
  for v_plant in
    select id, common_name, botanical_name, container_size, pricing_library_item_id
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
      and e.source in ('repair', 'trigger')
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
