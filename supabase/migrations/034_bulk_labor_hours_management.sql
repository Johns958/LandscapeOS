-- LandscapeOS Estimating Platform - Bulk Labor Hours management
-- Adds grouped labor-hour RPCs and transactional bulk update with history batching.

begin;

alter table public.pricing_library_history
  add column if not exists batch_id uuid;

create index if not exists pricing_library_history_batch_idx
  on public.pricing_library_history(batch_id, changed_at desc);

create or replace function public.log_pricing_library_history()
returns trigger
language plpgsql
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_skip text;
begin
  v_skip := current_setting('app.skip_pricing_history_trigger', true);
  if coalesce(v_skip, '') = 'on' then
    return new;
  end if;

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

create or replace function public.get_pricing_labor_hour_groups(
  p_estimate_type text default null,
  p_item_filter text default null,
  p_size_filter text default null,
  p_unit_filter text default null,
  p_active_filter text default 'active',
  p_limit integer default 500
)
returns table(
  group_key text,
  estimate_type text,
  item text,
  size text,
  unit text,
  matching_records integer,
  current_labor_hours_per_unit numeric,
  min_labor_hours_per_unit numeric,
  max_labor_hours_per_unit numeric,
  mixed_values boolean,
  last_updated timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  with filtered as (
    select
      d.id,
      d.estimate_type,
      d.service,
      coalesce(d.specification, '') as specification,
      d.unit,
      d.labor_hours_per_unit,
      d.updated_at,
      public.normalize_text(d.service) as normalized_item,
      public.normalize_text(coalesce(d.specification, '')) as normalized_size,
      public.normalize_text(d.unit) as normalized_unit
    from public.estimate_labor_unit_defaults d
    where public.estimate_can_view_internal_costs()
      and (
        p_estimate_type is null
        or p_estimate_type = ''
        or d.estimate_type = p_estimate_type
      )
      and (
        p_active_filter = 'all'
        or (p_active_filter = 'active' and d.active)
        or (p_active_filter = 'inactive' and not d.active)
      )
      and (
        p_item_filter is null
        or p_item_filter = ''
        or public.normalize_text(d.service) = public.normalize_text(p_item_filter)
      )
      and (
        p_size_filter is null
        or p_size_filter = ''
        or public.normalize_text(coalesce(d.specification, '')) = public.normalize_text(p_size_filter)
      )
      and (
        p_unit_filter is null
        or p_unit_filter = ''
        or public.normalize_text(d.unit) = public.normalize_text(p_unit_filter)
      )
  )
  select
    concat_ws('|', f.estimate_type, f.normalized_item, f.normalized_size, f.normalized_unit) as group_key,
    f.estimate_type,
    min(f.service) as item,
    min(f.specification) as size,
    min(f.unit) as unit,
    count(*)::integer as matching_records,
    min(f.labor_hours_per_unit) as current_labor_hours_per_unit,
    min(f.labor_hours_per_unit) as min_labor_hours_per_unit,
    max(f.labor_hours_per_unit) as max_labor_hours_per_unit,
    (min(f.labor_hours_per_unit) is distinct from max(f.labor_hours_per_unit)) as mixed_values,
    max(f.updated_at) as last_updated
  from filtered f
  group by f.estimate_type, f.normalized_item, f.normalized_size, f.normalized_unit
  order by f.estimate_type, public.normalize_text(min(f.service)), public.normalize_text(min(f.specification)), public.normalize_text(min(f.unit))
  limit greatest(1, least(coalesce(p_limit, 500), 5000));
$$;

create or replace function public.bulk_update_pricing_labor_hours(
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
declare
  v_operation text := coalesce(lower(p_operation), 'set_exact');
  v_batch_id uuid := gen_random_uuid();
  v_target_count integer;
  v_mixed_groups integer;
  v_prev_min numeric;
  v_prev_max numeric;
  v_new_min numeric;
  v_new_max numeric;
begin
  if not public.estimate_can_view_internal_costs() then
    raise exception using errcode = '42501', message = 'Bulk labor-hour management is restricted.';
  end if;

  if p_value is null then
    raise exception using errcode = 'P0001', message = 'A bulk value is required.';
  end if;

  if v_operation not in ('set_exact', 'increase_percent', 'decrease_percent', 'add_fixed', 'subtract_fixed') then
    raise exception using errcode = 'P0001', message = 'Invalid bulk operation.';
  end if;

  if coalesce(array_length(p_group_keys, 1), 0) = 0
     and coalesce(nullif(trim(coalesce(p_estimate_type, '')), ''), '') = ''
     and coalesce(nullif(trim(coalesce(p_item_filter, '')), ''), '') = ''
     and coalesce(nullif(trim(coalesce(p_size_filter, '')), ''), '') = ''
     and coalesce(nullif(trim(coalesce(p_unit_filter, '')), ''), '') = '' then
    raise exception using errcode = 'P0001', message = 'Provide at least one scope selector for bulk updates.';
  end if;

  create temporary table if not exists tmp_bulk_labor_target (
    id uuid primary key,
    labor_hours_old numeric(14,3),
    labor_hours_new numeric(14,3),
    estimate_type text,
    normalized_item text,
    normalized_size text,
    normalized_unit text
  ) on commit drop;

  truncate table tmp_bulk_labor_target;

  insert into tmp_bulk_labor_target (id, labor_hours_old, labor_hours_new, estimate_type, normalized_item, normalized_size, normalized_unit)
  select
    d.id,
    d.labor_hours_per_unit,
    greatest(0,
      case v_operation
        when 'set_exact' then p_value
        when 'increase_percent' then d.labor_hours_per_unit * (1 + (p_value / 100))
        when 'decrease_percent' then d.labor_hours_per_unit * (1 - (p_value / 100))
        when 'add_fixed' then d.labor_hours_per_unit + p_value
        when 'subtract_fixed' then d.labor_hours_per_unit - p_value
        else d.labor_hours_per_unit
      end
    )::numeric(14,3),
    d.estimate_type,
    public.normalize_text(d.service),
    public.normalize_text(coalesce(d.specification, '')),
    public.normalize_text(d.unit)
  from public.estimate_labor_unit_defaults d
  where (
      p_estimate_type is null
      or p_estimate_type = ''
      or d.estimate_type = p_estimate_type
    )
    and (
      p_active_filter = 'all'
      or (p_active_filter = 'active' and d.active)
      or (p_active_filter = 'inactive' and not d.active)
    )
    and (
      p_item_filter is null
      or p_item_filter = ''
      or public.normalize_text(d.service) = public.normalize_text(p_item_filter)
    )
    and (
      p_size_filter is null
      or p_size_filter = ''
      or public.normalize_text(coalesce(d.specification, '')) = public.normalize_text(p_size_filter)
    )
    and (
      p_unit_filter is null
      or p_unit_filter = ''
      or public.normalize_text(d.unit) = public.normalize_text(p_unit_filter)
    )
    and (
      coalesce(array_length(p_group_keys, 1), 0) = 0
      or concat_ws('|', d.estimate_type, public.normalize_text(d.service), public.normalize_text(coalesce(d.specification, '')), public.normalize_text(d.unit)) = any(p_group_keys)
    );

  select count(*) into v_target_count from tmp_bulk_labor_target;
  if v_target_count = 0 then
    raise exception using errcode = 'P0002', message = 'No pricing records matched the selected scope.';
  end if;

  select count(*)::integer
  into v_mixed_groups
  from (
    select estimate_type, normalized_item, normalized_size, normalized_unit
    from tmp_bulk_labor_target
    group by estimate_type, normalized_item, normalized_size, normalized_unit
    having min(labor_hours_old) is distinct from max(labor_hours_old)
  ) mixed;

  if v_mixed_groups > 0 and not coalesce(p_confirm_mixed, false) then
    raise exception using errcode = 'P0001', message = 'Mixed labor-hour values are present. Confirm mixed replacement explicitly.';
  end if;

  select min(labor_hours_old), max(labor_hours_old), min(labor_hours_new), max(labor_hours_new)
  into v_prev_min, v_prev_max, v_new_min, v_new_max
  from tmp_bulk_labor_target;

  perform set_config('app.skip_pricing_history_trigger', 'on', true);

  update public.estimate_labor_unit_defaults d
  set labor_hours_per_unit = t.labor_hours_new,
      updated_by = auth.uid(),
      updated_at = now()
  from tmp_bulk_labor_target t
  where d.id = t.id
    and d.labor_hours_per_unit is distinct from t.labor_hours_new;

  insert into public.pricing_library_history (
    pricing_library_item_id,
    changed_by,
    change_reason,
    change_source,
    old_values,
    new_values,
    batch_id
  )
  select
    t.id,
    auth.uid(),
    nullif(trim(coalesce(p_change_reason, '')), ''),
    'Bulk Labor Hours',
    jsonb_build_object('labor_hours_per_unit', t.labor_hours_old),
    jsonb_build_object('labor_hours_per_unit', t.labor_hours_new),
    v_batch_id
  from tmp_bulk_labor_target t
  where t.labor_hours_old is distinct from t.labor_hours_new;

  affected_count := (
    select count(*)::integer
    from tmp_bulk_labor_target
    where labor_hours_old is distinct from labor_hours_new
  );
  batch_id := v_batch_id;
  mixed_group_count := v_mixed_groups;
  previous_min := v_prev_min;
  previous_max := v_prev_max;
  new_min := v_new_min;
  new_max := v_new_max;
  return next;
end;
$$;

revoke all on function public.get_pricing_labor_hour_groups(text, text, text, text, text, integer) from public;
grant execute on function public.get_pricing_labor_hour_groups(text, text, text, text, text, integer) to authenticated;

revoke all on function public.bulk_update_pricing_labor_hours(text, text, text, text, text, text[], text, numeric, text, boolean) from public;
grant execute on function public.bulk_update_pricing_labor_hours(text, text, text, text, text, text[], text, numeric, text, boolean) to authenticated;

commit;
