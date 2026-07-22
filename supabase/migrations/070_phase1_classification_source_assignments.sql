-- Migration 070: Phase 1 pricing item source/provenance assignments

begin;

create table if not exists public.pricing_item_source_assignments (
  pricing_library_item_id uuid not null
    references public.estimate_labor_unit_defaults(id)
    on delete cascade,
  source_type_id uuid not null
    references public.pricing_source_types(id),
  source_reference text null,
  import_batch_id text null,
  detected_from text null,
  confidence text not null
    check (confidence in ('deterministic', 'rule-based-review', 'manual-review', 'unknown')),
  assignment_run_id uuid not null,
  assignment_run_label text not null,
  created_at timestamptz not null default now(),
  primary key (pricing_library_item_id, source_type_id, assignment_run_label)
);

create index if not exists pricing_item_source_assignments_item_idx
  on public.pricing_item_source_assignments (pricing_library_item_id);

create index if not exists pricing_item_source_assignments_source_idx
  on public.pricing_item_source_assignments (source_type_id);

create index if not exists pricing_item_source_assignments_batch_idx
  on public.pricing_item_source_assignments (import_batch_id);

create index if not exists pricing_item_source_assignments_run_label_idx
  on public.pricing_item_source_assignments (assignment_run_label);

create index if not exists pricing_item_source_assignments_run_id_idx
  on public.pricing_item_source_assignments (assignment_run_id);

commit;
