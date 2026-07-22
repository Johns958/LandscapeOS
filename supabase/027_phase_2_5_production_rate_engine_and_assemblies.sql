-- LandscapeOS Estimating Platform - simplified Phase 2.5 Assemblies
-- Keeps only assemblies, assembly items, and estimate insertion snapshots.

begin;

create table if not exists public.estimate_assemblies (
  id uuid primary key default gen_random_uuid(),
  estimate_type text not null,
  name text not null,
  category text not null default 'General',
  description text,
  active boolean not null default true,
  is_archived boolean not null default false,
  archived_at timestamptz,
  created_by uuid references public.employees(id) on delete set null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estimate_assemblies_estimate_type_ck check (estimate_type in ('Landscape', 'Residential Landscape', 'Commercial Landscape', 'Snow Removal', 'Mowing', 'Irrigation'))
);

create index if not exists estimate_assemblies_type_idx on public.estimate_assemblies(estimate_type, active, is_archived, updated_at desc);
create index if not exists estimate_assemblies_category_idx on public.estimate_assemblies(estimate_type, category);

create table if not exists public.estimate_assembly_items (
  id uuid primary key default gen_random_uuid(),
  assembly_id uuid not null references public.estimate_assemblies(id) on delete cascade,
  pricing_library_item_id uuid not null references public.estimate_labor_unit_defaults(id) on delete restrict,
  sort_order integer not null default 0,
  quantity numeric(14,3) not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estimate_assembly_items_unique unique (assembly_id, pricing_library_item_id)
);

create index if not exists estimate_assembly_items_assembly_idx on public.estimate_assembly_items(assembly_id, sort_order);

alter table public.estimate_assemblies enable row level security;
alter table public.estimate_assembly_items enable row level security;

drop policy if exists "Assemblies read" on public.estimate_assemblies;
drop policy if exists "Assemblies manage" on public.estimate_assemblies;
create policy "Assemblies read" on public.estimate_assemblies
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Assemblies manage" on public.estimate_assemblies
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Assembly items read" on public.estimate_assembly_items;
drop policy if exists "Assembly items manage" on public.estimate_assembly_items;
create policy "Assembly items read" on public.estimate_assembly_items
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Assembly items manage" on public.estimate_assembly_items
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

grant select, insert, update, delete on public.estimate_assemblies to anon, authenticated;
grant select, insert, update, delete on public.estimate_assembly_items to anon, authenticated;

alter table public.estimate_items
  add column if not exists source_assembly_id uuid references public.estimate_assemblies(id) on delete set null,
  add column if not exists source_assembly_item_id uuid references public.estimate_assembly_items(id) on delete set null,
  add column if not exists assembly_name_snapshot text;

create index if not exists estimate_items_source_assembly_idx on public.estimate_items(source_assembly_id, source_assembly_item_id);

create or replace function public.set_estimate_item_financials()
returns trigger
language plpgsql
as $$
declare
  v_quantity numeric(14,3);
  v_material_per_unit numeric(14,2);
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
  v_labor_rate := coalesce(new.labor_rate, 0);
  v_total_labor_hours := round((v_quantity * coalesce(new.labor_hours_per_unit, 0))::numeric, 3);
  v_total_labor_cost := round((v_total_labor_hours * v_labor_rate)::numeric, 2);
  v_equipment_cost := coalesce(new.equipment_cost, 0);

  new.material_cost_per_unit := v_material_per_unit;
  new.material_cost_total := round((v_material_per_unit * v_quantity)::numeric, 2);
  new.total_labor_hours := v_total_labor_hours;
  new.labor_rate := v_labor_rate;
  new.total_labor_cost := v_total_labor_cost;
  new.labor_hours := v_total_labor_hours;
  new.labor_cost := v_total_labor_cost;
  new.equipment_cost := round(v_equipment_cost, 2);

  v_line_revenue := round((coalesce(new.unit_price, 0) * v_quantity)::numeric, 2);
  v_cost_total := round((new.material_cost_total + new.total_labor_cost + new.equipment_cost)::numeric, 2);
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
  if new.section_name_snapshot is null and new.section_id is not null then
    select section_name into new.section_name_snapshot from public.estimate_sections where id = new.section_id;
  end if;
  if new.assembly_name_snapshot is null and new.source_assembly_id is not null then
    select name into new.assembly_name_snapshot from public.estimate_assemblies where id = new.source_assembly_id;
  end if;

  return new;
end;
$$;

create or replace function public.insert_assembly_into_estimate(
  p_estimate_id uuid,
  p_assembly_id uuid,
  p_section_name text default null
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estimate_type text;
  v_section_id uuid := gen_random_uuid();
  v_section_name text;
begin
  if p_estimate_id is null or p_assembly_id is null then
    raise exception using errcode = 'P0001', message = 'Estimate and assembly ids are required.';
  end if;

  select estimate_type
  into v_estimate_type
  from public.estimates
  where id = p_estimate_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate not found.';
  end if;

  insert into public.estimate_sections (id, estimate_id, section_name, sort_order)
  values (
    v_section_id,
    p_estimate_id,
    coalesce(nullif(trim(p_section_name), ''), (select name from public.estimate_assemblies where id = p_assembly_id)),
    coalesce((select coalesce(max(sort_order), -1) + 1 from public.estimate_sections where estimate_id = p_estimate_id), 0)
  );

  insert into public.estimate_items (
    estimate_id,
    section_id,
    pricing_library_item_id,
    category,
    service,
    description,
    specification,
    quantity,
    unit,
    material_cost_per_unit,
    labor_hours_per_unit,
    labor_rate,
    equipment_cost,
    unit_price,
    source_assembly_id,
    source_assembly_item_id,
    assembly_name_snapshot,
    sort_order
  )
  select
    p_estimate_id,
    v_section_id,
    pl.id,
    pl.service,
    pl.service,
    pl.description,
    pl.specification,
    ai.quantity,
    pl.unit,
    pl.material_cost_per_unit,
    pl.labor_hours_per_unit,
    pl.labor_rate,
    pl.equipment_cost_per_unit,
    pl.unit_price,
    p_assembly_id,
    ai.id,
    (select name from public.estimate_assemblies where id = p_assembly_id),
    ai.sort_order
  from public.estimate_assembly_items as ai
  join public.estimate_labor_unit_defaults as pl on pl.id = ai.pricing_library_item_id
  where ai.assembly_id = p_assembly_id
    and pl.estimate_type = v_estimate_type
  order by ai.sort_order;

  perform public.recalculate_estimate_totals(p_estimate_id);
end;
$$;

grant execute on function public.insert_assembly_into_estimate(uuid, uuid, text) to anon, authenticated;

commit;
