-- Migration 045: Production and Labor Engine foundation
-- Adds production templates, custom production profiles, item assignments,
-- and projection functions used by Pricing Library and Estimate Workspace.

begin;

create table if not exists public.production_units (
  code text primary key,
  label text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.production_units
  add column if not exists code text,
  add column if not exists label text,
  add column if not exists sort_order integer,
  add column if not exists active boolean,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.production_units
set
  label = coalesce(label, code),
  sort_order = coalesce(sort_order, 0),
  active = coalesce(active, true),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now())
where code is not null;

insert into public.production_units (code, label, sort_order)
values
  ('each', 'Each', 10),
  ('square_foot', 'Square Foot', 20),
  ('square_yard', 'Square Yard', 30),
  ('cubic_yard', 'Cubic Yard', 40),
  ('linear_foot', 'Linear Foot', 50),
  ('acre', 'Acre', 60),
  ('ton', 'Ton', 70),
  ('pound', 'Pound', 80),
  ('gallon', 'Gallon', 90),
  ('bag', 'Bag', 100),
  ('pallet', 'Pallet', 110),
  ('roll', 'Roll', 120),
  ('day', 'Day', 130),
  ('hour', 'Hour', 140)
on conflict (code)
do update
set label = excluded.label,
    sort_order = excluded.sort_order,
    active = true,
    updated_at = now();

create table if not exists public.production_templates (
  id uuid primary key default gen_random_uuid(),
  estimate_type text not null,
  name text not null,
  category text not null,
  status text not null default 'Needs Review' check (status in ('Needs Review', 'Active', 'Inactive')),
  production_review_status text not null default 'needs_review' check (production_review_status in ('needs_review', 'approved', 'inactive')),
  production_reviewed_at timestamptz,
  production_reviewed_by uuid references public.employees(id) on delete set null,
  favorite boolean not null default false,
  active boolean not null default true,
  crew_size numeric(8,2) not null default 1 check (crew_size >= 0),
  production_quantity numeric(14,3) not null default 1 check (production_quantity > 0),
  production_unit text not null references public.production_units(code),
  estimated_labor_hours numeric(14,3) not null default 0 check (estimated_labor_hours >= 0),
  setup_time_minutes numeric(10,2) not null default 0 check (setup_time_minutes >= 0),
  cleanup_time_minutes numeric(10,2) not null default 0 check (cleanup_time_minutes >= 0),
  difficulty numeric(6,2) not null default 1 check (difficulty >= 0),
  waste_factor_percent numeric(6,2) not null default 0 check (waste_factor_percent >= 0),
  material_yield numeric(14,4) not null default 1 check (material_yield > 0),
  packaging_unit text,
  season text,
  weather_sensitive boolean not null default false,
  work_environment text not null default 'Outdoor' check (work_environment in ('Indoor', 'Outdoor', 'Both')),
  notes text,
  normalized_name text generated always as (public.normalize_text(name)) stored,
  created_by uuid references public.employees(id) on delete set null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_templates_estimate_type_ck check (estimate_type in ('Landscape', 'Residential Landscape', 'Commercial Landscape', 'Snow Removal', 'Mowing', 'Irrigation')),
  constraint production_templates_name_per_type_uidx unique (estimate_type, normalized_name)
);

alter table public.production_templates
  add column if not exists production_review_status text,
  add column if not exists production_reviewed_at timestamptz,
  add column if not exists production_reviewed_by uuid references public.employees(id) on delete set null;

update public.production_templates
set
  production_review_status = coalesce(production_review_status, 'needs_review'),
  production_reviewed_at = coalesce(production_reviewed_at, created_at),
  updated_at = coalesce(updated_at, now())
where production_review_status is null;

create index if not exists production_templates_type_idx
  on public.production_templates(estimate_type, status, active, updated_at desc);

create index if not exists production_templates_category_idx
  on public.production_templates(category);

create table if not exists public.production_template_equipment (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.production_templates(id) on delete cascade,
  role text not null default 'primary' check (role in ('primary', 'secondary', 'additional')),
  equipment_name text not null,
  equipment_hours numeric(14,3) not null default 0 check (equipment_hours >= 0),
  equipment_quantity numeric(14,3) not null default 1 check (equipment_quantity >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint production_template_equipment_unique unique (template_id, role, equipment_name)
);

alter table public.production_template_equipment
  add column if not exists role text,
  add column if not exists equipment_name text,
  add column if not exists equipment_hours numeric(14,3),
  add column if not exists equipment_quantity numeric(14,3),
  add column if not exists sort_order integer,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.production_template_equipment
set
  role = coalesce(role, 'primary'),
  equipment_hours = coalesce(equipment_hours, 0),
  equipment_quantity = coalesce(equipment_quantity, 1),
  sort_order = coalesce(sort_order, 0),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now())
