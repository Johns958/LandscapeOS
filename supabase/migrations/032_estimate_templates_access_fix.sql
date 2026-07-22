-- LandscapeOS Estimate Templates - access and creation hardening
-- Fixes role resolution for estimator/office users and routes template creation through protected RPC.

begin;

create or replace function public.estimate_templates_access_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_employee_role text;
  v_claims jsonb;
  v_email text;
begin
  v_role := public.normalize_text(public.app_jwt_role());

  if v_role in ('owner', 'admin', 'office', 'estimator') then
    return true;
  end if;

  begin
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    v_claims := '{}'::jsonb;
  end;

  v_email := public.normalize_text(v_claims ->> 'email');

  select public.normalize_text(e.role)
  into v_employee_role
  from public.employees as e
  where e.id = auth.uid()
     or (v_email <> '' and public.normalize_text(e.email) = v_email)
  order by case when e.id = auth.uid() then 0 else 1 end
  limit 1;

  return v_employee_role in ('owner', 'admin', 'office', 'estimator');
end;
$$;

create or replace function public.create_estimate_template(
  p_template_name text,
  p_estimate_type text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template_id uuid;
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  if nullif(trim(coalesce(p_template_name, '')), '') is null then
    raise exception using errcode = 'P0001', message = 'Template name is required.';
  end if;

  if nullif(trim(coalesce(p_estimate_type, '')), '') is null then
    raise exception using errcode = 'P0001', message = 'Estimate type is required.';
  end if;

  insert into public.estimate_templates (
    template_name,
    estimate_type,
    description,
    active,
    is_archived,
    created_by,
    updated_by
  )
  values (
    trim(p_template_name),
    trim(p_estimate_type),
    nullif(trim(coalesce(p_description, '')), ''),
    true,
    false,
    null,
    null
  )
  returning id into v_template_id;

  return v_template_id;
end;
$$;

revoke all on function public.create_estimate_template(text, text, text) from public;
grant execute on function public.create_estimate_template(text, text, text) to authenticated;

commit;
