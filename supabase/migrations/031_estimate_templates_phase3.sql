-- LandscapeOS Estimating Platform - Phase 3 Estimate Templates
-- Adds template workspace/editor schema and protected RPCs.

begin;

alter table public.estimates
  add column if not exists source_template_id uuid,
  add column if not exists source_template_name_snapshot text;

create table if not exists public.estimate_templates (
  id uuid primary key default gen_random_uuid(),
  template_name text not null,
  estimate_type text not null,
  description text,
  customer_notes text,
  internal_notes text,
  terms_and_conditions text,
  adjusted_total_labor_hours numeric(14,3),
  adjusted_labor_hours_manual_override boolean not null default false,
  crew_size integer not null default 1,
  crew_labor_rate_per_hour numeric(14,2) not null default 0,
  is_archived boolean not null default false,
  archived_at timestamptz,
  active boolean not null default true,
  created_by uuid references public.employees(id) on delete set null,
  updated_by uuid references public.employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.estimates
  drop constraint if exists estimates_source_template_id_fkey;
alter table public.estimates
  add constraint estimates_source_template_id_fkey
  foreign key (source_template_id) references public.estimate_templates(id) on delete set null;

create table if not exists public.estimate_template_sections (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.estimate_templates(id) on delete cascade,
  section_name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.estimate_template_items (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.estimate_templates(id) on delete cascade,
  section_id uuid references public.estimate_template_sections(id) on delete set null,
  pricing_library_item_id uuid references public.estimate_labor_unit_defaults(id) on delete set null,
  service text not null default '',
  description text not null default '',
  specification text,
  quantity numeric(14,3) not null default 1,
  unit text not null default 'each',
  material_cost_per_unit numeric(14,2) not null default 0,
  labor_hours_per_unit numeric(14,3) not null default 0,
  unit_price numeric(14,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.estimate_template_equipment_rows (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.estimate_templates(id) on delete cascade,
  equipment_name text not null,
  days numeric(14,3) not null default 0,
  daily_rate numeric(14,2) not null default 0,
  total_cost numeric(14,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists estimate_templates_type_archived_idx
  on public.estimate_templates(estimate_type, is_archived, updated_at desc);
create index if not exists estimate_templates_name_search_idx
  on public.estimate_templates(lower(template_name));
create index if not exists estimate_template_sections_template_idx
  on public.estimate_template_sections(template_id, sort_order);
create index if not exists estimate_template_items_template_idx
  on public.estimate_template_items(template_id, sort_order);
create index if not exists estimate_template_items_section_idx
  on public.estimate_template_items(section_id, sort_order);
create index if not exists estimate_template_items_pricing_idx
  on public.estimate_template_items(pricing_library_item_id);
create index if not exists estimate_template_equipment_template_idx
  on public.estimate_template_equipment_rows(template_id, sort_order);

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
begin
  v_role := public.normalize_text(public.app_jwt_role());

  if v_role in ('owner', 'admin', 'office', 'estimator') then
    return true;
  end if;

  select public.normalize_text(e.role)
  into v_employee_role
  from public.employees as e
  where e.id = auth.uid()
  limit 1;

  return v_employee_role in ('owner', 'admin', 'office', 'estimator');
end;
$$;

create or replace function public.set_template_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.set_template_equipment_total()
returns trigger
language plpgsql
as $$
begin
  new.days := greatest(coalesce(new.days, 0), 0);
  new.daily_rate := greatest(coalesce(new.daily_rate, 0), 0);
  new.total_cost := round((new.days * new.daily_rate)::numeric, 2);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists estimate_templates_set_updated_at on public.estimate_templates;
create trigger estimate_templates_set_updated_at
before update on public.estimate_templates
for each row execute function public.set_template_updated_at();

drop trigger if exists estimate_template_sections_set_updated_at on public.estimate_template_sections;
create trigger estimate_template_sections_set_updated_at
before update on public.estimate_template_sections
for each row execute function public.set_template_updated_at();

drop trigger if exists estimate_template_items_set_updated_at on public.estimate_template_items;
create trigger estimate_template_items_set_updated_at
before update on public.estimate_template_items
for each row execute function public.set_template_updated_at();

drop trigger if exists estimate_template_equipment_rows_set_total on public.estimate_template_equipment_rows;
create trigger estimate_template_equipment_rows_set_total
before insert or update on public.estimate_template_equipment_rows
for each row execute function public.set_template_equipment_total();

alter table public.estimate_templates enable row level security;
alter table public.estimate_template_sections enable row level security;
alter table public.estimate_template_items enable row level security;
alter table public.estimate_template_equipment_rows enable row level security;

drop policy if exists "Template read" on public.estimate_templates;
create policy "Template read" on public.estimate_templates
for select to authenticated
using (public.estimate_templates_access_allowed());

drop policy if exists "Template manage" on public.estimate_templates;
create policy "Template manage" on public.estimate_templates
for all to authenticated
using (public.estimate_templates_access_allowed())
with check (public.estimate_templates_access_allowed());

drop policy if exists "Template section read" on public.estimate_template_sections;
create policy "Template section read" on public.estimate_template_sections
for select to authenticated
using (
  public.estimate_templates_access_allowed()
  and exists (
    select 1
    from public.estimate_templates t
    where t.id = estimate_template_sections.template_id
  )
);

drop policy if exists "Template section manage" on public.estimate_template_sections;
create policy "Template section manage" on public.estimate_template_sections
for all to authenticated
using (public.estimate_templates_access_allowed())
with check (public.estimate_templates_access_allowed());

drop policy if exists "Template item read" on public.estimate_template_items;
create policy "Template item read" on public.estimate_template_items
for select to authenticated
using (
  public.estimate_templates_access_allowed()
  and exists (
    select 1
    from public.estimate_templates t
    where t.id = estimate_template_items.template_id
  )
);

drop policy if exists "Template item manage" on public.estimate_template_items;
create policy "Template item manage" on public.estimate_template_items
for all to authenticated
using (public.estimate_templates_access_allowed())
with check (public.estimate_templates_access_allowed());

drop policy if exists "Template equipment read" on public.estimate_template_equipment_rows;
create policy "Template equipment read" on public.estimate_template_equipment_rows
for select to authenticated
using (
  public.estimate_templates_access_allowed()
  and exists (
    select 1
    from public.estimate_templates t
    where t.id = estimate_template_equipment_rows.template_id
  )
);

drop policy if exists "Template equipment manage" on public.estimate_template_equipment_rows;
create policy "Template equipment manage" on public.estimate_template_equipment_rows
for all to authenticated
using (public.estimate_templates_access_allowed())
with check (public.estimate_templates_access_allowed());

create or replace function public.duplicate_estimate_template(
  p_template_id uuid,
  p_new_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template public.estimate_templates%rowtype;
  v_new_template_id uuid;
  v_new_section_id uuid;
  v_section record;
  v_item record;
  v_section_map jsonb := '{}'::jsonb;
  v_new_name text;
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  select *
  into v_template
  from public.estimate_templates
  where id = p_template_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Template not found.';
  end if;

  v_new_name := coalesce(nullif(trim(coalesce(p_new_name, '')), ''), v_template.template_name || ' Copy');

  insert into public.estimate_templates (
    template_name,
    estimate_type,
    description,
    customer_notes,
    internal_notes,
    terms_and_conditions,
    adjusted_total_labor_hours,
    adjusted_labor_hours_manual_override,
    crew_size,
    crew_labor_rate_per_hour,
    is_archived,
    archived_at,
    active,
    created_by,
    updated_by
  )
  values (
    v_new_name,
    v_template.estimate_type,
    v_template.description,
    v_template.customer_notes,
    v_template.internal_notes,
    v_template.terms_and_conditions,
    v_template.adjusted_total_labor_hours,
    v_template.adjusted_labor_hours_manual_override,
    v_template.crew_size,
    v_template.crew_labor_rate_per_hour,
    false,
    null,
    true,
    auth.uid(),
    auth.uid()
  )
  returning id into v_new_template_id;

  for v_section in
    select s.*
    from public.estimate_template_sections s
    where s.template_id = p_template_id
    order by s.sort_order
  loop
    v_new_section_id := gen_random_uuid();
    v_section_map := v_section_map || jsonb_build_object(v_section.id::text, v_new_section_id::text);

    insert into public.estimate_template_sections (id, template_id, section_name, sort_order)
    values (v_new_section_id, v_new_template_id, v_section.section_name, v_section.sort_order);
  end loop;

  for v_item in
    select i.*
    from public.estimate_template_items i
    where i.template_id = p_template_id
    order by i.sort_order
  loop
    insert into public.estimate_template_items (
      template_id,
      section_id,
      pricing_library_item_id,
      service,
      description,
      specification,
      quantity,
      unit,
      material_cost_per_unit,
      labor_hours_per_unit,
      unit_price,
      sort_order
    )
    values (
      v_new_template_id,
      case
        when v_item.section_id is null then null
        else (v_section_map ->> v_item.section_id::text)::uuid
      end,
      v_item.pricing_library_item_id,
      v_item.service,
      v_item.description,
      v_item.specification,
      v_item.quantity,
      v_item.unit,
      v_item.material_cost_per_unit,
      v_item.labor_hours_per_unit,
      v_item.unit_price,
      v_item.sort_order
    );
  end loop;

  insert into public.estimate_template_equipment_rows (
    template_id,
    equipment_name,
    days,
    daily_rate,
    sort_order
  )
  select
    v_new_template_id,
    e.equipment_name,
    e.days,
    e.daily_rate,
    e.sort_order
  from public.estimate_template_equipment_rows e
  where e.template_id = p_template_id
  order by e.sort_order;

  return v_new_template_id;
end;
$$;

create or replace function public.set_estimate_template_archived(
  p_template_id uuid,
  p_archived boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  update public.estimate_templates
  set is_archived = coalesce(p_archived, false),
      archived_at = case when coalesce(p_archived, false) then now() else null end,
      active = case when coalesce(p_archived, false) then false else true end,
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_template_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Template not found.';
  end if;
end;
$$;

create or replace function public.save_estimate_as_template(
  p_estimate_id uuid,
  p_template_name text,
  p_estimate_type text,
  p_description text default null,
  p_include_sections_items boolean default true,
  p_include_quantities boolean default true,
  p_include_production_defaults boolean default true,
  p_include_equipment_rows boolean default true,
  p_include_customer_notes boolean default true,
  p_include_internal_notes boolean default true,
  p_include_terms boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_estimate public.estimates%rowtype;
  v_template_id uuid;
  v_section record;
  v_item record;
  v_new_section_id uuid;
  v_section_map jsonb := '{}'::jsonb;
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  if p_estimate_id is null then
    raise exception using errcode = 'P0001', message = 'Estimate id is required.';
  end if;

  if nullif(trim(coalesce(p_template_name, '')), '') is null then
    raise exception using errcode = 'P0001', message = 'Template name is required.';
  end if;

  select *
  into v_estimate
  from public.estimates
  where id = p_estimate_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate not found.';
  end if;

  insert into public.estimate_templates (
    template_name,
    estimate_type,
    description,
    customer_notes,
    internal_notes,
    terms_and_conditions,
    adjusted_total_labor_hours,
    adjusted_labor_hours_manual_override,
    crew_size,
    crew_labor_rate_per_hour,
    is_archived,
    active,
    created_by,
    updated_by
  )
  values (
    trim(p_template_name),
    coalesce(nullif(trim(coalesce(p_estimate_type, '')), ''), coalesce(v_estimate.estimate_type, 'Residential Landscape')),
    nullif(trim(coalesce(p_description, '')), ''),
    case when coalesce(p_include_customer_notes, true) then v_estimate.customer_notes else null end,
    case when coalesce(p_include_internal_notes, true) then v_estimate.internal_notes else null end,
    case when coalesce(p_include_terms, true) then v_estimate.terms_and_conditions else null end,
    case when coalesce(p_include_production_defaults, true) then greatest(coalesce(v_estimate.adjusted_total_labor_hours, 0), 0) else null end,
    case when coalesce(p_include_production_defaults, true) then coalesce(v_estimate.adjusted_labor_hours_manual_override, false) else false end,
    case
      when coalesce(p_include_production_defaults, true) and coalesce(v_estimate.adjusted_total_labor_hours, 0) > 0 then greatest(coalesce(v_estimate.crew_size, 1), 1)
      when coalesce(p_include_production_defaults, true) then greatest(coalesce(v_estimate.crew_size, 0), 0)
      else 1
    end,
    case when coalesce(p_include_production_defaults, true) then greatest(coalesce(v_estimate.crew_labor_rate_per_hour, 0), 0) else 0 end,
    false,
    true,
    auth.uid(),
    auth.uid()
  )
  returning id into v_template_id;

  if coalesce(p_include_sections_items, true) then
    for v_section in
      select s.*
      from public.estimate_sections s
      where s.estimate_id = p_estimate_id
      order by s.sort_order
    loop
      v_new_section_id := gen_random_uuid();
      v_section_map := v_section_map || jsonb_build_object(v_section.id::text, v_new_section_id::text);

      insert into public.estimate_template_sections (id, template_id, section_name, sort_order)
      values (v_new_section_id, v_template_id, v_section.section_name, v_section.sort_order);
    end loop;

    for v_item in
      select i.*
      from public.estimate_items i
      where i.estimate_id = p_estimate_id
      order by i.sort_order
    loop
      insert into public.estimate_template_items (
        template_id,
        section_id,
        pricing_library_item_id,
        service,
        description,
        specification,
        quantity,
        unit,
        material_cost_per_unit,
        labor_hours_per_unit,
        unit_price,
        sort_order
      )
      values (
        v_template_id,
        case
          when v_item.section_id is null then null
          else (v_section_map ->> v_item.section_id::text)::uuid
        end,
        v_item.pricing_library_item_id,
        coalesce(v_item.service, ''),
        coalesce(v_item.description, coalesce(v_item.service, 'Template line')),
        v_item.specification,
        case when coalesce(p_include_quantities, true) then greatest(coalesce(v_item.quantity, 1), 0) else 1 end,
        coalesce(nullif(trim(coalesce(v_item.unit, '')), ''), 'each'),
        greatest(coalesce(v_item.material_cost_per_unit, 0), 0),
        greatest(coalesce(v_item.labor_hours_per_unit, 0), 0),
        greatest(coalesce(v_item.unit_price, 0), 0),
        v_item.sort_order
      );
    end loop;
  end if;

  if coalesce(p_include_equipment_rows, true) then
    insert into public.estimate_template_equipment_rows (
      template_id,
      equipment_name,
      days,
      daily_rate,
      sort_order
    )
    select
      v_template_id,
      e.equipment_name,
      e.days,
      e.daily_rate,
      e.sort_order
    from public.estimate_equipment_rows e
    where e.estimate_id = p_estimate_id
    order by e.sort_order;
  end if;

  return v_template_id;
end;
$$;

create or replace function public.create_estimate_from_template(
  p_template_id uuid,
  p_customer_id uuid,
  p_property_id uuid default null,
  p_estimate_name text default null,
  p_estimate_date date default null,
  p_valid_until date default null
)
returns table(new_estimate_id uuid, skipped_linked_items integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template public.estimate_templates%rowtype;
  v_estimate_id uuid;
  v_section record;
  v_item record;
  v_section_map jsonb := '{}'::jsonb;
  v_new_section_id uuid;
  v_skipped integer := 0;
  v_estimate_number text;
  v_pricing record;
  v_quantity numeric(14,3);
  v_material_per_unit numeric(14,2);
  v_labor_hours_per_unit numeric(14,3);
  v_unit_price numeric(14,2);
  v_service text;
  v_description text;
  v_specification text;
  v_unit text;
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  select *
  into v_template
  from public.estimate_templates
  where id = p_template_id
    and not is_archived
    and active;

  if not found then
    raise exception using errcode = 'P0002', message = 'Template not found or archived.';
  end if;

  v_estimate_number := 'EST-' || to_char(current_date, 'YYYY') || '-' || lpad((floor(random() * 90000 + 10000))::text, 5, '0');

  insert into public.estimates (
    customer_id,
    property_id,
    estimate_number,
    estimate_name,
    project_name,
    estimate_type,
    project_type,
    estimate_date,
    valid_until,
    status,
    customer_notes,
    internal_notes,
    terms_and_conditions,
    adjusted_total_labor_hours,
    adjusted_labor_hours_manual_override,
    crew_size,
    crew_labor_rate_per_hour,
    source_template_id,
    source_template_name_snapshot
  )
  values (
    p_customer_id,
    p_property_id,
    v_estimate_number,
    coalesce(nullif(trim(coalesce(p_estimate_name, '')), ''), v_template.template_name),
    coalesce(nullif(trim(coalesce(p_estimate_name, '')), ''), v_template.template_name),
    v_template.estimate_type,
    v_template.estimate_type,
    coalesce(p_estimate_date, current_date),
    coalesce(p_valid_until, current_date + interval '30 days'),
    'Draft',
    v_template.customer_notes,
    v_template.internal_notes,
    v_template.terms_and_conditions,
    coalesce(v_template.adjusted_total_labor_hours, 0),
    coalesce(v_template.adjusted_labor_hours_manual_override, false),
    case
      when coalesce(v_template.adjusted_total_labor_hours, 0) > 0 then greatest(coalesce(v_template.crew_size, 1), 1)
      else greatest(coalesce(v_template.crew_size, 0), 0)
    end,
    greatest(coalesce(v_template.crew_labor_rate_per_hour, 0), 0),
    v_template.id,
    v_template.template_name
  )
  returning id into v_estimate_id;

  for v_section in
    select s.*
    from public.estimate_template_sections s
    where s.template_id = p_template_id
    order by s.sort_order
  loop
    v_new_section_id := gen_random_uuid();
    v_section_map := v_section_map || jsonb_build_object(v_section.id::text, v_new_section_id::text);

    insert into public.estimate_sections (id, estimate_id, section_name, sort_order)
    values (v_new_section_id, v_estimate_id, v_section.section_name, v_section.sort_order);
  end loop;

  for v_item in
    select i.*
    from public.estimate_template_items i
    where i.template_id = p_template_id
    order by i.sort_order
  loop
    v_quantity := greatest(coalesce(v_item.quantity, 1), 0);
    v_material_per_unit := greatest(coalesce(v_item.material_cost_per_unit, 0), 0);
    v_labor_hours_per_unit := greatest(coalesce(v_item.labor_hours_per_unit, 0), 0);
    v_unit_price := greatest(coalesce(v_item.unit_price, 0), 0);
    v_service := coalesce(v_item.service, 'Service');
    v_description := coalesce(v_item.description, v_service);
    v_specification := v_item.specification;
    v_unit := coalesce(nullif(trim(coalesce(v_item.unit, '')), ''), 'each');

    if v_item.pricing_library_item_id is not null then
      select
        d.service,
        d.description,
        d.specification,
        d.unit,
        d.material_cost_per_unit,
        d.labor_hours_per_unit,
        d.unit_price
      into v_pricing
      from public.estimate_labor_unit_defaults d
      where d.id = v_item.pricing_library_item_id
        and d.active;

      if not found then
        v_skipped := v_skipped + 1;
        continue;
      end if;

      v_service := coalesce(v_pricing.service, v_service);
      v_description := coalesce(v_pricing.description, v_description);
      v_specification := coalesce(v_pricing.specification, v_specification);
      v_unit := coalesce(nullif(trim(coalesce(v_pricing.unit, '')), ''), v_unit);
      v_material_per_unit := greatest(coalesce(v_pricing.material_cost_per_unit, 0), 0);
      v_labor_hours_per_unit := greatest(coalesce(v_pricing.labor_hours_per_unit, 0), 0);
      v_unit_price := greatest(coalesce(v_pricing.unit_price, 0), 0);
    end if;

    insert into public.estimate_items (
      estimate_id,
      section_id,
      pricing_library_item_id,
      category,
      service,
      description,
      specification,
      quantity,
      unit,
      material_cost_per_unit,
      labor_hours_per_unit,
      total_labor_hours,
      labor_rate,
      total_labor_cost,
      labor_cost,
      equipment_cost,
      unit_price,
      line_revenue,
      estimated_line_cost,
      gross_profit,
      margin_percent,
      customer_unit_price_visible,
      sort_order
    )
    values (
      v_estimate_id,
      case when v_item.section_id is null then null else (v_section_map ->> v_item.section_id::text)::uuid end,
      v_item.pricing_library_item_id,
      coalesce(v_service, 'Service'),
      coalesce(v_description, 'Service item'),
      v_specification,
      v_quantity,
      v_unit,
      v_material_per_unit,
      v_labor_hours_per_unit,
      round((v_quantity * v_labor_hours_per_unit)::numeric, 3),
      0,
      0,
      0,
      0,
      v_unit_price,
      round((v_quantity * v_unit_price)::numeric, 2),
      round((v_quantity * v_material_per_unit)::numeric, 2),
      round(((v_quantity * v_unit_price) - (v_quantity * v_material_per_unit))::numeric, 2),
      case when (v_quantity * v_unit_price) = 0 then 0 else round(((((v_quantity * v_unit_price) - (v_quantity * v_material_per_unit)) / (v_quantity * v_unit_price)) * 100)::numeric, 2) end,
      true,
      v_item.sort_order
    );
  end loop;

  insert into public.estimate_equipment_rows (
    estimate_id,
    equipment_name,
    days,
    daily_rate,
    sort_order
  )
  select
    v_estimate_id,
    e.equipment_name,
    e.days,
    e.daily_rate,
    e.sort_order
  from public.estimate_template_equipment_rows e
  where e.template_id = p_template_id
  order by e.sort_order;

  perform public.recalculate_estimate_totals(v_estimate_id);

  return query select v_estimate_id, v_skipped;
end;
$$;

create or replace function public.apply_template_to_estimate(
  p_estimate_id uuid,
  p_template_id uuid,
  p_mode text default 'append'
)
returns table(inserted_sections integer, inserted_items integer, skipped_linked_items integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_template public.estimate_templates%rowtype;
  v_section record;
  v_item record;
  v_section_offset integer := 0;
  v_item_offset integer := 0;
  v_new_section_id uuid;
  v_section_map jsonb := '{}'::jsonb;
  v_inserted_sections integer := 0;
  v_inserted_items integer := 0;
  v_skipped integer := 0;
  v_pricing record;
  v_quantity numeric(14,3);
  v_material_per_unit numeric(14,2);
  v_labor_hours_per_unit numeric(14,3);
  v_unit_price numeric(14,2);
  v_service text;
  v_description text;
  v_specification text;
  v_unit text;
begin
  if not public.estimate_templates_access_allowed() then
    raise exception using errcode = '42501', message = 'Template access is restricted.';
  end if;

  if coalesce(lower(p_mode), 'append') <> 'append' then
    raise exception using errcode = 'P0001', message = 'Phase 3 supports append mode only.';
  end if;

  select *
  into v_template
  from public.estimate_templates
  where id = p_template_id
    and not is_archived
    and active;

  if not found then
    raise exception using errcode = 'P0002', message = 'Template not found or archived.';
  end if;

  perform 1 from public.estimates where id = p_estimate_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate not found.';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_section_offset from public.estimate_sections where estimate_id = p_estimate_id;
  select coalesce(max(sort_order), -1) + 1 into v_item_offset from public.estimate_items where estimate_id = p_estimate_id;

  for v_section in
    select s.*
    from public.estimate_template_sections s
    where s.template_id = p_template_id
    order by s.sort_order
  loop
    v_new_section_id := gen_random_uuid();
    v_section_map := v_section_map || jsonb_build_object(v_section.id::text, v_new_section_id::text);

    insert into public.estimate_sections (id, estimate_id, section_name, sort_order)
    values (v_new_section_id, p_estimate_id, v_section.section_name, v_section_offset + v_section.sort_order);

    v_inserted_sections := v_inserted_sections + 1;
  end loop;

  for v_item in
    select i.*
    from public.estimate_template_items i
    where i.template_id = p_template_id
    order by i.sort_order
  loop
    v_quantity := greatest(coalesce(v_item.quantity, 1), 0);
    v_material_per_unit := greatest(coalesce(v_item.material_cost_per_unit, 0), 0);
    v_labor_hours_per_unit := greatest(coalesce(v_item.labor_hours_per_unit, 0), 0);
    v_unit_price := greatest(coalesce(v_item.unit_price, 0), 0);
    v_service := coalesce(v_item.service, 'Service');
    v_description := coalesce(v_item.description, v_service);
    v_specification := v_item.specification;
    v_unit := coalesce(nullif(trim(coalesce(v_item.unit, '')), ''), 'each');

    if v_item.pricing_library_item_id is not null then
      select
        d.service,
        d.description,
        d.specification,
        d.unit,
        d.material_cost_per_unit,
        d.labor_hours_per_unit,
        d.unit_price
      into v_pricing
      from public.estimate_labor_unit_defaults d
      where d.id = v_item.pricing_library_item_id
        and d.active;

      if not found then
        v_skipped := v_skipped + 1;
        continue;
      end if;

      v_service := coalesce(v_pricing.service, v_service);
      v_description := coalesce(v_pricing.description, v_description);
      v_specification := coalesce(v_pricing.specification, v_specification);
      v_unit := coalesce(nullif(trim(coalesce(v_pricing.unit, '')), ''), v_unit);
      v_material_per_unit := greatest(coalesce(v_pricing.material_cost_per_unit, 0), 0);
      v_labor_hours_per_unit := greatest(coalesce(v_pricing.labor_hours_per_unit, 0), 0);
      v_unit_price := greatest(coalesce(v_pricing.unit_price, 0), 0);
    end if;

    insert into public.estimate_items (
      estimate_id,
      section_id,
      pricing_library_item_id,
      category,
      service,
      description,
      specification,
      quantity,
      unit,
      material_cost_per_unit,
      labor_hours_per_unit,
      total_labor_hours,
      labor_rate,
      total_labor_cost,
      labor_cost,
      equipment_cost,
      unit_price,
      line_revenue,
      estimated_line_cost,
      gross_profit,
      margin_percent,
      customer_unit_price_visible,
      sort_order
    )
    values (
      p_estimate_id,
      case when v_item.section_id is null then null else (v_section_map ->> v_item.section_id::text)::uuid end,
      v_item.pricing_library_item_id,
      coalesce(v_service, 'Service'),
      coalesce(v_description, 'Service item'),
      v_specification,
      v_quantity,
      v_unit,
      v_material_per_unit,
      v_labor_hours_per_unit,
      round((v_quantity * v_labor_hours_per_unit)::numeric, 3),
      0,
      0,
      0,
      0,
      v_unit_price,
      round((v_quantity * v_unit_price)::numeric, 2),
      round((v_quantity * v_material_per_unit)::numeric, 2),
      round(((v_quantity * v_unit_price) - (v_quantity * v_material_per_unit))::numeric, 2),
      case when (v_quantity * v_unit_price) = 0 then 0 else round(((((v_quantity * v_unit_price) - (v_quantity * v_material_per_unit)) / (v_quantity * v_unit_price)) * 100)::numeric, 2) end,
      true,
      v_item_offset + v_item.sort_order
    );

    v_inserted_items := v_inserted_items + 1;
  end loop;

  perform public.recalculate_estimate_totals(p_estimate_id);

  return query select v_inserted_sections, v_inserted_items, v_skipped;
end;
$$;

revoke all on function public.estimate_templates_access_allowed() from public;
grant execute on function public.estimate_templates_access_allowed() to authenticated;

revoke all on function public.duplicate_estimate_template(uuid, text) from public;
grant execute on function public.duplicate_estimate_template(uuid, text) to authenticated;

revoke all on function public.set_estimate_template_archived(uuid, boolean) from public;
grant execute on function public.set_estimate_template_archived(uuid, boolean) to authenticated;

revoke all on function public.save_estimate_as_template(uuid, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public;
grant execute on function public.save_estimate_as_template(uuid, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

revoke all on function public.create_estimate_from_template(uuid, uuid, uuid, text, date, date) from public;
grant execute on function public.create_estimate_from_template(uuid, uuid, uuid, text, date, date) to authenticated;

revoke all on function public.apply_template_to_estimate(uuid, uuid, text) from public;
grant execute on function public.apply_template_to_estimate(uuid, uuid, text) to authenticated;

commit;
