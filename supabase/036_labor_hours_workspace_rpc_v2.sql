-- LandscapeOS Estimating Platform - Labor Hours Workspace RPC wrappers
-- Idempotent follow-up migration for protected bulk labor-hour updates.

begin;

create or replace function public.bulk_update_pricing_labor_hours_v2(
  p_estimate_type text default null,
  p_item_filter text default null,
  p_size_filter text default null,
  p_unit_filter text default null,
  p_active_filter text default 'active',
  p_group_keys text[] default null,
  p_operation text default 'set_exact',
  p_value numeric default null,
  p_change_reason text default null,
  p_confirm_mixed boolean default false
)
returns table(
  affected_count integer,
  batch_id uuid,
  mixed_group_count integer,
  previous_min numeric,
  previous_max numeric,
  new_min numeric,
  new_max numeric
)
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not public.pricing_library_access_allowed() or not public.estimate_can_view_internal_costs() then
    raise exception using errcode = '42501', message = 'Bulk labor-hour management is restricted.';
  end if;

  return query
  select
    result.affected_count,
    result.batch_id,
    result.mixed_group_count,
    result.previous_min,
    result.previous_max,
    result.new_min,
    result.new_max
  from public.bulk_update_pricing_labor_hours(
    p_estimate_type,
    p_item_filter,
    p_size_filter,
    p_unit_filter,
    p_active_filter,
    p_group_keys,
    p_operation,
    p_value,
    p_change_reason,
    p_confirm_mixed
  ) as result;
end;
$$;

revoke all on function public.bulk_update_pricing_labor_hours_v2(text, text, text, text, text, text[], text, numeric, text, boolean) from public;
grant execute on function public.bulk_update_pricing_labor_hours_v2(text, text, text, text, text, text[], text, numeric, text, boolean) to authenticated;

commit;
