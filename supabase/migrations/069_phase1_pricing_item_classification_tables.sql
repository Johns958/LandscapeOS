-- Migration 069: Phase 1 primary and secondary classification tables plus run/change audit

begin;

create extension if not exists pgcrypto;

create table if not exists public.pricing_item_classification (
  pricing_library_item_id uuid primary key
    references public.estimate_labor_unit_defaults(id)
    on delete cascade,
  primary_item_type_id uuid not null
    references public.pricing_item_types(id),
  primary_discipline_id uuid not null
    references public.pricing_disciplines(id),
  taxonomy_item_group_id uuid null
    references public.pricing_taxonomy_item_groups(id),
  classification_confidence text not null
    check (classification_confidence in ('deterministic', 'rule-based-review', 'manual-review', 'unknown')),
  classification_method text not null,
  source_of_truth text not null default 'phase1',
  classified_at timestamptz not null default now(),
  classified_by uuid null,
  assignment_run_label text not null,
  assignment_run_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pricing_item_classification_item_type_idx
  on public.pricing_item_classification (primary_item_type_id);

create index if not exists pricing_item_classification_discipline_idx
  on public.pricing_item_classification (primary_discipline_id);

create index if not exists pricing_item_classification_taxonomy_group_idx
  on public.pricing_item_classification (taxonomy_item_group_id);

create index if not exists pricing_item_classification_confidence_idx
  on public.pricing_item_classification (classification_confidence);

create index if not exists pricing_item_classification_run_label_idx
  on public.pricing_item_classification (assignment_run_label);

create index if not exists pricing_item_classification_run_id_idx
  on public.pricing_item_classification (assignment_run_id);

create table if not exists public.pricing_item_secondary_disciplines (
  pricing_library_item_id uuid not null
    references public.estimate_labor_unit_defaults(id)
    on delete cascade,
  discipline_id uuid not null
    references public.pricing_disciplines(id),
  source text not null default 'phase1',
  assignment_run_id uuid not null,
  assignment_run_label text not null,
  created_at timestamptz not null default now(),
  primary key (pricing_library_item_id, discipline_id)
);

create index if not exists pricing_item_secondary_disciplines_run_label_idx
  on public.pricing_item_secondary_disciplines (assignment_run_label);

create index if not exists pricing_item_secondary_disciplines_run_id_idx
  on public.pricing_item_secondary_disciplines (assignment_run_id);

create table if not exists public.pricing_classification_assignment_runs (
  run_id uuid primary key default gen_random_uuid(),
  run_label text not null unique,
  run_mode text not null check (run_mode in ('preview', 'apply', 'rollback')),
  confidence_scope text[] not null,
  inspected_count integer not null default 0,
  candidate_count integer not null default 0,
  inserted_count integer not null default 0,
  reused_count integer not null default 0,
  skipped_count integer not null default 0,
  conflicted_count integer not null default 0,
  failed_count integer not null default 0,
  source_inserted_count integer not null default 0,
  secondary_inserted_count integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz null,
  started_by uuid null,
  notes text null,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.pricing_classification_assignment_changes (
  run_id uuid not null
    references public.pricing_classification_assignment_runs(run_id)
    on delete cascade,
  pricing_library_item_id uuid not null
    references public.estimate_labor_unit_defaults(id)
    on delete cascade,
  change_type text not null,
  old_primary_item_type_id uuid null,
  old_primary_discipline_id uuid null,
  old_taxonomy_item_group_id uuid null,
  new_primary_item_type_id uuid null,
  new_primary_discipline_id uuid null,
  new_taxonomy_item_group_id uuid null,
  created_at timestamptz not null default now(),
  primary key (run_id, pricing_library_item_id, change_type)
);

create index if not exists pricing_classification_assignment_changes_item_idx
  on public.pricing_classification_assignment_changes (pricing_library_item_id, created_at desc);

commit;
