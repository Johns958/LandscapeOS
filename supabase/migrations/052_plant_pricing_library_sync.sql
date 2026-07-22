-- Migration 052: Plant to Pricing Library synchronization
-- Keeps plants as the source of truth for identity fields while creating or
-- reusing matching pricing library rows without touching pricing/production data.

begin;

alter table public.plants
  add column if not exists pricing_library_item_id uuid references public.estimate_labor_unit_defaults(id) on delete set null;

create index if not exists plants_pricing_library_item_id_idx
  on public.plants(pricing_library_item_id);

create or replace function public.sync_plant_pricing_library_item(
  p_common_name text,
  p_botanical_name text,
  p_container_size text,
  p_existing_item_id uuid default null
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
  v_item_id uuid;
begin
  if v_service is null then
    return null;
  end if;

  if p_existing_item_id is not null then
    select d.id
    into v_item_id
    from public.estimate_labor_unit_defaults as d
    where d.id = p_existing_item_id;
  end if;

  if v_item_id is null then
    select d.id
    into v_item_id
    from public.estimate_labor_unit_defaults as d
    where d.estimate_type = v_estimate_type
      and d.normalized_service = public.normalize_text(v_service)
      and d.normalized_description = public.normalize_text(v_description)
      and d.normalized_specification = public.normalize_text(v_specification)
      and d.normalized_unit = public.normalize_text(v_unit)
    order by d.active desc, d.updated_at desc
    limit 1;
  end if;

  if v_item_id is null then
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
    returning id into v_item_id;
  else
    update public.estimate_labor_unit_defaults
    set estimate_type = v_estimate_type,
        service = v_service,
        description = v_description,
        specification = v_specification,
        unit = v_unit,
        active = true,
        is_active = true,
        updated_at = now()
    where id = v_item_id;
  end if;

  return v_item_id;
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
    new.common_name,
    new.botanical_name,
    new.container_size,
    new.pricing_library_item_id
  );

  return new;
end;
$$;

drop trigger if exists plants_sync_pricing_library_item on public.plants;

create trigger plants_sync_pricing_library_item
before insert or update of common_name, botanical_name, container_size, pricing_library_item_id
on public.plants
for each row
execute function public.sync_plant_pricing_library_item_trigger();

alter table public.plants disable trigger user;

update public.plants as p
set pricing_library_item_id = public.sync_plant_pricing_library_item(
  p.common_name,
  p.botanical_name,
  p.container_size,
  p.pricing_library_item_id
)
where p.pricing_library_item_id is null;

alter table public.plants enable trigger user;

commit;