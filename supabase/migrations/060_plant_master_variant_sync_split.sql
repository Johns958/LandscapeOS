-- Migration 060: Keep blank-size plant masters catalog-only and preserve linked placeholders as inactive.

begin;

create or replace function public.sync_plant_pricing_library_item(
  p_plant_id uuid,
  p_common_name text,
  p_botanical_name text,
  p_container_size text,
  p_category text default null,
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
  v_category text := nullif(trim(coalesce(p_category, '')), '');
  v_unit text := 'Each';
  v_estimate_type text := 'Residential Landscape';
  v_match_id uuid;
  v_action text := 'skipped_duplicate';
  v_created boolean := false;
  v_linked boolean := false;
  v_skipped_duplicate boolean := false;
  v_item_group_id uuid;
  v_taxonomy_category text;
  v_taxonomy_subcategory text;
  v_taxonomy_item_group text;
  v_fields jsonb;
begin
  select r.category_name, r.subcategory_name, r.item_group_name
  into v_taxonomy_category, v_taxonomy_subcategory, v_taxonomy_item_group
  from public.resolve_plant_taxonomy_labels(v_category) as r
  limit 1;

  v_item_group_id := public.ensure_plant_taxonomy_item_group(v_estimate_type, v_category);

  v_fields := jsonb_build_object(
    'common_name', nullif(trim(coalesce(p_common_name, '')), ''),
    'botanical_name', nullif(trim(coalesce(p_botanical_name, '')), ''),
    'category', v_category,
    'container_size', nullif(trim(coalesce(p_container_size, '')), ''),
    'unit', v_unit,
    'estimate_type', v_estimate_type,
    'taxonomy_category', v_taxonomy_category,
    'taxonomy_subcategory', v_taxonomy_subcategory,
    'taxonomy_item_group', v_taxonomy_item_group
  );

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

  if v_specification is null then
    if p_existing_item_id is null then
      perform public.record_plant_pricing_library_sync_event(
        p_actor,
        p_source,
        p_plant_id,
        null,
        'master_catalog_only',
        v_fields,
        false,
        false,
        false,
        null
      );
      return null;
    end if;

    update public.estimate_labor_unit_defaults
    set estimate_type = v_estimate_type,
        service = v_service,
        description = v_description,
        specification = null,
        unit = v_unit,
        active = false,
        is_active = false,
        pricing_status = 'Inactive',
        updated_at = now()
    where id = p_existing_item_id
    returning id into v_match_id;

    if v_match_id is not null then
      perform public.assign_pricing_item_to_taxonomy_group(v_match_id, v_item_group_id);
      perform public.record_plant_pricing_library_sync_event(
        p_actor,
        p_source,
        p_plant_id,
        v_match_id,
        'master_placeholder_inactive',
        v_fields,
        false,
        true,
        false,
        null
      );
      return v_match_id;
    end if;

    perform public.record_plant_pricing_library_sync_event(
      p_actor,
      p_source,
      p_plant_id,
      null,
      'master_catalog_only',
      v_fields,
      false,
      false,
      false,
      null
    );
    return null;
  end if;

  select d.id
  into v_match_id
  from public.estimate_labor_unit_defaults as d
  left join public.pricing_taxonomy_item_group_assignments as a
    on a.pricing_library_item_id = d.id
  where d.estimate_type = v_estimate_type
    and d.normalized_service = public.normalize_text(v_service)
    and d.normalized_description = public.normalize_text(v_description)
    and d.normalized_specification = public.normalize_text(v_specification)
    and d.normalized_unit = public.normalize_text(v_unit)
    and (
      v_item_group_id is null
      or a.item_group_id = v_item_group_id
    )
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

    perform public.assign_pricing_item_to_taxonomy_group(v_match_id, v_item_group_id);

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
      perform public.assign_pricing_item_to_taxonomy_group(v_match_id, v_item_group_id);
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

  perform public.assign_pricing_item_to_taxonomy_group(v_match_id, v_item_group_id);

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

update public.plants
set common_name = common_name
where nullif(trim(coalesce(container_size, '')), '') is null
  and pricing_library_item_id is not null;

commit;
