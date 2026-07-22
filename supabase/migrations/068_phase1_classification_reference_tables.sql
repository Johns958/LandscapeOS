-- Migration 068: Phase 1 classification reference tables and seed values (additive only)

begin;

create table if not exists public.pricing_item_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pricing_item_types_name_lower_uidx
  on public.pricing_item_types (lower(name));

create table if not exists public.pricing_disciplines (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pricing_disciplines_name_lower_uidx
  on public.pricing_disciplines (lower(name));

create table if not exists public.pricing_source_types (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pricing_source_types_name_lower_uidx
  on public.pricing_source_types (lower(name));

insert into public.pricing_item_types (code, name, sort_order, active)
values
  ('PLANT', 'Plant', 10, true),
  ('MATERIAL', 'Material', 20, true),
  ('PRODUCT', 'Product', 30, true),
  ('SERVICE', 'Service', 40, true),
  ('LABOR', 'Labor', 50, true),
  ('EQUIPMENT', 'Equipment', 60, true),
  ('SUBCONTRACT', 'Subcontract', 70, true),
  ('DISPOSAL', 'Disposal', 80, true),
  ('ALLOWANCE', 'Allowance', 90, true),
  ('MISCELLANEOUS', 'Miscellaneous', 100, true),
  ('UNKNOWN', 'Unknown', 110, true)
on conflict (code)
do update
set
  name = excluded.name,
  sort_order = excluded.sort_order,
  active = excluded.active,
  updated_at = now();

insert into public.pricing_disciplines (code, name, sort_order, active)
values
  ('LANDSCAPE', 'Landscape', 10, true),
  ('MAINTENANCE', 'Maintenance', 20, true),
  ('HARDSCAPE', 'Hardscape', 30, true),
  ('IRRIGATION', 'Irrigation', 40, true),
  ('LIGHTING', 'Lighting', 50, true),
  ('DRAINAGE', 'Drainage', 60, true),
  ('SNOW_ICE', 'Snow and Ice', 70, true),
  ('TREE_SHRUB', 'Tree and Shrub Care', 80, true),
  ('LAWN_CARE', 'Lawn Care', 90, true),
  ('FERTILIZATION', 'Fertilization', 100, true),
  ('GENERAL_CONDITIONS', 'General Conditions', 110, true),
  ('ADMINISTRATIVE', 'Administrative', 120, true),
  ('OTHER', 'Other', 130, true)
on conflict (code)
do update
set
  name = excluded.name,
  sort_order = excluded.sort_order,
  active = excluded.active,
  updated_at = now();

insert into public.pricing_source_types (code, name, sort_order, active)
values
  ('MANUAL_ENTRY', 'Manual Entry', 10, true),
  ('WORKBOOK_IMPORT', 'Workbook Import', 20, true),
  ('PLANT_IMPORT', 'Plant Import', 30, true),
  ('PLANT_VARIANT_IMPORT', 'Plant Variant Import', 40, true),
  ('PRODUCT_IMPORT', 'Product Import', 50, true),
  ('SUPPLIER_IMPORT', 'Supplier Import', 60, true),
  ('LEGACY_MIGRATION', 'Legacy Migration', 70, true),
  ('AI_ASSISTED_IMPORT', 'AI Assisted Import', 80, true),
  ('SYSTEM_GENERATED', 'System Generated', 90, true)
on conflict (code)
do update
set
  name = excluded.name,
  sort_order = excluded.sort_order,
  active = excluded.active,
  updated_at = now();

commit;
