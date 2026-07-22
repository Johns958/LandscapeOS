-- Migration 051: Pricing Library enterprise search and filtering (PL-2)
-- Adds additive ranked search RPC and supporting indexes without removing existing search paths.

begin;

create extension if not exists pg_trgm;

alter table public.estimate_labor_unit_defaults
  add column if not exists item_code text;

create index if not exists estimate_labor_defaults_item_code_prefix_idx
  on public.estimate_labor_unit_defaults (item_code text_pattern_ops);

create index if not exists estimate_labor_defaults_service_trgm_idx
  on public.estimate_labor_unit_defaults using gin (service gin_trgm_ops);

create index if not exists estimate_labor_defaults_description_trgm_idx
  on public.estimate_labor_unit_defaults using gin (description gin_trgm_ops);

create index if not exists estimate_labor_defaults_specification_trgm_idx
  on public.estimate_labor_unit_defaults using gin (specification gin_trgm_ops);

create index if not exists estimate_labor_defaults_supplier_trgm_idx
  on public.estimate_labor_unit_defaults using gin (supplier gin_trgm_ops);

create index if not exists estimate_labor_defaults_manufacturer_trgm_idx
  on public.estimate_labor_unit_defaults using gin (manufacturer gin_trgm_ops);

create index if not exists pricing_taxonomy_categories_name_trgm_idx
  on public.pricing_taxonomy_categories using gin (name gin_trgm_ops);

create index if not exists pricing_taxonomy_subcategories_name_trgm_idx
  on public.pricing_taxonomy_subcategories using gin (name gin_trgm_ops);

create index if not exists pricing_taxonomy_item_groups_name_trgm_idx
  on public.pricing_taxonomy_item_groups using gin (name gin_trgm_ops);

create index if not exists pricing_library_production_assignments_mode_idx
  on public.pricing_library_production_assignments (profile_mode, production_template_id);

