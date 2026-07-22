-- Migration 048: Default production provenance assignment for new templates and custom profiles (Phase B.1)
-- Additive only: assigns default T&J source/version when source fields are omitted.

begin;

create or replace function public.default_production_provenance_ids()
returns table (
  source_id uuid,
  source_version_id uuid
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_source_id uuid;
  v_source_name text;
  v_source_version_id uuid;
  v_version_name text;
begin
  select s.id, s.source_name
  into v_source_id, v_source_name
  from public.production_data_sources as s
  where s.active = true
    and (
      (s.source_type = 'tj_internal' and s.is_internal = true)
      or public.normalize_text(s.source_name) = public.normalize_text('T&J Company Standard')
    )
  order by
    case when public.normalize_text(s.source_name) = public.normalize_text('T&J Company Standard') then 0 else 1 end,
    s.updated_at desc
  limit 1;

  if v_source_id is null then
    select s.id, s.source_name
    into v_source_id, v_source_name
    from public.production_data_sources as s
    where s.active = true
    order by s.updated_at desc
    limit 1;
  end if;

  if v_source_id is null then
    return;
  end if;

  select v.id, v.version_name
  into v_source_version_id, v_version_name
  from public.production_source_versions as v
  where v.source_id = v_source_id
    and v.active = true
  order by
    case when public.normalize_text(v.version_name) = public.normalize_text('Current Company Standard') then 0 else 1 end,
    v.updated_at desc
  limit 1;

  if v_source_version_id is null then
    select v.id, v.version_name
    into v_source_version_id, v_version_name
    from public.production_source_versions as v
    where v.source_id = v_source_id
    order by v.updated_at desc
    limit 1;
  end if;

  if v_source_version_id is null then
    return;
  end if;

  source_id := v_source_id;
  source_version_id := v_source_version_id;
  return next;
end;
$$;

create or replace function public.production_assign_default_provenance()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_defaults record;
begin
  if new.source_id is not null and new.source_version_id is not null then
    return new;
  end if;

  select d.source_id, d.source_version_id
  into v_defaults
  from public.default_production_provenance_ids() as d
  limit 1;

  if v_defaults.source_id is null or v_defaults.source_version_id is null then
    return new;
  end if;

  if new.source_id is null then
    new.source_id := v_defaults.source_id;
  end if;

  if new.source_version_id is null then
    new.source_version_id := v_defaults.source_version_id;
  end if;

  return new;
end;
$$;

drop trigger if exists production_templates_assign_default_provenance on public.production_templates;
create trigger production_templates_assign_default_provenance
before insert or update on public.production_templates
for each row execute function public.production_assign_default_provenance();

drop trigger if exists custom_profiles_assign_default_provenance on public.pricing_library_custom_production_profiles;
create trigger custom_profiles_assign_default_provenance
before insert or update on public.pricing_library_custom_production_profiles
for each row execute function public.production_assign_default_provenance();

update public.production_templates as t
set
  source_id = coalesce(t.source_id, d.source_id),
  source_version_id = coalesce(t.source_version_id, d.source_version_id)
from public.default_production_provenance_ids() as d
where t.source_id is null
   or t.source_version_id is null;

update public.pricing_library_custom_production_profiles as p
set
  source_id = coalesce(p.source_id, d.source_id),
  source_version_id = coalesce(p.source_version_id, d.source_version_id)
from public.default_production_provenance_ids() as d
where p.source_id is null
   or p.source_version_id is null;

grant execute on function public.default_production_provenance_ids() to anon, authenticated;

grant execute on function public.production_assign_default_provenance() to anon, authenticated;

commit;
