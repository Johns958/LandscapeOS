-- Migration 064: Add confidence-bucket filter support to apply_pricing_taxonomy_backfill

begin;

create or replace function public.apply_pricing_taxonomy_backfill(
  p_run_label text,
  p_confidence_buckets text[]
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
  v_confidence_buckets text[] := coalesce(p_confidence_buckets, array['deterministic', 'high-confidence']);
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
    where p.confidence = any(v_confidence_buckets)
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

  update public.pricing_taxonomy_backfill_runs r
  set
    finished_at = now(),
    applied_count = coalesce(v_applied, 0),
    deterministic_count = coalesce(v_det, 0),
    high_confidence_count = coalesce(v_high, 0),
    created_nodes_count = greatest(v_created_after - v_created_before, 0),
    metadata = jsonb_build_object(
      'inspected_count', coalesce(v_inspected, 0),
      'ambiguous_count', coalesce(v_amb, 0),
      'cannot_classify_count', coalesce(v_cannot, 0),
      'confidence_buckets', v_confidence_buckets
    )
  where r.id = v_run_id;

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
language sql
security definer
set search_path = public
as $$
  select *
  from public.apply_pricing_taxonomy_backfill(
    p_run_label,
    array['deterministic', 'high-confidence']::text[]
  );
$$;

commit;
