-- Migration 044: Permanent Pricing Library item_code business identifiers
-- Adds immutable item_code values with deterministic backfill and per-prefix monotonic counters.

begin;

create table if not exists public.pricing_item_code_prefix_map (
  service_normalized text primary key,
  prefix text not null check (prefix ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);

insert into public.pricing_item_code_prefix_map (service_normalized, prefix)
values
  ('tree', 'TRE'),
  ('shrub', 'SHR'),
  ('perennial', 'PER'),
  ('ornamental grass', 'OGR'),
  ('groundcover', 'GRC'),
  ('annual', 'ANN'),
  ('mulch', 'MUL'),
  ('topsoil', 'TOP'),
  ('compost', 'COM'),
  ('seed', 'SEE'),
  ('sod', 'SOD'),
  ('paver', 'PAV'),
  ('retaining wall', 'RET'),
  ('boulder', 'BOU'),
  ('decorative stone', 'DST'),
  ('river rock', 'RRK'),
  ('drain pipe', 'DRN'),
  ('catch basin', 'CAT'),
  ('irrigation', 'IRR'),
  ('mowing', 'MOW'),
  ('snow removal', 'SNW')
on conflict (service_normalized)
do update set prefix = excluded.prefix;

create table if not exists public.pricing_item_code_counters (
  prefix text primary key check (prefix ~ '^[A-Z]{3}$'),
  last_number integer not null check (last_number >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.pricing_item_code_backfill_reports (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  existing_records integer not null,
  assigned_codes integer not null,
  duplicate_conflicts integer not null,
  unresolved_records integer not null,
  notes text null
);

create or replace function public.resolve_pricing_item_code_prefix(p_service text)
returns text
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    (
      select m.prefix
      from public.pricing_item_code_prefix_map as m
      where m.service_normalized = public.normalize_text(p_service)
      limit 1
    ),
    'GEN'
  );
$$;

create or replace function public.format_pricing_item_code(p_prefix text, p_number integer)
returns text
language sql
immutable
as $$
  select upper(coalesce(p_prefix, 'GEN')) || '-' || lpad(greatest(coalesce(p_number, 0), 0)::text, 6, '0');
$$;

create or replace function public.next_pricing_item_code(p_service text)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_prefix text;
  v_next integer;
begin
  v_prefix := public.resolve_pricing_item_code_prefix(p_service);

  insert into public.pricing_item_code_counters (prefix, last_number, updated_at)
  values (v_prefix, 1, now())
  on conflict (prefix)
  do update
    set last_number = public.pricing_item_code_counters.last_number + 1,
        updated_at = now()
  returning last_number into v_next;

  return public.format_pricing_item_code(v_prefix, v_next);
end;
$$;

alter table public.estimate_labor_unit_defaults
  add column if not exists item_code text;

-- Normalize any previously set values into uppercase canonical form.
update public.estimate_labor_unit_defaults
set item_code = upper(trim(item_code))
where item_code is not null;

-- Resolve pre-existing duplicate valid item codes by clearing non-canonical rows;
-- these rows will be re-assigned deterministically in the backfill step below.
with ranked_duplicates as (
  select
    d.id,
    row_number() over (
      partition by d.item_code
      order by coalesce(d.created_at, d.updated_at, '1970-01-01'::timestamptz), d.id
    ) as duplicate_rank
  from public.estimate_labor_unit_defaults as d
  where d.item_code ~ '^[A-Z]{3}-[0-9]{6}$'
)
update public.estimate_labor_unit_defaults as d
set item_code = null
from ranked_duplicates as r
where d.id = r.id
  and r.duplicate_rank > 1;

-- Seed counters from any valid pre-existing item codes.
insert into public.pricing_item_code_counters (prefix, last_number, updated_at)
select
  split_part(d.item_code, '-', 1) as prefix,
  max((regexp_match(split_part(d.item_code, '-', 2), '^([0-9]{6})$'))[1]::integer) as last_number,
  now()
from public.estimate_labor_unit_defaults as d
where d.item_code ~ '^[A-Z]{3}-[0-9]{6}$'
group by split_part(d.item_code, '-', 1)
on conflict (prefix)
do update
  set last_number = greatest(public.pricing_item_code_counters.last_number, excluded.last_number),
      updated_at = now();

-- Deterministic backfill for null/invalid item_code values.
with existing_max as (
  select
    split_part(d.item_code, '-', 1) as prefix,
    max((regexp_match(split_part(d.item_code, '-', 2), '^([0-9]{6})$'))[1]::integer) as max_number
  from public.estimate_labor_unit_defaults as d
  where d.item_code ~ '^[A-Z]{3}-[0-9]{6}$'
  group by split_part(d.item_code, '-', 1)
),
rows_to_assign as (
  select
    d.id,
    public.resolve_pricing_item_code_prefix(d.service) as prefix,
    row_number() over (
      partition by public.resolve_pricing_item_code_prefix(d.service)
      order by coalesce(d.created_at, d.updated_at, '1970-01-01'::timestamptz), d.id
    )::integer as sequence_number
  from public.estimate_labor_unit_defaults as d
  where d.item_code is null
    or d.item_code !~ '^[A-Z]{3}-[0-9]{6}$'
),
assigned_codes as (
  select
    r.id,
    r.prefix,
    coalesce(e.max_number, 0) + r.sequence_number as numeric_value,
    public.format_pricing_item_code(r.prefix, coalesce(e.max_number, 0) + r.sequence_number) as generated_code
  from rows_to_assign as r
  left join existing_max as e
    on e.prefix = r.prefix
)
update public.estimate_labor_unit_defaults as d
set item_code = a.generated_code,
    updated_at = coalesce(d.updated_at, now())
from assigned_codes as a
where d.id = a.id;

-- Re-seed counters to latest values after backfill.
insert into public.pricing_item_code_counters (prefix, last_number, updated_at)
select
  split_part(d.item_code, '-', 1) as prefix,
  max((regexp_match(split_part(d.item_code, '-', 2), '^([0-9]{6})$'))[1]::integer) as last_number,
  now()
from public.estimate_labor_unit_defaults as d
where d.item_code ~ '^[A-Z]{3}-[0-9]{6}$'
group by split_part(d.item_code, '-', 1)
on conflict (prefix)
do update
  set last_number = greatest(public.pricing_item_code_counters.last_number, excluded.last_number),
      updated_at = now();

insert into public.pricing_item_code_backfill_reports (
  existing_records,
  assigned_codes,
  duplicate_conflicts,
  unresolved_records,
  notes
)
select
  stats.existing_records,
  stats.assigned_codes,
  stats.duplicate_conflicts,
  stats.unresolved_records,
  case
    when stats.duplicate_conflicts = 0 and stats.unresolved_records = 0 then 'Backfill completed with no conflicts.'
    else 'Backfill requires manual review.'
  end as notes
from (
  select
    (select count(*) from public.estimate_labor_unit_defaults) as existing_records,
    (select count(*) from public.estimate_labor_unit_defaults where item_code ~ '^[A-Z]{3}-[0-9]{6}$') as assigned_codes,
    (
      select coalesce(sum(code_counts.count_per_code - 1), 0)::integer
      from (
        select d.item_code, count(*) as count_per_code
        from public.estimate_labor_unit_defaults as d
        where d.item_code is not null
        group by d.item_code
        having count(*) > 1
      ) as code_counts
    ) as duplicate_conflicts,
    (select count(*) from public.estimate_labor_unit_defaults where item_code is null or item_code !~ '^[A-Z]{3}-[0-9]{6}$') as unresolved_records
) as stats;

alter table public.estimate_labor_unit_defaults
  drop constraint if exists estimate_labor_unit_defaults_item_code_format_ck;

alter table public.estimate_labor_unit_defaults
  add constraint estimate_labor_unit_defaults_item_code_format_ck
  check (item_code ~ '^[A-Z]{3}-[0-9]{6}$');

create unique index if not exists estimate_labor_defaults_item_code_uidx
  on public.estimate_labor_unit_defaults(item_code);

create index if not exists estimate_labor_defaults_item_code_idx
  on public.estimate_labor_unit_defaults(item_code);

alter table public.estimate_labor_unit_defaults
  alter column item_code set not null;

create or replace function public.guard_pricing_item_code_immutability()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.item_code is null or btrim(new.item_code) = '' then
      new.item_code := public.next_pricing_item_code(new.service);
    else
      new.item_code := upper(btrim(new.item_code));
    end if;

    if new.item_code !~ '^[A-Z]{3}-[0-9]{6}$' then
      raise exception using errcode = 'P0001', message = 'Item code format is invalid.';
    end if;

    return new;
  end if;

  if new.item_code is distinct from old.item_code then
    raise exception using errcode = 'P0001', message = 'Item code is immutable and cannot be changed.';
  end if;

  return new;
end;
$$;

drop trigger if exists estimate_labor_defaults_item_code_guard on public.estimate_labor_unit_defaults;

create trigger estimate_labor_defaults_item_code_guard
before insert or update of item_code on public.estimate_labor_unit_defaults
for each row
execute function public.guard_pricing_item_code_immutability();

create or replace function public.item_code_matches_query(p_item_code text, p_query text)
returns boolean
language plpgsql
immutable
as $$
declare
  v_code text := upper(coalesce(p_item_code, ''));
  v_query text := upper(coalesce(p_query, ''));
  v_query_alnum text := regexp_replace(v_query, '[^A-Z0-9]', '', 'g');
  v_query_digits text := regexp_replace(v_query, '[^0-9]', '', 'g');
  v_query_prefix text := regexp_replace(v_query, '[^A-Z]', '', 'g');
  v_code_prefix text;
  v_code_digits text;
  v_code_numeric text;
  v_query_numeric text;
begin
  if v_query_alnum = '' then
    return false;
  end if;

  if replace(v_code, '-', '') like '%' || v_query_alnum || '%' then
    return true;
  end if;

  if v_code !~ '^[A-Z]{3}-[0-9]{6}$' then
    return false;
  end if;

  v_code_prefix := split_part(v_code, '-', 1);
  v_code_digits := split_part(v_code, '-', 2);
  v_code_numeric := coalesce(nullif(regexp_replace(v_code_digits, '^0+', ''), ''), '0');

  if v_query_digits <> '' then
    v_query_numeric := coalesce(nullif(regexp_replace(v_query_digits, '^0+', ''), ''), '0');

    if v_query_prefix <> '' and v_query_prefix = v_code_prefix and v_query_numeric = v_code_numeric then
      return true;
    end if;

    if v_query_prefix = '' and v_query_numeric = v_code_numeric then
      return true;
    end if;
  end if;

  return false;
end;
$$;

drop function if exists public.search_pricing_library(
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  integer,
  boolean
);

create or replace function public.search_pricing_library(
  p_estimate_type text,
  p_query text default null,
  p_service_filter text default null,
  p_category_filter text default null,
  p_supplier_filter text default null,
  p_manufacturer_filter text default null,
  p_active_filter text default 'active',
  p_quick_filter text default 'all',
  p_limit integer default 50,
  p_include_needs_review boolean default false
)
returns table (
  id uuid,
  item_code text,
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
  pricing_status text,
  pricing_reviewed_at timestamptz,
  updated_at timestamptz,
  supplier text,
  manufacturer text,
  estimate_type text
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
        or public.normalize_text(d.supplier) like '%' || public.normalize_text(p_query) || '%'
        or public.normalize_text(d.manufacturer) like '%' || public.normalize_text(p_query) || '%'
        or public.item_code_matches_query(d.item_code, p_query)
      )
      and (
        p_category_filter is null
        or p_category_filter = ''
        or public.normalize_text(d.service) = public.normalize_text(p_category_filter)
      )
      and (
        p_supplier_filter is null
        or p_supplier_filter = ''
        or public.normalize_text(d.supplier) like '%' || public.normalize_text(p_supplier_filter) || '%'
      )
      and (
        p_manufacturer_filter is null
        or p_manufacturer_filter = ''
        or public.normalize_text(d.manufacturer) like '%' || public.normalize_text(p_manufacturer_filter) || '%'
      )
      and (
        p_include_needs_review
        or coalesce(d.pricing_status, 'Needs Review') <> 'Needs Review'
      )
  )
  select
    b.id,
    b.item_code,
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
    b.pricing_status,
    b.pricing_reviewed_at,
    b.updated_at,
    b.supplier,
    b.manufacturer,
    b.estimate_type
  from base as b
  where (
    coalesce(lower(p_quick_filter), 'all') = 'all'
    or (lower(p_quick_filter) = 'favorites' and b.favorite)
    or (lower(p_quick_filter) = 'most used' and b.usage_count > 0)
    or (lower(p_quick_filter) = 'recently used' and b.last_used_at is not null)
    or (lower(p_quick_filter) = 'active' and b.active)
    or (lower(p_quick_filter) = 'inactive' and not b.active)
    or (lower(p_quick_filter) = 'needs review' and coalesce(b.pricing_status, 'Needs Review') = 'Needs Review')
  )
  order by
    b.favorite desc,
    b.usage_count desc,
    b.last_used_at desc nulls last,
    public.normalize_text(b.description),
    b.updated_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

revoke all on function public.search_pricing_library(text, text, text, text, text, text, text, text, integer, boolean) from public;
grant execute on function public.search_pricing_library(text, text, text, text, text, text, text, text, integer, boolean) to anon, authenticated;

drop function if exists public.upsert_pricing_library_item(
  uuid,
  text,
  text,
  text,
  text,
  text,
  numeric,
  numeric,
  numeric,
  numeric,
  numeric,
  boolean,
  boolean,
  text,
  text,
  boolean
);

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
returns table(item_id uuid, item_code text, resolution text)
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
    returning id, estimate_labor_unit_defaults.item_code, 'updated'::text into item_id, item_code, resolution;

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
      select d.item_code into item_code
      from public.estimate_labor_unit_defaults as d
      where d.id = v_existing_id;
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
      returning id, estimate_labor_unit_defaults.item_code into item_id, item_code;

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
  returning id, estimate_labor_unit_defaults.item_code into item_id, item_code;

  resolution := case when v_resolution = 'save_variation' then 'save_variation' else 'created' end;
  return next;
end;
$$;

revoke all on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) from public;
grant execute on function public.upsert_pricing_library_item(uuid, text, text, text, text, text, numeric, numeric, numeric, numeric, numeric, boolean, boolean, text, text, boolean) to anon, authenticated;

commit;
