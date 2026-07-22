-- LandscapeOS Approved Estimate to Job conversion. Run after 004_estimate_engine.sql.
begin;

alter table public.jobs
  add column if not exists source_estimate_id uuid references public.estimates(id) on delete restrict,
  add column if not exists project_scope text;

create unique index if not exists jobs_source_estimate_id_unique_idx
  on public.jobs(source_estimate_id) where source_estimate_id is not null;

create table if not exists public.job_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  source_estimate_item_id uuid references public.estimate_items(id) on delete set null,
  category text not null default 'Service',
  description text not null,
  quantity numeric(14,3) not null default 1,
  unit text not null default 'each',
  material_cost numeric(14,2) not null default 0,
  labor_hours numeric(14,2) not null default 0,
  labor_rate numeric(14,2) not null default 0,
  equipment_cost numeric(14,2) not null default 0,
  unit_price numeric(14,2) not null default 0,
  line_total numeric(14,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists job_items_job_id_idx on public.job_items(job_id);
create unique index if not exists job_items_source_estimate_item_id_unique_idx
  on public.job_items(source_estimate_item_id) where source_estimate_item_id is not null;

alter table public.job_items enable row level security;
drop policy if exists "Development access" on public.job_items;
create policy "Development access" on public.job_items for all to anon using (true) with check (true);

create or replace function public.convert_estimate_to_job(p_estimate_id uuid)
returns table(job_id uuid, already_converted boolean)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_estimate public.estimates%rowtype;
  v_job_id uuid;
begin
  select * into v_estimate from public.estimates where id = p_estimate_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Estimate not found.';
  end if;

  select id into v_job_id from public.jobs where source_estimate_id = p_estimate_id;
  if v_job_id is not null then
    if v_estimate.status <> 'Converted' then
      update public.estimates set status = 'Converted' where id = p_estimate_id;
    end if;
    return query select v_job_id, true;
    return;
  end if;

  if v_estimate.status <> 'Approved' then
    raise exception using errcode = 'P0001', message = 'Only Approved estimates can be converted to jobs.';
  end if;
  if v_estimate.customer_id is null then
    raise exception using errcode = 'P0001', message = 'Select a customer before converting this estimate.';
  end if;

  insert into public.jobs (customer_id, property_id, source_estimate_id, job_name, project_scope, status, notes)
  values (
    v_estimate.customer_id,
    v_estimate.property_id,
    v_estimate.id,
    v_estimate.project_name,
    v_estimate.notes,
    'Scheduled',
    case when v_estimate.estimate_number is not null
      then 'Created from estimate ' || v_estimate.estimate_number || '.'
      else 'Created from an approved estimate.' end
  ) returning id into v_job_id;

  insert into public.job_items (
    job_id, source_estimate_item_id, category, description, quantity, unit,
    material_cost, labor_hours, labor_rate, equipment_cost, unit_price, line_total, sort_order
  )
  select
    v_job_id, item.id, item.category, item.description, item.quantity, item.unit,
    item.material_cost, item.labor_hours, item.labor_rate, item.equipment_cost,
    item.unit_price, item.line_total, item.sort_order
  from public.estimate_items as item
  where item.estimate_id = p_estimate_id
  order by item.sort_order;

  update public.estimates set status = 'Converted' where id = p_estimate_id;
  return query select v_job_id, false;
end;
$$;

revoke all on function public.convert_estimate_to_job(uuid) from public;
grant execute on function public.convert_estimate_to_job(uuid) to anon, authenticated;

commit;