where role is null or equipment_name is null;

create index if not exists production_template_equipment_template_idx
  on public.production_template_equipment(template_id, sort_order);

create table if not exists public.pricing_library_custom_production_profiles (
  pricing_library_item_id uuid primary key references public.estimate_labor_unit_defaults(id) on delete cascade,
  template_source_id uuid references public.production_templates(id) on delete set null,
  profile_name text,
  crew_size numeric(8,2) not null default 1 check (crew_size >= 0),
  production_quantity numeric(14,3) not null default 1 check (production_quantity > 0),
  production_unit text not null references public.production_units(code),
  estimated_labor_hours numeric(14,3) not null default 0 check (estimated_labor_hours >= 0),
  setup_time_minutes numeric(10,2) not null default 0 check (setup_time_minutes >= 0),
  cleanup_time_minutes numeric(10,2) not null default 0 check (cleanup_time_minutes >= 0),
  difficulty numeric(6,2) not null default 1 check (difficulty >= 0),
  waste_factor_percent numeric(6,2) not null default 0 check (waste_factor_percent >= 0),
  material_yield numeric(14,4) not null default 1 check (material_yield > 0),
  packaging_unit text,
  season text,
  weather_sensitive boolean not null default false,
  work_environment text not null default 'Outdoor' check (work_environment in ('Indoor', 'Outdoor', 'Both')),
  notes text,
  active boolean not null default true,
  status text not null default 'Needs Review' check (status in ('Needs Review', 'Active', 'Inactive')),
  production_review_status text not null default 'needs_review' check (production_review_status in ('needs_review', 'approved', 'inactive')),
  production_reviewed_at timestamptz,
  production_reviewed_by uuid references public.employees(id) on delete set null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pricing_library_custom_production_profiles
  add column if not exists production_review_status text,
  add column if not exists production_reviewed_at timestamptz,
  add column if not exists production_reviewed_by uuid references public.employees(id) on delete set null;

update public.pricing_library_custom_production_profiles
set
  production_review_status = coalesce(production_review_status, 'needs_review'),
  production_reviewed_at = coalesce(production_reviewed_at, created_at),
  updated_at = coalesce(updated_at, now())
where production_review_status is null;

create table if not exists public.pricing_library_custom_production_equipment (
  id uuid primary key default gen_random_uuid(),
  pricing_library_item_id uuid not null references public.pricing_library_custom_production_profiles(pricing_library_item_id) on delete cascade,
  role text not null default 'primary' check (role in ('primary', 'secondary', 'additional')),
  equipment_name text not null,
  equipment_hours numeric(14,3) not null default 0 check (equipment_hours >= 0),
  equipment_quantity numeric(14,3) not null default 1 check (equipment_quantity >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint custom_profile_equipment_unique unique (pricing_library_item_id, role, equipment_name)
);

alter table public.pricing_library_custom_production_equipment
  add column if not exists role text,
  add column if not exists equipment_name text,
  add column if not exists equipment_hours numeric(14,3),
  add column if not exists equipment_quantity numeric(14,3),
  add column if not exists sort_order integer,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.pricing_library_custom_production_equipment
set
  role = coalesce(role, 'primary'),
  equipment_hours = coalesce(equipment_hours, 0),
  equipment_quantity = coalesce(equipment_quantity, 1),
  sort_order = coalesce(sort_order, 0),
  created_at = coalesce(created_at, now()),
  updated_at = coalesce(updated_at, now())
where role is null or equipment_name is null;

create index if not exists custom_profile_equipment_item_idx
  on public.pricing_library_custom_production_equipment(pricing_library_item_id, sort_order);

create table if not exists public.pricing_library_production_assignments (
  pricing_library_item_id uuid primary key references public.estimate_labor_unit_defaults(id) on delete cascade,
  profile_mode text not null default 'none' check (profile_mode in ('none', 'template', 'custom')),
  production_template_id uuid references public.production_templates(id) on delete set null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pricing_library_production_assignments_mode_ck check (
    (profile_mode = 'none' and production_template_id is null)
    or (profile_mode = 'template' and production_template_id is not null)
    or (profile_mode = 'custom' and production_template_id is null)
  )
);

alter table public.pricing_library_production_assignments
  add column if not exists profile_mode text,
  add column if not exists production_template_id uuid references public.production_templates(id) on delete set null,
  add column if not exists updated_by uuid references public.employees(id) on delete set null,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

update public.pricing_library_production_assignments
set
  profile_mode = coalesce(profile_mode, 'none'),
  updated_at = coalesce(updated_at, now()),
  created_at = coalesce(created_at, now())
where profile_mode is null;

create index if not exists pricing_library_assignments_template_idx
  on public.pricing_library_production_assignments(production_template_id);

create index if not exists pricing_library_custom_profiles_status_idx
  on public.pricing_library_custom_production_profiles(production_review_status, status, updated_at desc);

create index if not exists production_templates_review_idx
  on public.production_templates(production_review_status, status, active, favorite, updated_at desc);

create index if not exists pricing_library_production_assignments_mode_idx
  on public.pricing_library_production_assignments(profile_mode, production_template_id);

create or replace function public.production_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.production_touch_review_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.production_review_status is null then
      new.production_review_status := 'needs_review';
    end if;
    return new;
  end if;

  if new.production_review_status is distinct from old.production_review_status then
    new.production_reviewed_at := now();
    if new.production_review_status = 'approved' then
      new.production_reviewed_by := auth.uid();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists production_templates_touch_updated_at on public.production_templates;
create trigger production_templates_touch_updated_at
before update on public.production_templates
for each row execute function public.production_touch_updated_at();

drop trigger if exists production_templates_touch_review_fields on public.production_templates;
create trigger production_templates_touch_review_fields
before insert or update on public.production_templates
for each row execute function public.production_touch_review_fields();

drop trigger if exists production_template_equipment_touch_updated_at on public.production_template_equipment;
create trigger production_template_equipment_touch_updated_at
before update on public.production_template_equipment
for each row execute function public.production_touch_updated_at();

drop trigger if exists custom_production_profiles_touch_updated_at on public.pricing_library_custom_production_profiles;
create trigger custom_production_profiles_touch_updated_at
before update on public.pricing_library_custom_production_profiles
for each row execute function public.production_touch_updated_at();

drop trigger if exists custom_production_profiles_touch_review_fields on public.pricing_library_custom_production_profiles;
create trigger custom_production_profiles_touch_review_fields
before insert or update on public.pricing_library_custom_production_profiles
for each row execute function public.production_touch_review_fields();

drop trigger if exists custom_production_equipment_touch_updated_at on public.pricing_library_custom_production_equipment;
create trigger custom_production_equipment_touch_updated_at
before update on public.pricing_library_custom_production_equipment
for each row execute function public.production_touch_updated_at();

drop trigger if exists pricing_library_production_assignments_touch_updated_at on public.pricing_library_production_assignments;
create trigger pricing_library_production_assignments_touch_updated_at
before update on public.pricing_library_production_assignments
for each row execute function public.production_touch_updated_at();

create or replace view public.production_template_usage_counts as
select
  a.production_template_id as template_id,
  count(*)::integer as usage_count,
  max(a.updated_at) as last_assigned_at
from public.pricing_library_production_assignments as a
where a.profile_mode = 'template'
  and a.production_template_id is not null
group by a.production_template_id;

create or replace function public.production_library_dashboard_summary()
returns table (
  total_templates integer,
  active_templates integer,
  inactive_templates integer,
  templates_needing_review integer,
  items_using_templates integer,
  items_using_custom_profiles integer,
  items_without_production integer,
  custom_profiles_needing_review integer,
  favorite_templates integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with template_counts as (
    select
      count(*)::integer as total_templates,
      count(*) filter (where t.active and t.status <> 'Inactive')::integer as active_templates,
      count(*) filter (where not t.active or t.status = 'Inactive')::integer as inactive_templates,
      count(*) filter (where t.production_review_status = 'needs_review')::integer as templates_needing_review,
      count(*) filter (where t.favorite)::integer as favorite_templates
    from public.production_templates as t
  ),
  assignment_counts as (
    select
      count(*) filter (where a.profile_mode = 'template')::integer as items_using_templates,
      count(*) filter (where a.profile_mode = 'custom')::integer as items_using_custom_profiles,
      count(*) filter (where a.profile_mode = 'none' or a.profile_mode is null)::integer as items_without_production
    from public.pricing_library_production_assignments as a
  ),
  custom_counts as (
    select
      count(*) filter (where c.production_review_status = 'needs_review')::integer as custom_profiles_needing_review
    from public.pricing_library_custom_production_profiles as c
  )
  select
    tc.total_templates,
    tc.active_templates,
    tc.inactive_templates,
    tc.templates_needing_review,
    ac.items_using_templates,
    ac.items_using_custom_profiles,
    ac.items_without_production,
    cc.custom_profiles_needing_review,
    tc.favorite_templates
  from template_counts as tc
  cross join assignment_counts as ac
  cross join custom_counts as cc;
$$;

create or replace function public.assign_pricing_item_production_template(
  p_pricing_library_item_id uuid,
  p_production_template_id uuid,
  p_replace_custom_profile boolean default false
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_existing_mode text;
begin
  select coalesce(profile_mode, 'none')
  into v_existing_mode
  from public.pricing_library_production_assignments
  where pricing_library_item_id = p_pricing_library_item_id;

  if p_pricing_library_item_id is null then
    raise exception using errcode = 'P0001', message = 'Pricing Library item id is required.';
  end if;

  if p_production_template_id is null then
    delete from public.pricing_library_production_assignments
    where pricing_library_item_id = p_pricing_library_item_id;
    return;
  end if;

  if v_existing_mode = 'custom' and not p_replace_custom_profile then
    raise exception using errcode = 'P0001', message = 'Custom production profile exists. Confirm replacement explicitly.';
  end if;

  insert into public.pricing_library_production_assignments (
    pricing_library_item_id,
    profile_mode,
    production_template_id,
    updated_by,
    updated_at
  )
  values (
    p_pricing_library_item_id,
    'template',
    p_production_template_id,
    auth.uid(),
    now()
  )
  on conflict (pricing_library_item_id)
  do update set
    profile_mode = excluded.profile_mode,
    production_template_id = excluded.production_template_id,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;
end;
$$;

create or replace function public.assign_pricing_item_custom_production_profile(
  p_pricing_library_item_id uuid,
  p_template_source_id uuid default null,
  p_profile_name text default null,
  p_crew_size numeric default 1,
  p_production_quantity numeric default 1,
  p_production_unit text default 'each',
  p_estimated_labor_hours numeric default 0,
  p_setup_time_minutes numeric default 0,
  p_cleanup_time_minutes numeric default 0,
  p_difficulty numeric default 1,
  p_waste_factor_percent numeric default 0,
  p_material_yield numeric default 1,
  p_packaging_unit text default null,
  p_season text default null,
  p_weather_sensitive boolean default false,
  p_work_environment text default 'Outdoor',
  p_notes text default null,
  p_primary_equipment text default null,
  p_secondary_equipment text default null,
  p_equipment_quantity numeric default 1,
  p_equipment_hours numeric default 0,
  p_production_review_status text default 'needs_review'
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_profile_id uuid;
begin
  if p_pricing_library_item_id is null then
    raise exception using errcode = 'P0001', message = 'Pricing Library item id is required.';
  end if;

  insert into public.pricing_library_custom_production_profiles (
    pricing_library_item_id,
    template_source_id,
    profile_name,
    crew_size,
    production_quantity,
    production_unit,
    estimated_labor_hours,
    setup_time_minutes,
    cleanup_time_minutes,
    difficulty,
    waste_factor_percent,
    material_yield,
    packaging_unit,
    season,
    weather_sensitive,
    work_environment,
    notes,
    production_review_status,
    production_reviewed_at,
    production_reviewed_by,
    updated_by,
    updated_at
  )
  values (
    p_pricing_library_item_id,
    p_template_source_id,
    nullif(trim(p_profile_name), ''),
    greatest(coalesce(p_crew_size, 0), 0),
    greatest(coalesce(p_production_quantity, 1), 0.0001),
    p_production_unit,
    greatest(coalesce(p_estimated_labor_hours, 0), 0),
    greatest(coalesce(p_setup_time_minutes, 0), 0),
    greatest(coalesce(p_cleanup_time_minutes, 0), 0),
    greatest(coalesce(p_difficulty, 1), 0),
    greatest(coalesce(p_waste_factor_percent, 0), 0),
    greatest(coalesce(p_material_yield, 1), 0.0001),
    nullif(trim(p_packaging_unit), ''),
    nullif(trim(p_season), ''),
    coalesce(p_weather_sensitive, false),
    coalesce(p_work_environment, 'Outdoor'),
    nullif(trim(p_notes), ''),
    coalesce(p_production_review_status, 'needs_review'),
    case when coalesce(p_production_review_status, 'needs_review') = 'approved' then now() else null end,
    case when coalesce(p_production_review_status, 'needs_review') = 'approved' then auth.uid() else null end,
    auth.uid(),
    now()
  )
  on conflict (pricing_library_item_id)
  do update set
    template_source_id = excluded.template_source_id,
    profile_name = excluded.profile_name,
    crew_size = excluded.crew_size,
    production_quantity = excluded.production_quantity,
    production_unit = excluded.production_unit,
    estimated_labor_hours = excluded.estimated_labor_hours,
    setup_time_minutes = excluded.setup_time_minutes,
    cleanup_time_minutes = excluded.cleanup_time_minutes,
    difficulty = excluded.difficulty,
    waste_factor_percent = excluded.waste_factor_percent,
    material_yield = excluded.material_yield,
    packaging_unit = excluded.packaging_unit,
    season = excluded.season,
    weather_sensitive = excluded.weather_sensitive,
    work_environment = excluded.work_environment,
    notes = excluded.notes,
    production_review_status = excluded.production_review_status,
    production_reviewed_at = excluded.production_reviewed_at,
    production_reviewed_by = excluded.production_reviewed_by,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  delete from public.pricing_library_custom_production_equipment
  where pricing_library_item_id = p_pricing_library_item_id;

  if coalesce(p_primary_equipment, '') <> '' then
    insert into public.pricing_library_custom_production_equipment (
      pricing_library_item_id,
      role,
      equipment_name,
      equipment_hours,
      equipment_quantity,
      sort_order,
      created_at,
      updated_at
    ) values (
      p_pricing_library_item_id,
      'primary',
      p_primary_equipment,
      greatest(coalesce(p_equipment_hours, 0), 0),
      greatest(coalesce(p_equipment_quantity, 1), 0),
      10,
      now(),
      now()
    );
  end if;

  if coalesce(p_secondary_equipment, '') <> '' then
    insert into public.pricing_library_custom_production_equipment (
      pricing_library_item_id,
      role,
      equipment_name,
      equipment_hours,
      equipment_quantity,
      sort_order,
      created_at,
      updated_at
    ) values (
      p_pricing_library_item_id,
      'secondary',
      p_secondary_equipment,
      greatest(coalesce(p_equipment_hours, 0), 0),
      greatest(coalesce(p_equipment_quantity, 1), 0),
      20,
      now(),
      now()
    );
  end if;

  insert into public.pricing_library_production_assignments (
    pricing_library_item_id,
    profile_mode,
    production_template_id,
    updated_by,
    updated_at
  )
  values (
    p_pricing_library_item_id,
    'custom',
    null,
    auth.uid(),
    now()
  )
  on conflict (pricing_library_item_id)
  do update set
    profile_mode = excluded.profile_mode,
    production_template_id = excluded.production_template_id,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;
end;
$$;

grant execute on function public.production_library_dashboard_summary() to anon, authenticated;
grant execute on function public.assign_pricing_item_production_template(uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.assign_pricing_item_custom_production_profile(uuid, uuid, text, numeric, numeric, text, numeric, numeric, numeric, numeric, numeric, numeric, text, text, boolean, text, text, text, text, numeric, numeric, text) to anon, authenticated;

alter table public.production_units enable row level security;
alter table public.production_templates enable row level security;
alter table public.production_template_equipment enable row level security;
alter table public.pricing_library_custom_production_profiles enable row level security;
alter table public.pricing_library_custom_production_equipment enable row level security;
alter table public.pricing_library_production_assignments enable row level security;

drop policy if exists "Production units read" on public.production_units;
create policy "Production units read" on public.production_units
for select to anon, authenticated
using (public.pricing_library_access_allowed());

drop policy if exists "Production templates read" on public.production_templates;
drop policy if exists "Production templates manage" on public.production_templates;
create policy "Production templates read" on public.production_templates
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Production templates manage" on public.production_templates
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Production template equipment read" on public.production_template_equipment;
drop policy if exists "Production template equipment manage" on public.production_template_equipment;
create policy "Production template equipment read" on public.production_template_equipment
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Production template equipment manage" on public.production_template_equipment
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Custom production profile read" on public.pricing_library_custom_production_profiles;
drop policy if exists "Custom production profile manage" on public.pricing_library_custom_production_profiles;
create policy "Custom production profile read" on public.pricing_library_custom_production_profiles
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Custom production profile manage" on public.pricing_library_custom_production_profiles
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Custom production equipment read" on public.pricing_library_custom_production_equipment;
drop policy if exists "Custom production equipment manage" on public.pricing_library_custom_production_equipment;
create policy "Custom production equipment read" on public.pricing_library_custom_production_equipment
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Custom production equipment manage" on public.pricing_library_custom_production_equipment
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Production assignment read" on public.pricing_library_production_assignments;
drop policy if exists "Production assignment manage" on public.pricing_library_production_assignments;
create policy "Production assignment read" on public.pricing_library_production_assignments
for select to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Production assignment manage" on public.pricing_library_production_assignments
for all to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

grant select on public.production_units to anon, authenticated;
grant select, insert, update, delete on public.production_templates to anon, authenticated;
grant select, insert, update, delete on public.production_template_equipment to anon, authenticated;
grant select, insert, update, delete on public.pricing_library_custom_production_profiles to anon, authenticated;
grant select, insert, update, delete on public.pricing_library_custom_production_equipment to anon, authenticated;
grant select, insert, update, delete on public.pricing_library_production_assignments to anon, authenticated;

alter table public.estimate_items
  add column if not exists production_profile_mode text,
  add column if not exists production_template_id uuid references public.production_templates(id) on delete set null,
  add column if not exists production_template_name_snapshot text,
  add column if not exists production_quantity numeric(14,3),
  add column if not exists production_unit text,
  add column if not exists production_days numeric(14,3),
  add column if not exists production_required_crews integer,
  add column if not exists production_setup_time_minutes numeric(10,2),
  add column if not exists production_cleanup_time_minutes numeric(10,2),
  add column if not exists production_estimated_labor_hours numeric(14,3),
  add column if not exists production_labor_hours_per_unit numeric(14,6),
  add column if not exists production_equipment_hours numeric(14,3),
  add column if not exists production_equipment_quantity numeric(14,3),
  add column if not exists production_primary_equipment text,
  add column if not exists production_secondary_equipment text,
  add column if not exists production_waste_factor_percent numeric(6,2),
  add column if not exists production_material_yield numeric(14,4),
  add column if not exists production_packaging_unit text,
  add column if not exists production_season text,
  add column if not exists production_weather_sensitive boolean,
  add column if not exists production_work_environment text,
  add column if not exists production_notes text;

create or replace function public.resolve_pricing_item_production_profile(p_pricing_library_item_id uuid)
returns table (
  profile_mode text,
  template_id uuid,
  template_name text,
  crew_size numeric,
  production_quantity numeric,
  production_unit text,
  estimated_labor_hours numeric,
  setup_time_minutes numeric,
  cleanup_time_minutes numeric,
  difficulty numeric,
  waste_factor_percent numeric,
  material_yield numeric,
  packaging_unit text,
  season text,
  weather_sensitive boolean,
  work_environment text,
  notes text,
  primary_equipment text,
  secondary_equipment text,
  equipment_hours numeric,
  equipment_quantity numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with assignment as (
    select
      coalesce(a.profile_mode, case when c.pricing_library_item_id is not null then 'custom' else 'none' end) as profile_mode,
      a.production_template_id,
      c.pricing_library_item_id as has_custom
    from (select p_pricing_library_item_id as pricing_library_item_id) as seed
    left join public.pricing_library_production_assignments as a
      on a.pricing_library_item_id = seed.pricing_library_item_id
    left join public.pricing_library_custom_production_profiles as c
      on c.pricing_library_item_id = seed.pricing_library_item_id
  ),
  template_payload as (
    select
      t.id as template_id,
      t.name as template_name,
      t.crew_size,
      t.production_quantity,
      t.production_unit,
      t.estimated_labor_hours,
      t.setup_time_minutes,
      t.cleanup_time_minutes,
      t.difficulty,
      t.waste_factor_percent,
      t.material_yield,
      t.packaging_unit,
      t.season,
      t.weather_sensitive,
      t.work_environment,
      t.notes,
      max(case when te.role = 'primary' then te.equipment_name end) as primary_equipment,
      max(case when te.role = 'secondary' then te.equipment_name end) as secondary_equipment,
      coalesce(sum(te.equipment_hours), 0) as equipment_hours,
      coalesce(sum(te.equipment_quantity), 0) as equipment_quantity
    from public.production_templates as t
    left join public.production_template_equipment as te
      on te.template_id = t.id
    group by
      t.id, t.name, t.crew_size, t.production_quantity, t.production_unit, t.estimated_labor_hours,
      t.setup_time_minutes, t.cleanup_time_minutes, t.difficulty, t.waste_factor_percent,
      t.material_yield, t.packaging_unit, t.season, t.weather_sensitive, t.work_environment, t.notes
  ),
  custom_payload as (
    select
      c.template_source_id as template_id,
      coalesce(ts.name, c.profile_name) as template_name,
      c.crew_size,
      c.production_quantity,
      c.production_unit,
      c.estimated_labor_hours,
      c.setup_time_minutes,
      c.cleanup_time_minutes,
      c.difficulty,
      c.waste_factor_percent,
      c.material_yield,
      c.packaging_unit,
      c.season,
      c.weather_sensitive,
      c.work_environment,
      c.notes,
      max(case when ce.role = 'primary' then ce.equipment_name end) as primary_equipment,
      max(case when ce.role = 'secondary' then ce.equipment_name end) as secondary_equipment,
      coalesce(sum(ce.equipment_hours), 0) as equipment_hours,
      coalesce(sum(ce.equipment_quantity), 0) as equipment_quantity
    from public.pricing_library_custom_production_profiles as c
    left join public.pricing_library_custom_production_equipment as ce
      on ce.pricing_library_item_id = c.pricing_library_item_id
    left join public.production_templates as ts
      on ts.id = c.template_source_id
    where c.pricing_library_item_id = p_pricing_library_item_id
    group by
      c.template_source_id, ts.name, c.profile_name, c.crew_size, c.production_quantity, c.production_unit,
      c.estimated_labor_hours, c.setup_time_minutes, c.cleanup_time_minutes, c.difficulty,
      c.waste_factor_percent, c.material_yield, c.packaging_unit, c.season, c.weather_sensitive,
      c.work_environment, c.notes
  )
  select
    a.profile_mode,
    case when a.profile_mode = 'custom' then cp.template_id else tp.template_id end,
    case when a.profile_mode = 'custom' then cp.template_name else tp.template_name end,
    case when a.profile_mode = 'custom' then cp.crew_size else tp.crew_size end,
    case when a.profile_mode = 'custom' then cp.production_quantity else tp.production_quantity end,
    case when a.profile_mode = 'custom' then cp.production_unit else tp.production_unit end,
    case when a.profile_mode = 'custom' then cp.estimated_labor_hours else tp.estimated_labor_hours end,
    case when a.profile_mode = 'custom' then cp.setup_time_minutes else tp.setup_time_minutes end,
    case when a.profile_mode = 'custom' then cp.cleanup_time_minutes else tp.cleanup_time_minutes end,
    case when a.profile_mode = 'custom' then cp.difficulty else tp.difficulty end,
    case when a.profile_mode = 'custom' then cp.waste_factor_percent else tp.waste_factor_percent end,
    case when a.profile_mode = 'custom' then cp.material_yield else tp.material_yield end,
    case when a.profile_mode = 'custom' then cp.packaging_unit else tp.packaging_unit end,
    case when a.profile_mode = 'custom' then cp.season else tp.season end,
    case when a.profile_mode = 'custom' then cp.weather_sensitive else tp.weather_sensitive end,
    case when a.profile_mode = 'custom' then cp.work_environment else tp.work_environment end,
    case when a.profile_mode = 'custom' then cp.notes else tp.notes end,
    case when a.profile_mode = 'custom' then cp.primary_equipment else tp.primary_equipment end,
    case when a.profile_mode = 'custom' then cp.secondary_equipment else tp.secondary_equipment end,
    case when a.profile_mode = 'custom' then cp.equipment_hours else tp.equipment_hours end,
    case when a.profile_mode = 'custom' then cp.equipment_quantity else tp.equipment_quantity end
  from assignment as a
  left join template_payload as tp
    on tp.template_id = a.production_template_id
  left join custom_payload as cp
    on a.profile_mode = 'custom';
$$;

create or replace function public.get_pricing_item_production_projection(
  p_pricing_library_item_id uuid,
  p_quantity numeric default 1
)
returns table (
  profile_mode text,
  template_id uuid,
  template_name text,
  input_quantity numeric,
  crew_size numeric,
  production_quantity numeric,
  production_unit text,
  production_days numeric,
  required_crews integer,
  estimated_labor_hours numeric,
  labor_hours_per_unit numeric,
  setup_time_minutes numeric,
  cleanup_time_minutes numeric,
  equipment_hours numeric,
  equipment_quantity numeric,
  total_equipment_hours numeric,
  primary_equipment text,
  secondary_equipment text,
  waste_factor_percent numeric,
  material_yield numeric,
  effective_material_quantity numeric,
  packaging_unit text,
  season text,
  weather_sensitive boolean,
  work_environment text,
  notes text
)
language sql
stable
security invoker
set search_path = public
as $$
  with profile as (
    select *
    from public.resolve_pricing_item_production_profile(p_pricing_library_item_id)
  ),
  calc as (
    select
      p.profile_mode,
      p.template_id,
      p.template_name,
      greatest(coalesce(p_quantity, 0), 0)::numeric as input_quantity,
      greatest(coalesce(p.crew_size, 0), 0)::numeric as crew_size,
      greatest(coalesce(p.production_quantity, 0.0001), 0.0001)::numeric as production_quantity,
      p.production_unit,
      greatest(coalesce(p.setup_time_minutes, 0), 0)::numeric as setup_time_minutes,
      greatest(coalesce(p.cleanup_time_minutes, 0), 0)::numeric as cleanup_time_minutes,
      greatest(coalesce(p.estimated_labor_hours, 0), 0)::numeric as estimated_labor_hours,
      greatest(coalesce(p.equipment_hours, 0), 0)::numeric as equipment_hours,
      greatest(coalesce(p.equipment_quantity, 0), 0)::numeric as equipment_quantity,
      p.primary_equipment,
      p.secondary_equipment,
      greatest(coalesce(p.waste_factor_percent, 0), 0)::numeric as waste_factor_percent,
      greatest(coalesce(p.material_yield, 1), 0.0001)::numeric as material_yield,
      p.packaging_unit,
      p.season,
      coalesce(p.weather_sensitive, false) as weather_sensitive,
      p.work_environment,
      p.notes
    from profile as p
  )
  select
    c.profile_mode,
    c.template_id,
    c.template_name,
    c.input_quantity,
    c.crew_size,
    c.production_quantity,
    c.production_unit,
    case
      when c.profile_mode = 'none' then 0
      else round((c.input_quantity / c.production_quantity)::numeric, 3)
    end as production_days,
    case
      when c.profile_mode = 'none' then 0
      else ceil(c.input_quantity / c.production_quantity)::integer
    end as required_crews,
    case
      when c.profile_mode = 'none' then 0
      when c.estimated_labor_hours > 0 then round(((c.estimated_labor_hours * c.input_quantity) + ((c.setup_time_minutes + c.cleanup_time_minutes) / 60.0))::numeric, 3)
      else round((((c.input_quantity / c.production_quantity) * 8) + ((c.setup_time_minutes + c.cleanup_time_minutes) / 60.0))::numeric, 3)
    end as estimated_labor_hours,
    case
      when c.profile_mode = 'none' or c.input_quantity = 0 then 0
      when c.estimated_labor_hours > 0 then round((((c.estimated_labor_hours * c.input_quantity) + ((c.setup_time_minutes + c.cleanup_time_minutes) / 60.0)) / c.input_quantity)::numeric, 6)
      else round(((((c.input_quantity / c.production_quantity) * 8) + ((c.setup_time_minutes + c.cleanup_time_minutes) / 60.0)) / c.input_quantity)::numeric, 6)
    end as labor_hours_per_unit,
    c.setup_time_minutes,
    c.cleanup_time_minutes,
    c.equipment_hours,
    c.equipment_quantity,
    case
      when c.profile_mode = 'none' then 0
      else round((c.equipment_hours * (c.input_quantity / c.production_quantity) * greatest(c.equipment_quantity, 1))::numeric, 3)
    end as total_equipment_hours,
    c.primary_equipment,
    c.secondary_equipment,
    c.waste_factor_percent,
    c.material_yield,
    case
      when c.profile_mode = 'none' then c.input_quantity
      else round(((c.input_quantity / c.material_yield) * (1 + (c.waste_factor_percent / 100)))::numeric, 3)
    end as effective_material_quantity,
    c.packaging_unit,
    c.season,
    c.weather_sensitive,
    c.work_environment,
    c.notes
  from calc as c;
$$;

create or replace function public.recalculate_estimate_item_production(
  p_estimate_item_id uuid,
  p_quantity_override numeric default null
)
returns table (
  estimate_item_id uuid,
  labor_hours_per_unit numeric,
  estimated_labor_hours numeric,
  production_days numeric,
  required_crews integer,
  total_equipment_hours numeric,
  profile_mode text,
  template_name text
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_pricing_item_id uuid;
  v_quantity numeric(14,3);
  v_projection record;
begin
  select pricing_library_item_id, quantity
  into v_pricing_item_id, v_quantity
  from public.estimate_items
  where id = p_estimate_item_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate item not found.';
  end if;

  if v_pricing_item_id is null then
    raise exception using errcode = 'P0001', message = 'Estimate item is not linked to a Pricing Library item.';
  end if;

  select *
  into v_projection
  from public.get_pricing_item_production_projection(v_pricing_item_id, coalesce(p_quantity_override, v_quantity, 0))
  limit 1;

  update public.estimate_items
  set labor_hours_per_unit = coalesce(v_projection.labor_hours_per_unit, labor_hours_per_unit),
      production_profile_mode = v_projection.profile_mode,
      production_template_id = v_projection.template_id,
      production_template_name_snapshot = v_projection.template_name,
      production_quantity = v_projection.production_quantity,
      production_unit = v_projection.production_unit,
      production_days = v_projection.production_days,
      production_required_crews = v_projection.required_crews,
      production_setup_time_minutes = v_projection.setup_time_minutes,
      production_cleanup_time_minutes = v_projection.cleanup_time_minutes,
      production_estimated_labor_hours = v_projection.estimated_labor_hours,
      production_labor_hours_per_unit = v_projection.labor_hours_per_unit,
      production_equipment_hours = v_projection.total_equipment_hours,
      production_equipment_quantity = v_projection.equipment_quantity,
      production_primary_equipment = v_projection.primary_equipment,
      production_secondary_equipment = v_projection.secondary_equipment,
      production_waste_factor_percent = v_projection.waste_factor_percent,
      production_material_yield = v_projection.material_yield,
      production_packaging_unit = v_projection.packaging_unit,
      production_season = v_projection.season,
      production_weather_sensitive = v_projection.weather_sensitive,
      production_work_environment = v_projection.work_environment,
      production_notes = v_projection.notes,
      updated_at = now()
  where id = p_estimate_item_id;

  return query
  select
    p_estimate_item_id,
    v_projection.labor_hours_per_unit,
    v_projection.estimated_labor_hours,
    v_projection.production_days,
    v_projection.required_crews,
    v_projection.total_equipment_hours,
    v_projection.profile_mode,
    v_projection.template_name;
end;
$$;

grant execute on function public.resolve_pricing_item_production_profile(uuid) to anon, authenticated;
grant execute on function public.get_pricing_item_production_projection(uuid, numeric) to anon, authenticated;
grant execute on function public.recalculate_estimate_item_production(uuid, numeric) to anon, authenticated;

commit;
