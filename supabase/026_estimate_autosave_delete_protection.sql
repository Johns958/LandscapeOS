-- LandscapeOS Estimating Platform - protected estimate delete/archive support
-- Adds authorization helper, archive columns, and protected delete RPC.

begin;

alter table public.estimates
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz;

create index if not exists estimates_is_archived_idx on public.estimates(is_archived, updated_at desc);

create or replace function public.estimate_can_manage_dangerous_actions()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_employee_role text;
begin
  v_role := public.normalize_text(public.app_jwt_role());

  -- Keep local dev behavior usable when no authenticated session is present.
  if v_role = 'anon' then
    return true;
  end if;

  if v_role in ('owner', 'admin', 'office') then
    return true;
  end if;

  select public.normalize_text(e.role)
  into v_employee_role
  from public.employees as e
  where e.id = auth.uid()
  limit 1;

  return v_employee_role in ('owner', 'admin', 'office');
end;
$$;

create or replace function public.delete_estimate_protected(
  p_estimate_id uuid,
  p_archive_if_blocked boolean default false
)
returns table(action text, message text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_estimate public.estimates%rowtype;
  v_has_job_link boolean;
  v_has_invoice_link boolean;
  v_has_conversion_link boolean;
  v_status_blocked boolean;
  v_reason text := '';
begin
  if p_estimate_id is null then
    raise exception using errcode = 'P0001', message = 'Estimate id is required.';
  end if;

  if not public.estimate_can_manage_dangerous_actions() then
    raise exception using errcode = '42501', message = 'Only authorized office administrators can delete or archive estimates.';
  end if;

  select *
  into v_estimate
  from public.estimates
  where id = p_estimate_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate not found.';
  end if;

  select exists(
    select 1
    from public.jobs as j
    where j.source_estimate_id = p_estimate_id
  ) into v_has_job_link;

  select exists(
    select 1
    from public.invoices as i
    join public.jobs as j on j.id = i.job_id
    where j.source_estimate_id = p_estimate_id
  ) into v_has_invoice_link;

  select exists(
    select 1
    from public.job_items as ji
    where ji.source_estimate_item_id in (
      select ei.id
      from public.estimate_items as ei
      where ei.estimate_id = p_estimate_id
    )
  ) into v_has_conversion_link;

  v_status_blocked := coalesce(v_estimate.status, 'Draft') not in ('Draft', 'Ready for Review');

  if v_status_blocked then
    v_reason := format('Status %s is protected.', coalesce(v_estimate.status, 'Draft'));
  end if;

  if v_has_job_link or v_has_invoice_link or v_has_conversion_link then
    v_reason := trim(both ' ' from concat_ws(' ', v_reason, 'Estimate is linked to protected job/invoice/conversion records.'));
  end if;

  if v_reason <> '' then
    if p_archive_if_blocked then
      update public.estimates
      set is_archived = true,
          archived_at = now(),
          updated_at = now()
      where id = p_estimate_id;

      return query select 'archived'::text, coalesce(v_reason, 'Estimate archived.');
      return;
    end if;

    raise exception using errcode = 'P0001', message = v_reason || ' Delete is blocked; archive is allowed for authorized office administrators.';
  end if;

  delete from public.estimates
  where id = p_estimate_id;

  return query select 'deleted'::text, 'Estimate and related editable records deleted.'::text;
end;
$$;

revoke all on function public.estimate_can_manage_dangerous_actions() from public;
grant execute on function public.estimate_can_manage_dangerous_actions() to anon, authenticated;

revoke all on function public.delete_estimate_protected(uuid, boolean) from public;
grant execute on function public.delete_estimate_protected(uuid, boolean) to anon, authenticated;

commit;
