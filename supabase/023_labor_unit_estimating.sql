-- LandscapeOS Estimating Platform - Phase 1 labor-unit estimating follow-up
-- Adds adjustable labor hours per unit, derived labor totals, global margin price locks,
-- and future default labor-unit scaffolding.

begin;

alter table public.estimate_items
  add column if not exists labor_hours_per_unit numeric(12,4) not null default 0,
  add column if not exists total_labor_hours numeric(14,3) not null default 0,
  add column if not exists labor_rate numeric(14,2) not null default 0,
  add column if not exists total_labor_cost numeric(14,2) not null default 0,
  add column if not exists labor_value_locked boolean not null default false;

update public.estimate_items
set labor_hours_per_unit = case
      when coalesce(quantity, 0) > 0 and coalesce(labor_hours, 0) > 0 then round((labor_hours / quantity)::numeric, 4)
      else coalesce(labor_hours_per_unit, 0)
    end,
    total_labor_hours = case
      when coalesce(labor_hours, 0) > 0 then round(labor_hours::numeric, 3)
      else round((coalesce(quantity, 0) * coalesce(labor_hours_per_unit, 0))::numeric, 3)
    end,
    labor_rate = coalesce(labor_rate, 0),
    total_labor_cost = case
      when coalesce(labor_cost, 0) > 0 then round(labor_cost::numeric, 2)
      else round((coalesce(total_labor_hours, 0) * coalesce(labor_rate, 0))::numeric, 2)
    end,
    labor_cost = case
      when coalesce(labor_cost, 0) > 0 then round(labor_cost::numeric, 2)
      else round((coalesce(total_labor_hours, 0) * coalesce(labor_rate, 0))::numeric, 2)
    end
where true;

create or replace function public.set_estimate_item_financials()
returns trigger
language plpgsql
as $$
declare
  v_quantity numeric(14,3);
  v_material_per_unit numeric(14,2);
  v_material_cost_total numeric(14,2);
  v_labor_hours_per_unit numeric(12,4);
  v_total_labor_hours numeric(14,3);
  v_labor_rate numeric(14,2);
  v_total_labor_cost numeric(14,2);
  v_equipment_cost numeric(14,2);
  v_line_revenue numeric(14,2);
  v_cost_total numeric(14,2);
  v_gross_profit numeric(14,2);
begin
  v_quantity := coalesce(new.quantity, 0);
  v_material_per_unit := coalesce(new.material_cost_per_unit, new.material_cost, 0);
  v_labor_hours_per_unit := coalesce(new.labor_hours_per_unit, 0);
  v_labor_rate := coalesce(new.labor_rate, 0);
  v_equipment_cost := coalesce(new.equipment_cost, 0);

  v_material_cost_total := round((v_material_per_unit * v_quantity)::numeric, 2);
  v_total_labor_hours := round((v_quantity * v_labor_hours_per_unit)::numeric, 3);
  v_total_labor_cost := round((v_total_labor_hours * v_labor_rate)::numeric, 2);

  new.material_cost_per_unit := v_material_per_unit;
  new.material_cost_total := v_material_cost_total;
  new.labor_hours_per_unit := v_labor_hours_per_unit;
  new.total_labor_hours := v_total_labor_hours;
  new.labor_rate := v_labor_rate;
  new.total_labor_cost := v_total_labor_cost;
  new.labor_hours := v_total_labor_hours;
  new.labor_cost := v_total_labor_cost;
  new.equipment_cost := round(v_equipment_cost, 2);

  v_line_revenue := round((coalesce(new.unit_price, 0) * v_quantity)::numeric, 2);
  v_cost_total := round((v_material_cost_total + v_total_labor_cost + new.equipment_cost)::numeric, 2);
  v_gross_profit := round((v_line_revenue - v_cost_total)::numeric, 2);

  new.line_revenue := v_line_revenue;
  new.estimated_line_cost := v_cost_total;
  new.gross_profit := v_gross_profit;
  new.margin_percent := case
    when v_line_revenue = 0 then 0
    else round(((v_gross_profit / v_line_revenue) * 100)::numeric, 2)
  end;
  new.line_total := v_line_revenue;
  new.updated_at := now();

  if new.service is null then
    new.service := new.category;
  end if;
  if new.service_snapshot is null then
    new.service_snapshot := new.service;
  end if;
  if new.specification_snapshot is null then
    new.specification_snapshot := new.specification;
  end if;

  return new;
end;
$$;

