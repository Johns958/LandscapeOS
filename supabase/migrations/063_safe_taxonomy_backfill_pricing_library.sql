-- Migration 063: Safe taxonomy backfill for pricing library (preview/apply/rollback)

begin;

create table if not exists public.pricing_taxonomy_backfill_runs (
  id uuid primary key default gen_random_uuid(),
  run_label text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  applied_count integer not null default 0,
  deterministic_count integer not null default 0,
  high_confidence_count integer not null default 0,
  created_nodes_count integer not null default 0,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.pricing_taxonomy_backfill_changes (
  run_id uuid not null references public.pricing_taxonomy_backfill_runs(id) on delete cascade,
  pricing_library_item_id uuid not null references public.estimate_labor_unit_defaults(id) on delete cascade,
  previous_item_group_id uuid,
  new_item_group_id uuid not null,
  confidence text not null check (confidence in ('deterministic', 'high-confidence')),
  classification_reason text not null,
  recommended_category text,
  recommended_subcategory text,
  recommended_item_group text,
  previous_group_source text not null,
  applied_at timestamptz not null default now(),
  reverted_at timestamptz,
  primary key (run_id, pricing_library_item_id)
);

create index if not exists pricing_taxonomy_backfill_changes_item_idx
  on public.pricing_taxonomy_backfill_changes (pricing_library_item_id, applied_at desc);

create or replace function public.canonical_backfill_taxonomy_name(value text, role text)
returns text
language plpgsql
immutable
as $$
declare
  n text := public.normalize_pricing_taxonomy_name(value);
begin
  if n = '' then
    return null;
  end if;

  if role in ('category', 'subcategory', 'item_group') then
    if n in ('tree', 'trees', 'shade tree', 'shade trees') then return 'Trees'; end if;
    if n in ('shrub', 'shrubs') then return 'Shrubs'; end if;
    if n in ('perennial', 'perennials') then return 'Perennials'; end if;
    if n in ('groundcover', 'groundcovers') then return 'Groundcovers'; end if;
    if n in ('ornamental grass', 'ornamental grasses', 'grasses') then return 'Ornamental Grasses'; end if;
    if n in ('annual', 'annuals') then return 'Annuals'; end if;
    if n in ('vine', 'vines') then return 'Vines'; end if;
    if n in ('hardscape', 'hardscapes') then return 'Hardscape'; end if;
    if n in ('irrigation') then return 'Irrigation'; end if;
    if n in ('lighting', 'landscape lighting', 'lights', 'light') then return 'Lighting'; end if;
    if n in ('labor') then return 'Labor'; end if;
    if n in ('equipment') then return 'Equipment'; end if;
    if n in ('plants', 'plant') then return 'Plants'; end if;
  end if;

  return trim(regexp_replace(coalesce(value, ''), '\\s+', ' ', 'g'));
end;
$$;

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
  v_estimate_type text := nullif(trim(coalesce(p_estimate_type, '')), '');
begin
  if v_category_name is null or v_subcategory_name is null or v_item_group_name is null then
    return null;
  end if;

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

create or replace function public.preview_pricing_taxonomy_backfill()
returns table (
  pricing_library_id uuid,
  description text,
  current_category text,
  current_subcategory text,
  current_item_group text,
  current_service text,
  current_group_source text,
  taxonomy_id_path text,
  linked_plant_id uuid,
  linked_product_id uuid,
  supplier text,
  workbook_import_source text,
  recommended_category text,
  recommended_subcategory text,
  recommended_item_group text,
  confidence text,
  classification_reason text,
  classification_bucket text
)
language sql
stable
security invoker
set search_path = public
as $$
  with plant_link as (
    select
      p.pricing_library_item_id,
      min(p.id::text)::uuid as linked_plant_id,
      string_agg(distinct coalesce(nullif(trim(p.category), ''), ''), '|') as plant_categories,
      bool_or(coalesce(p.notes, '') ilike '%Import source: LandscapeOS_Complete_Seed_Catalog_v1%') as workbook_import,
      string_agg(distinct coalesce(nullif(trim(substring(coalesce(p.notes, '') from 'Plant type:\\s*([^|]+)')), ''), ''), '|') as plant_types
    from public.plants p
    where p.pricing_library_item_id is not null
    group by p.pricing_library_item_id
  ),
  base as (
    select
      d.id as pricing_library_id,
      d.description,
      c.name as current_category,
      s.name as current_subcategory,
      g.name as current_item_group,
      d.service as current_service,
      case
        when g.id is null then 'legacy_fallback'
        when public.normalize_pricing_taxonomy_name(s.name) = public.normalize_pricing_taxonomy_name('Legacy Service Groups') then 'legacy_fallback'
        else 'taxonomy'
      end as current_group_source,
      case when g.id is not null then c.id::text || ' > ' || s.id::text || ' > ' || g.id::text else null end as taxonomy_id_path,
      pl.linked_plant_id,
      null::uuid as linked_product_id,
      d.supplier,
      case when pl.workbook_import then 'Workbook Import' else null end as workbook_import_source,
      pl.plant_categories,
      pl.plant_types,
      d.estimate_type,
      d.active,
      d.manufacturer,
      d.specification,
      d.item_code
    from public.estimate_labor_unit_defaults d
    left join public.pricing_taxonomy_item_group_assignments a on a.pricing_library_item_id = d.id
    left join public.pricing_taxonomy_item_groups g on g.id = a.item_group_id
    left join public.pricing_taxonomy_subcategories s on s.id = g.subcategory_id
    left join public.pricing_taxonomy_categories c on c.id = s.category_id
    left join plant_link pl on pl.pricing_library_item_id = d.id
    where d.active = true
      and (
        g.id is null
        or public.normalize_pricing_taxonomy_name(coalesce(s.name, '')) = public.normalize_pricing_taxonomy_name('Legacy Service Groups')
      )
  ),
  classified as (
    select
      b.*,
      case
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%trees%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%shrubs%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%perennials%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%groundcovers%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%ornamental grasses%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%annuals%' then 'Plants'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%vines%' then 'Plants'
        when public.normalize_text(coalesce(b.current_service, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.description, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.description, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%drip%'
          or public.normalize_text(coalesce(b.description, '')) like '%drip%'
          then 'Irrigation'
        when public.normalize_text(coalesce(b.current_service, '')) like '%hardscape%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%paver%'
          or public.normalize_text(coalesce(b.description, '')) like '%paver%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%retaining wall%'
          or public.normalize_text(coalesce(b.description, '')) like '%retaining wall%'
          then 'Hardscape'
        when public.normalize_text(coalesce(b.current_service, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.current_service, '')) like '% light%'
          or public.normalize_text(coalesce(b.description, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.description, '')) like '% light%'
          then 'Lighting'
        when public.normalize_text(coalesce(b.current_service, '')) like '%loader%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%skid%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%plow%'
          or public.normalize_text(coalesce(b.specification, '')) like '%equipment hour%'
          then 'Equipment'
        when public.normalize_text(coalesce(b.current_service, '')) like '%labor%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%cleanup%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%prune%'
          or public.normalize_text(coalesce(b.current_service, '')) like 'plant %'
          then 'Labor'
        else null
      end as rec_category,
      case
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%trees%' then 'Trees'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%shrubs%' then 'Shrubs'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%perennials%' then 'Perennials'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%groundcovers%' then 'Groundcovers'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%ornamental grasses%' then 'Ornamental Grasses'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%annuals%' then 'Annuals'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%vines%' then 'Vines'
        when public.normalize_text(coalesce(b.current_service, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.description, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.description, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%drip%'
          or public.normalize_text(coalesce(b.description, '')) like '%drip%'
          then 'Irrigation'
        when public.normalize_text(coalesce(b.current_service, '')) like '%hardscape%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%paver%'
          or public.normalize_text(coalesce(b.description, '')) like '%paver%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%retaining wall%'
          or public.normalize_text(coalesce(b.description, '')) like '%retaining wall%'
          then 'Hardscape'
        when public.normalize_text(coalesce(b.current_service, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.current_service, '')) like '% light%'
          or public.normalize_text(coalesce(b.description, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.description, '')) like '% light%'
          then 'Lighting'
        when public.normalize_text(coalesce(b.current_service, '')) like '%loader%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%skid%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%plow%'
          or public.normalize_text(coalesce(b.specification, '')) like '%equipment hour%'
          then 'Equipment'
        when public.normalize_text(coalesce(b.current_service, '')) like '%labor%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%cleanup%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%prune%'
          or public.normalize_text(coalesce(b.current_service, '')) like 'plant %'
          then 'Labor'
        else null
      end as rec_subcategory,
      case
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%trees%' then 'Trees'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%shrubs%' then 'Shrubs'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%perennials%' then 'Perennials'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%groundcovers%' then 'Groundcovers'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%ornamental grasses%' then 'Ornamental Grasses'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%annuals%' then 'Annuals'
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) like '%vines%' then 'Vines'
        when public.normalize_text(coalesce(b.current_service, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.description, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.description, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%drip%'
          or public.normalize_text(coalesce(b.description, '')) like '%drip%'
          then 'Irrigation'
        when public.normalize_text(coalesce(b.current_service, '')) like '%hardscape%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%paver%'
          or public.normalize_text(coalesce(b.description, '')) like '%paver%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%retaining wall%'
          or public.normalize_text(coalesce(b.description, '')) like '%retaining wall%'
          then 'Hardscape'
        when public.normalize_text(coalesce(b.current_service, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.current_service, '')) like '% light%'
          or public.normalize_text(coalesce(b.description, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.description, '')) like '% light%'
          then 'Lighting'
        when public.normalize_text(coalesce(b.current_service, '')) like '%loader%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%skid%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%plow%'
          or public.normalize_text(coalesce(b.specification, '')) like '%equipment hour%'
          then 'Equipment'
        when public.normalize_text(coalesce(b.current_service, '')) like '%labor%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%cleanup%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%prune%'
          or public.normalize_text(coalesce(b.current_service, '')) like 'plant %'
          then 'Labor'
        else null
      end as rec_item_group,
      case
        when b.linked_plant_id is not null and (
          public.normalize_text(b.plant_categories) like '%trees%'
          or public.normalize_text(b.plant_categories) like '%shrubs%'
          or public.normalize_text(b.plant_categories) like '%perennials%'
          or public.normalize_text(b.plant_categories) like '%groundcovers%'
          or public.normalize_text(b.plant_categories) like '%ornamental grasses%'
          or public.normalize_text(b.plant_categories) like '%annuals%'
          or public.normalize_text(b.plant_categories) like '%vines%'
        ) then 'deterministic'
        when public.normalize_text(coalesce(b.current_service, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.description, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%drip%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%hardscape%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%paver%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.current_service, '')) like '% light%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%loader%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%skid%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%plow%'
          then 'deterministic'
        when b.estimate_type in ('Irrigation', 'Mowing', 'Snow Removal') then 'high-confidence'
        when b.estimate_type in ('Residential Landscape', 'Commercial Landscape') and b.linked_plant_id is not null then 'high-confidence'
        when b.estimate_type in ('Residential Landscape', 'Commercial Landscape') then 'ambiguous'
        else 'cannot classify'
      end as confidence,
      case
        when b.linked_plant_id is not null and public.normalize_text(b.plant_categories) <> '' then 'Linked plant category evidence'
        when public.normalize_text(coalesce(b.current_service, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.description, '')) like '%irrigation%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.description, '')) like '%sprinkler%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%drip%'
          or public.normalize_text(coalesce(b.description, '')) like '%drip%'
          then 'Service/description keyword evidence: irrigation'
        when public.normalize_text(coalesce(b.current_service, '')) like '%hardscape%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%paver%'
          or public.normalize_text(coalesce(b.description, '')) like '%paver%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%retaining wall%'
          or public.normalize_text(coalesce(b.description, '')) like '%retaining wall%'
          then 'Service/description keyword evidence: hardscape'
        when public.normalize_text(coalesce(b.current_service, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.current_service, '')) like '% light%'
          or public.normalize_text(coalesce(b.description, '')) like '%lighting%'
          or public.normalize_text(coalesce(b.description, '')) like '% light%'
          then 'Service/description keyword evidence: lighting'
        when public.normalize_text(coalesce(b.current_service, '')) like '%loader%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%skid%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%plow%'
          or public.normalize_text(coalesce(b.specification, '')) like '%equipment hour%'
          then 'Service/specification keyword evidence: equipment'
        when public.normalize_text(coalesce(b.current_service, '')) like '%labor%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%cleanup%'
          or public.normalize_text(coalesce(b.current_service, '')) like '%prune%'
          or public.normalize_text(coalesce(b.current_service, '')) like 'plant %'
          then 'Service keyword evidence: labor'
        when b.workbook_import_source is not null then 'Workbook import source and keyword evidence'
        when b.estimate_type in ('Irrigation', 'Mowing', 'Snow Removal') then 'Estimate type evidence'
        when b.estimate_type in ('Residential Landscape', 'Commercial Landscape') then 'Estimate type only; needs review'
        else 'No reliable evidence'
      end as reason
    from base b
  )
  select
    c.pricing_library_id,
    c.description,
    c.current_category,
    c.current_subcategory,
    c.current_item_group,
    c.current_service,
    c.current_group_source,
    c.taxonomy_id_path,
    c.linked_plant_id,
    c.linked_product_id,
    c.supplier,
    c.workbook_import_source,
    c.rec_category as recommended_category,
    c.rec_subcategory as recommended_subcategory,
    c.rec_item_group as recommended_item_group,
    c.confidence,
    c.reason as classification_reason,
    case
      when c.confidence = 'deterministic' then 'deterministic'
      when c.confidence = 'high-confidence' then 'high-confidence'
      when c.confidence = 'ambiguous' then 'ambiguous'
      else 'cannot classify'
    end as classification_bucket
  from classified c
  order by
    case c.confidence
      when 'deterministic' then 1
      when 'high-confidence' then 2
      when 'ambiguous' then 3
      else 4
    end,
    c.current_service,
    c.pricing_library_id;
$$;

create or replace function public.apply_pricing_taxonomy_backfill(
  p_run_label text default null
)
returns table (
  run_id uuid,
  inspected_count integer,
  applied_count integer,
  deterministic_count integer,
  high_confidence_count integer,
  created_nodes_count integer,
  ambiguous_count integer,
  cannot_classify_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_inspected integer := 0;
  v_applied integer := 0;
  v_det integer := 0;
  v_high integer := 0;
  v_amb integer := 0;
  v_cannot integer := 0;
  v_created_before integer := 0;
  v_created_after integer := 0;
begin
  insert into public.pricing_taxonomy_backfill_runs (run_label)
  values (coalesce(nullif(trim(p_run_label), ''), 'safe-taxonomy-backfill'))
  returning id into v_run_id;

  select count(*) into v_created_before
  from public.pricing_taxonomy_item_groups;

  with preview as (
    select * from public.preview_pricing_taxonomy_backfill()
  ),
  stats as (
    select
      count(*)::integer as inspected_count,
      count(*) filter (where confidence = 'deterministic')::integer as deterministic_count,
      count(*) filter (where confidence = 'high-confidence')::integer as high_confidence_count,
      count(*) filter (where confidence = 'ambiguous')::integer as ambiguous_count,
      count(*) filter (where confidence = 'cannot classify')::integer as cannot_classify_count
    from preview
  ),
  targets as (
    select
      p.*,
      public.ensure_backfill_taxonomy_path(
        d.estimate_type,
        p.recommended_category,
        p.recommended_subcategory,
        p.recommended_item_group
      ) as new_item_group_id,
      a.item_group_id as previous_item_group_id,
      p.current_group_source as previous_group_source
    from preview p
    join public.estimate_labor_unit_defaults d on d.id = p.pricing_library_id
    left join public.pricing_taxonomy_item_group_assignments a
      on a.pricing_library_item_id = p.pricing_library_id
    where p.confidence in ('deterministic', 'high-confidence')
      and p.recommended_category is not null
      and p.recommended_subcategory is not null
      and p.recommended_item_group is not null
  ),
  filtered_targets as (
    select *
    from targets
    where new_item_group_id is not null
      and coalesce(previous_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
          <> coalesce(new_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ),
  inserted_changes as (
    insert into public.pricing_taxonomy_backfill_changes (
      run_id,
      pricing_library_item_id,
      previous_item_group_id,
      new_item_group_id,
      confidence,
      classification_reason,
      recommended_category,
      recommended_subcategory,
      recommended_item_group,
      previous_group_source
    )
    select
      v_run_id,
      f.pricing_library_id,
      f.previous_item_group_id,
      f.new_item_group_id,
      f.confidence,
      f.classification_reason,
      f.recommended_category,
      f.recommended_subcategory,
      f.recommended_item_group,
      f.previous_group_source
    from filtered_targets f
    on conflict (run_id, pricing_library_item_id) do nothing
    returning pricing_library_item_id, new_item_group_id
  ),
  applied_assignments as (
    insert into public.pricing_taxonomy_item_group_assignments (pricing_library_item_id, item_group_id, assigned_at, updated_at)
    select c.pricing_library_item_id, c.new_item_group_id, now(), now()
    from inserted_changes c
    on conflict (pricing_library_item_id)
    do update set item_group_id = excluded.item_group_id, updated_at = now()
    returning pricing_library_item_id
  )
  select
    s.inspected_count,
    (select count(*)::integer from applied_assignments),
    s.deterministic_count,
    s.high_confidence_count,
    s.ambiguous_count,
    s.cannot_classify_count
  into v_inspected, v_applied, v_det, v_high, v_amb, v_cannot
  from stats s;

  select count(*) into v_created_after
  from public.pricing_taxonomy_item_groups;

  update public.pricing_taxonomy_backfill_runs
  set
    finished_at = now(),
    applied_count = coalesce(v_applied, 0),
    deterministic_count = coalesce(v_det, 0),
    high_confidence_count = coalesce(v_high, 0),
    created_nodes_count = greatest(v_created_after - v_created_before, 0),
    metadata = jsonb_build_object(
      'inspected_count', coalesce(v_inspected, 0),
      'ambiguous_count', coalesce(v_amb, 0),
      'cannot_classify_count', coalesce(v_cannot, 0)
    )
  where id = v_run_id;

  return query
  select
    v_run_id,
    coalesce(v_inspected, 0),
    coalesce(v_applied, 0),
    coalesce(v_det, 0),
    coalesce(v_high, 0),
    greatest(v_created_after - v_created_before, 0),
    coalesce(v_amb, 0),
    coalesce(v_cannot, 0);
end;
$$;

create or replace function public.rollback_pricing_taxonomy_backfill(
  p_run_id uuid
)
returns table (
  run_id uuid,
  reverted_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reverted integer := 0;
begin
  with target_changes as (
    select *
    from public.pricing_taxonomy_backfill_changes
    where run_id = p_run_id
      and reverted_at is null
  ),
  restore_existing as (
    insert into public.pricing_taxonomy_item_group_assignments (pricing_library_item_id, item_group_id, assigned_at, updated_at)
    select c.pricing_library_item_id, c.previous_item_group_id, now(), now()
    from target_changes c
    where c.previous_item_group_id is not null
    on conflict (pricing_library_item_id)
    do update set item_group_id = excluded.item_group_id, updated_at = now()
    returning pricing_library_item_id
  ),
  remove_unassigned as (
    delete from public.pricing_taxonomy_item_group_assignments a
    using target_changes c
    where a.pricing_library_item_id = c.pricing_library_item_id
      and c.previous_item_group_id is null
    returning a.pricing_library_item_id
  )
  select
    coalesce((select count(*) from restore_existing), 0)
      + coalesce((select count(*) from remove_unassigned), 0)
  into v_reverted;

  update public.pricing_taxonomy_backfill_changes
  set reverted_at = now()
  where run_id = p_run_id
    and reverted_at is null;

  return query
  select p_run_id, coalesce(v_reverted, 0);
end;
$$;

commit;
