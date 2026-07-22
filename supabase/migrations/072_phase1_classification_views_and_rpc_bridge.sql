-- Migration 072: Phase 1 compatibility views and RPC bridge helpers (additive only)

begin;

create or replace view public.pricing_library_classification_overlay_v1 as
with taxonomy as (
  select
    a.pricing_library_item_id,
    a.item_group_id,
    g.name as taxonomy_item_group_name,
    s.name as taxonomy_subcategory_name,
    c.name as taxonomy_category_name,
    c.estimate_type as taxonomy_estimate_type
  from public.pricing_taxonomy_item_group_assignments a
  left join public.pricing_taxonomy_item_groups g on g.id = a.item_group_id
  left join public.pricing_taxonomy_subcategories s on s.id = g.subcategory_id
  left join public.pricing_taxonomy_categories c on c.id = s.category_id
)
select
  d.id as pricing_library_item_id,
  d.service as legacy_service,
  d.description,
  d.specification,
  d.unit,
  d.estimate_type,
  d.supplier,
  d.manufacturer,
  d.item_code,
  d.material_cost_per_unit as cost_per_uom,
  d.unit_price as price_per_uom,
  d.pricing_status,
  d.active,
  t.item_group_id as existing_taxonomy_item_group_id,
  t.taxonomy_category_name,
  t.taxonomy_subcategory_name,
  t.taxonomy_item_group_name,
  case
    when t.item_group_id is null then 'legacy_fallback'
    when public.normalize_pricing_taxonomy_name(coalesce(t.taxonomy_subcategory_name, '')) = public.normalize_pricing_taxonomy_name('Legacy Service Groups') then 'legacy_fallback'
    else 'taxonomy'
  end as group_source_derived,
  ic.primary_item_type_id,
  pit.code as primary_item_type_code,
  pit.name as primary_item_type_name,
  ic.primary_discipline_id,
  pd.code as primary_discipline_code,
  pd.name as primary_discipline_name,
  ic.classification_confidence,
  ic.classification_method,
  ic.assignment_run_label,
  ic.assignment_run_id,
  ic.classified_at,
  (
    select string_agg(distinct pst.name, ', ' order by pst.name)
    from public.pricing_item_source_assignments pisa
    join public.pricing_source_types pst on pst.id = pisa.source_type_id
    where pisa.pricing_library_item_id = d.id
  ) as source_type_summary
from public.estimate_labor_unit_defaults d
left join taxonomy t on t.pricing_library_item_id = d.id
left join public.pricing_item_classification ic on ic.pricing_library_item_id = d.id
left join public.pricing_item_types pit on pit.id = ic.primary_item_type_id
left join public.pricing_disciplines pd on pd.id = ic.primary_discipline_id;

create or replace function public.preview_pricing_library_classification_overlay_v1(
  p_limit integer default 200,
  p_offset integer default 0
)
returns table (
  pricing_library_item_id uuid,
  legacy_service text,
  description text,
  estimate_type text,
  group_source_derived text,
  taxonomy_category_name text,
  taxonomy_subcategory_name text,
  taxonomy_item_group_name text,
  primary_item_type_name text,
  primary_discipline_name text,
  classification_confidence text,
  assignment_run_label text,
  source_type_summary text
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    v.pricing_library_item_id,
    v.legacy_service,
    v.description,
    v.estimate_type,
    v.group_source_derived,
    v.taxonomy_category_name,
    v.taxonomy_subcategory_name,
    v.taxonomy_item_group_name,
    v.primary_item_type_name,
    v.primary_discipline_name,
    v.classification_confidence,
    v.assignment_run_label,
    v.source_type_summary
  from public.pricing_library_classification_overlay_v1 v
  order by v.description nulls last, v.legacy_service nulls last, v.pricing_library_item_id
  limit greatest(coalesce(p_limit, 200), 0)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

commit;
