-- Migration 073: Phase 1 deterministic preview and apply functions

begin;

create or replace function public.phase1_map_primary_item_type(
  p_recommended_category text,
  p_linked_plant_id uuid,
  p_linked_product_id uuid,
  p_service text,
  p_description text
)
returns text
language plpgsql
immutable
as $$
declare
  v_category text := public.normalize_text(coalesce(p_recommended_category, ''));
  v_service text := public.normalize_text(coalesce(p_service, ''));
  v_description text := public.normalize_text(coalesce(p_description, ''));
begin
  if p_linked_plant_id is not null then
    return 'Plant';
  end if;

  if p_linked_product_id is not null then
    return 'Product';
  end if;

  if v_category = 'labor' or v_service like '%labor%' then
    return 'Labor';
  end if;

  if v_category = 'equipment' or v_service like '%equipment%' or v_service like '%loader%' or v_service like '%skid%' then
    return 'Equipment';
  end if;

  if v_category in ('irrigation', 'hardscape', 'lighting') then
    return 'Service';
  end if;

  if v_service like '%mulch%' or v_service like '%stone%' or v_service like '%aggregate%' or v_description like '%aggregate%' then
    return 'Material';
  end if;

  return 'Miscellaneous';
end;
$$;

create or replace function public.phase1_map_primary_discipline(
  p_estimate_type text,
  p_recommended_category text,
  p_service text,
  p_description text
)
returns text
language plpgsql
immutable
as $$
declare
  v_estimate_type text := trim(coalesce(p_estimate_type, ''));
  v_category text := public.normalize_text(coalesce(p_recommended_category, ''));
  v_service text := public.normalize_text(coalesce(p_service, ''));
  v_description text := public.normalize_text(coalesce(p_description, ''));
begin
  if v_estimate_type = 'Irrigation' then
    return 'Irrigation';
  elsif v_estimate_type = 'Snow Removal' then
    return 'Snow and Ice';
  elsif v_estimate_type = 'Mowing' then
    return 'Lawn Care';
  elsif v_estimate_type = 'Hardscape' then
    return 'Hardscape';
  elsif v_estimate_type = 'Landscape Lighting' then
    return 'Lighting';
  elsif v_estimate_type in ('Residential Landscape', 'Commercial Landscape', 'Plants', 'Bulk Materials') then
    return 'Landscape';
  end if;

  if v_category = 'irrigation' then return 'Irrigation'; end if;
  if v_category = 'hardscape' then return 'Hardscape'; end if;
  if v_category = 'lighting' then return 'Lighting'; end if;
  if v_category = 'labor' then return 'Landscape'; end if;

  if v_service like '%snow%' or v_description like '%snow%' then return 'Snow and Ice'; end if;
  if v_service like '%mow%' or v_description like '%mow%' then return 'Lawn Care'; end if;
  if v_service like '%tree%' or v_service like '%shrub%' then return 'Tree and Shrub Care'; end if;

  return 'Other';
end;
$$;

create or replace function public.phase1_map_secondary_discipline(
  p_primary_discipline text,
  p_recommended_category text
)
returns text
language plpgsql
immutable
as $$
declare
  v_primary text := trim(coalesce(p_primary_discipline, ''));
  v_category text := public.normalize_text(coalesce(p_recommended_category, ''));
  v_secondary text;
begin
  v_secondary := case
    when v_category = 'irrigation' then 'Irrigation'
    when v_category = 'hardscape' then 'Hardscape'
    when v_category = 'lighting' then 'Lighting'
    when v_category = 'labor' then 'Landscape'
    else null
  end;

  if v_secondary is null or v_secondary = v_primary then
    return null;
  end if;

  return v_secondary;
end;
$$;

create or replace function public.phase1_map_source_type(
  p_workbook_import_source text,
  p_linked_plant_id uuid,
  p_linked_product_id uuid,
  p_current_group_source text
)
returns text
language plpgsql
immutable
as $$
begin
  if nullif(trim(coalesce(p_workbook_import_source, '')), '') is not null then
    return 'Workbook Import';
  end if;

  if p_linked_plant_id is not null then
    return 'Plant Import';
  end if;

  if p_linked_product_id is not null then
    return 'Product Import';
  end if;

  if coalesce(p_current_group_source, '') = 'legacy_fallback' then
    return 'Legacy Migration';
  end if;

  return 'System Generated';
end;
$$;

