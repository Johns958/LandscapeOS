-- LandscapeOS Estimating Platform - Pricing Library access repair and landscape divisions
-- Fixes Phase 2 autosave access for the current unauthenticated development client
-- and splits Landscape into Residential Landscape and Commercial Landscape.

begin;

create or replace function public.pricing_library_access_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.normalize_text(public.app_jwt_role());

  if v_role = 'anon' then
    return true;
  end if;

  return public.estimate_can_view_internal_costs();
end;
$$;

drop policy if exists "Office read labor defaults" on public.estimate_labor_unit_defaults;
drop policy if exists "Office manage labor defaults" on public.estimate_labor_unit_defaults;

create policy "Pricing library read defaults" on public.estimate_labor_unit_defaults
for select to anon, authenticated
using (public.pricing_library_access_allowed());

create policy "Pricing library manage defaults" on public.estimate_labor_unit_defaults
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Office read pricing history" on public.pricing_library_history;
drop policy if exists "Office manage pricing history" on public.pricing_library_history;

create policy "Pricing library read history" on public.pricing_library_history
for select to anon, authenticated
using (public.pricing_library_access_allowed());

create policy "Pricing library insert history" on public.pricing_library_history
for insert to anon, authenticated
with check (public.pricing_library_access_allowed());

create policy "Pricing library update history" on public.pricing_library_history
for update to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

create or replace function public.upsert_pricing_library_item(
  p_item_id uuid,
  p_estimate_type text,
  p_service text,
  p_description text,
  p_specification text,
  p_unit text,
  p_material_cost_per_unit numeric,
  p_labor_hours_per_unit numeric,
  p_labor_rate numeric,
  p_equipment_cost_per_unit numeric,
  p_unit_price numeric,
  p_favorite boolean,
  p_active boolean,
  p_resolution text default 'create',
  p_change_reason text default null,
  p_confirm_update boolean default false
)
returns table(item_id uuid, resolution text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_resolution text := coalesce(lower(p_resolution), 'create');
  v_estimate_type text := case
    when p_estimate_type = 'Landscape' then 'Residential Landscape'
    else p_estimate_type
  end;
begin
  if not public.pricing_library_access_allowed() then
    raise exception using errcode = '42501', message = 'Pricing Library access is restricted.';
  end if;

  select d.id
  into v_existing_id
  from public.estimate_labor_unit_defaults as d
  where d.active
    and d.estimate_type = v_estimate_type
    and d.normalized_service = public.normalize_text(p_service)
    and d.normalized_description = public.normalize_text(p_description)
    and d.normalized_specification = public.normalize_text(p_specification)
    and d.normalized_unit = public.normalize_text(p_unit)
    and (p_item_id is null or d.id <> p_item_id)
  order by d.updated_at desc
  limit 1;

  if p_item_id is not null and v_resolution = 'create' then
    update public.estimate_labor_unit_defaults
    set estimate_type = v_estimate_type,
        service = p_service,
        description = nullif(trim(coalesce(p_description, '')), ''),
        specification = nullif(trim(coalesce(p_specification, '')), ''),
        unit = p_unit,
        material_cost_per_unit = coalesce(p_material_cost_per_unit, 0),
        labor_hours_per_unit = coalesce(p_labor_hours_per_unit, 0),
        labor_rate = coalesce(p_labor_rate, 0),
        equipment_cost_per_unit = coalesce(p_equipment_cost_per_unit, 0),
        unit_price = coalesce(p_unit_price, 0),
        favorite = coalesce(p_favorite, false),
        active = coalesce(p_active, true),
        updated_by = auth.uid(),
        updated_at = now()
    where id = p_item_id
    returning id, 'updated'::text into item_id, resolution;

    if p_change_reason is not null and item_id is not null then
      update public.pricing_library_history h
      set change_reason = p_change_reason,
          change_source = 'Pricing Library'
      where h.id = (
        select ph.id
        from public.pricing_library_history ph
        where ph.pricing_library_item_id = item_id
          and ph.change_reason is null
        order by ph.changed_at desc
        limit 1
      );
    end if;

    return next;
    return;
  end if;

  if v_existing_id is not null then
    if v_resolution = 'use_existing' then
      item_id := v_existing_id;
      resolution := 'use_existing';
      return next;
      return;
    elsif v_resolution = 'update_existing' then
      if not p_confirm_update then
        raise exception using errcode = 'P0001', message = 'Confirm update_existing explicitly.';
      end if;

      update public.estimate_labor_unit_defaults
      set material_cost_per_unit = coalesce(p_material_cost_per_unit, material_cost_per_unit),
          labor_hours_per_unit = coalesce(p_labor_hours_per_unit, labor_hours_per_unit),
          labor_rate = coalesce(p_labor_rate, labor_rate),
          equipment_cost_per_unit = coalesce(p_equipment_cost_per_unit, equipment_cost_per_unit),
          unit_price = coalesce(p_unit_price, unit_price),
          favorite = coalesce(p_favorite, favorite),
          active = coalesce(p_active, active),
          updated_by = auth.uid(),
          updated_at = now()
      where id = v_existing_id
      returning id into item_id;

      if p_change_reason is not null then
        update public.pricing_library_history h
        set change_reason = p_change_reason,
            change_source = 'Estimate Line Update'
        where h.id = (
          select ph.id
          from public.pricing_library_history ph
          where ph.pricing_library_item_id = item_id
            and ph.change_reason is null
          order by ph.changed_at desc
          limit 1
        );
      end if;

      resolution := 'update_existing';
      return next;
      return;
    elsif v_resolution = 'save_variation' then
      null;
    else
      raise exception using errcode = 'P0001', message = 'Duplicate exists. Resolve with use_existing, update_existing, or save_variation.';
    end if;
  end if;

  insert into public.estimate_labor_unit_defaults (
    estimate_type,
    service,
    description,
    specification,
    unit,
    material_cost_per_unit,
    labor_hours_per_unit,
    labor_rate,
    equipment_cost_per_unit,
    unit_price,
    favorite,
    usage_count,
    last_used_at,
    active,
    created_by,
    updated_by
  )
  values (
    v_estimate_type,
    p_service,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_specification, '')), ''),
    p_unit,
    coalesce(p_material_cost_per_unit, 0),
    coalesce(p_labor_hours_per_unit, 0),
    coalesce(p_labor_rate, 0),
    coalesce(p_equipment_cost_per_unit, 0),
    coalesce(p_unit_price, 0),
    coalesce(p_favorite, false),
    0,
    null,
    coalesce(p_active, true),
    auth.uid(),
    auth.uid()
  )
  returning id into item_id;

  resolution := case when v_resolution = 'save_variation' then 'save_variation' else 'created' end;
  return next;
