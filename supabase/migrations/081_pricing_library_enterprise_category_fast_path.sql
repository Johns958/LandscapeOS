-- Migration 081: Pricing Library enterprise category-filter fast path.
-- Keeps blank-search taxonomy browsing off the legacy slow fallback.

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
  direct_category text,
  direct_subcategory text,
  direct_item_group text,
  legacy_group_name text,
  group_source text,
  production_assignment_mode text,
  match_rank integer,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_q_raw text := nullif(trim(p_query), '');
  v_q_norm text := public.normalize_text(nullif(trim(p_query), ''));
  v_sort_by text := lower(coalesce(p_sort_by, 'updated_at'));
  v_sort_dir text := case when lower(coalesce(p_sort_dir, 'desc')) = 'asc' then 'asc' else 'desc' end;
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := greatest(1, least(coalesce(p_page_size, 50), 200));
  v_offset integer;
  v_can_use_fast_mode boolean;
  v_first_load_fast boolean;
  v_category_filter_fast boolean;
  v_search_fast boolean;
begin
  v_offset := (v_page - 1) * v_page_size;

  v_can_use_fast_mode := (
    p_category_id is null
    and p_subcategory_id is null
    and p_item_group_id is null
    and not coalesce(p_unassigned_only, false)
    and coalesce(p_production_mode_filter, 'all') = 'all'
    and v_sort_by = 'item_code'
    and (v_sort_dir = 'asc' or v_sort_dir = 'desc')
  );

  v_first_load_fast := v_can_use_fast_mode and v_q_raw is null;
  v_category_filter_fast := (
    v_q_raw is null
    and not coalesce(p_unassigned_only, false)
    and coalesce(p_production_mode_filter, 'all') = 'all'
    and v_sort_by = 'item_code'
    and (v_sort_dir = 'asc' or v_sort_dir = 'desc')
  );
  v_search_fast := v_can_use_fast_mode and v_q_raw is not null;

  if v_first_load_fast then
    return query
    with fast_scope as (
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
        nullif(btrim(d.category), '') as direct_category,
        nullif(btrim(d.subcategory), '') as direct_subcategory,
        nullif(btrim(d.item_group), '') as direct_item_group
      from public.estimate_labor_unit_defaults d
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
          p_supplier_filter is null
          or p_supplier_filter = ''
          or public.normalize_text(d.supplier) like '%' || public.normalize_text(p_supplier_filter) || '%'
        )
        and (
          p_manufacturer_filter is null
          or p_manufacturer_filter = ''
          or public.normalize_text(d.manufacturer) like '%' || public.normalize_text(p_manufacturer_filter) || '%'
        )
    ),
    fast_total as (
      select count(*)::bigint as total_count from fast_scope
    ),
    fast_page as (
      select fs.id
      from fast_scope fs
      order by
        case when v_sort_dir = 'asc' then public.normalize_text(fs.item_code) end asc nulls last,
        case when v_sort_dir = 'desc' then public.normalize_text(fs.item_code) end desc nulls last,
        fs.updated_at desc,
        fs.id asc
      offset v_offset
      limit v_page_size
    )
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
      coalesce(nullif(btrim(d.category), ''), c.name) as taxonomy_category_name,
      s.id as taxonomy_subcategory_id,
      coalesce(nullif(btrim(d.subcategory), ''), s.name) as taxonomy_subcategory_name,
      g.id as taxonomy_item_group_id,
      coalesce(nullif(btrim(d.item_group), ''), g.name) as taxonomy_item_group_name,
      nullif(btrim(d.category), '') as direct_category,
      nullif(btrim(d.subcategory), '') as direct_subcategory,
      nullif(btrim(d.item_group), '') as direct_item_group,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then coalesce(d.service, 'Unassigned Item') else null end as legacy_group_name,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then 'legacy_unassigned' else 'taxonomy' end as group_source,
      coalesce(
        a.profile_mode,
        case when cp.pricing_library_item_id is not null then 'custom' else 'none' end,
        'none'
      ) as production_assignment_mode,
      0::integer as match_rank,
      ft.total_count
    from fast_page fp
    join public.estimate_labor_unit_defaults d
      on d.id = fp.id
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
    cross join fast_total ft
    order by
      case when v_sort_dir = 'asc' then public.normalize_text(d.item_code) end asc nulls last,
      case when v_sort_dir = 'desc' then public.normalize_text(d.item_code) end desc nulls last,
      d.updated_at desc,
      d.id asc;

    return;
  end if;

  if v_category_filter_fast then
    return query
    with fast_scope as (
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
        nullif(btrim(d.category), '') as direct_category,
        nullif(btrim(d.subcategory), '') as direct_subcategory,
        nullif(btrim(d.item_group), '') as direct_item_group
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
    fast_total as (
      select count(*)::bigint as total_count from fast_scope
    ),
    fast_page as (
      select fs.id
      from fast_scope fs
      order by
        case when v_sort_dir = 'asc' then public.normalize_text(fs.item_code) end asc nulls last,
        case when v_sort_dir = 'desc' then public.normalize_text(fs.item_code) end desc nulls last,
        fs.updated_at desc,
        fs.id asc
      offset v_offset
      limit v_page_size
    )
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
      coalesce(nullif(btrim(d.category), ''), c.name) as taxonomy_category_name,
      s.id as taxonomy_subcategory_id,
      coalesce(nullif(btrim(d.subcategory), ''), s.name) as taxonomy_subcategory_name,
      g.id as taxonomy_item_group_id,
      coalesce(nullif(btrim(d.item_group), ''), g.name) as taxonomy_item_group_name,
      nullif(btrim(d.category), '') as direct_category,
      nullif(btrim(d.subcategory), '') as direct_subcategory,
      nullif(btrim(d.item_group), '') as direct_item_group,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then coalesce(d.service, 'Unassigned Item') else null end as legacy_group_name,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then 'legacy_unassigned' else 'taxonomy' end as group_source,
      coalesce(
        a.profile_mode,
        case when cp.pricing_library_item_id is not null then 'custom' else 'none' end,
        'none'
      ) as production_assignment_mode,
      0::integer as match_rank,
      ft.total_count
    from fast_page fp
    join public.estimate_labor_unit_defaults d
      on d.id = fp.id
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
    cross join fast_total ft
    order by
      case when v_sort_dir = 'asc' then public.normalize_text(d.item_code) end asc nulls last,
      case when v_sort_dir = 'desc' then public.normalize_text(d.item_code) end desc nulls last,
      d.updated_at desc,
      d.id asc;

    return;
  end if;

  if v_search_fast then
    return query
    with plant_meta as (
      select
        pl.pricing_library_item_id,
        string_agg(distinct nullif(trim(coalesce(pl.common_name, '')), ''), ' ') as plant_common_names,
        string_agg(distinct nullif(trim(coalesce(pl.botanical_name, '')), ''), ' ') as plant_botanical_names,
        string_agg(distinct nullif(trim(coalesce(pl.category, '')), ''), ' ') as plant_categories,
        string_agg(distinct nullif(trim(coalesce(substring(coalesce(pl.notes, '') from 'Cultivar:\\s*([^|]+)'), '')), ''), ' ') as plant_cultivars,
        string_agg(distinct nullif(trim(coalesce(substring(coalesce(pl.notes, '') from 'Plant type:\\s*([^|]+)'), '')), ''), ' ') as plant_types
      from public.plants pl
      group by pl.pricing_library_item_id
    ),
    search_scope as (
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
        nullif(btrim(d.category), '') as direct_category,
        nullif(btrim(d.subcategory), '') as direct_subcategory,
        nullif(btrim(d.item_group), '') as direct_item_group,
        coalesce(pm.plant_common_names, '') as plant_common_names,
        coalesce(pm.plant_botanical_names, '') as plant_botanical_names,
        coalesce(pm.plant_categories, '') as plant_categories,
        coalesce(pm.plant_cultivars, '') as plant_cultivars,
        coalesce(pm.plant_types, '') as plant_types
      from public.estimate_labor_unit_defaults d
      left join plant_meta pm
        on pm.pricing_library_item_id = d.id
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
          p_supplier_filter is null
          or p_supplier_filter = ''
          or public.normalize_text(d.supplier) like '%' || public.normalize_text(p_supplier_filter) || '%'
        )
        and (
          p_manufacturer_filter is null
          or p_manufacturer_filter = ''
          or public.normalize_text(d.manufacturer) like '%' || public.normalize_text(p_manufacturer_filter) || '%'
        )
    ),
    ranked as (
      select
        ss.*,
        case
          when upper(coalesce(ss.item_code, '')) = upper(v_q_raw) then 1000
          when upper(coalesce(ss.item_code, '')) like upper(v_q_raw) || '%' then 950
          when public.normalize_text(ss.service) = v_q_norm or public.normalize_text(ss.description) = v_q_norm then 900
          when public.normalize_text(ss.plant_common_names) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_botanical_names) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_cultivars) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_types) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_categories) like '%' || v_q_norm || '%' then 875
          when public.normalize_text(ss.item_code) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.service) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.description) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.specification) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.unit) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.supplier) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.manufacturer) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_common_names) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_botanical_names) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_cultivars) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_types) like '%' || v_q_norm || '%'
            or public.normalize_text(ss.plant_categories) like '%' || v_q_norm || '%'
            then 600
          else -1
        end as match_rank
      from search_scope ss
    ),
    filtered as (
      select
        r.*,
        count(*) over () as total_count
      from ranked r
      where r.match_rank >= 0
    ),
    page_rows as (
      select f.*
      from filtered f
      order by
        f.match_rank desc,
        case when v_sort_dir = 'asc' then public.normalize_text(f.item_code) end asc nulls last,
        case when v_sort_dir = 'desc' then public.normalize_text(f.item_code) end desc nulls last,
        f.updated_at desc,
        f.id asc
      offset v_offset
      limit v_page_size
    )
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
      coalesce(nullif(btrim(d.category), ''), c.name) as taxonomy_category_name,
      s.id as taxonomy_subcategory_id,
      coalesce(nullif(btrim(d.subcategory), ''), s.name) as taxonomy_subcategory_name,
      g.id as taxonomy_item_group_id,
      coalesce(nullif(btrim(d.item_group), ''), g.name) as taxonomy_item_group_name,
      nullif(btrim(d.category), '') as direct_category,
      nullif(btrim(d.subcategory), '') as direct_subcategory,
      nullif(btrim(d.item_group), '') as direct_item_group,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then coalesce(d.service, 'Unassigned Item') else null end as legacy_group_name,
      case when coalesce(nullif(btrim(d.item_group), ''), g.name) is null then 'legacy_unassigned' else 'taxonomy' end as group_source,
      coalesce(
        a.profile_mode,
        case when cp.pricing_library_item_id is not null then 'custom' else 'none' end,
        'none'
      ) as production_assignment_mode,
      pr.match_rank,
      pr.total_count
    from page_rows pr
    join public.estimate_labor_unit_defaults d
      on d.id = pr.id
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
    order by
      pr.match_rank desc,
      case when v_sort_dir = 'asc' then public.normalize_text(d.item_code) end asc nulls last,
      case when v_sort_dir = 'desc' then public.normalize_text(d.item_code) end desc nulls last,
      d.updated_at desc,
      d.id asc;

    return;
  end if;

  return query
  select *
  from public.search_pricing_library_enterprise_slow(
    p_query,
    p_estimate_type,
    p_category_id,
    p_subcategory_id,
    p_item_group_id,
    p_unassigned_only,
    p_active_filter,
    p_review_status_filter,
    p_favorite_filter,
    p_production_mode_filter,
    p_supplier_filter,
    p_manufacturer_filter,
    p_sort_by,
    p_sort_dir,
    p_page,
    p_page_size
  );
end;
$$;

commit;