-- LandscapeOS Estimating Platform - fix production labor + overhead formula chain
-- Keeps existing data intact and updates recalculation logic only.

begin;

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
  v_adjusted_labor_hours numeric(14,3);
  v_crew_size integer;
  v_crew_rate numeric(14,2);
  v_labor_total numeric(14,2);
  v_equipment_total numeric(14,2);
  v_overhead_hourly_rate numeric(14,2);
  v_total_overhead_cost numeric(14,2);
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
    greatest(coalesce(e.adjusted_total_labor_hours, 0), 0),
    case
      when coalesce(e.adjusted_total_labor_hours, 0) > 0 then greatest(coalesce(e.crew_size, 1), 1)
      else greatest(coalesce(e.crew_size, 0), 0)
    end,
    greatest(coalesce(e.crew_labor_rate_per_hour, 0), 0),
    greatest(coalesce(e.overhead_hourly_rate, 0), 0)
  into v_discount, v_overhead_percent, v_profit_percent, v_tax_percent, v_adjusted_labor_hours, v_crew_size, v_crew_rate, v_overhead_hourly_rate
  from public.estimates as e
  where e.id = p_estimate_id
  for update;

  -- adjusted_total_labor_hours already includes crew size.
  v_labor_total := round((v_adjusted_labor_hours * v_crew_rate)::numeric, 2);
  v_total_overhead_cost := round((v_adjusted_labor_hours * v_overhead_hourly_rate)::numeric, 2);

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
      adjusted_total_labor_hours = v_adjusted_labor_hours,
      crew_size = v_crew_size,
      crew_labor_rate_per_hour = v_crew_rate,
      total_labor_cost = v_labor_total,
      total_equipment_cost = v_equipment_total,
      overhead_hours = v_adjusted_labor_hours,
      total_overhead_cost = v_total_overhead_cost,
      updated_at = now()
  where id = p_estimate_id;
end;
$$;

revoke all on function public.recalculate_estimate_totals(uuid) from public;
grant execute on function public.recalculate_estimate_totals(uuid) to authenticated;

commit;
