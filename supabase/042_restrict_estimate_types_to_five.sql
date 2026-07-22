-- Restrict estimate-related estimate_type values to the canonical five types
-- while preserving existing legacy records (Landscape) until manually remapped.

begin;

-- estimates: keep legacy Landscape allowed temporarily so existing records remain valid.
alter table public.estimates
  drop constraint if exists estimates_estimate_type_ck;

alter table public.estimates
  add constraint estimates_estimate_type_ck
  check (
    estimate_type in (
      'Landscape',
      'Residential Landscape',
      'Commercial Landscape',
      'Snow Removal',
      'Mowing',
      'Irrigation'
    )
  );

-- estimate_assemblies: enforce canonical five types for current/future records.
alter table public.estimate_assemblies
  drop constraint if exists estimate_assemblies_estimate_type_ck;

alter table public.estimate_assemblies
  add constraint estimate_assemblies_estimate_type_ck
  check (
    estimate_type in (
      'Residential Landscape',
      'Commercial Landscape',
      'Snow Removal',
      'Mowing',
      'Irrigation'
    )
  );

commit;
