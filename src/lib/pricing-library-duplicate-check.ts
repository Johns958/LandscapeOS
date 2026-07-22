/**
 * Pricing Library Duplicate Check Integration
 * Wraps save operations with duplicate detection when setting is enabled
 */

import { EstimateType } from "./estimate-types";
import { findDescriptionSizeDuplicates, type PricingDescriptionSizeCandidate } from "./pricing-library";
import { getCompanySettings } from "./types/company-profile";
import { supabase } from "./supabase";

export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  duplicates: PricingDescriptionSizeCandidate[];
  shouldProceed: boolean;
}

/**
 * Check if duplicate prevention setting is enabled for the company
 */
export async function isDuplicatePreventionEnabled(
  companyId: string
): Promise<boolean> {
  try {
    const settings = await getCompanySettings(supabase, companyId);
    return settings?.pricing_require_unique_description_specification ?? false;
  } catch (err) {
    console.warn("Failed to check duplicate prevention setting:", err);
    return false;
  }
}

/**
 * Pre-flight duplicate check before saving a pricing library item
 * Returns information about duplicates if any are found
 */
export async function checkForPricingDuplicates(
  companyId: string,
  estimateType: EstimateType,
  description: string,
  specification: string,
  excludeItemId?: string
): Promise<DuplicateCheckResult> {
  // First check if setting is enabled
  const preventionEnabled = await isDuplicatePreventionEnabled(companyId);

  if (!preventionEnabled) {
    return { hasDuplicates: false, duplicates: [], shouldProceed: true };
  }

  // Fetch active items to check against
  try {
    const { data: candidates, error } = await supabase
      .from("estimate_labor_unit_defaults")
      .select("id, estimate_type, service, description, specification, unit, active")
      .eq("estimate_type", estimateType)
      .eq("active", true);

    if (error) {
      console.warn("Failed to fetch pricing library items for duplicate check:", error);
      return { hasDuplicates: false, duplicates: [], shouldProceed: true };
    }

    // Find duplicates using the utility function
    const duplicates = findDescriptionSizeDuplicates(
      estimateType,
      description,
      specification,
      (candidates || []) as PricingDescriptionSizeCandidate[],
      excludeItemId
    );

    return {
      hasDuplicates: duplicates.length > 0,
      duplicates,
      shouldProceed: duplicates.length === 0,
    };
  } catch (err) {
    console.error("Error during duplicate check:", err);
    return { hasDuplicates: false, duplicates: [], shouldProceed: true };
  }
}

/**
 * Create a pre-flight validation interceptor for item saves
 * Returns true if save should proceed, false if user should be presented with duplicate options
 */
export function createDuplicateCheckInterceptor() {
  return {
    /**
     * Validate before new item creation
     */
    async validateNewItem(
      companyId: string,
      estimateType: EstimateType,
      description: string,
      specification: string
    ): Promise<{ proceed: boolean; duplicates: PricingDescriptionSizeCandidate[] }> {
      const result = await checkForPricingDuplicates(
        companyId,
        estimateType,
        description,
        specification
      );

      return {
        proceed: result.shouldProceed,
        duplicates: result.duplicates,
      };
    },

    /**
     * Validate before editing existing item
     */
    async validateEditItem(
      companyId: string,
      itemId: string,
      estimateType: EstimateType,
      description: string,
      specification: string
    ): Promise<{ proceed: boolean; duplicates: PricingDescriptionSizeCandidate[] }> {
      const result = await checkForPricingDuplicates(
        companyId,
        estimateType,
        description,
        specification,
        itemId // Exclude current item from duplicate check
      );

      return {
        proceed: result.shouldProceed,
        duplicates: result.duplicates,
      };
    },
  };
}
