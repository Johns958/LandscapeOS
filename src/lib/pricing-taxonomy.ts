import type { Database } from "@/types/database.generated";

export type PricingTaxonomyCategoryRow = Database["public"]["Tables"]["pricing_taxonomy_categories"]["Row"];
export type PricingTaxonomyCategoryInsert = Database["public"]["Tables"]["pricing_taxonomy_categories"]["Insert"];
export type PricingTaxonomyCategoryUpdate = Database["public"]["Tables"]["pricing_taxonomy_categories"]["Update"];

export type PricingTaxonomySubcategoryRow = Database["public"]["Tables"]["pricing_taxonomy_subcategories"]["Row"];
export type PricingTaxonomySubcategoryInsert = Database["public"]["Tables"]["pricing_taxonomy_subcategories"]["Insert"];
export type PricingTaxonomySubcategoryUpdate = Database["public"]["Tables"]["pricing_taxonomy_subcategories"]["Update"];

export type PricingTaxonomyItemGroupRow = Database["public"]["Tables"]["pricing_taxonomy_item_groups"]["Row"];
export type PricingTaxonomyItemGroupInsert = Database["public"]["Tables"]["pricing_taxonomy_item_groups"]["Insert"];
export type PricingTaxonomyItemGroupUpdate = Database["public"]["Tables"]["pricing_taxonomy_item_groups"]["Update"];

export type PricingTaxonomyAssignmentRow = Database["public"]["Tables"]["pricing_taxonomy_item_group_assignments"]["Row"];
export type PricingTaxonomyAssignmentInsert = Database["public"]["Tables"]["pricing_taxonomy_item_group_assignments"]["Insert"];

export type EstimateTypeValue = Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Row"]["estimate_type"];

export function normalizeTaxonomyName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function normalizeTaxonomyKey(value: string | null | undefined) {
  return normalizeTaxonomyName(String(value || "")).toLowerCase();
}

export function isPostgrestDuplicateNameError(message: string | null | undefined) {
  return String(message || "").toLowerCase().includes("duplicate key value");
}
