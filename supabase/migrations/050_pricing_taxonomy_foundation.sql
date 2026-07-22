-- Migration 050: Pricing Library Taxonomy Foundation (PL-1)
-- Adds normalized pricing taxonomy entities while preserving legacy service-based grouping.

begin;

create or replace function public.normalize_pricing_taxonomy_name(value text)
returns text
language sql
immutable
as $$
  select lower(trim(regexp_replace(coalesce(value, ''), '\\s+', ' ', 'g')))
$$;

create table if not exists public.pricing_taxonomy_categories (
  id uuid primary key default gen_random_uuid(),
  estimate_type text,
  name text not null,
  normalized_name text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pricing_taxonomy_categories_estimate_type_check
    check (
      estimate_type is null
      or estimate_type in (
        'Residential Landscape',
        'Commercial Landscape',
        'Irrigation',
        'Mowing',
        'Snow Removal'
      )
    )
);

create unique index if not exists pricing_taxonomy_categories_unique_name_per_estimate_type
  on public.pricing_taxonomy_categories (coalesce(estimate_type, ''), normalized_name);

create table if not exists public.pricing_taxonomy_subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.pricing_taxonomy_categories(id) on delete restrict,
  name text not null,
  normalized_name text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pricing_taxonomy_subcategories_unique_name_per_category
  on public.pricing_taxonomy_subcategories (category_id, normalized_name);

