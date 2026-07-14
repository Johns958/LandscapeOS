-- Landscape OS v2 - Customer Workspace and Core Operations
-- Run after 001_landscapeos_mvp.sql and 002_property_management.sql.

begin;

alter table public.estimates
  add column if not exists property_id uuid references public.properties(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

alter table public.jobs
  add column if not exists property_id uuid references public.properties(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists estimates_customer_id_idx on public.estimates(customer_id);
create index if not exists estimates_property_id_idx on public.estimates(property_id);
create index if not exists jobs_customer_id_idx on public.jobs(customer_id);
create index if not exists jobs_property_id_idx on public.jobs(property_id);

-- Temporary development access. Replace with authenticated company policies before production.
alter table public.estimates enable row level security;
alter table public.jobs enable row level security;

drop policy if exists "Development access" on public.estimates;
create policy "Development access" on public.estimates for all to anon using (true) with check (true);

drop policy if exists "Development access" on public.jobs;
create policy "Development access" on public.jobs for all to anon using (true) with check (true);

commit;
