-- LandscapeOS Estimating Platform - Phase 1
-- Dashboard, wizard, professional estimator layout, four estimate types,
-- standardized line-item grid, internal profitability, and customer preview.

begin;

create extension if not exists pgcrypto;

create or replace function public.normalize_text(p_value text)
returns text
language sql
immutable
as $$
  select regexp_replace(lower(trim(coalesce(p_value, ''))), '\\s+', ' ', 'g');
$$;

create or replace function public.app_jwt_role()
returns text
language plpgsql
stable
as $$
declare
  v_claims jsonb;
begin
  begin
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  exception when others then
    v_claims := '{}'::jsonb;
  end;

  return coalesce(v_claims ->> 'app_role', v_claims ->> 'role', '');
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

alter table public.estimates
  add column if not exists estimate_type text,
  add column if not exists estimate_name text,
  add column if not exists estimate_date date,
  add column if not exists estimator_employee_id uuid references public.employees(id) on delete set null,
  add column if not exists internal_notes text,
  add column if not exists customer_notes text,
  add column if not exists terms_and_conditions text,
  add column if not exists discount_amount numeric(14,2) not null default 0,
  add column if not exists updated_at timestamptz not null default now();

update public.estimates
set estimate_type = case
  when public.normalize_text(project_type) in ('landscape', 'snow removal', 'snow_removal', 'mowing', 'irrigation')
    then case
      when public.normalize_text(project_type) = 'snow_removal' then 'Snow Removal'
      else initcap(public.normalize_text(project_type))
    end
  else coalesce(estimate_type, 'Landscape')
