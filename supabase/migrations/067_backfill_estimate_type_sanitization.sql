-- Migration 067: Sanitize estimate_type in ensure_backfill_taxonomy_path for taxonomy constraints

begin;

create or replace function public.ensure_backfill_taxonomy_path(
  p_estimate_type text,
  p_category text,
  p_subcategory text,
  p_item_group text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category_name text := public.canonical_backfill_taxonomy_name(p_category, 'category');
  v_subcategory_name text := public.canonical_backfill_taxonomy_name(p_subcategory, 'subcategory');
  v_item_group_name text := public.canonical_backfill_taxonomy_name(p_item_group, 'item_group');
  v_category_id uuid;
  v_subcategory_id uuid;
  v_item_group_id uuid;
  v_estimate_type_raw text := nullif(trim(coalesce(p_estimate_type, '')), '');
  v_estimate_type text;
begin
  if v_category_name is null or v_subcategory_name is null or v_item_group_name is null then
    return null;
  end if;

  v_estimate_type := case
    when v_estimate_type_raw in (
      'Residential Landscape',
      'Commercial Landscape',
      'Irrigation',
      'Mowing',
      'Snow Removal'
    ) then v_estimate_type_raw
    else null
  end;

  insert into public.pricing_taxonomy_categories (estimate_type, name, normalized_name, archived)
  values (v_estimate_type, v_category_name, public.normalize_pricing_taxonomy_name(v_category_name), false)
  on conflict (coalesce(estimate_type, ''), normalized_name)
  do update set archived = false, updated_at = now()
  returning id into v_category_id;

  if v_category_id is null then
    select c.id into v_category_id
    from public.pricing_taxonomy_categories c
    where coalesce(c.estimate_type, '') = coalesce(v_estimate_type, '')
      and c.normalized_name = public.normalize_pricing_taxonomy_name(v_category_name)
    limit 1;
  end if;

  insert into public.pricing_taxonomy_subcategories (category_id, name, normalized_name, archived)
  values (v_category_id, v_subcategory_name, public.normalize_pricing_taxonomy_name(v_subcategory_name), false)
  on conflict (category_id, normalized_name)
  do update set archived = false, updated_at = now()
  returning id into v_subcategory_id;

  if v_subcategory_id is null then
    select s.id into v_subcategory_id
    from public.pricing_taxonomy_subcategories s
    where s.category_id = v_category_id
      and s.normalized_name = public.normalize_pricing_taxonomy_name(v_subcategory_name)
    limit 1;
  end if;

  insert into public.pricing_taxonomy_item_groups (subcategory_id, name, normalized_name, archived)
  values (v_subcategory_id, v_item_group_name, public.normalize_pricing_taxonomy_name(v_item_group_name), false)
  on conflict (subcategory_id, normalized_name)
  do update set archived = false, updated_at = now()
  returning id into v_item_group_id;

  if v_item_group_id is null then
    select g.id into v_item_group_id
    from public.pricing_taxonomy_item_groups g
    where g.subcategory_id = v_subcategory_id
      and g.normalized_name = public.normalize_pricing_taxonomy_name(v_item_group_name)
    limit 1;
  end if;

  return v_item_group_id;
end;
$$;

commit;
