-- Migration 074: Phase 1 rollback and verification helpers for classification assignments

begin;

create or replace function public.rollback_phase1_pricing_item_classification(
  p_run_id uuid
)
returns table (
  run_id uuid,
  run_label text,
  deleted_secondary_count integer,
  deleted_source_count integer,
  deleted_primary_count integer,
  deleted_change_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_run_label text;
  v_is_authorized boolean := false;
  v_deleted_secondary integer := 0;
  v_deleted_source integer := 0;
  v_deleted_primary integer := 0;
  v_deleted_changes integer := 0;
begin
  if p_run_id is null then
    raise exception 'rollback_phase1_pricing_item_classification requires a run_id';
  end if;

  if auth.role() = 'service_role' then
    v_is_authorized := true;
  else
    v_is_authorized := public.pricing_library_access_allowed()
      and public.estimate_can_manage_dangerous_actions();
  end if;

  if not v_is_authorized then
    raise exception using errcode = '42501', message = 'Only authorized pricing library administrators can rollback phase1 classification.';
  end if;

  select r.run_id, r.run_label
  into v_run_id, v_run_label
  from public.pricing_classification_assignment_runs r
  where r.run_id = p_run_id
  limit 1;

  if v_run_id is null then
    raise exception 'No phase1 classification run found for run_id %', p_run_id;
  end if;

  delete from public.pricing_item_secondary_disciplines s
    where s.assignment_run_id = v_run_id;
  get diagnostics v_deleted_secondary = row_count;

  delete from public.pricing_item_source_assignments sa
    where sa.assignment_run_id = v_run_id;
  get diagnostics v_deleted_source = row_count;

  delete from public.pricing_item_classification c
    where c.assignment_run_id = v_run_id;
  get diagnostics v_deleted_primary = row_count;

  delete from public.pricing_classification_assignment_changes ch
  where ch.run_id = v_run_id;
  get diagnostics v_deleted_changes = row_count;

  update public.pricing_classification_assignment_runs r
  set
    run_mode = 'rollback',
    finished_at = now(),
    notes = coalesce(r.notes, '') || case when coalesce(r.notes, '') = '' then '' else ' | ' end || 'rolled back via rollback_phase1_pricing_item_classification',
    metadata = coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object(
      'rollback_deleted_secondary_count', v_deleted_secondary,
      'rollback_deleted_source_count', v_deleted_source,
      'rollback_deleted_primary_count', v_deleted_primary,
      'rollback_deleted_change_count', v_deleted_changes
    )
  where r.run_id = v_run_id;

  return query
  select
    v_run_id,
    v_run_label,
    coalesce(v_deleted_secondary, 0),
    coalesce(v_deleted_source, 0),
    coalesce(v_deleted_primary, 0),
    coalesce(v_deleted_changes, 0);
end;
$$;

create or replace function public.preview_phase1_pricing_item_classification_runs()
returns table (
  run_id uuid,
  run_label text,
  run_mode text,
  confidence_scope text[],
  inspected_count integer,
  candidate_count integer,
  inserted_count integer,
  reused_count integer,
  skipped_count integer,
  conflicted_count integer,
  failed_count integer,
  source_inserted_count integer,
  secondary_inserted_count integer,
  started_at timestamptz,
  finished_at timestamptz
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    r.run_id,
    r.run_label,
    r.run_mode,
    r.confidence_scope,
    r.inspected_count,
    r.candidate_count,
    r.inserted_count,
    r.reused_count,
    r.skipped_count,
    r.conflicted_count,
    r.failed_count,
    r.source_inserted_count,
    r.secondary_inserted_count,
    r.started_at,
    r.finished_at
  from public.pricing_classification_assignment_runs r
  order by r.started_at desc, r.run_label;
$$;

revoke all on function public.rollback_phase1_pricing_item_classification(uuid) from public;
grant execute on function public.rollback_phase1_pricing_item_classification(uuid) to authenticated, service_role;

commit;
