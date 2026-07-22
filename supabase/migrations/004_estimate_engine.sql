-- Landscape OS Estimate Engine
-- Safe to run after the customers and properties migrations.

begin;
create extension if not exists pgcrypto;

create table if not exists public.estimates (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  estimate_number text,
  project_name text not null,
  project_type text,
  status text not null default 'Draft',
  subtotal numeric(14,2) not null default 0,
  overhead_percent numeric(8,2) not null default 0,
  profit_percent numeric(8,2) not null default 0,
  tax_percent numeric(8,2) not null default 0,
  overhead_amount numeric(14,2) not null default 0,
  profit_amount numeric(14,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total_price numeric(14,2) not null default 0,
  valid_until date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.estimates
  add column if not exists property_id uuid references public.properties(id) on delete set null,
  add column if not exists subtotal numeric(14,2) not null default 0,
  add column if not exists overhead_percent numeric(8,2) not null default 0,
  add column if not exists profit_percent numeric(8,2) not null default 0,
  add column if not exists tax_percent numeric(8,2) not null default 0,
  add column if not exists overhead_amount numeric(14,2) not null default 0,
  add column if not exists profit_amount numeric(14,2) not null default 0,
  add column if not exists tax_amount numeric(14,2) not null default 0,
  add column if not exists valid_until date,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.estimate_items (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.estimates(id) on delete cascade,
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

create index if not exists estimates_customer_id_idx on public.estimates(customer_id);
create index if not exists estimates_property_id_idx on public.estimates(property_id);
create index if not exists estimate_items_estimate_id_idx on public.estimate_items(estimate_id);

create or replace function public.set_estimate_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists estimates_set_updated_at on public.estimates;
create trigger estimates_set_updated_at
before update on public.estimates
for each row execute function public.set_estimate_updated_at();

alter table public.estimates enable row level security;
alter table public.estimate_items enable row level security;

drop policy if exists "Development access" on public.estimates;
create policy "Development access" on public.estimates for all to anon using (true) with check (true);

drop policy if exists "Development access" on public.estimate_items;
create policy "Development access" on public.estimate_items for all to anon using (true) with check (true);

commit;
