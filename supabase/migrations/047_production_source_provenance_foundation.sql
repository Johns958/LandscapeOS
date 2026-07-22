-- Migration 047: Production source provenance foundation (Phase A)
-- Additive only: introduces source/version provenance for production records
-- without changing existing production mode, projection, or estimate save behavior.

begin;

create extension if not exists pgcrypto;

create table if not exists public.production_data_sources (
  id uuid primary key default gen_random_uuid(),
  company_id uuid,
  source_type text not null,
  source_name text not null,
  source_license text,
  description text,
  is_internal boolean not null default false,
  active boolean not null default true,
  normalized_source_name text generated always as (public.normalize_text(source_name)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_data_sources_source_type_ck check (
    source_type in ('tj_internal', 'licensed_rsmeans', 'industry_benchmark', 'vendor', 'custom_import')
  ),
  constraint production_data_sources_source_name_not_blank check (btrim(source_name) <> '')
);

create unique index if not exists production_data_sources_global_uidx
  on public.production_data_sources (source_type, normalized_source_name)
  where company_id is null;

create unique index if not exists production_data_sources_company_uidx
  on public.production_data_sources (company_id, source_type, normalized_source_name)
  where company_id is not null;

create table if not exists public.production_source_versions (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.production_data_sources(id) on delete restrict,
  version_name text not null,
  edition_year integer,
  effective_date date,
  expiration_date date,
  external_version_reference text,
  imported_at timestamptz,
  active boolean not null default true,
  normalized_version_name text generated always as (public.normalize_text(version_name)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_source_versions_version_name_not_blank check (btrim(version_name) <> ''),
  constraint production_source_versions_date_order_ck check (
    expiration_date is null
    or effective_date is null
    or expiration_date >= effective_date
  )
);

create unique index if not exists production_source_versions_source_version_uidx
  on public.production_source_versions (source_id, normalized_version_name);

create unique index if not exists production_source_versions_source_id_id_uidx
  on public.production_source_versions (source_id, id);

create index if not exists production_source_versions_source_id_idx
  on public.production_source_versions (source_id);

alter table public.production_templates
  add column if not exists source_id uuid,
  add column if not exists source_version_id uuid,
  add column if not exists source_reference text,
  add column if not exists external_record_id text,
  add column if not exists imported_at timestamptz;

alter table public.pricing_library_custom_production_profiles
  add column if not exists source_id uuid,
  add column if not exists source_version_id uuid,
  add column if not exists source_reference text,
  add column if not exists external_record_id text,
  add column if not exists imported_at timestamptz;

create index if not exists production_templates_source_id_idx
  on public.production_templates (source_id);

create index if not exists production_templates_source_version_id_idx
  on public.production_templates (source_version_id);

create index if not exists custom_production_profiles_source_id_idx
  on public.pricing_library_custom_production_profiles (source_id);

create index if not exists custom_production_profiles_source_version_id_idx
  on public.pricing_library_custom_production_profiles (source_version_id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_templates_source_id_fkey'
      and conrelid = 'public.production_templates'::regclass
  ) then
    alter table public.production_templates
      add constraint production_templates_source_id_fkey
      foreign key (source_id)
      references public.production_data_sources(id)
      on delete restrict;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_templates_source_version_id_fkey'
      and conrelid = 'public.production_templates'::regclass
  ) then
    alter table public.production_templates
      add constraint production_templates_source_version_id_fkey
      foreign key (source_version_id)
      references public.production_source_versions(id)
      on delete restrict;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_templates_source_pair_ck'
      and conrelid = 'public.production_templates'::regclass
  ) then
    alter table public.production_templates
      add constraint production_templates_source_pair_ck
      check (
        (source_id is null and source_version_id is null)
        or (source_id is not null and source_version_id is not null)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'production_templates_source_version_matches_source_fkey'
      and conrelid = 'public.production_templates'::regclass
  ) then
    alter table public.production_templates
      add constraint production_templates_source_version_matches_source_fkey
      foreign key (source_id, source_version_id)
      references public.production_source_versions(source_id, id)
      on delete restrict;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'custom_production_profiles_source_id_fkey'
      and conrelid = 'public.pricing_library_custom_production_profiles'::regclass
  ) then
    alter table public.pricing_library_custom_production_profiles
      add constraint custom_production_profiles_source_id_fkey
      foreign key (source_id)
      references public.production_data_sources(id)
      on delete restrict;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'custom_production_profiles_source_version_id_fkey'
      and conrelid = 'public.pricing_library_custom_production_profiles'::regclass
  ) then
    alter table public.pricing_library_custom_production_profiles
      add constraint custom_production_profiles_source_version_id_fkey
      foreign key (source_version_id)
      references public.production_source_versions(id)
      on delete restrict;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'custom_production_profiles_source_pair_ck'
      and conrelid = 'public.pricing_library_custom_production_profiles'::regclass
  ) then
    alter table public.pricing_library_custom_production_profiles
      add constraint custom_production_profiles_source_pair_ck
      check (
        (source_id is null and source_version_id is null)
        or (source_id is not null and source_version_id is not null)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'custom_production_profiles_source_version_matches_source_fkey'
      and conrelid = 'public.pricing_library_custom_production_profiles'::regclass
  ) then
    alter table public.pricing_library_custom_production_profiles
      add constraint custom_production_profiles_source_version_matches_source_fkey
      foreign key (source_id, source_version_id)
      references public.production_source_versions(source_id, id)
      on delete restrict;
  end if;