create or replace function public.get_estimate_internal_totals(p_estimate_id uuid)
returns table (
  material_cost_total numeric,
  labor_cost_total numeric,
  equipment_cost_total numeric,
  estimated_cost_total numeric,
  estimate_revenue numeric,
  gross_profit numeric,
  margin_percent numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_material numeric(14,2);
  v_labor numeric(14,2);
  v_equipment numeric(14,2);
  v_cost_total numeric(14,2);
  v_revenue numeric(14,2);
  v_profit numeric(14,2);
begin
  if not public.estimate_can_view_internal_costs() then
    raise exception using errcode = '42501', message = 'Internal estimate cost data is restricted.';
  end if;

  select
    coalesce(sum(item.material_cost_total), 0)::numeric(14,2),
    coalesce(sum(coalesce(item.total_labor_cost, item.labor_cost)), 0)::numeric(14,2),
    coalesce(sum(item.equipment_cost), 0)::numeric(14,2),
    coalesce(sum(item.estimated_line_cost), 0)::numeric(14,2),
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_material, v_labor, v_equipment, v_cost_total, v_revenue
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  v_profit := v_revenue - v_cost_total;

  return query
  select
    v_material,
    v_labor,
    v_equipment,
    v_cost_total,
    v_revenue,
    v_profit,
    case when v_revenue = 0 then 0 else round(((v_profit / v_revenue) * 100)::numeric, 2) end;
end;
$$;

create table if not exists public.estimate_labor_unit_defaults (
  id uuid primary key default gen_random_uuid(),
  estimate_type text not null,
  service text not null,
  description text,
  specification text,
  unit text not null,
  labor_hours_per_unit numeric(12,4) not null,
  labor_rate numeric(14,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  normalized_service text generated always as (public.normalize_text(service)) stored,
  normalized_description text generated always as (public.normalize_text(description)) stored,
  normalized_specification text generated always as (public.normalize_text(specification)) stored,
  normalized_unit text generated always as (public.normalize_text(unit)) stored
);

create index if not exists estimate_labor_unit_defaults_type_idx on public.estimate_labor_unit_defaults(estimate_type, is_active, updated_at desc);
create index if not exists estimate_labor_unit_defaults_match_idx on public.estimate_labor_unit_defaults(estimate_type, normalized_service, normalized_description, normalized_specification, normalized_unit);

alter table public.estimate_labor_unit_defaults enable row level security;

drop policy if exists "Office read labor defaults" on public.estimate_labor_unit_defaults;
create policy "Office read labor defaults" on public.estimate_labor_unit_defaults
for select to authenticated
using (public.estimate_can_view_internal_costs());

drop policy if exists "Office manage labor defaults" on public.estimate_labor_unit_defaults;
create policy "Office manage labor defaults" on public.estimate_labor_unit_defaults
for all to authenticated
using (public.estimate_can_view_internal_costs())
with check (public.estimate_can_view_internal_costs());

create or replace function public.upsert_labor_unit_default(
  p_estimate_type text,
  p_service text,
  p_description text,
  p_specification text,
  p_unit text,
  p_labor_hours_per_unit numeric,
  p_labor_rate numeric,
  p_confirm_update boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_existing_id uuid;
  v_id uuid;
begin
  select d.id
  into v_existing_id
  from public.estimate_labor_unit_defaults as d
  where d.is_active
    and d.estimate_type = p_estimate_type
    and d.normalized_service = public.normalize_text(p_service)
    and d.normalized_description = public.normalize_text(p_description)
    and d.normalized_specification = public.normalize_text(p_specification)
    and d.normalized_unit = public.normalize_text(p_unit)
  order by d.updated_at desc
  limit 1;

  if v_existing_id is not null then
    if not p_confirm_update then
      raise exception using errcode = 'P0001', message = 'Labor default already exists. Confirm update explicitly.';
    end if;

    update public.estimate_labor_unit_defaults
    set labor_hours_per_unit = p_labor_hours_per_unit,
        labor_rate = coalesce(p_labor_rate, 0),
        updated_at = now()
    where id = v_existing_id
    returning id into v_id;

    return v_id;
  end if;

  insert into public.estimate_labor_unit_defaults (
    estimate_type,
    service,
    description,
    specification,
    unit,
    labor_hours_per_unit,
    labor_rate,
    is_active
  )
  values (
    p_estimate_type,
    p_service,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_specification, '')), ''),
    p_unit,
    p_labor_hours_per_unit,
    coalesce(p_labor_rate, 0),
    true
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.upsert_labor_unit_default(text, text, text, text, text, numeric, numeric, boolean) from public;
grant execute on function public.upsert_labor_unit_default(text, text, text, text, text, numeric, numeric, boolean) to authenticated;

commit;
