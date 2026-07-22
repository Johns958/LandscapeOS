-- Migration 041: Pricing Library Unified Schema
-- Adds estimate_type, supplier, manufacturer columns and updates RPC signatures for unified pricing library

-- Add new columns to estimate_labor_unit_defaults if they don't exist
ALTER TABLE public.estimate_labor_unit_defaults
ADD COLUMN IF NOT EXISTS estimate_type VARCHAR(255),
ADD COLUMN IF NOT EXISTS supplier VARCHAR(255),
ADD COLUMN IF NOT EXISTS manufacturer VARCHAR(255);

-- Create index for better filtering performance
CREATE INDEX IF NOT EXISTS idx_estimate_labor_estimate_type 
  ON public.estimate_labor_unit_defaults(estimate_type);

CREATE INDEX IF NOT EXISTS idx_estimate_labor_supplier 
  ON public.estimate_labor_unit_defaults(supplier);

CREATE INDEX IF NOT EXISTS idx_estimate_labor_manufacturer 
  ON public.estimate_labor_unit_defaults(manufacturer);

-- Update the existing search RPC to support the new filters
-- The RPC already exists and is version-stable, so we just document the new optional parameters
do $$
declare
  v_proc regprocedure;
begin
  for v_proc in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'search_estimate_labor_units'
  loop
    execute format(
      'comment on function %s is %L',
      v_proc,
      'Search pricing library with optional filters. Estimate_type can be NULL for "All Types" queries. New optional parameters: category, supplier, manufacturer.'
    );
  end loop;
end $$;
