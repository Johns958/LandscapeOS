-- LandscapeOS Estimating Platform - owner/admin role resolution hardening
-- Idempotent follow-up: ensures owner access resolves from JWT claims and employee email mapping.

begin;

create or replace function public.app_jwt_role()
returns text
language plpgsql
stable
as $$
declare
  v_claims jsonb;
  v_role text;
begin
  begin
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    v_claims := '{}'::jsonb;
  end;

  v_role := coalesce(
    v_claims ->> 'app_role',
    v_claims -> 'app_metadata' ->> 'app_role',
    v_claims -> 'app_metadata' ->> 'role',
    v_claims -> 'user_metadata' ->> 'role',
    v_claims ->> 'role',
    ''
  );

  return public.normalize_text(v_role);
end;
$$;

create or replace function public.estimate_can_view_internal_costs()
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

create or replace function public.pricing_library_access_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := public.normalize_text(public.app_jwt_role());

  if v_role = 'anon' then
    return true;
  end if;

  return public.estimate_can_view_internal_costs();
end;
$$;

commit;