end,
estimate_name = coalesce(nullif(trim(estimate_name), ''), nullif(trim(project_name), ''), 'Untitled Estimate'),
estimate_date = coalesce(estimate_date, created_at::date)
where estimate_type is null
   or estimate_name is null
   or estimate_date is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'estimates'
      and c.conname = 'estimates_estimate_type_ck'
  ) then
    alter table public.estimates
      add constraint estimates_estimate_type_ck
      check (estimate_type in ('Landscape', 'Snow Removal', 'Mowing', 'Irrigation'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'estimates'
      and c.conname = 'estimates_status_workflow_ck'
  ) then
    alter table public.estimates
      add constraint estimates_status_workflow_ck
      check (
        status in (
          'Draft',
          'Ready for Review',
          'Sent',
          'Viewed',
          'Approved',
          'Declined',
          'Expired',
          'Converted',
          'Converted to Job'
        )
      );
  end if;
end $$;

create index if not exists estimates_estimate_type_idx on public.estimates(estimate_type);
create index if not exists estimates_status_idx on public.estimates(status);
create index if not exists estimates_estimator_employee_id_idx on public.estimates(estimator_employee_id);

create table if not exists public.estimate_sections (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
  section_name text not null,
  section_type text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.estimate_items
  add column if not exists section_id uuid,
  add column if not exists service text,
  add column if not exists specification text,
  add column if not exists material_cost_per_unit numeric(14,2) not null default 0,
  add column if not exists material_cost_total numeric(14,2) not null default 0,
  add column if not exists labor_cost numeric(14,2) not null default 0,
  add column if not exists estimated_line_cost numeric(14,2) not null default 0,
  add column if not exists line_revenue numeric(14,2) not null default 0,
  add column if not exists gross_profit numeric(14,2) not null default 0,
  add column if not exists margin_percent numeric(8,2) not null default 0,
  add column if not exists section_name_snapshot text,
  add column if not exists service_snapshot text,
  add column if not exists specification_snapshot text,
  add column if not exists customer_unit_price_visible boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'estimate_items'
      and c.conname = 'estimate_items_section_id_fk'
  ) then
    alter table public.estimate_items
      add constraint estimate_items_section_id_fk
      foreign key (section_id) references public.estimate_sections(id) on delete set null;
  end if;
end $$;

create index if not exists estimate_sections_estimate_id_idx on public.estimate_sections(estimate_id, sort_order);
create index if not exists estimate_items_section_id_idx on public.estimate_items(section_id);

create or replace function public.set_estimate_item_financials()
returns trigger
language plpgsql
as $$
declare
  v_quantity numeric(14,3);
  v_material_per_unit numeric(14,2);
  v_labor_cost numeric(14,2);
  v_equipment_cost numeric(14,2);
  v_line_revenue numeric(14,2);
  v_cost_total numeric(14,2);
  v_gross_profit numeric(14,2);
begin
  v_quantity := coalesce(new.quantity, 0);
  v_material_per_unit := coalesce(new.material_cost_per_unit, new.material_cost, 0);
  v_labor_cost := coalesce(new.labor_cost, coalesce(new.labor_hours, 0) * coalesce(new.labor_rate, 0), 0);
  v_equipment_cost := coalesce(new.equipment_cost, 0);

  new.material_cost_per_unit := v_material_per_unit;
  new.material_cost_total := round((v_material_per_unit * v_quantity)::numeric, 2);
  new.labor_cost := round(v_labor_cost, 2);
  new.equipment_cost := round(v_equipment_cost, 2);

  v_line_revenue := round((coalesce(new.unit_price, 0) * v_quantity)::numeric, 2);
  v_cost_total := round((new.material_cost_total + new.labor_cost + new.equipment_cost)::numeric, 2);
  v_gross_profit := round((v_line_revenue - v_cost_total)::numeric, 2);

  new.line_revenue := v_line_revenue;
  new.estimated_line_cost := v_cost_total;
  new.gross_profit := v_gross_profit;
  new.margin_percent := case
    when v_line_revenue = 0 then 0
    else round(((v_gross_profit / v_line_revenue) * 100)::numeric, 2)
  end;
  new.line_total := v_line_revenue;
  new.updated_at := now();

  if new.service is null then
    new.service := new.category;
  end if;
  if new.service_snapshot is null then
    new.service_snapshot := new.service;
  end if;
  if new.specification_snapshot is null then
    new.specification_snapshot := new.specification;
  end if;

  return new;
end;
$$;

drop trigger if exists estimate_items_set_financials on public.estimate_items;
create trigger estimate_items_set_financials
before insert or update on public.estimate_items
for each row execute function public.set_estimate_item_financials();

create or replace function public.recalculate_estimate_totals(p_estimate_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_subtotal numeric(14,2);
  v_discount numeric(14,2);
  v_overhead_percent numeric(8,2);
  v_profit_percent numeric(8,2);
  v_tax_percent numeric(8,2);
  v_overhead numeric(14,2);
  v_profit numeric(14,2);
  v_tax numeric(14,2);
  v_total numeric(14,2);
begin
  select
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_subtotal
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  select
    coalesce(e.discount_amount, 0),
    coalesce(e.overhead_percent, 0),
    coalesce(e.profit_percent, 0),
    coalesce(e.tax_percent, 0)
  into v_discount, v_overhead_percent, v_profit_percent, v_tax_percent
  from public.estimates as e
  where e.id = p_estimate_id
  for update;

  v_overhead := round(((v_subtotal - v_discount) * v_overhead_percent / 100)::numeric, 2);
  v_profit := round(((v_subtotal - v_discount + v_overhead) * v_profit_percent / 100)::numeric, 2);
  v_tax := round(((v_subtotal - v_discount + v_overhead + v_profit) * v_tax_percent / 100)::numeric, 2);
  v_total := round((v_subtotal - v_discount + v_overhead + v_profit + v_tax)::numeric, 2);

  update public.estimates
  set subtotal = v_subtotal,
      overhead_amount = v_overhead,
      profit_amount = v_profit,
      tax_amount = v_tax,
      total_price = v_total,
      updated_at = now()
  where id = p_estimate_id;
end;
$$;

create or replace function public.get_estimate_internal_totals(p_estimate_id uuid)
returns table (
  material_cost_total numeric,
  labor_cost_total numeric,
  equipment_cost_total numeric,
  estimated_cost_total numeric,
  estimate_revenue numeric,
  gross_profit numeric,
  margin_percent numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_material numeric(14,2);
  v_labor numeric(14,2);
  v_equipment numeric(14,2);
  v_cost_total numeric(14,2);
  v_revenue numeric(14,2);
  v_profit numeric(14,2);
begin
  if not public.estimate_can_view_internal_costs() then
    raise exception using errcode = '42501', message = 'Internal estimate cost data is restricted.';
  end if;

  select
    coalesce(sum(item.material_cost_total), 0)::numeric(14,2),
    coalesce(sum(item.labor_cost), 0)::numeric(14,2),
    coalesce(sum(item.equipment_cost), 0)::numeric(14,2),
    coalesce(sum(item.estimated_line_cost), 0)::numeric(14,2),
    coalesce(sum(item.line_revenue), 0)::numeric(14,2)
  into v_material, v_labor, v_equipment, v_cost_total, v_revenue
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id;

  v_profit := v_revenue - v_cost_total;

  return query
  select
    v_material,
    v_labor,
    v_equipment,
    v_cost_total,
    v_revenue,
    v_profit,
    case when v_revenue = 0 then 0 else round(((v_profit / v_revenue) * 100)::numeric, 2) end;
end;
$$;

create or replace function public.get_estimate_customer_view(p_estimate_id uuid)
returns table (
  estimate_id uuid,
  estimate_number text,
  estimate_name text,
  estimate_type text,
  status text,
  estimate_date date,
  valid_until date,
  customer_name text,
  property_name text,
  section_name text,
  sort_order integer,
  service text,
  description text,
  specification text,
  quantity numeric,
  unit text,
  unit_price numeric,
  line_total numeric,
  subtotal numeric,
  discount_amount numeric,
  tax_amount numeric,
  total_price numeric,
  customer_notes text,
  terms_and_conditions text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    e.id,
    e.estimate_number,
    coalesce(e.estimate_name, e.project_name),
    e.estimate_type,
    e.status,
    e.estimate_date,
    e.valid_until,
    coalesce(c.company_name, nullif(trim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '')),
    p.property_name,
    coalesce(s.section_name, item.section_name_snapshot),
    item.sort_order,
    coalesce(item.service_snapshot, item.service, item.category),
    item.description,
    coalesce(item.specification_snapshot, item.specification),
    item.quantity,
    item.unit,
    case when item.customer_unit_price_visible then item.unit_price else null end,
    item.line_revenue,
    e.subtotal,
    e.discount_amount,
    e.tax_amount,
    e.total_price,
    e.customer_notes,
    e.terms_and_conditions
  from public.estimates as e
  left join public.customers as c on c.id = e.customer_id
  left join public.properties as p on p.id = e.property_id
  left join public.estimate_items as item on item.estimate_id = e.id
  left join public.estimate_sections as s on s.id = item.section_id
  where e.id = p_estimate_id
  order by coalesce(s.sort_order, 0), item.sort_order;
$$;

alter table public.estimate_sections enable row level security;

drop policy if exists "Office read estimate sections" on public.estimate_sections;
create policy "Office read estimate sections" on public.estimate_sections
for select to authenticated
using (public.estimate_can_view_internal_costs());

drop policy if exists "Office manage estimate sections" on public.estimate_sections;
create policy "Office manage estimate sections" on public.estimate_sections
for all to authenticated
using (public.estimate_can_view_internal_costs())
with check (public.estimate_can_view_internal_costs());

revoke all on function public.get_estimate_customer_view(uuid) from public;
grant execute on function public.get_estimate_customer_view(uuid) to anon, authenticated;

revoke all on function public.get_estimate_internal_totals(uuid) from public;
grant execute on function public.get_estimate_internal_totals(uuid) to authenticated;

revoke all on function public.recalculate_estimate_totals(uuid) from public;
grant execute on function public.recalculate_estimate_totals(uuid) to authenticated;

commit;
