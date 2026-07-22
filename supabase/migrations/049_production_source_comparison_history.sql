-- Migration 049: Production source comparison history (Phase B.3)
-- Read-only comparison audit trail for source/version/template comparisons.

begin;

create table if not exists public.production_source_comparison_history (
  id uuid primary key default gen_random_uuid(),
  compared_by uuid,
  compared_at timestamptz not null default now(),
  source_a_id uuid not null references public.production_data_sources(id) on delete restrict,
  source_a_version_id uuid not null references public.production_source_versions(id) on delete restrict,
  template_a_id uuid references public.production_templates(id) on delete set null,
  source_b_id uuid not null references public.production_data_sources(id) on delete restrict,
  source_b_version_id uuid not null references public.production_source_versions(id) on delete restrict,
  template_b_id uuid references public.production_templates(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint production_source_comparison_history_source_a_match_fkey
    foreign key (source_a_id, source_a_version_id)
    references public.production_source_versions(source_id, id)
    on delete restrict,
  constraint production_source_comparison_history_source_b_match_fkey
    foreign key (source_b_id, source_b_version_id)
    references public.production_source_versions(source_id, id)
    on delete restrict
);

create index if not exists production_source_comparison_history_compared_at_idx
  on public.production_source_comparison_history (compared_at desc);

create index if not exists production_source_comparison_history_source_a_idx
  on public.production_source_comparison_history (source_a_id, source_a_version_id);

create index if not exists production_source_comparison_history_source_b_idx
  on public.production_source_comparison_history (source_b_id, source_b_version_id);

alter table public.production_source_comparison_history enable row level security;

drop policy if exists "Production source comparison history read" on public.production_source_comparison_history;
drop policy if exists "Production source comparison history write" on public.production_source_comparison_history;

create policy "Production source comparison history read"
on public.production_source_comparison_history
for select
to anon, authenticated
using (public.pricing_library_access_allowed());

create policy "Production source comparison history write"
on public.production_source_comparison_history
for insert
to anon, authenticated
with check (public.pricing_library_access_allowed());

grant select, insert on public.production_source_comparison_history to anon, authenticated;

commit;