create or replace function public.preview_phase1_pricing_item_classification()
returns table (
  pricing_library_item_id uuid,
  estimate_type text,
  service text,
  description text,
  current_group_source text,
  taxonomy_item_group_id uuid,
  linked_plant_id uuid,
  linked_product_id uuid,
  workbook_import_source text,
  recommended_item_type text,
  recommended_primary_discipline text,
  recommended_secondary_discipline text,
  recommended_source_type text,
  confidence_bucket text,
  classification_method text,
  classification_reason text
)
language sql
stable
security invoker
set search_path = public
as $$
  with base as (
    select
      p.pricing_library_id as pricing_library_item_id,
      d.estimate_type,
      p.current_service as service,
      p.description,
      p.current_group_source,
      a.item_group_id as taxonomy_item_group_id,
      p.linked_plant_id,
      p.linked_product_id,
      p.workbook_import_source,
      p.recommended_category,
      p.confidence,
      p.classification_reason
    from public.preview_pricing_taxonomy_backfill() p
    join public.estimate_labor_unit_defaults d on d.id = p.pricing_library_id
    left join public.pricing_taxonomy_item_group_assignments a
      on a.pricing_library_item_id = p.pricing_library_id
  )
  select
    b.pricing_library_item_id,
    b.estimate_type,
    b.service,
    b.description,
    b.current_group_source,
    b.taxonomy_item_group_id,
    b.linked_plant_id,
    b.linked_product_id,
    b.workbook_import_source,
    public.phase1_map_primary_item_type(
      b.recommended_category,
      b.linked_plant_id,
      b.linked_product_id,
      b.service,
      b.description
    ) as recommended_item_type,
    public.phase1_map_primary_discipline(
      b.estimate_type,
      b.recommended_category,
      b.service,
      b.description
    ) as recommended_primary_discipline,
    public.phase1_map_secondary_discipline(
      public.phase1_map_primary_discipline(
        b.estimate_type,
        b.recommended_category,
        b.service,
        b.description
      ),
      b.recommended_category
    ) as recommended_secondary_discipline,
    public.phase1_map_source_type(
      b.workbook_import_source,
      b.linked_plant_id,
      b.linked_product_id,
      b.current_group_source
    ) as recommended_source_type,
    case
      when b.confidence = 'deterministic' then 'deterministic'
      when b.confidence = 'high-confidence' then 'rule-based-review'
      when b.confidence = 'ambiguous' then 'manual-review'
      else 'unknown'
    end as confidence_bucket,
    'phase1_preview_v1'::text as classification_method,
    b.classification_reason
  from base b;
$$;

