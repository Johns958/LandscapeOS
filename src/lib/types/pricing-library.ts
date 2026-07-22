import { EstimateType } from "./estimate-types";

/**
 * Pricing Library Item - represents a reusable pricing entry
 */
export interface PricingLibraryItem {
  id: string;
  estimate_type: EstimateType | string;
  service: string | null;
  description: string | null;
  specification: string | null;
  unit: string | null;
  material_cost_per_unit?: number | null;
  labor_hours_per_unit?: number | null;
  labor_rate?: number | null;
  equipment_cost_per_unit?: number | null;
  unit_price?: number | null;
  supplier?: string;
  manufacturer?: string;
  active: boolean | null;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
}

/**
 * Search parameters for pricing library queries
 */
export interface PricingLibrarySearchParams {
  estimateType?: EstimateType | null; // null means "All Types"
  searchTerm?: string;
  categoryFilter?: string;
  supplierFilter?: string;
  manufacturerFilter?: string;
  statusFilter?: "active" | "inactive" | "all";
}

/**
 * Find duplicate pricing library items based on normalized description + specification
 */
export function findDescriptionSizeDuplicates(
  estimateType: EstimateType,
  description: string,
  specification: string,
  candidates: PricingLibraryItem[],
  excludeItemId?: string
): PricingLibraryItem[] {
  const normalizedDesc = normalizeText(description);
  const normalizedSpec = normalizeText(specification);

  return candidates.filter((item) => {
    // Skip if this is the item we're editing
    if (excludeItemId && item.id === excludeItemId) return false;

    // Must match estimate type
    if (item.estimate_type !== estimateType) return false;

    // Must be active
    if (!item.active) return false;

    // Check normalized description and specification
    const itemNormDesc = normalizeText(item.description || "");
    const itemNormSpec = normalizeText(item.specification || "");

    return itemNormDesc === normalizedDesc && itemNormSpec === normalizedSpec;
  });
}

/**
 * Normalize text for comparison (lowercase, trim, normalize whitespace)
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Pricing Library Settings
 */
export interface PricingLibrarySettings {
  pricing_require_unique_description_specification: boolean;
}
