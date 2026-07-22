-- LandscapeOS Estimating Platform - estimate-level production tab
-- Adds non-destructive estimate-level labor/equipment planning.

begin;

alter table public.estimates
  add column if not exists adjusted_total_labor_hours numeric(14,3),
  add column if not exists crew_size integer,
  add column if not exists crew_labor_rate_per_hour numeric(14,2),
  add column if not exists total_labor_cost numeric(14,2),
  add column if not exists total_equipment_cost numeric(14,2);

update public.estimates
set adjusted_total_labor_hours = coalesce(adjusted_total_labor_hours, 0),
    crew_size = greatest(1, coalesce(crew_size, 1)),
    crew_labor_rate_per_hour = coalesce(crew_labor_rate_per_hour, 0),
    total_labor_cost = coalesce(total_labor_cost, 0),
    total_equipment_cost = coalesce(total_equipment_cost, 0)
where adjusted_total_labor_hours is null
   or crew_size is null
   or crew_labor_rate_per_hour is null
   or total_labor_cost is null
   or total_equipment_cost is null;

alter table public.estimates
  alter column adjusted_total_labor_hours set default 0,
  alter column crew_size set default 1,
  alter column crew_labor_rate_per_hour set default 0,
  alter column total_labor_cost set default 0,
  alter column total_equipment_cost set default 0;

create table if not exists public.estimate_equipment_rows (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  equipment_name text not null,
  days numeric(14,3) not null default 0,
  daily_rate numeric(14,2) not null default 0,
  total_cost numeric(14,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists estimate_equipment_rows_estimate_idx
  on public.estimate_equipment_rows(estimate_id, sort_order);

create or replace function public.set_estimate_equipment_row_total()
returns trigger
language plpgsql
as $$
begin
  new.days := greatest(coalesce(new.days, 0), 0);
  new.daily_rate := greatest(coalesce(new.daily_rate, 0), 0);
  new.total_cost := round((new.days * new.daily_rate)::numeric, 2);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists estimate_equipment_rows_set_total on public.estimate_equipment_rows;
create trigger estimate_equipment_rows_set_total
before insert or update on public.estimate_equipment_rows
for each row execute function public.set_estimate_equipment_row_total();

create or replace function public.recalculate_estimate_totals(p_estimate_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_subtotal numeric(14,2);
  v_discount numeric(14,2);
  v_overhead_percent numeric(8,2);
  v_profit_percent numeric(8,2);
  v_tax_percent numeric(8,2);
  v_overhead numeric(14,2);
  v_profit numeric(14,2);
  v_tax numeric(14,2);
  v_total numeric(14,2);
  v_labor_total numeric(14,2);
  v_equipment_total numeric(14,2);
begin
  select
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_subtotal
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  select
    coalesce(e.discount_amount, 0),
    coalesce(e.overhead_percent, 0),
    coalesce(e.profit_percent, 0),
    coalesce(e.tax_percent, 0),
    coalesce(e.total_labor_cost, 0)
  into v_discount, v_overhead_percent, v_profit_percent, v_tax_percent, v_labor_total
  from public.estimates as e
  where e.id = p_estimate_id
  for update;

  select
    coalesce(sum(eq.total_cost), 0)::numeric(14,2)
  into v_equipment_total
  from public.estimate_equipment_rows as eq
  where eq.estimate_id = p_estimate_id;

  v_overhead := round(((v_subtotal - v_discount) * v_overhead_percent / 100)::numeric, 2);
  v_profit := round(((v_subtotal - v_discount + v_overhead) * v_profit_percent / 100)::numeric, 2);
  v_tax := round(((v_subtotal - v_discount + v_overhead + v_profit) * v_tax_percent / 100)::numeric, 2);
  v_total := round((v_subtotal - v_discount + v_overhead + v_profit + v_tax)::numeric, 2);

  update public.estimates
  set subtotal = v_subtotal,
      overhead_amount = v_overhead,
      profit_amount = v_profit,
      tax_amount = v_tax,
      total_price = v_total,
      total_labor_cost = v_labor_total,
      total_equipment_cost = v_equipment_total,
      updated_at = now()
  where id = p_estimate_id;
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
    coalesce((
      select e.total_labor_cost
      from public.estimates as e
      where e.id = p_estimate_id
    ), 0)::numeric(14,2),
    coalesce((
      select sum(eq.total_cost)
      from public.estimate_equipment_rows as eq
      where eq.estimate_id = p_estimate_id
    ), coalesce((
      select e.total_equipment_cost
      from public.estimates as e
      where e.id = p_estimate_id
    ), 0))::numeric(14,2),
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_material, v_labor, v_equipment, v_revenue
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  v_cost_total := round((v_material + v_labor + v_equipment)::numeric, 2);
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

revoke all on function public.get_estimate_internal_totals(uuid) from public;
grant execute on function public.get_estimate_internal_totals(uuid) to authenticated;

revoke all on function public.recalculate_estimate_totals(uuid) from public;
grant execute on function public.recalculate_estimate_totals(uuid) to authenticated;

commit;
