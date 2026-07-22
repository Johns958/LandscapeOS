-- Landscape OS v1.1 - Property Management
-- Run in Supabase SQL Editor after the MVP migration.

begin;

create extension if not exists pgcrypto;

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  property_name text not null,
  property_type text not null default 'Residential',
  service_address text,
  city text,
  state text,
  zip_code text,
  billing_address text,
  lot_size text,
  turf_area text,
  irrigation boolean not null default false,
  gate_code text,
  gps_latitude numeric,
  gps_longitude numeric,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.properties
  add column if not exists customer_id uuid references public.customers(id) on delete cascade,
  add column if not exists property_name text,
  add column if not exists property_type text not null default 'Residential',
  add column if not exists service_address text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists zip_code text,
  add column if not exists billing_address text,
  add column if not exists lot_size text,
  add column if not exists turf_area text,
  add column if not exists irrigation boolean not null default false,
  add column if not exists gate_code text,
  add column if not exists gps_latitude numeric,
  add column if not exists gps_longitude numeric,
  add column if not exists notes text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Preserve addresses created by the earlier MVP schema.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'properties' and column_name = 'address'
  ) then
    execute 'update public.properties set service_address = address where service_address is null and address is not null';
  end if;
end $$;

create index if not exists properties_customer_id_idx on public.properties(customer_id);
create index if not exists properties_property_name_idx on public.properties(property_name);

create or replace function public.set_property_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists properties_set_updated_at on public.properties;
create trigger properties_set_updated_at
before update on public.properties
for each row execute function public.set_property_updated_at();

alter table public.properties enable row level security;
drop policy if exists "Development access" on public.properties;
drop policy if exists "Development users can view properties" on public.properties;
drop policy if exists "Development users can insert properties" on public.properties;
drop policy if exists "Development users can update properties" on public.properties;
create policy "Development access" on public.properties
for all to anon using (true) with check (true);

commit;
