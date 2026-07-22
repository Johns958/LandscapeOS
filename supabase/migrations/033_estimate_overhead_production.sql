-- LandscapeOS Estimating Platform - production overhead support
-- Adds estimate-level overhead fields and includes overhead in internal profitability totals.

begin;

alter table public.estimates
  add column if not exists overhead_method text,
  add column if not exists overhead_hours numeric(14,3),
  add column if not exists overhead_percentage numeric(8,2),
  add column if not exists overhead_hourly_rate numeric(14,2),
  add column if not exists total_overhead_cost numeric(14,2);

update public.estimates
set overhead_method = coalesce(nullif(trim(coalesce(overhead_method, '')), ''), 'Manual Hours'),
    overhead_hours = greatest(coalesce(overhead_hours, 0), 0),
    overhead_percentage = greatest(coalesce(overhead_percentage, 0), 0),
    overhead_hourly_rate = greatest(coalesce(overhead_hourly_rate, 0), 0),
    total_overhead_cost = greatest(coalesce(total_overhead_cost, 0), 0)
where overhead_method is null
   or overhead_hours is null
   or overhead_percentage is null
   or overhead_hourly_rate is null
   or total_overhead_cost is null;

alter table public.estimates
  alter column overhead_method set default 'Manual Hours',
  alter column overhead_hours set default 0,
  alter column overhead_percentage set default 0,
  alter column overhead_hourly_rate set default 0,
  alter column total_overhead_cost set default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'estimates'
      and c.conname = 'estimates_overhead_method_ck'
  ) then
    alter table public.estimates
      add constraint estimates_overhead_method_ck
      check (overhead_method in ('Manual Hours', 'Percentage of Labor Hours'));
  end if;
end $$;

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
  v_overhead numeric(14,2);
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
    coalesce((
      select e.total_overhead_cost
      from public.estimates as e
      where e.id = p_estimate_id
    ), 0)::numeric(14,2),
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_material, v_labor, v_equipment, v_overhead, v_revenue
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  v_cost_total := round((v_material + v_labor + v_equipment + v_overhead)::numeric, 2);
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

commit;