end
$$;

alter table public.production_data_sources enable row level security;
alter table public.production_source_versions enable row level security;

drop policy if exists "Production data sources read" on public.production_data_sources;
drop policy if exists "Production data sources manage" on public.production_data_sources;
create policy "Production data sources read" on public.production_data_sources
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Production data sources manage" on public.production_data_sources
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Production source versions read" on public.production_source_versions;
drop policy if exists "Production source versions manage" on public.production_source_versions;
create policy "Production source versions read" on public.production_source_versions
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Production source versions manage" on public.production_source_versions
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

grant select, insert, update, delete on public.production_data_sources to anon, authenticated;
grant select, insert, update, delete on public.production_source_versions to anon, authenticated;

drop trigger if exists production_data_sources_touch_updated_at on public.production_data_sources;
create trigger production_data_sources_touch_updated_at
before update on public.production_data_sources
for each row execute function public.production_touch_updated_at();

drop trigger if exists production_source_versions_touch_updated_at on public.production_source_versions;
create trigger production_source_versions_touch_updated_at
before update on public.production_source_versions
for each row execute function public.production_touch_updated_at();

do $$
declare
  v_source_id uuid;
  v_version_id uuid;
begin
  select id
  into v_source_id
  from public.production_data_sources
  where company_id is null
    and source_type = 'tj_internal'
    and normalized_source_name = public.normalize_text('T&J Company Standard')
  limit 1;

  if v_source_id is null then
    insert into public.production_data_sources (
      source_type,
      source_name,
      is_internal,
      active,
      description
    )
    values (
      'tj_internal',
      'T&J Company Standard',
      true,
      true,
      'Default internal production source for current company standards.'
    )
    returning id into v_source_id;
  end if;

  select id
  into v_version_id
  from public.production_source_versions
  where source_id = v_source_id
    and normalized_version_name = public.normalize_text('Current Company Standard')
  limit 1;

  if v_version_id is null then
    insert into public.production_source_versions (
      source_id,
      version_name,
      active
    )
    values (
      v_source_id,
      'Current Company Standard',
      true
    )
    returning id into v_version_id;
  end if;

  update public.production_templates
  set source_id = v_source_id,
      source_version_id = v_version_id
  where source_id is null
     or source_version_id is null;

  update public.pricing_library_custom_production_profiles
  set source_id = v_source_id,
      source_version_id = v_version_id
  where source_id is null
     or source_version_id is null;
end
$$;

commit;
