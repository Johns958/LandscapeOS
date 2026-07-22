-- Migration 071: Phase 1 RLS policies for classification tables (additive)

begin;

create or replace function public.phase1_classification_read_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public.pricing_library_access_allowed();
end;
$$;

create or replace function public.phase1_classification_manage_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' then
    return true;
  end if;

  return public.estimate_can_manage_dangerous_actions();
end;
$$;

create or replace function public.phase1_classification_item_read_allowed(
  p_pricing_library_item_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.phase1_classification_read_allowed() then
    return false;
  end if;

  return exists (
    select 1
    from public.estimate_labor_unit_defaults d
    where d.id = p_pricing_library_item_id
  );
end;
$$;

create or replace function public.phase1_classification_item_manage_allowed(
  p_pricing_library_item_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.phase1_classification_manage_allowed() then
    return false;
  end if;

  return exists (
    select 1
    from public.estimate_labor_unit_defaults d
    where d.id = p_pricing_library_item_id
  );
end;
$$;

alter table public.pricing_item_types enable row level security;
alter table public.pricing_disciplines enable row level security;
alter table public.pricing_source_types enable row level security;
alter table public.pricing_item_classification enable row level security;
alter table public.pricing_item_secondary_disciplines enable row level security;
alter table public.pricing_item_source_assignments enable row level security;
alter table public.pricing_classification_assignment_runs enable row level security;
alter table public.pricing_classification_assignment_changes enable row level security;

do $$
begin
  drop policy if exists pricing_item_types_select_authenticated on public.pricing_item_types;
  drop policy if exists pricing_item_types_write_service_role on public.pricing_item_types;
  drop policy if exists pricing_item_types_phase1_read on public.pricing_item_types;
  drop policy if exists pricing_item_types_phase1_write_service_only on public.pricing_item_types;

  drop policy if exists pricing_disciplines_select_authenticated on public.pricing_disciplines;
  drop policy if exists pricing_disciplines_write_service_role on public.pricing_disciplines;
  drop policy if exists pricing_disciplines_phase1_read on public.pricing_disciplines;
  drop policy if exists pricing_disciplines_phase1_write_service_only on public.pricing_disciplines;

  drop policy if exists pricing_source_types_select_authenticated on public.pricing_source_types;
  drop policy if exists pricing_source_types_write_service_role on public.pricing_source_types;
  drop policy if exists pricing_source_types_phase1_read on public.pricing_source_types;
  drop policy if exists pricing_source_types_phase1_write_service_only on public.pricing_source_types;

  drop policy if exists pricing_item_classification_select_authenticated on public.pricing_item_classification;
  drop policy if exists pricing_item_classification_write_service_role on public.pricing_item_classification;
  drop policy if exists pricing_item_classification_phase1_read on public.pricing_item_classification;
  drop policy if exists pricing_item_classification_phase1_manage on public.pricing_item_classification;

  drop policy if exists pricing_item_secondary_disciplines_select_authenticated on public.pricing_item_secondary_disciplines;
  drop policy if exists pricing_item_secondary_disciplines_write_service_role on public.pricing_item_secondary_disciplines;
  drop policy if exists pricing_item_secondary_disciplines_phase1_read on public.pricing_item_secondary_disciplines;
  drop policy if exists pricing_item_secondary_disciplines_phase1_manage on public.pricing_item_secondary_disciplines;

  drop policy if exists pricing_item_source_assignments_select_authenticated on public.pricing_item_source_assignments;
  drop policy if exists pricing_item_source_assignments_write_service_role on public.pricing_item_source_assignments;
  drop policy if exists pricing_item_source_assignments_phase1_read on public.pricing_item_source_assignments;
  drop policy if exists pricing_item_source_assignments_phase1_manage on public.pricing_item_source_assignments;

  drop policy if exists pricing_classification_assignment_runs_select_authenticated on public.pricing_classification_assignment_runs;
  drop policy if exists pricing_classification_assignment_runs_write_service_role on public.pricing_classification_assignment_runs;
  drop policy if exists pricing_classification_assignment_runs_phase1_read on public.pricing_classification_assignment_runs;
  drop policy if exists pricing_classification_assignment_runs_phase1_manage on public.pricing_classification_assignment_runs;

  drop policy if exists pricing_classification_assignment_changes_select_authenticated on public.pricing_classification_assignment_changes;
  drop policy if exists pricing_classification_assignment_changes_write_service_role on public.pricing_classification_assignment_changes;
  drop policy if exists pricing_classification_assignment_changes_phase1_read on public.pricing_classification_assignment_changes;
  drop policy if exists pricing_classification_assignment_changes_phase1_manage on public.pricing_classification_assignment_changes;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_types' and policyname = 'pricing_item_types_phase1_read'
  ) then
    create policy pricing_item_types_phase1_read
      on public.pricing_item_types
      for select
      to authenticated, service_role
      using (public.phase1_classification_read_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_disciplines' and policyname = 'pricing_disciplines_phase1_read'
  ) then
    create policy pricing_disciplines_phase1_read
      on public.pricing_disciplines
      for select
      to authenticated, service_role
      using (public.phase1_classification_read_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_source_types' and policyname = 'pricing_source_types_phase1_read'
  ) then
    create policy pricing_source_types_phase1_read
      on public.pricing_source_types
      for select
      to authenticated, service_role
      using (public.phase1_classification_read_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_classification' and policyname = 'pricing_item_classification_phase1_read'
  ) then
    create policy pricing_item_classification_phase1_read
      on public.pricing_item_classification
      for select
      to authenticated, service_role
      using (public.phase1_classification_item_read_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_secondary_disciplines' and policyname = 'pricing_item_secondary_disciplines_phase1_read'
  ) then
    create policy pricing_item_secondary_disciplines_phase1_read
      on public.pricing_item_secondary_disciplines
      for select
      to authenticated, service_role
      using (public.phase1_classification_item_read_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_source_assignments' and policyname = 'pricing_item_source_assignments_phase1_read'
  ) then
    create policy pricing_item_source_assignments_phase1_read
      on public.pricing_item_source_assignments
      for select
      to authenticated, service_role
      using (public.phase1_classification_item_read_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_classification_assignment_runs' and policyname = 'pricing_classification_assignment_runs_phase1_read'
  ) then
    create policy pricing_classification_assignment_runs_phase1_read
      on public.pricing_classification_assignment_runs
      for select
      to authenticated, service_role
      using (public.phase1_classification_manage_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_classification_assignment_changes' and policyname = 'pricing_classification_assignment_changes_phase1_read'
  ) then
    create policy pricing_classification_assignment_changes_phase1_read
      on public.pricing_classification_assignment_changes
      for select
      to authenticated, service_role
      using (public.phase1_classification_manage_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_types' and policyname = 'pricing_item_types_phase1_write_service_only'
  ) then
    create policy pricing_item_types_phase1_write_service_only
      on public.pricing_item_types
      for all
      to service_role
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_disciplines' and policyname = 'pricing_disciplines_phase1_write_service_only'
  ) then
    create policy pricing_disciplines_phase1_write_service_only
      on public.pricing_disciplines
      for all
      to service_role
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_source_types' and policyname = 'pricing_source_types_phase1_write_service_only'
  ) then
    create policy pricing_source_types_phase1_write_service_only
      on public.pricing_source_types
      for all
      to service_role
      using (auth.role() = 'service_role')
      with check (auth.role() = 'service_role');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_classification' and policyname = 'pricing_item_classification_phase1_manage'
  ) then
    create policy pricing_item_classification_phase1_manage
      on public.pricing_item_classification
      for all
      to authenticated, service_role
      using (public.phase1_classification_item_manage_allowed(pricing_library_item_id))
      with check (public.phase1_classification_item_manage_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_secondary_disciplines' and policyname = 'pricing_item_secondary_disciplines_phase1_manage'
  ) then
    create policy pricing_item_secondary_disciplines_phase1_manage
      on public.pricing_item_secondary_disciplines
      for all
      to authenticated, service_role
      using (public.phase1_classification_item_manage_allowed(pricing_library_item_id))
      with check (public.phase1_classification_item_manage_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_item_source_assignments' and policyname = 'pricing_item_source_assignments_phase1_manage'
  ) then
    create policy pricing_item_source_assignments_phase1_manage
      on public.pricing_item_source_assignments
      for all
      to authenticated, service_role
      using (public.phase1_classification_item_manage_allowed(pricing_library_item_id))
      with check (public.phase1_classification_item_manage_allowed(pricing_library_item_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_classification_assignment_runs' and policyname = 'pricing_classification_assignment_runs_phase1_manage'
  ) then
    create policy pricing_classification_assignment_runs_phase1_manage
      on public.pricing_classification_assignment_runs
      for all
      to authenticated, service_role
      using (public.phase1_classification_manage_allowed())
      with check (public.phase1_classification_manage_allowed());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'pricing_classification_assignment_changes' and policyname = 'pricing_classification_assignment_changes_phase1_manage'
  ) then
    create policy pricing_classification_assignment_changes_phase1_manage
      on public.pricing_classification_assignment_changes
      for all
      to authenticated, service_role
      using (public.phase1_classification_manage_allowed())
      with check (public.phase1_classification_manage_allowed());
  end if;