create table if not exists public.pricing_taxonomy_item_groups (
  id uuid primary key default gen_random_uuid(),
  subcategory_id uuid not null references public.pricing_taxonomy_subcategories(id) on delete restrict,
  name text not null,
  normalized_name text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pricing_taxonomy_item_groups_unique_name_per_subcategory
  on public.pricing_taxonomy_item_groups (subcategory_id, normalized_name);

create table if not exists public.pricing_taxonomy_item_group_assignments (
  pricing_library_item_id uuid primary key references public.estimate_labor_unit_defaults(id) on delete cascade,
  item_group_id uuid not null references public.pricing_taxonomy_item_groups(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pricing_taxonomy_item_group_assignments_group_idx
  on public.pricing_taxonomy_item_group_assignments (item_group_id);

create or replace function public.pricing_taxonomy_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.pricing_taxonomy_apply_normalized_name()
returns trigger
language plpgsql
as $$
begin
  new.normalized_name = public.normalize_pricing_taxonomy_name(new.name);
  if new.normalized_name = '' then
    raise exception 'Name is required.';
  end if;
  return new;
end;
$$;

drop trigger if exists pricing_taxonomy_categories_touch_updated_at on public.pricing_taxonomy_categories;
create trigger pricing_taxonomy_categories_touch_updated_at
before update on public.pricing_taxonomy_categories
for each row execute function public.pricing_taxonomy_touch_updated_at();

drop trigger if exists pricing_taxonomy_subcategories_touch_updated_at on public.pricing_taxonomy_subcategories;
create trigger pricing_taxonomy_subcategories_touch_updated_at
before update on public.pricing_taxonomy_subcategories
for each row execute function public.pricing_taxonomy_touch_updated_at();

drop trigger if exists pricing_taxonomy_item_groups_touch_updated_at on public.pricing_taxonomy_item_groups;
create trigger pricing_taxonomy_item_groups_touch_updated_at
before update on public.pricing_taxonomy_item_groups
for each row execute function public.pricing_taxonomy_touch_updated_at();

drop trigger if exists pricing_taxonomy_assignments_touch_updated_at on public.pricing_taxonomy_item_group_assignments;
create trigger pricing_taxonomy_assignments_touch_updated_at
before update on public.pricing_taxonomy_item_group_assignments
for each row execute function public.pricing_taxonomy_touch_updated_at();

drop trigger if exists pricing_taxonomy_categories_normalize_name on public.pricing_taxonomy_categories;
create trigger pricing_taxonomy_categories_normalize_name
before insert or update of name on public.pricing_taxonomy_categories
for each row execute function public.pricing_taxonomy_apply_normalized_name();

drop trigger if exists pricing_taxonomy_subcategories_normalize_name on public.pricing_taxonomy_subcategories;
create trigger pricing_taxonomy_subcategories_normalize_name
before insert or update of name on public.pricing_taxonomy_subcategories
for each row execute function public.pricing_taxonomy_apply_normalized_name();

drop trigger if exists pricing_taxonomy_item_groups_normalize_name on public.pricing_taxonomy_item_groups;
create trigger pricing_taxonomy_item_groups_normalize_name
before insert or update of name on public.pricing_taxonomy_item_groups
for each row execute function public.pricing_taxonomy_apply_normalized_name();

insert into public.pricing_taxonomy_categories (estimate_type, name, normalized_name)
select distinct t.estimate_type, t.estimate_type, public.normalize_pricing_taxonomy_name(t.estimate_type)
from public.estimate_labor_unit_defaults t
where coalesce(trim(t.estimate_type), '') <> ''
on conflict do nothing;

insert into public.pricing_taxonomy_categories (estimate_type, name, normalized_name)
values (null, 'Legacy Uncategorized', public.normalize_pricing_taxonomy_name('Legacy Uncategorized'))
on conflict do nothing;

insert into public.pricing_taxonomy_subcategories (category_id, name, normalized_name)
select c.id, 'Legacy Service Groups', public.normalize_pricing_taxonomy_name('Legacy Service Groups')
from public.pricing_taxonomy_categories c
on conflict (category_id, normalized_name) do nothing;

insert into public.pricing_taxonomy_item_groups (subcategory_id, name, normalized_name)
select distinct
  s.id,
  trimmed.service_name,
  public.normalize_pricing_taxonomy_name(trimmed.service_name)
from (
  select
    e.id,
    nullif(trim(e.service), '') as service_name,
    nullif(trim(e.estimate_type), '') as estimate_type
  from public.estimate_labor_unit_defaults e
) trimmed
join public.pricing_taxonomy_categories c
  on coalesce(c.estimate_type, '') = coalesce(trimmed.estimate_type, '')
join public.pricing_taxonomy_subcategories s
  on s.category_id = c.id
 and s.normalized_name = public.normalize_pricing_taxonomy_name('Legacy Service Groups')
where trimmed.service_name is not null
on conflict (subcategory_id, normalized_name) do nothing;

insert into public.pricing_taxonomy_item_group_assignments (pricing_library_item_id, item_group_id)
select
  e.id,
  g.id
from public.estimate_labor_unit_defaults e
join public.pricing_taxonomy_categories c
  on coalesce(c.estimate_type, '') = coalesce(nullif(trim(e.estimate_type), ''), '')
join public.pricing_taxonomy_subcategories s
  on s.category_id = c.id
 and s.normalized_name = public.normalize_pricing_taxonomy_name('Legacy Service Groups')
join public.pricing_taxonomy_item_groups g
  on g.subcategory_id = s.id
 and g.normalized_name = public.normalize_pricing_taxonomy_name(e.service)
where nullif(trim(e.service), '') is not null
on conflict (pricing_library_item_id)
do update set
  item_group_id = excluded.item_group_id,
  updated_at = now();

alter table public.pricing_taxonomy_categories enable row level security;
alter table public.pricing_taxonomy_subcategories enable row level security;
alter table public.pricing_taxonomy_item_groups enable row level security;
alter table public.pricing_taxonomy_item_group_assignments enable row level security;

drop policy if exists "Pricing taxonomy categories read" on public.pricing_taxonomy_categories;
drop policy if exists "Pricing taxonomy categories write" on public.pricing_taxonomy_categories;
create policy "Pricing taxonomy categories read"
on public.pricing_taxonomy_categories
for select
to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Pricing taxonomy categories write"
on public.pricing_taxonomy_categories
for all
to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Pricing taxonomy subcategories read" on public.pricing_taxonomy_subcategories;
drop policy if exists "Pricing taxonomy subcategories write" on public.pricing_taxonomy_subcategories;
create policy "Pricing taxonomy subcategories read"
on public.pricing_taxonomy_subcategories
for select
to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Pricing taxonomy subcategories write"
on public.pricing_taxonomy_subcategories
for all
to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Pricing taxonomy item groups read" on public.pricing_taxonomy_item_groups;
drop policy if exists "Pricing taxonomy item groups write" on public.pricing_taxonomy_item_groups;
create policy "Pricing taxonomy item groups read"
on public.pricing_taxonomy_item_groups
for select
to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Pricing taxonomy item groups write"
on public.pricing_taxonomy_item_groups
for all
to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

drop policy if exists "Pricing taxonomy assignments read" on public.pricing_taxonomy_item_group_assignments;
drop policy if exists "Pricing taxonomy assignments write" on public.pricing_taxonomy_item_group_assignments;
create policy "Pricing taxonomy assignments read"
on public.pricing_taxonomy_item_group_assignments
for select
to anon, authenticated
using (public.pricing_library_access_allowed());
create policy "Pricing taxonomy assignments write"
on public.pricing_taxonomy_item_group_assignments
for all
to anon, authenticated
using (public.pricing_library_access_allowed())
with check (public.pricing_library_access_allowed());

grant select, insert, update on public.pricing_taxonomy_categories to anon, authenticated;
grant select, insert, update on public.pricing_taxonomy_subcategories to anon, authenticated;
grant select, insert, update on public.pricing_taxonomy_item_groups to anon, authenticated;
grant select, insert, update on public.pricing_taxonomy_item_group_assignments to anon, authenticated;

commit;
