-- Migration 043: Pricing status review workflow for Pricing Library
-- Adds pricing_status and extends search RPC so Needs Review items are excluded by default in estimate workflows.

begin;

alter table public.estimate_labor_unit_defaults
  add column if not exists pricing_status text not null default 'Needs Review';

alter table public.estimate_labor_unit_defaults
  add column if not exists pricing_reviewed_at timestamptz null;

update public.estimate_labor_unit_defaults
set pricing_status = case
  when coalesce(active, true) = false then 'Inactive'
  when coalesce(active, true) = true then 'Active'
  else 'Needs Review'
end
where pricing_status is null
   or pricing_status not in ('Needs Review', 'Active', 'Inactive');

update public.estimate_labor_unit_defaults
set pricing_reviewed_at = coalesce(pricing_reviewed_at, updated_at, now())
where pricing_status in ('Active', 'Inactive');

alter table public.estimate_labor_unit_defaults
  drop constraint if exists estimate_labor_unit_defaults_pricing_status_ck;

alter table public.estimate_labor_unit_defaults
  add constraint estimate_labor_unit_defaults_pricing_status_ck
  check (pricing_status in ('Needs Review', 'Active', 'Inactive'));

create index if not exists estimate_labor_defaults_pricing_status_idx
  on public.estimate_labor_unit_defaults(estimate_type, pricing_status, active, updated_at desc);

create index if not exists estimate_labor_defaults_pricing_reviewed_at_idx
  on public.estimate_labor_unit_defaults(pricing_reviewed_at);

create or replace function public.sync_pricing_library_status_active()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.pricing_status is null then
      if coalesce(new.active, true) = false then
        new.pricing_status := 'Inactive';
      elsif new.pricing_reviewed_at is not null then
        new.pricing_status := 'Active';
      else
        new.pricing_status := 'Needs Review';
      end if;
    end if;

    new.active := (new.pricing_status <> 'Inactive');
    return new;
  end if;

  if new.pricing_status is distinct from old.pricing_status then
    new.active := (new.pricing_status <> 'Inactive');
    if new.pricing_status in ('Active', 'Inactive') then
      new.pricing_reviewed_at := coalesce(new.pricing_reviewed_at, new.updated_at, now());
    end if;
    return new;
  end if;

  if new.active is distinct from old.active then
    if coalesce(new.active, true) = false then
      new.pricing_status := 'Inactive';
      new.pricing_reviewed_at := coalesce(new.pricing_reviewed_at, new.updated_at, now());
    elsif old.pricing_status = 'Inactive' then
      new.pricing_status := 'Active';
      new.pricing_reviewed_at := coalesce(new.pricing_reviewed_at, new.updated_at, now());
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists estimate_labor_defaults_sync_status_active on public.estimate_labor_unit_defaults;

create trigger estimate_labor_defaults_sync_status_active
before insert or update on public.estimate_labor_unit_defaults
for each row
execute function public.sync_pricing_library_status_active();

-- Ensure idempotent replacement when function return shape changes.
-- Keep only the canonical 10-arg version used by current callers.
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

drop function if exists public.search_pricing_library(
  text,
  text,
  text,
  text,
  text,
  integer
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

commit;