end;
$$;

revoke all on public.pricing_item_types from anon;
revoke all on public.pricing_disciplines from anon;
revoke all on public.pricing_source_types from anon;
revoke all on public.pricing_item_classification from anon;
revoke all on public.pricing_item_secondary_disciplines from anon;
revoke all on public.pricing_item_source_assignments from anon;
revoke all on public.pricing_classification_assignment_runs from anon;
revoke all on public.pricing_classification_assignment_changes from anon;

grant select on public.pricing_item_types to authenticated;
grant select on public.pricing_disciplines to authenticated;
grant select on public.pricing_source_types to authenticated;
grant select on public.pricing_item_classification to authenticated;
grant select on public.pricing_item_secondary_disciplines to authenticated;
grant select on public.pricing_item_source_assignments to authenticated;
grant select on public.pricing_classification_assignment_runs to authenticated;
grant select on public.pricing_classification_assignment_changes to authenticated;

grant all on public.pricing_item_types to service_role;
grant all on public.pricing_disciplines to service_role;
grant all on public.pricing_source_types to service_role;
grant all on public.pricing_item_classification to service_role;
grant all on public.pricing_item_secondary_disciplines to service_role;
grant all on public.pricing_item_source_assignments to service_role;
grant all on public.pricing_classification_assignment_runs to service_role;
grant all on public.pricing_classification_assignment_changes to service_role;

commit;
