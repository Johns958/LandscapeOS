-- LandscapeOS Estimating Platform - adjusted labor hours manual override flag
-- Non-destructive follow-up migration for estimate-level production behavior.

begin;

alter table public.estimates
  add column if not exists adjusted_labor_hours_manual_override boolean;

update public.estimates
set adjusted_labor_hours_manual_override = coalesce(adjusted_labor_hours_manual_override, false)
where adjusted_labor_hours_manual_override is null;

alter table public.estimates
  alter column adjusted_labor_hours_manual_override set default false;

commit;
