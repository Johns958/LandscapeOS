-- Migration 061: Harden pricing library enterprise search and filter behavior
-- Fixes taxonomy filter fallback for legacy/unassigned rows and broadens search normalization.

begin;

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
      public.normalize_text(
        regexp_replace(
          replace(replace(replace(coalesce(p_query, ''), '"', ' in '), '&', ' and '), '''', ' '),
          '[^a-zA-Z0-9 ]+',
          ' ',
          'g'
        )
      ) as q_loose,
      upper(nullif(trim(p_query), '')) as q_up,
      greatest(coalesce(p_page, 1), 1) as page_number,
      greatest(1, least(coalesce(p_page_size, 50), 200)) as page_size,
      case when lower(coalesce(p_sort_dir, 'desc')) = 'asc' then 'asc' else 'desc' end as sort_dir,
      lower(coalesce(p_sort_by, 'updated_at')) as sort_by,
      (select public.normalize_text(c.name) from public.pricing_taxonomy_categories c where c.id = p_category_id) as category_name_norm,
      (select public.normalize_text(s.name) from public.pricing_taxonomy_subcategories s where s.id = p_subcategory_id) as subcategory_name_norm,
        (select public.normalize_text(g.name) from public.pricing_taxonomy_item_groups g where g.id = p_item_group_id) as item_group_name_norm,
        regexp_replace(coalesce((select public.normalize_text(c.name) from public.pricing_taxonomy_categories c where c.id = p_category_id), ''), 's$', '') as category_name_singular,
        regexp_replace(coalesce((select public.normalize_text(s.name) from public.pricing_taxonomy_subcategories s where s.id = p_subcategory_id), ''), 's$', '') as subcategory_name_singular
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
      ) as production_assignment_mode,
      coalesce(pm.plant_common_names, '') as plant_common_names,
      coalesce(pm.plant_botanical_names, '') as plant_botanical_names,
      coalesce(pm.plant_cultivars, '') as plant_cultivars,
      coalesce(pm.plant_types, '') as plant_types,
      coalesce(pm.plant_categories, '') as plant_categories,
      coalesce(
        d.item_code, ''
      ) || ' ' || coalesce(
        d.service, ''
      ) || ' ' || coalesce(
        d.description, ''
      ) || ' ' || coalesce(
        d.specification, ''
      ) || ' ' || coalesce(
        d.unit, ''
      ) || ' ' || coalesce(
        d.supplier, ''
      ) || ' ' || coalesce(
        d.manufacturer, ''
      ) || ' ' || coalesce(
        c.name, ''
      ) || ' ' || coalesce(
        s.name, ''
      ) || ' ' || coalesce(
        g.name, ''
      ) || ' ' || coalesce(
        pm.plant_common_names, ''
      ) || ' ' || coalesce(
        pm.plant_botanical_names, ''
      ) || ' ' || coalesce(
        pm.plant_cultivars, ''
      ) || ' ' || coalesce(
        pm.plant_types, ''
      ) || ' ' || coalesce(
        pm.plant_categories, ''
      ) as search_document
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
    left join lateral (
      select
        string_agg(distinct nullif(trim(coalesce(p.common_name, '')), ''), ' ') as plant_common_names,
        string_agg(distinct nullif(trim(coalesce(p.botanical_name, '')), ''), ' ') as plant_botanical_names,
        string_agg(distinct nullif(trim(coalesce(p.category, '')), ''), ' ') as plant_categories,
        string_agg(distinct nullif(trim(coalesce(substring(coalesce(p.notes, '') from 'Cultivar:\\s*([^|]+)'), '')), ''), ' ') as plant_cultivars,
        string_agg(distinct nullif(trim(coalesce(substring(coalesce(p.notes, '') from 'Plant type:\\s*([^|]+)'), '')), ''), ' ') as plant_types
      from public.plants p
      where p.pricing_library_item_id = d.id
    ) pm on true
    cross join params p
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
        p_category_id is null
        or c.id = p_category_id
        or (
          c.id is null
          and p.category_name_norm is not null
          and (
            public.normalize_text(pm.plant_categories) like '%' || p.category_name_norm || '%'
            or public.normalize_text(pm.plant_categories) like '%' || p.category_name_singular || '%'
            or public.normalize_text(d.service) like '%' || p.category_name_norm || '%'
            or public.normalize_text(d.service) like '%' || p.category_name_singular || '%'
            or public.normalize_text(d.description) like '%' || p.category_name_norm || '%'
            or public.normalize_text(d.description) like '%' || p.category_name_singular || '%'
            or public.normalize_text(d.estimate_type) like '%' || p.category_name_norm || '%'
            or (p.category_name_norm = 'landscape lighting' and (public.normalize_text(d.service) like '%light%' or public.normalize_text(d.description) like '%light%'))
          )
        )
      )
      and (
        p_subcategory_id is null
        or s.id = p_subcategory_id
        or (
          s.id is null
          and p.subcategory_name_norm is not null
          and (
            public.normalize_text(pm.plant_categories) like '%' || p.subcategory_name_norm || '%'
            or public.normalize_text(pm.plant_categories) like '%' || p.subcategory_name_singular || '%'
            or public.normalize_text(pm.plant_types) like '%' || p.subcategory_name_norm || '%'
            or public.normalize_text(pm.plant_types) like '%' || p.subcategory_name_singular || '%'
            or public.normalize_text(d.service) like '%' || p.subcategory_name_norm || '%'
            or public.normalize_text(d.service) like '%' || p.subcategory_name_singular || '%'
            or public.normalize_text(d.description) like '%' || p.subcategory_name_norm || '%'
            or public.normalize_text(d.description) like '%' || p.subcategory_name_singular || '%'
            or (p.subcategory_name_norm like '%trees%' and public.normalize_text(pm.plant_categories) like '%trees%')
            or (p.subcategory_name_norm like '%tree%' and (public.normalize_text(d.specification) like '%caliper%' or public.normalize_text(d.service) like '% tree%' or public.normalize_text(d.description) like '%quercus%' or public.normalize_text(d.description) like '%acer%'))
            or (p.subcategory_name_norm like '%shrubs%' and public.normalize_text(pm.plant_categories) like '%shrubs%')
            or (p.subcategory_name_norm like '%perennials%' and public.normalize_text(pm.plant_categories) like '%perennials%')
            or (p.subcategory_name_norm like '%groundcovers%' and public.normalize_text(pm.plant_categories) like '%groundcovers%')
            or (p.subcategory_name_norm like '%ornamental grasses%' and public.normalize_text(pm.plant_categories) like '%ornamental grasses%')
          )
        )
      )
      and (
        (not p_unassigned_only and p_item_group_id is null)
        or (not p_unassigned_only and p_item_group_id is not null and g.id = p_item_group_id)
        or (
          not p_unassigned_only and p_item_group_id is not null and g.id is null and p.item_group_name_norm is not null
          and (
            public.normalize_text(d.service) like '%' || p.item_group_name_norm || '%'
            or public.normalize_text(d.description) like '%' || p.item_group_name_norm || '%'
            or public.normalize_text(pm.plant_common_names) like '%' || p.item_group_name_norm || '%'
            or public.normalize_text(pm.plant_botanical_names) like '%' || p.item_group_name_norm || '%'
          )
        )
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
        when public.normalize_text(b.plant_common_names) like '%' || p.q_norm || '%'
          or public.normalize_text(b.plant_botanical_names) like '%' || p.q_norm || '%'
          or public.normalize_text(b.plant_cultivars) like '%' || p.q_norm || '%'
          or public.normalize_text(b.plant_types) like '%' || p.q_norm || '%'
          or public.normalize_text(b.plant_categories) like '%' || p.q_norm || '%' then 875
        when public.normalize_text(b.service) like p.q_norm || '%' or public.normalize_text(b.description) like p.q_norm || '%' then 850
        when public.normalize_text(b.taxonomy_category_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_subcategory_name) like '%' || p.q_norm || '%'
          or public.normalize_text(b.taxonomy_item_group_name) like '%' || p.q_norm || '%' then 800
        when public.normalize_text(b.supplier) like '%' || p.q_norm || '%'
          or public.normalize_text(b.manufacturer) like '%' || p.q_norm || '%' then 700
        when p.q_raw is not null and to_tsvector('english', b.search_document) @@ plainto_tsquery('english', p.q_raw) then 650
        when public.normalize_text(
          regexp_replace(
            replace(replace(replace(coalesce(b.specification, ''), '"', ' in '), '&', ' and '), '''', ' '),
            '[^a-zA-Z0-9 ]+',
            ' ',
            'g'
          )
        ) like '%' || p.q_loose || '%' then 625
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

commit;
