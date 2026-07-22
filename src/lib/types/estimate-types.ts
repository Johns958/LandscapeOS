import {
  estimateTypeDescriptions,
  estimateTypes,
  displayEstimateType as displayCanonicalEstimateType,
  isEstimateType as isCanonicalEstimateType,
  normalizeEstimateType as normalizeCanonicalEstimateType,
  type EstimateType as CanonicalEstimateType,
} from "@/lib/estimate-types";

/**
 * Canonical Estimate Types
 * Shared five-type list for estimate workspace and pricing library selectors.
 */
export const ESTIMATE_TYPES = estimateTypes as readonly CanonicalEstimateType[];

export type EstimateType = CanonicalEstimateType;

export const ESTIMATE_TYPE_DESCRIPTIONS: Record<EstimateType, string> = estimateTypeDescriptions;

/**
 * Normalize an estimate type string to a standard form.
 */
export function normalizeEstimateType(value: unknown): EstimateType | null {
  if (typeof value !== "string") return null;
  const normalized = normalizeCanonicalEstimateType(value);
  return normalized;
}

/**
 * Display-friendly name for an estimate type.
 */
export function displayEstimateType(type: EstimateType): string {
  return displayCanonicalEstimateType(type);
}

/**
 * Type guard to check if a value is a valid EstimateType.
 */
export function isEstimateType(value: unknown): value is EstimateType {
  return isCanonicalEstimateType(typeof value === "string" ? value : null);
}