create or replace function public.preview_phase1_pricing_item_classification_summary()
returns table (
  inspected_count integer,
  deterministic_count integer,
  rule_based_review_count integer,
  manual_review_count integer,
  unknown_count integer
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(*)::integer as inspected_count,
    count(*) filter (where confidence_bucket = 'deterministic')::integer as deterministic_count,
    count(*) filter (where confidence_bucket = 'rule-based-review')::integer as rule_based_review_count,
    count(*) filter (where confidence_bucket = 'manual-review')::integer as manual_review_count,
    count(*) filter (where confidence_bucket = 'unknown')::integer as unknown_count
  from public.preview_phase1_pricing_item_classification();
$$;

create or replace function public.apply_phase1_pricing_item_classification(
  p_run_label text,
  p_confidence_buckets text[] default array['deterministic']::text[]
)
returns table (
  run_id uuid,
  inspected_count integer,
  candidate_count integer,
  inserted_count integer,
  reused_count integer,
  skipped_count integer,
  conflicted_count integer,
  failed_count integer,
  source_inserted_count integer,
  secondary_inserted_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_is_authorized boolean := false;
  v_inspected integer := 0;
  v_candidates integer := 0;
  v_inserted integer := 0;
  v_reused integer := 0;
  v_skipped integer := 0;
  v_conflicted integer := 0;
  v_failed integer := 0;
  v_source_inserted integer := 0;
  v_secondary_inserted integer := 0;
  v_invalid_buckets text[];
begin
  if auth.role() = 'service_role' then
    v_is_authorized := true;
  else
    v_is_authorized := public.pricing_library_access_allowed()
      and public.estimate_can_manage_dangerous_actions();
  end if;

  if not v_is_authorized then
    raise exception using errcode = '42501', message = 'Only authorized pricing library administrators can apply phase1 classification.';
  end if;

  if nullif(trim(coalesce(p_run_label, '')), '') is null then
    raise exception 'apply_phase1_pricing_item_classification requires an explicit non-empty run label';
  end if;

  if coalesce(array_length(p_confidence_buckets, 1), 0) = 0 then
    raise exception 'At least one confidence bucket is required';
  end if;

  select array_agg(distinct b)
  into v_invalid_buckets
  from unnest(p_confidence_buckets) as b
  where b <> 'deterministic';

  if v_invalid_buckets is not null then
    raise exception 'Unsupported confidence bucket(s): %. Phase 1 apply only supports deterministic.', v_invalid_buckets;
  end if;

  insert into public.pricing_classification_assignment_runs (
    run_label,
    run_mode,
    confidence_scope,
    notes,
    metadata
  )
  values (
    trim(p_run_label),
    'apply',
    p_confidence_buckets,
    'Phase 1 deterministic-only classification apply',
    jsonb_build_object('function', 'apply_phase1_pricing_item_classification')
  )
  returning run_id into v_run_id;

  with preview as (
    select *
    from public.preview_phase1_pricing_item_classification()
  ),
  totals as (
    select
      count(*)::integer as inspected_count,
      count(*) filter (where confidence_bucket = any(p_confidence_buckets))::integer as candidate_count
    from preview
  ),
  typed as (
    select
      p.*,
      pit.id as primary_item_type_id,
      pd.id as primary_discipline_id,
      psd.id as secondary_discipline_id,
      pst.id as source_type_id
    from preview p
    left join public.pricing_item_types pit
      on lower(pit.name) = lower(p.recommended_item_type)
    left join public.pricing_disciplines pd
      on lower(pd.name) = lower(p.recommended_primary_discipline)
    left join public.pricing_disciplines psd
      on lower(psd.name) = lower(p.recommended_secondary_discipline)
    left join public.pricing_source_types pst
      on lower(pst.name) = lower(p.recommended_source_type)
    where p.confidence_bucket = any(p_confidence_buckets)
  ),
  failed_candidates as (
    select t.pricing_library_item_id
    from typed t
    where t.primary_item_type_id is null
       or t.primary_discipline_id is null
  ),
  existing as (
    select
      t.*,
      c.primary_item_type_id as existing_primary_item_type_id,
      c.primary_discipline_id as existing_primary_discipline_id,
      c.taxonomy_item_group_id as existing_taxonomy_item_group_id
    from typed t
    left join public.pricing_item_classification c
      on c.pricing_library_item_id = t.pricing_library_item_id
    where t.primary_item_type_id is not null
      and t.primary_discipline_id is not null
  ),
  inserted_primary as (
    insert into public.pricing_item_classification (
      pricing_library_item_id,
      primary_item_type_id,
      primary_discipline_id,
      taxonomy_item_group_id,
      classification_confidence,
      classification_method,
      source_of_truth,
      classified_at,
      assignment_run_label,
      assignment_run_id,
      created_at,
      updated_at
    )
    select
      e.pricing_library_item_id,
      e.primary_item_type_id,
      e.primary_discipline_id,
      e.taxonomy_item_group_id,
      e.confidence_bucket,
      e.classification_method,
      'phase1',
      now(),
      trim(p_run_label),
      v_run_id,
      now(),
      now()
    from existing e
    where e.existing_primary_item_type_id is null
    on conflict (pricing_library_item_id) do nothing
    returning pricing_library_item_id, primary_item_type_id, primary_discipline_id, taxonomy_item_group_id
  ),
  reused_primary as (
    select e.pricing_library_item_id
    from existing e
    where e.existing_primary_item_type_id is not null
      and e.existing_primary_item_type_id = e.primary_item_type_id
      and e.existing_primary_discipline_id = e.primary_discipline_id
      and coalesce(e.existing_taxonomy_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
          = coalesce(e.taxonomy_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ),
  conflicted_primary as (
    select e.pricing_library_item_id
    from existing e
    where e.existing_primary_item_type_id is not null
      and (
        e.existing_primary_item_type_id <> e.primary_item_type_id
        or e.existing_primary_discipline_id <> e.primary_discipline_id
        or coalesce(e.existing_taxonomy_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
           <> coalesce(e.taxonomy_item_group_id, '00000000-0000-0000-0000-000000000000'::uuid)
      )
  ),
  inserted_changes as (
    insert into public.pricing_classification_assignment_changes (
      run_id,
      pricing_library_item_id,
      change_type,
      old_primary_item_type_id,
      old_primary_discipline_id,
      old_taxonomy_item_group_id,
      new_primary_item_type_id,
      new_primary_discipline_id,
      new_taxonomy_item_group_id,
      created_at
    )
    select
      v_run_id,
      i.pricing_library_item_id,
      'insert_primary_classification',
      null,
      null,
      null,
      i.primary_item_type_id,
      i.primary_discipline_id,
      i.taxonomy_item_group_id,
      now()
    from inserted_primary i
    on conflict (run_id, pricing_library_item_id, change_type) do nothing
    returning pricing_library_item_id
  ),
  inserted_sources as (
    insert into public.pricing_item_source_assignments (
      pricing_library_item_id,
      source_type_id,
      source_reference,
      import_batch_id,
      detected_from,
      confidence,
      assignment_run_id,
      assignment_run_label,
      created_at
    )
    select
      t.pricing_library_item_id,
      t.source_type_id,
      'phase1-deterministic',
      null,
      t.classification_method,
      t.confidence_bucket,
      v_run_id,
      trim(p_run_label),
      now()
    from typed t
    join inserted_primary i on i.pricing_library_item_id = t.pricing_library_item_id
    where t.source_type_id is not null
    on conflict (pricing_library_item_id, source_type_id, assignment_run_label) do nothing
    returning pricing_library_item_id
  ),
  inserted_secondaries as (
    insert into public.pricing_item_secondary_disciplines (
      pricing_library_item_id,
      discipline_id,
      source,
      assignment_run_id,
      assignment_run_label,
      created_at
    )
    select
      t.pricing_library_item_id,
      t.secondary_discipline_id,
      'phase1-deterministic',
      v_run_id,
      trim(p_run_label),
      now()
    from typed t
    join inserted_primary i on i.pricing_library_item_id = t.pricing_library_item_id
    where t.secondary_discipline_id is not null
    on conflict (pricing_library_item_id, discipline_id) do nothing
    returning pricing_library_item_id
  )
  select
    totals.inspected_count,
    totals.candidate_count,
    (select count(*)::integer from inserted_primary),
    (select count(*)::integer from reused_primary),
    greatest(
      totals.candidate_count
      - (select count(*)::integer from inserted_primary)
      - (select count(*)::integer from reused_primary)
      - (select count(*)::integer from conflicted_primary)
      - (select count(*)::integer from failed_candidates),
      0
    ),
    (select count(*)::integer from conflicted_primary),
    (select count(*)::integer from failed_candidates),
    (select count(*)::integer from inserted_sources),
    (select count(*)::integer from inserted_secondaries)
  into
    v_inspected,
    v_candidates,
    v_inserted,
    v_reused,
    v_skipped,
    v_conflicted,
    v_failed,
    v_source_inserted,
    v_secondary_inserted
  from totals;

  update public.pricing_classification_assignment_runs r
  set
    inspected_count = coalesce(v_inspected, 0),
    candidate_count = coalesce(v_candidates, 0),
    inserted_count = coalesce(v_inserted, 0),
    reused_count = coalesce(v_reused, 0),
    skipped_count = coalesce(v_skipped, 0),
    conflicted_count = coalesce(v_conflicted, 0),
    failed_count = coalesce(v_failed, 0),
    source_inserted_count = coalesce(v_source_inserted, 0),
    secondary_inserted_count = coalesce(v_secondary_inserted, 0),
    finished_at = now(),
    metadata = coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object(
      'apply_scope', p_confidence_buckets,
      'phase', 'phase1',
      'mode', 'deterministic-only'
    )
  where r.run_id = v_run_id;

  return query
  select
    v_run_id,
    coalesce(v_inspected, 0),
    coalesce(v_candidates, 0),
    coalesce(v_inserted, 0),
    coalesce(v_reused, 0),
    coalesce(v_skipped, 0),
    coalesce(v_conflicted, 0),
    coalesce(v_failed, 0),
    coalesce(v_source_inserted, 0),
    coalesce(v_secondary_inserted, 0);
end;
$$;

revoke all on function public.apply_phase1_pricing_item_classification(text, text[]) from public;
grant execute on function public.apply_phase1_pricing_item_classification(text, text[]) to authenticated, service_role;

commit;
