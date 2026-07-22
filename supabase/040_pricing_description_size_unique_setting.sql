-- Migration 040: Add Pricing Library setting for duplicate prevention
-- Adds a boolean column to company_settings to enable/disable Description+Size uniqueness enforcement

ALTER TABLE public.company_settings
ADD COLUMN IF NOT EXISTS pricing_require_unique_description_specification boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.company_settings.pricing_require_unique_description_specification IS
'When enabled, prevents duplicate Pricing Library items based on normalized Description + Specification (Size) combination within the same estimate type. Enforced at UI level; database unique constraint remains unchanged.';
