-- LandscapeOS Estimating Platform - Phase 2 Pricing Library and autocomplete
-- Builds on estimate_labor_unit_defaults from 023.

begin;

alter table public.estimate_labor_unit_defaults
  add column if not exists material_cost_per_unit numeric(14,2) not null default 0,
  add column if not exists equipment_cost_per_unit numeric(14,2) not null default 0,
  add column if not exists unit_price numeric(14,2) not null default 0,
  add column if not exists favorite boolean not null default false,
  add column if not exists usage_count integer not null default 0,
  add column if not exists last_used_at timestamptz,
  add column if not exists active boolean not null default true,
  add column if not exists created_by uuid references public.employees(id) on delete set null,
  add column if not exists updated_by uuid references public.employees(id) on delete set null;

update public.estimate_labor_unit_defaults
set active = coalesce(active, is_active, true),
    is_active = coalesce(is_active, active, true)
where true;

create index if not exists estimate_labor_defaults_favorite_idx
  on public.estimate_labor_unit_defaults(estimate_type, favorite desc, usage_count desc, last_used_at desc, updated_at desc);

create unique index if not exists estimate_labor_defaults_unique_active_norm
  on public.estimate_labor_unit_defaults(
    estimate_type,
    normalized_service,
    normalized_description,
    normalized_specification,
    normalized_unit
  )
  where active;

alter table public.estimate_items
  add column if not exists pricing_library_item_id uuid references public.estimate_labor_unit_defaults(id) on delete set null;

create index if not exists estimate_items_pricing_library_item_id_idx on public.estimate_items(pricing_library_item_id);

create table if not exists public.pricing_library_history (
  id uuid primary key default gen_random_uuid(),
  pricing_library_item_id uuid not null references public.estimate_labor_unit_defaults(id) on delete cascade,
  changed_at timestamptz not null default now(),
  changed_by uuid references public.employees(id) on delete set null,
  change_reason text,
  change_source text not null default 'Pricing Library',
  old_values jsonb not null,
  new_values jsonb not null
);

create index if not exists pricing_library_history_item_changed_idx
  on public.pricing_library_history(pricing_library_item_id, changed_at desc);

alter table public.pricing_library_history enable row level security;

drop policy if exists "Office read pricing history" on public.pricing_library_history;
create policy "Office read pricing history" on public.pricing_library_history
for select to authenticated
using (public.estimate_can_view_internal_costs());

drop policy if exists "Office manage pricing history" on public.pricing_library_history;
create policy "Office manage pricing history" on public.pricing_library_history
for insert to authenticated
with check (public.estimate_can_view_internal_costs());

create or replace function public.sync_labor_defaults_active_flag()
returns trigger
language plpgsql
as $$
begin
  if new.active is null then
    new.active := true;
  end if;
  new.is_active := new.active;
  return new;
end;
$$;

drop trigger if exists estimate_labor_defaults_sync_active on public.estimate_labor_unit_defaults;
create trigger estimate_labor_defaults_sync_active
before insert or update on public.estimate_labor_unit_defaults
for each row execute function public.sync_labor_defaults_active_flag();

create or replace function public.log_pricing_library_history()
returns trigger
language plpgsql
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  v_old := jsonb_build_object(
    'material_cost_per_unit', old.material_cost_per_unit,
    'labor_hours_per_unit', old.labor_hours_per_unit,
    'labor_rate', old.labor_rate,
    'equipment_cost_per_unit', old.equipment_cost_per_unit,
    'unit_price', old.unit_price,
    'active', old.active,
    'favorite', old.favorite
  );

  v_new := jsonb_build_object(
    'material_cost_per_unit', new.material_cost_per_unit,
    'labor_hours_per_unit', new.labor_hours_per_unit,
    'labor_rate', new.labor_rate,
    'equipment_cost_per_unit', new.equipment_cost_per_unit,
    'unit_price', new.unit_price,
    'active', new.active,
    'favorite', new.favorite
  );

  if v_old is distinct from v_new then
    insert into public.pricing_library_history (
      pricing_library_item_id,
      changed_by,
      change_reason,
      change_source,
      old_values,
      new_values
    )
    values (
      old.id,
      new.updated_by,
      null,
      'Pricing Library',
      v_old,
      v_new
    );
  end if;

  return new;
end;
$$;

drop trigger if exists estimate_labor_defaults_log_history on public.estimate_labor_unit_defaults;
create trigger estimate_labor_defaults_log_history
after update on public.estimate_labor_unit_defaults
for each row execute function public.log_pricing_library_history();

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
begin
  if not public.estimate_can_view_internal_costs() then
    raise exception using errcode = '42501', message = 'Pricing Library access is restricted.';
  end if;

  select d.id
  into v_existing_id
  from public.estimate_labor_unit_defaults as d
  where d.active
    and d.estimate_type = p_estimate_type
    and d.normalized_service = public.normalize_text(p_service)
    and d.normalized_description = public.normalize_text(p_description)
    and d.normalized_specification = public.normalize_text(p_specification)
    and d.normalized_unit = public.normalize_text(p_unit)
    and (p_item_id is null or d.id <> p_item_id)
  order by d.updated_at desc
  limit 1;

  if p_item_id is not null and v_resolution = 'create' then
    update public.estimate_labor_unit_defaults
    set estimate_type = p_estimate_type,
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
    p_estimate_type,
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
    where d.estimate_type = p_estimate_type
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

create or replace function public.mark_pricing_library_item_used(
  p_item_id uuid,
  p_change_source text default 'Estimate Line Update'
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_item_id is null then
    return;
  end if;

  update public.estimate_labor_unit_defaults
  set usage_count = coalesce(usage_count, 0) + 1,
      last_used_at = now(),
      updated_at = now(),
      updated_by = auth.uid()
  where id = p_item_id;

  if found then
    insert into public.pricing_library_history (
      pricing_library_item_id,
      changed_by,
      change_source,
      old_values,
      new_values
    )
    values (
      p_item_id,
      auth.uid(),
      coalesce(nullif(p_change_source, ''), 'Estimate Line Update'),
      '{}'::jsonb,
      jsonb_build_object('usage_incremented', true)
    );
  end if;
end;
$$;

revoke all on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) from public;
grant execute on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) to authenticated;

revoke all on function public.search_pricing_library(text, text, text, text, text, integer) from public;
grant execute on function public.search_pricing_library(text, text, text, text, text, integer) to authenticated;

revoke all on function public.mark_pricing_library_item_used(uuid, text) from public;
grant execute on function public.mark_pricing_library_item_used(uuid, text) to authenticated;

commit;
