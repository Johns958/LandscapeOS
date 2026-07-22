-- LandscapeOS Estimate Numbering
-- Assigns ordered estimate numbers in the form YYYY-N per estimate year.

begin;

create table if not exists public.estimate_number_counters (
  estimate_year integer primary key,
  next_number bigint not null default 1,
  updated_at timestamptz not null default now()
);

create or replace function public.assign_estimate_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_estimate_year integer := extract(year from coalesce(new.estimate_date, current_date))::integer;
  v_next_number bigint;
begin
  if coalesce(btrim(new.estimate_number), '') <> '' then
    return new;
  end if;

  insert into public.estimate_number_counters (estimate_year, next_number)
  values (v_estimate_year, 2)
  on conflict (estimate_year) do update
    set next_number = public.estimate_number_counters.next_number + 1,
        updated_at = now()
  returning next_number - 1 into v_next_number;

  new.estimate_number := v_estimate_year::text || '-' || v_next_number::text;
  return new;
end;
$$;

drop trigger if exists estimate_number_before_insert on public.estimates;

create trigger estimate_number_before_insert
before insert on public.estimates
for each row
execute function public.assign_estimate_number();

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

  insert into public.estimates (
    customer_id,
    property_id,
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
    v_service := coalesce(nullif(trim(v_item.service), ''), nullif(trim(v_item.description), ''), 'Item');
    v_description := coalesce(nullif(trim(v_item.description), ''), v_service);
    v_specification := nullif(trim(v_item.specification), '');
    v_unit := coalesce(nullif(trim(v_item.unit), ''), 'each');

    if v_item.section_id is not null then
      if v_section_map ? v_item.section_id::text then
        v_new_section_id := (v_section_map ->> v_item.section_id::text)::uuid;
      else
        v_new_section_id := null;
      end if;
    else
      v_new_section_id := null;
    end if;

    insert into public.estimate_items (
      estimate_id,
      section_id,
      service,
      description,
      specification,
      quantity,
      unit,
      material_cost_per_unit,
      labor_hours_per_unit,
      labor_rate,
      equipment_cost,
      unit_price,
      customer_unit_price_visible,
      labor_value_locked,
      sort_order,
      source_template_item_id,
      source_template_id,
      source_template_name_snapshot,
      pricing_library_item_id
    )
    values (
      v_estimate_id,
      v_new_section_id,
      v_service,
      v_description,
      v_specification,
      v_quantity,
      v_unit,
      v_material_per_unit,
      v_labor_hours_per_unit,
      0,
      0,
      v_unit_price,
      true,
      false,
      v_item.sort_order,
      v_item.id,
      p_template_id,
      v_template.template_name,
      v_item.pricing_library_item_id
    );
  end loop;

  new_estimate_id := v_estimate_id;
  skipped_linked_items := v_skipped;
  return next;
end;
$$;

revoke all on function public.create_estimate_from_template(uuid, uuid, uuid, text, date, date) from public;
grant execute on function public.create_estimate_from_template(uuid, uuid, uuid, text, date, date) to authenticated;

commit;