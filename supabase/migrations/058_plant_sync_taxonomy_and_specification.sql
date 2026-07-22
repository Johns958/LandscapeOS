-- Migration 058: Plant sync taxonomy + specification hardening
-- Ensures plant-linked Pricing Library items receive taxonomy assignments,
-- preserves identity-only synchronization, and applies taxonomy-aware duplicate protection.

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

drop function if exists public.sync_plant_pricing_library_item(
  uuid,
  text,
  text,
  text,
  text,
  uuid,
  uuid,
  text
);

create or replace function public.resolve_plant_taxonomy_labels(
  p_category text
)
returns table (
  category_name text,
  subcategory_name text,
  item_group_name text
)
language plpgsql
immutable
as $$
declare
  v_raw text := nullif(trim(coalesce(p_category, '')), '');
  v_norm text := lower(coalesce(v_raw, ''));
  v_pretty text;
begin
  if v_norm like '%shade%tree%' then
    return query select 'Trees', 'Shade Trees', 'Shade Trees';
    return;
  end if;

  if v_norm like '%ornamental%tree%' then
    return query select 'Trees', 'Ornamental Trees', 'Ornamental Trees';
    return;
  end if;

  if v_norm like '%evergreen%tree%' or v_norm like '%conifer%tree%' then
    return query select 'Trees', 'Evergreen Trees', 'Evergreen Trees';
    return;
  end if;

  if v_norm like '%tree%' then
    return query select 'Trees', 'Shade Trees', 'Shade Trees';
    return;
  end if;

  if v_norm like '%shrub%' then
    return query select 'Shrubs', 'Shrubs', 'Shrubs';
    return;
  end if;

  if v_norm like '%perennial%' or v_norm like '%native%' or v_norm like '%pollinator%' then
    return query select 'Perennials', 'Perennials', 'Perennials';
    return;
  end if;

  if v_norm like '%groundcover%' or v_norm like '%ground cover%' then
    return query select 'Groundcovers', 'Groundcovers', 'Groundcovers';
    return;
  end if;

  if v_norm like '%grass%' then
    return query select 'Ornamental Grasses', 'Ornamental Grasses', 'Ornamental Grasses';
    return;
  end if;

  if v_norm like '%annual%' then
    return query select 'Annuals', 'Annuals', 'Annuals';
    return;
  end if;

  if v_norm like '%aquatic%' or v_norm like '%water%' then
    return query select 'Aquatic Plants', 'Aquatic Plants', 'Aquatic Plants';
    return;
  end if;

  if v_raw is not null then
    v_pretty := initcap(regexp_replace(v_raw, '\\s+', ' ', 'g'));
    return query select v_pretty, v_pretty, v_pretty;
    return;
  end if;

  return query select 'Plants', 'Uncategorized Plants', 'Uncategorized Plants';
end;
$$;

create or replace function public.ensure_plant_taxonomy_item_group(
  p_estimate_type text,
  p_category text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category_name text;
  v_subcategory_name text;
  v_item_group_name text;
  v_category_id uuid;
  v_subcategory_id uuid;
  v_item_group_id uuid;
  v_estimate_type text := coalesce(nullif(trim(coalesce(p_estimate_type, '')), ''), 'Residential Landscape');
begin
  select r.category_name, r.subcategory_name, r.item_group_name
  into v_category_name, v_subcategory_name, v_item_group_name
  from public.resolve_plant_taxonomy_labels(p_category) as r
  limit 1;

  select c.id
  into v_category_id
  from public.pricing_taxonomy_categories as c
  where coalesce(c.estimate_type, '') in (v_estimate_type, '')
    and c.normalized_name = public.normalize_pricing_taxonomy_name(v_category_name)
    and not coalesce(c.archived, false)
  order by case when c.estimate_type = v_estimate_type then 0 else 1 end, c.created_at asc
  limit 1;

  if v_category_id is null then
    insert into public.pricing_taxonomy_categories (
      estimate_type,
      name,
      normalized_name,
      archived
    )
    values (
      v_estimate_type,
      v_category_name,
      public.normalize_pricing_taxonomy_name(v_category_name),
      false
    )
    returning id into v_category_id;
  end if;

  select s.id
  into v_subcategory_id
  from public.pricing_taxonomy_subcategories as s
  where s.category_id = v_category_id
    and s.normalized_name = public.normalize_pricing_taxonomy_name(v_subcategory_name)
    and not coalesce(s.archived, false)
  order by s.created_at asc
  limit 1;

  if v_subcategory_id is null then
    insert into public.pricing_taxonomy_subcategories (
      category_id,
      name,
      normalized_name,
      archived
    )
    values (
      v_category_id,
      v_subcategory_name,
      public.normalize_pricing_taxonomy_name(v_subcategory_name),
      false
    )
    returning id into v_subcategory_id;
  end if;

  select g.id
  into v_item_group_id
  from public.pricing_taxonomy_item_groups as g
  where g.subcategory_id = v_subcategory_id
    and g.normalized_name = public.normalize_pricing_taxonomy_name(v_item_group_name)
    and not coalesce(g.archived, false)
  order by g.created_at asc
  limit 1;

  if v_item_group_id is null then
    insert into public.pricing_taxonomy_item_groups (
      subcategory_id,
      name,
      normalized_name,
      archived
    )
    values (
      v_subcategory_id,
      v_item_group_name,
      public.normalize_pricing_taxonomy_name(v_item_group_name),
      false
    )
    returning id into v_item_group_id;
  end if;

  return v_item_group_id;
end;
$$;

create or replace function public.assign_pricing_item_to_taxonomy_group(
  p_pricing_library_item_id uuid,
  p_item_group_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_pricing_library_item_id is null or p_item_group_id is null then
    return;
  end if;

  insert into public.pricing_taxonomy_item_group_assignments (
    pricing_library_item_id,
    item_group_id
  )
  values (
    p_pricing_library_item_id,
    p_item_group_id
  )
  on conflict (pricing_library_item_id)
  do update set
    item_group_id = excluded.item_group_id,
    updated_at = now();
end;
$$;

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
    new.category,
    new.pricing_library_item_id,
    auth.uid(),
    'trigger'
  );

  return new;
end;
$$;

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
    p_category,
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
    p_category,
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
