-- Migration 046: Production assignment workflow extensions
-- Adds production review metadata, dashboard summary RPC, usage counts,
-- and assignment management helpers on top of the 045 foundation.

begin;

alter table public.production_templates
  add column if not exists production_review_status text not null default 'needs_review' check (production_review_status in ('needs_review', 'approved', 'inactive')),
  add column if not exists production_reviewed_at timestamptz,
  add column if not exists production_reviewed_by uuid references public.employees(id) on delete set null;

alter table public.pricing_library_custom_production_profiles
  add column if not exists production_review_status text not null default 'needs_review' check (production_review_status in ('needs_review', 'approved', 'inactive')),
  add column if not exists production_reviewed_at timestamptz,
  add column if not exists production_reviewed_by uuid references public.employees(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'pricing_library_production_assignments_mode_ck'
      and conrelid = 'public.pricing_library_production_assignments'::regclass
  ) then
    alter table public.pricing_library_production_assignments
      add constraint pricing_library_production_assignments_mode_ck check (
        (profile_mode = 'none' and production_template_id is null)
        or (profile_mode = 'template' and production_template_id is not null)
        or (profile_mode = 'custom' and production_template_id is null)
      );
  end if;
end
$$;

create index if not exists pricing_library_assignments_template_idx
  on public.pricing_library_production_assignments(production_template_id);

create index if not exists pricing_library_custom_profiles_status_idx
  on public.pricing_library_custom_production_profiles(production_review_status, status, updated_at desc);

create index if not exists production_templates_review_idx
  on public.production_templates(production_review_status, status, active, favorite, updated_at desc);

create index if not exists pricing_library_production_assignments_mode_idx
  on public.pricing_library_production_assignments(profile_mode, production_template_id);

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
  if p_pricing_library_item_id is null then
    raise exception using errcode = 'P0001', message = 'Pricing Library item id is required.';
  end if;

  select coalesce(profile_mode, 'none')
  into v_existing_mode
  from public.pricing_library_production_assignments
  where pricing_library_item_id = p_pricing_library_item_id;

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
  v_template_id uuid;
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

commit;
