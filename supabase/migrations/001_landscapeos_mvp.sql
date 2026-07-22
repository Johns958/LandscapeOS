-- Landscape OS MVP database migration
-- Run in Supabase SQL Editor.

begin;
create extension if not exists pgcrypto;

create table if not exists public.customers (
 id uuid primary key default gen_random_uuid(), first_name text, last_name text, company_name text, phone text, email text, address text, city text, state text, zip_code text, status text default 'Active', notes text, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists public.properties (
 id uuid primary key default gen_random_uuid(), customer_id uuid references public.customers(id) on delete cascade, property_name text, address text, city text, state text, zip_code text, notes text, created_at timestamptz default now()
);
create table if not exists public.estimates (
 id uuid primary key default gen_random_uuid(), customer_id uuid references public.customers(id) on delete set null, estimate_number text, project_name text, project_type text, status text default 'Draft', total_price numeric(14,2) default 0, notes text, created_at timestamptz default now()
);
create table if not exists public.jobs (
 id uuid primary key default gen_random_uuid(), customer_id uuid references public.customers(id) on delete set null, job_number text, job_name text, status text default 'Scheduled', scheduled_start date, scheduled_end date, notes text, created_at timestamptz default now()
);
create table if not exists public.plants (
 id uuid primary key default gen_random_uuid(), common_name text not null, botanical_name text, category text, container_size text, unit_cost numeric(12,2) default 0, sell_price numeric(12,2) default 0, notes text, created_at timestamptz default now()
);
create table if not exists public.products (
 id uuid primary key default gen_random_uuid(), product_number text, product_name text not null, manufacturer text, category text, subcategory text, unit_of_measure text default 'each', unit_cost numeric(12,2) default 0, sell_price numeric(12,2) default 0, notes text, created_at timestamptz default now()
);
create table if not exists public.suppliers (
 id uuid primary key default gen_random_uuid(), supplier_name text not null, category text, contact_name text, phone text, email text, website text, account_number text, notes text, created_at timestamptz default now()
);
create table if not exists public.employees (
 id uuid primary key default gen_random_uuid(), first_name text, last_name text, email text, phone text, role text, hourly_rate numeric(12,2) default 0, active boolean default true, notes text, created_at timestamptz default now()
);

-- Temporary MVP development policies. Replace with authenticated company policies before production.
do $$ declare t text; begin
 foreach t in array array['customers','properties','estimates','jobs','plants','products','suppliers','employees'] loop
   execute format('alter table public.%I enable row level security', t);
   execute format('drop policy if exists "Development access" on public.%I', t);
   execute format('create policy "Development access" on public.%I for all to anon using (true) with check (true)', t);
 end loop;
end $$;
commit;
