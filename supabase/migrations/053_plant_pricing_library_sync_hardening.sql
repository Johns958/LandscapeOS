-- Migration 053: Harden plant to Pricing Library synchronization
-- Adds audit logging, repair tooling, and orphan deactivation without changing the existing schema shape.

begin;

create table if not exists public.plant_pricing_library_sync_events (
  id bigserial primary key,
  occurred_at timestamptz not null default now(),
  actor uuid null,
  source text not null default 'plant_sync',
  plant_id uuid null,
  pricing_library_item_id uuid null,
  action text not null,
  fields_synced jsonb not null default '{}'::jsonb,
  created_record boolean not null default false,
  linked_record boolean not null default false,
  skipped_duplicate boolean not null default false,
  error text null
);

create index if not exists plant_pricing_library_sync_events_occurred_at_idx
  on public.plant_pricing_library_sync_events(occurred_at desc);

create index if not exists plant_pricing_library_sync_events_plant_id_idx
  on public.plant_pricing_library_sync_events(plant_id, occurred_at desc);

create or replace function public.record_plant_pricing_library_sync_event(
  p_actor uuid,
  p_source text,
  p_plant_id uuid,
  p_pricing_library_item_id uuid,
  p_action text,
  p_fields_synced jsonb,
  p_created_record boolean,
  p_linked_record boolean,
  p_skipped_duplicate boolean,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.plant_pricing_library_sync_events (
    actor,
    source,
    plant_id,
    pricing_library_item_id,
    action,
    fields_synced,
    created_record,
    linked_record,
    skipped_duplicate,
    error
  )
  values (
    p_actor,
    coalesce(nullif(trim(coalesce(p_source, '')), ''), 'plant_sync'),
    p_plant_id,
    p_pricing_library_item_id,
    p_action,
    coalesce(p_fields_synced, '{}'::jsonb),
    coalesce(p_created_record, false),
    coalesce(p_linked_record, false),
    coalesce(p_skipped_duplicate, false),
    p_error
  );
end;
$$;

create or replace function public.sync_plant_pricing_library_item(
  p_plant_id uuid,
  p_common_name text,
  p_botanical_name text,
  p_container_size text,
  p_existing_item_id uuid default null,
  p_actor uuid default null,
  p_source text default 'trigger'
)
returns table (
  item_id uuid,
  action text,
  created_record boolean,
  linked_record boolean,
  skipped_duplicate boolean
)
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
  v_fields jsonb := jsonb_build_object(
    'common_name', nullif(trim(coalesce(p_common_name, '')), ''),
    'botanical_name', nullif(trim(coalesce(p_botanical_name, '')), ''),
    'container_size', nullif(trim(coalesce(p_container_size, '')), ''),
    'unit', v_unit,
    'estimate_type', v_estimate_type
  );
begin
  if v_service is null then
    item_id := null;
    action := 'skipped_duplicate';
    created_record := false;
    linked_record := false;
    skipped_duplicate := true;

    perform public.record_plant_pricing_library_sync_event(
      p_actor,
      p_source,
      p_plant_id,
      null,
      action,
      v_fields,
      false,
      false,
      true,
      'Plant common name is required.'
    );

    return next;
    return;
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
    item_id := v_match_id;
    linked_record := true;
    created_record := false;
    skipped_duplicate := p_existing_item_id is distinct from v_match_id;
    action := case
      when p_existing_item_id is null then 'linked_existing'
      when p_existing_item_id = v_match_id then 'updated_linked'
      else 'relinked_existing'
    end;

    if p_existing_item_id is not null and p_existing_item_id = v_match_id then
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
    end if;
  else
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
      returning id into item_id;

      if item_id is null then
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
        returning id into item_id;
        created_record := true;
        linked_record := true;
        action := 'created';
      else
        linked_record := true;
        action := 'updated_linked';
      end if;
    else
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
      returning id into item_id;

      created_record := true;
      linked_record := true;
      action := 'created';
    end if;
  end if;

  perform public.record_plant_pricing_library_sync_event(
    p_actor,
    p_source,
    p_plant_id,
    item_id,
    action,
    v_fields,
    created_record,
    linked_record,
    skipped_duplicate,
    null
  );

  return next;
end;
$$;

create or replace function public.sync_plant_pricing_library_item_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result record;
begin
  select *
  into v_result
  from public.sync_plant_pricing_library_item(
    new.id,
    new.common_name,
    new.botanical_name,
    new.container_size,
    new.pricing_library_item_id,
    auth.uid(),
    'trigger'
  )
  limit 1;

  new.pricing_library_item_id := v_result.item_id;
  return new;
end;
$$;

drop trigger if exists plants_sync_pricing_library_item on public.plants;
create trigger plants_sync_pricing_library_item
before insert or update of common_name, botanical_name, container_size, pricing_library_item_id
on public.plants
for each row
execute function public.sync_plant_pricing_library_item_trigger();

create or replace function public.deactivate_orphaned_plant_pricing_items()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  update public.estimate_labor_unit_defaults as d
  set active = false,
      is_active = false,
      updated_at = now()
  where d.active
    and exists (
      select 1
      from public.plant_pricing_library_sync_events as e
      where e.pricing_library_item_id = d.id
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

  get diagnostics v_count = row_count;
  return v_count;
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
  v_sync record;
  v_total_plants integer := 0;
  v_created integer := 0;
  v_reused integer := 0;
  v_linked integer := 0;
  v_skipped_duplicates integer := 0;
  v_errors integer := 0;
  v_deactivated integer := 0;
  v_orphan_pricing_items integer := 0;
begin
  for v_plant in
    select id, common_name, botanical_name, container_size, pricing_library_item_id
    from public.plants
    order by created_at nulls last, id
  loop
    v_total_plants := v_total_plants + 1;

    begin
      select *
      into v_sync
      from public.sync_plant_pricing_library_item(
        v_plant.id,
        v_plant.common_name,
        v_plant.botanical_name,
        v_plant.container_size,
        v_plant.pricing_library_item_id,
        null,
        'repair'
      )
      limit 1;

      if v_sync.created_record then
        v_created := v_created + 1;
      end if;

      if v_sync.linked_record then
        v_linked := v_linked + 1;
      end if;

      if v_sync.skipped_duplicate then
        v_skipped_duplicates := v_skipped_duplicates + 1;
      end if;

      if not v_sync.created_record and v_sync.action in ('linked_existing', 'relinked_existing', 'updated_linked') then
        v_reused := v_reused + 1;
      end if;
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

  return jsonb_build_object(
    'total_plants', v_total_plants,
    'linked_plants', v_linked,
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

create or replace function public.archive_linked_plant_pricing_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.pricing_library_item_id is null then
    return old;
  end if;

  perform public.deactivate_orphaned_plant_pricing_items();

  perform public.record_plant_pricing_library_sync_event(
    null,
    'delete',
    old.id,
    old.pricing_library_item_id,
    'delete_reviewed',
    jsonb_build_object(
      'common_name', old.common_name,
      'botanical_name', old.botanical_name,
      'container_size', old.container_size,
      'unit', 'Each',
      'estimate_type', 'Residential Landscape'
    ),
    false,
    false,
    false,
    null
  );

  return old;
end;
$$;

drop trigger if exists plants_archive_linked_pricing_item on public.plants;
create trigger plants_archive_linked_pricing_item
after delete on public.plants
for each row
execute function public.archive_linked_plant_pricing_item();

commit;