end;
$$;

revoke all on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) from public;
grant execute on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) to anon, authenticated;

create or replace function public.search_pricing_library(
  p_estimate_type text,
  p_query text default null,
  p_service_filter text default null,
  p_active_filter text default 'active',
  p_quick_filter text default 'all',
  p_limit integer default 50
)
returns table (
  id uuid,
  favorite boolean,
  service text,
  description text,
  specification text,
  unit text,
  material_cost_per_unit numeric,
  labor_hours_per_unit numeric,
  labor_rate numeric,
  equipment_cost_per_unit numeric,
  unit_price numeric,
  usage_count integer,
  last_used_at timestamptz,
  active boolean,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  with base as (
    select d.*
    from public.estimate_labor_unit_defaults as d
    where d.estimate_type = case when p_estimate_type = 'Landscape' then 'Residential Landscape' else p_estimate_type end
      and (
        p_active_filter = 'all'
        or (p_active_filter = 'active' and d.active)
        or (p_active_filter = 'inactive' and not d.active)
      )
      and (
        p_service_filter is null
        or p_service_filter = ''
        or public.normalize_text(d.service) = public.normalize_text(p_service_filter)
      )
      and (
        p_query is null
        or p_query = ''
        or public.normalize_text(d.service) like '%' || public.normalize_text(p_query) || '%'
        or public.normalize_text(d.description) like '%' || public.normalize_text(p_query) || '%'
        or public.normalize_text(d.specification) like '%' || public.normalize_text(p_query) || '%'
        or public.normalize_text(d.unit) like '%' || public.normalize_text(p_query) || '%'
      )
  )
  select
    b.id,
    b.favorite,
    b.service,
    b.description,
    b.specification,
    b.unit,
    b.material_cost_per_unit,
    b.labor_hours_per_unit,
    b.labor_rate,
    b.equipment_cost_per_unit,
    b.unit_price,
    b.usage_count,
    b.last_used_at,
    b.active,
    b.updated_at
  from base as b
  where (
    coalesce(lower(p_quick_filter), 'all') = 'all'
    or (lower(p_quick_filter) = 'favorites' and b.favorite)
    or (lower(p_quick_filter) = 'most used' and b.usage_count > 0)
    or (lower(p_quick_filter) = 'recently used' and b.last_used_at is not null)
    or (lower(p_quick_filter) = 'active' and b.active)
    or (lower(p_quick_filter) = 'inactive' and not b.active)
  )
  order by
    b.favorite desc,
    b.usage_count desc,
    b.last_used_at desc nulls last,
    public.normalize_text(b.description),
    b.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

revoke all on function public.search_pricing_library(text, text, text, text, text, integer) from public;
grant execute on function public.search_pricing_library(text, text, text, text, text, integer) to anon, authenticated;

revoke all on function public.mark_pricing_library_item_used(uuid, text) from public;
grant execute on function public.mark_pricing_library_item_used(uuid, text) to anon, authenticated;

update public.estimate_labor_unit_defaults as d
set estimate_type = 'Residential Landscape',
    updated_at = now()
where d.estimate_type = 'Landscape'
  and not exists (
    select 1
    from public.estimate_labor_unit_defaults as existing
    where existing.id <> d.id
      and existing.estimate_type = 'Residential Landscape'
      and existing.normalized_service = d.normalized_service
      and existing.normalized_description = d.normalized_description
      and existing.normalized_specification = d.normalized_specification
      and existing.normalized_unit = d.normalized_unit
  );

do $$
begin
  if exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'estimates'
      and c.conname = 'estimates_estimate_type_ck'
  ) then
    alter table public.estimates drop constraint estimates_estimate_type_ck;
  end if;

  alter table public.estimates
    add constraint estimates_estimate_type_ck
    check (estimate_type in ('Landscape', 'Residential Landscape', 'Commercial Landscape', 'Snow Removal', 'Mowing', 'Irrigation'));
end $$;

commit;