create or replace function public.search_pricing_library_enterprise(
  p_query text default null,
  p_estimate_type text default null,
  p_category_id uuid default null,
  p_subcategory_id uuid default null,
  p_item_group_id uuid default null,
  p_unassigned_only boolean default false,
  p_active_filter text default 'all',
  p_review_status_filter text default 'all',
  p_favorite_filter text default 'all',
  p_production_mode_filter text default 'all',
  p_supplier_filter text default null,
  p_manufacturer_filter text default null,
  p_sort_by text default 'updated_at',
  p_sort_dir text default 'desc',
  p_page integer default 1,
  p_page_size integer default 50
)
returns table (
  id uuid,
  item_code text,
  estimate_type text,
  service text,
  description text,
  specification text,
  unit text,
  supplier text,
  manufacturer text,
  active boolean,
  favorite boolean,
  pricing_status text,
  pricing_reviewed_at timestamptz,
  material_cost_per_unit numeric,
  labor_hours_per_unit numeric,
  labor_rate numeric,
  equipment_cost_per_unit numeric,
  unit_price numeric,
  usage_count integer,
  last_used_at timestamptz,
  updated_at timestamptz,
  taxonomy_category_id uuid,
  taxonomy_category_name text,
  taxonomy_subcategory_id uuid,
  taxonomy_subcategory_name text,
  taxonomy_item_group_id uuid,
  taxonomy_item_group_name text,
  legacy_group_name text,
  group_source text,
  production_assignment_mode text,
  match_rank integer,
  total_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  with params as (
    select
      nullif(trim(p_query), '') as q_raw,
      public.normalize_text(nullif(trim(p_query), '')) as q_norm,
      upper(nullif(trim(p_query), '')) as q_up,
      greatest(coalesce(p_page, 1), 1) as page_number,
      greatest(1, least(coalesce(p_page_size, 50), 200)) as page_size,
      case when lower(coalesce(p_sort_dir, 'desc')) = 'asc' then 'asc' else 'desc' end as sort_dir,
      lower(coalesce(p_sort_by, 'updated_at')) as sort_by
  ),
  base as (
    select
      d.id,
      d.item_code,
      d.estimate_type,
      d.service,
      d.description,
      d.specification,
      d.unit,
      d.supplier,
      d.manufacturer,
      d.active,
      d.favorite,
      d.pricing_status,
      d.pricing_reviewed_at,
      d.material_cost_per_unit,
      d.labor_hours_per_unit,
      d.labor_rate,
      d.equipment_cost_per_unit,
      d.unit_price,
      d.usage_count,
      d.last_used_at,
      d.updated_at,
      c.id as taxonomy_category_id,
      c.name as taxonomy_category_name,
      s.id as taxonomy_subcategory_id,
      s.name as taxonomy_subcategory_name,
      g.id as taxonomy_item_group_id,
      g.name as taxonomy_item_group_name,
      case when g.id is null then coalesce(d.service, 'Unassigned Item') else null end as legacy_group_name,
      case when g.id is null then 'legacy_unassigned' else 'taxonomy' end as group_source,
      coalesce(
        a.profile_mode,
        case when cp.pricing_library_item_id is not null then 'custom' else 'none' end,
        'none'
      ) as production_assignment_mode
    from public.estimate_labor_unit_defaults d
    left join public.pricing_taxonomy_item_group_assignments ia
      on ia.pricing_library_item_id = d.id
    left join public.pricing_taxonomy_item_groups g
      on g.id = ia.item_group_id
    left join public.pricing_taxonomy_subcategories s
      on s.id = g.subcategory_id
    left join public.pricing_taxonomy_categories c
      on c.id = s.category_id
    left join public.pricing_library_production_assignments a
      on a.pricing_library_item_id = d.id
    left join public.pricing_library_custom_production_profiles cp
      on cp.pricing_library_item_id = d.id
    where
      (p_estimate_type is null or p_estimate_type = '' or d.estimate_type = p_estimate_type)
      and (
        p_active_filter = 'all'
        or (p_active_filter = 'active' and d.active)
        or (p_active_filter = 'inactive' and not d.active)
      )
      and (
        p_review_status_filter = 'all'
        or (p_review_status_filter = 'needs_review' and coalesce(d.pricing_status, 'Needs Review') = 'Needs Review')
        or (p_review_status_filter = 'active' and coalesce(d.pricing_status, 'Needs Review') = 'Active')
        or (p_review_status_filter = 'inactive' and coalesce(d.pricing_status, 'Needs Review') = 'Inactive')
      )
      and (
        p_favorite_filter = 'all'
        or (p_favorite_filter = 'favorites' and d.favorite)
        or (p_favorite_filter = 'not_favorites' and not d.favorite)
      )
      and (
        p_production_mode_filter = 'all'
        or (
          p_production_mode_filter = 'none'
          and coalesce(a.profile_mode, case when cp.pricing_library_item_id is not null then 'custom' else 'none' end, 'none') = 'none'
        )
        or (
          p_production_mode_filter = 'template'
          and coalesce(a.profile_mode, 'none') = 'template'
        )
        or (
          p_production_mode_filter = 'custom'
          and coalesce(a.profile_mode, case when cp.pricing_library_item_id is not null then 'custom' else 'none' end, 'none') = 'custom'
        )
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
        p_category_id is null or c.id = p_category_id
      )
      and (
        p_subcategory_id is null or s.id = p_subcategory_id
      )
      and (
        (not p_unassigned_only and p_item_group_id is null)
        or (not p_unassigned_only and p_item_group_id is not null and g.id = p_item_group_id)
        or (p_unassigned_only and g.id is null)
      )
  ),
  ranked as (
    select
      b.*,
      case
        when p.q_raw is null then 0
        when upper(coalesce(b.item_code, '')) = p.q_up then 1000
        when upper(coalesce(b.item_code, '')) like p.q_up || '%' then 950
        when public.normalize_text(b.service) = p.q_norm or public.normalize_text(b.description) = p.q_norm then 900
        when public.normalize_text(b.service) like p.q_norm || '%' or public.normalize_text(b.description) like p.q_norm || '%' then 850
        when public.normalize_text(b.taxonomy_category_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_subcategory_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_item_group_name) like '%' || p.q_norm || '%' then 800
        when public.normalize_text(b.supplier) like '%' || p.q_norm || '%'
          or public.normalize_text(b.manufacturer) like '%' || p.q_norm || '%' then 700
        when public.normalize_text(b.item_code) like '%' || p.q_norm || '%'
          or public.normalize_text(b.service) like '%' || p.q_norm || '%'
          or public.normalize_text(b.description) like '%' || p.q_norm || '%'
          or public.normalize_text(b.specification) like '%' || p.q_norm || '%'
          or public.normalize_text(b.unit) like '%' || p.q_norm || '%'
          or public.normalize_text(b.supplier) like '%' || p.q_norm || '%'
          or public.normalize_text(b.manufacturer) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_category_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_subcategory_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_item_group_name) like '%' || p.q_norm || '%'
          then 600
        else -1
      end as match_rank
    from base b
    cross join params p
  ),
  filtered as (
    select r.*
    from ranked r
    cross join params p
    where p.q_raw is null or r.match_rank >= 0
  ),
  counted as (
    select
      f.*,
      count(*) over () as total_count
    from filtered f
  )
  select
    c.id,
    c.item_code,
    c.estimate_type,
    c.service,
    c.description,
    c.specification,
    c.unit,
    c.supplier,
    c.manufacturer,
    c.active,
    c.favorite,
    c.pricing_status,
    c.pricing_reviewed_at,
    c.material_cost_per_unit,
    c.labor_hours_per_unit,
    c.labor_rate,
    c.equipment_cost_per_unit,
    c.unit_price,
    c.usage_count,
    c.last_used_at,
    c.updated_at,
    c.taxonomy_category_id,
    c.taxonomy_category_name,
    c.taxonomy_subcategory_id,
    c.taxonomy_subcategory_name,
    c.taxonomy_item_group_id,
    c.taxonomy_item_group_name,
    c.legacy_group_name,
    c.group_source,
    c.production_assignment_mode,
    c.match_rank,
    c.total_count
  from counted c
  cross join params p
  order by
    c.match_rank desc,
    case when p.sort_by = 'item_code' and p.sort_dir = 'asc' then public.normalize_text(c.item_code) end asc nulls last,
    case when p.sort_by = 'item_code' and p.sort_dir = 'desc' then public.normalize_text(c.item_code) end desc nulls last,
    case when p.sort_by = 'service' and p.sort_dir = 'asc' then public.normalize_text(c.service) end asc nulls last,
    case when p.sort_by = 'service' and p.sort_dir = 'desc' then public.normalize_text(c.service) end desc nulls last,
    case when p.sort_by = 'description' and p.sort_dir = 'asc' then public.normalize_text(c.description) end asc nulls last,
    case when p.sort_by = 'description' and p.sort_dir = 'desc' then public.normalize_text(c.description) end desc nulls last,
    case when p.sort_by = 'specification' and p.sort_dir = 'asc' then public.normalize_text(c.specification) end asc nulls last,
    case when p.sort_by = 'specification' and p.sort_dir = 'desc' then public.normalize_text(c.specification) end desc nulls last,
    case when p.sort_by = 'unit' and p.sort_dir = 'asc' then public.normalize_text(c.unit) end asc nulls last,
    case when p.sort_by = 'unit' and p.sort_dir = 'desc' then public.normalize_text(c.unit) end desc nulls last,
    case when p.sort_by = 'supplier' and p.sort_dir = 'asc' then public.normalize_text(c.supplier) end asc nulls last,
    case when p.sort_by = 'supplier' and p.sort_dir = 'desc' then public.normalize_text(c.supplier) end desc nulls last,
    case when p.sort_by = 'updated_at' and p.sort_dir = 'asc' then c.updated_at end asc nulls last,
    case when p.sort_by = 'updated_at' and p.sort_dir = 'desc' then c.updated_at end desc nulls last,
    case when p.sort_by = 'usage_count' and p.sort_dir = 'asc' then c.usage_count end asc nulls last,
    case when p.sort_by = 'usage_count' and p.sort_dir = 'desc' then c.usage_count end desc nulls last,
    c.updated_at desc,
    c.id asc
  offset (select (page_number - 1) * page_size from params)
  limit (select page_size from params);
$$;

revoke all on function public.search_pricing_library_enterprise(
  text,
  text,
  uuid,
  uuid,
  uuid,
  boolean,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  integer,
  integer
) from public;

grant execute on function public.search_pricing_library_enterprise(
  text,
  text,
  uuid,
  uuid,
  uuid,
  boolean,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  text,
  integer,
  integer
) to anon, authenticated;

commit;
