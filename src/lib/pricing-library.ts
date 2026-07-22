import { supabase } from "@/lib/supabase";
import type { EstimateType } from "@/lib/estimate-types";
import type { Database } from "@/types/database.generated";

export type PricingLibraryDraft = {
  estimate_type: EstimateType;
  service: string;
  description: string;
  specification: string;
  unit: string;
  material_cost_per_unit: number;
  labor_hours_per_unit: number;
  labor_rate: number;
  equipment_cost_per_unit: number;
  unit_price: number;
  supplier: string;
  manufacturer: string;
};

type EstimateLaborUnitDefaultsRow = Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Row"];

export type PricingLibrarySearchRow = Pick<
  EstimateLaborUnitDefaultsRow,
  | "id"
  | "item_code"
  | "estimate_type"
  | "pricing_status"
  | "pricing_reviewed_at"
  | "favorite"
  | "service"
  | "description"
  | "specification"
  | "unit"
  | "material_cost_per_unit"
  | "labor_hours_per_unit"
  | "labor_rate"
  | "equipment_cost_per_unit"
  | "unit_price"
  | "usage_count"
  | "last_used_at"
  | "active"
  | "updated_at"
  | "supplier"
  | "manufacturer"
>;

export type PricingLibrarySearchParams = {
  estimateType: EstimateType | null;
  query: string;
  serviceFilter?: string | null;
  categoryFilter?: string | null;
  supplierFilter?: string | null;
  manufacturerFilter?: string | null;
  activeFilter?: "all" | "active" | "inactive";
  includeNeedsReview?: boolean;
  quickFilter?: string;
  limit?: number;
};

export type PricingLibraryEnterpriseSortBy =
  | "item_code"
  | "service"
  | "description"
  | "specification"
  | "unit"
  | "supplier"
  | "updated_at"
  | "usage_count";

export type PricingLibraryEnterpriseFilters = {
  query?: string;
  estimateType?: EstimateType | null;
  categoryId?: string | null;
  subcategoryId?: string | null;
  itemGroupId?: string | null;
  unassignedOnly?: boolean;
  activeFilter?: "all" | "active" | "inactive";
  reviewStatusFilter?: "all" | "needs_review" | "active" | "inactive";
  favoriteFilter?: "all" | "favorites" | "not_favorites";
  productionModeFilter?: "all" | "none" | "template" | "custom";
  supplierFilter?: string | null;
  manufacturerFilter?: string | null;
  sortBy?: PricingLibraryEnterpriseSortBy;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

export type PricingLibraryEnterpriseRow = {
  id: string;
  item_code: string | null;
  estimate_type: string | null;
  service: string | null;
  description: string | null;
  specification: string | null;
  unit: string | null;
  supplier: string | null;
  manufacturer: string | null;
  active: boolean;
  favorite: boolean;
  pricing_status: string | null;
  pricing_reviewed_at: string | null;
  material_cost_per_unit: number | null;
  labor_hours_per_unit: number | null;
  labor_rate: number | null;
  equipment_cost_per_unit: number | null;
  unit_price: number;
  usage_count: number | null;
  last_used_at: string | null;
  updated_at: string;
  taxonomy_category_id: string | null;
  taxonomy_category_name: string | null;
  taxonomy_subcategory_id: string | null;
  taxonomy_subcategory_name: string | null;
  taxonomy_item_group_id: string | null;
  taxonomy_item_group_name: string | null;
  legacy_group_name: string | null;
  group_source: "taxonomy" | "legacy_unassigned";
  production_assignment_mode: "none" | "template" | "custom";
  match_rank: number;
  total_count: number;
};

export function normalizePricingLibraryText(value: string) {
  return value
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\b(inches|inch|in\.?|in)\b/g, "in")
    .replace(/\s*"\s*/g, "in")
    .replace(/['".,/\\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function normalizePricingLibraryItemName(value: string | null | undefined) {
  return String(value || "").trim().toLocaleLowerCase();
}

function normalizeDisplaySortValue(value: string | null | undefined) {
  return String(value || "").trim();
}

export function compareAlphabeticalDisplayValues(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  return normalizeDisplaySortValue(left).localeCompare(normalizeDisplaySortValue(right), undefined, {
    sensitivity: "base",
    numeric: false,
  });
}

export function compareNaturalDisplayValues(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  return normalizeDisplaySortValue(left).localeCompare(normalizeDisplaySortValue(right), undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

export function sortDisplayValuesAlphabetical<T extends string>(values: T[]) {
  return [...values].sort(compareAlphabeticalDisplayValues);
}

export function sortDisplayValuesNatural<T extends string>(values: T[]) {
  return [...values].sort(compareNaturalDisplayValues);
}

export function comparePricingLibraryItemNames(
  left: string | null | undefined,
  right: string | null | undefined,
) {
  return compareAlphabeticalDisplayValues(left, right);
}

export function buildSortedUniquePricingItemOptions(
  values: Array<string | null | undefined>,
  options?: { selectedValue?: string | null },
) {
  const selectedValue = String(options?.selectedValue || "").trim();
  const selectedKey = normalizePricingLibraryItemName(selectedValue);
  const valuesByKey = new Map<string, string>();

  values.forEach((value) => {
    const trimmed = String(value || "").trim();
    if (!trimmed) return;

    const key = normalizePricingLibraryItemName(trimmed);
    if (!valuesByKey.has(key)) {
      valuesByKey.set(key, trimmed);
      return;
    }

    if (selectedValue && key === selectedKey) {
      valuesByKey.set(key, selectedValue);
    }
  });

  if (selectedValue && selectedKey && !valuesByKey.has(selectedKey)) {
    valuesByKey.set(selectedKey, selectedValue);
  }

  return sortDisplayValuesAlphabetical(Array.from(valuesByKey.values()));
}

const unicodeFractions: Record<string, string> = {
  "¼": "1/4",
  "½": "1/2",
  "¾": "3/4",
  "⅐": "1/7",
  "⅑": "1/9",
  "⅒": "1/10",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅕": "1/5",
  "⅖": "2/5",
  "⅗": "3/5",
  "⅘": "4/5",
  "⅙": "1/6",
  "⅚": "5/6",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

function normalizeCompositeText(value: string | null | undefined) {
  return String(value || "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function parseFraction(value: string) {
  const parts = value.split("/").map((part) => Number(part.trim()));
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1]) || parts[1] === 0) {
    return null;
  }
  return parts[0] / parts[1];
}

function parseSizeNumber(value: string) {
  const mixedMatch = value.match(/^(\d+)\s+(\d+\/\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const fraction = parseFraction(mixedMatch[2]);
    if (Number.isFinite(whole) && fraction !== null) return whole + fraction;
  }

  const fractionMatch = value.match(/^(\d+\/\d+)$/);
  if (fractionMatch) {
    const fraction = parseFraction(fractionMatch[1]);
    if (fraction !== null) return fraction;
  }

  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  return null;
}

export function normalizePricingLibrarySize(value: string | null | undefined) {
  const normalized = normalizeCompositeText(value)
    .replace(/[″]/g, '"')
    .replace(/(\d)([¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, "$1 $2")
    .replace(/[¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (char) => ` ${unicodeFractions[char] || char} `)
    .replace(/\b(inches|inch|in\.?|in)\b/g, '"')
    .replace(/\s*"\s*/g, ' " ')
    .replace(/\s+/g, " ")
    .trim();

  const withoutUnit = normalized
    .replace(/"/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const numberMatch = withoutUnit.match(/\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?/);
  if (!numberMatch) return withoutUnit;

  const parsed = parseSizeNumber(numberMatch[0]);
  if (parsed === null) return withoutUnit;

  return `${Number(parsed.toFixed(4)).toString()} in`;
}

const pricingUnitAliases: Record<string, string> = {
  sf: "sf",
  "sq ft": "sf",
  sqft: "sf",
  "square foot": "sf",
  "square feet": "sf",
  lf: "lf",
  "lin ft": "lf",
  "linear foot": "lf",
  "linear feet": "lf",
  ea: "ea",
  each: "ea",
  hr: "hr",
  hrs: "hr",
  hour: "hr",
  hours: "hr",
  acre: "acre",
  acres: "acre",
  ton: "ton",
  tons: "ton",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
};

export function normalizePricingLibraryUnit(value: string | null | undefined) {
  const normalized = normalizeCompositeText(value)
    .replace(/[.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return pricingUnitAliases[normalized] || normalized;
}

export type PricingLibraryMatchStrategy = "landscape_exact_size" | "irrigation_exact_size" | "snow_exact_unit" | "mowing_exact_unit" | "default";

export function getPricingLibraryMatchStrategy(estimateType: EstimateType | null | undefined): PricingLibraryMatchStrategy {
  switch (estimateType) {
    case "Residential Landscape":
    case "Commercial Landscape":
      return "landscape_exact_size";
    case "Irrigation":
      return "irrigation_exact_size";
    case "Snow Removal":
      return "snow_exact_unit";
    case "Mowing":
      return "mowing_exact_unit";
    default:
      return "default";
  }
}

export function buildPricingLibraryCompositeKey(
  item: string | null | undefined,
  description: string | null | undefined,
  size: string | null | undefined,
  unit?: string | null | undefined,
  estimateType?: EstimateType | null | undefined,
) {
  const strategy = getPricingLibraryMatchStrategy(estimateType);
  const unitIdentity = strategy === "snow_exact_unit" || strategy === "mowing_exact_unit";
  const identity = unitIdentity ? normalizePricingLibraryUnit(unit) : normalizePricingLibrarySize(size);
  return `${normalizeCompositeText(item)}|${normalizeCompositeText(description)}|${identity}`;
}

export function getPricingLibraryCompositeParts(
  item: string | null | undefined,
  description: string | null | undefined,
  size: string | null | undefined,
  unit?: string | null | undefined,
  estimateType?: EstimateType | null | undefined,
) {
  const strategy = getPricingLibraryMatchStrategy(estimateType);
  const unitIdentity = strategy === "snow_exact_unit" || strategy === "mowing_exact_unit";
  const normalizedSize = normalizePricingLibrarySize(size);
  const normalizedUnit = normalizePricingLibraryUnit(unit);
  return {
    item: normalizeCompositeText(item),
    description: normalizeCompositeText(description),
    size: normalizedSize,
    unit: normalizedUnit,
    identity: unitIdentity ? normalizedUnit : normalizedSize,
    strategy,
  };
}

export type PricingCompositeCandidate = {
  id: string;
  service: string | null;
  description: string | null;
  specification: string | null;
  unit?: string | null;
};

export type PricingCompositeMatch = {
  candidate: PricingCompositeCandidate;
  kind: "exact" | "possible";
  label: string;
  score: number;
};

const weakGenericItems = new Set([
  "tree",
  "shrub",
  "perennial",
  "grass",
  "material",
  "labor",
  "equipment",
]);

const descriptionTokenAliases: Record<string, string> = {
  blk: "black",
  lg: "landscape",
  lndscp: "landscape",
  qty: "quantity",
  loc: "locust",
};

function normalizeDescriptionText(value: string | null | undefined) {
  return normalizePricingLibraryText(String(value || ""));
}

function compactDescription(value: string) {
  return value.replace(/\s+/g, "").trim();
}

function canonicalizeDescriptionToken(token: string) {
  return descriptionTokenAliases[token] || token;
}

function getDescriptionTokens(value: string) {
  return value
    .split(" ")
    .map((token) => canonicalizeDescriptionToken(token.trim()))
    .filter(Boolean);
}

function getDescriptionAcronym(tokens: string[]) {
  return tokens
    .filter((token) => token.length > 0)
    .map((token) => token[0])
    .join("");
}

function calculateDiceCoefficient(left: string, right: string) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return 0;

  const bigrams = new Map<string, number>();
  for (let index = 0; index < left.length - 1; index += 1) {
    const gram = left.slice(index, index + 2);
    bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
  }

  let overlap = 0;
  for (let index = 0; index < right.length - 1; index += 1) {
    const gram = right.slice(index, index + 2);
    const count = bigrams.get(gram) || 0;
    if (count > 0) {
      overlap += 1;
      bigrams.set(gram, count - 1);
    }
  }

  return (2 * overlap) / (left.length + right.length - 2);
}

type DescriptionRelation = {
  related: boolean;
  reason: "exact" | "alias" | "strong_tokens" | "similarity" | "none";
};

function getDescriptionRelation(targetDescription: string, candidateDescription: string): DescriptionRelation {
  if (!targetDescription || !candidateDescription) {
    return { related: false, reason: "none" };
  }

  if (targetDescription === candidateDescription) {
    return { related: true, reason: "exact" };
  }

  const targetCompact = compactDescription(targetDescription);
  const candidateCompact = compactDescription(candidateDescription);
  if (targetCompact && candidateCompact && targetCompact === candidateCompact) {
    return { related: true, reason: "alias" };
  }

  const targetTokens = getDescriptionTokens(targetDescription);
  const candidateTokens = getDescriptionTokens(candidateDescription);
  if (!targetTokens.length || !candidateTokens.length) {
    return { related: false, reason: "none" };
  }

  const targetAcronym = getDescriptionAcronym(targetTokens);
  const candidateAcronym = getDescriptionAcronym(candidateTokens);
  if (
    (targetDescription.length <= 4 && targetDescription === candidateAcronym) ||
    (candidateDescription.length <= 4 && candidateDescription === targetAcronym)
  ) {
    return { related: true, reason: "alias" };
  }

  const targetTokenSet = new Set(targetTokens);
  const candidateTokenSet = new Set(candidateTokens);
  const overlapCount = [...targetTokenSet].filter((token) => candidateTokenSet.has(token)).length;
  const overlapRatio = overlapCount / Math.max(targetTokenSet.size, candidateTokenSet.size);
  const contained = targetDescription.includes(candidateDescription) || candidateDescription.includes(targetDescription);

  if ((overlapCount >= 2 && overlapRatio >= 0.67) || (overlapCount >= 2 && contained)) {
    return { related: true, reason: "strong_tokens" };
  }

  const similarity = calculateDiceCoefficient(targetCompact, candidateCompact);
  if (similarity >= 0.82) {
    return { related: true, reason: "similarity" };
  }

  return { related: false, reason: "none" };
}

export function matchPricingLibraryByComposite(
  target: { service: string | null | undefined; description: string | null | undefined; specification: string | null | undefined; unit?: string | null | undefined },
  candidates: PricingCompositeCandidate[],
  options?: { estimateType?: EstimateType | null },
) {
  const estimateType = options?.estimateType;
  const strategy = getPricingLibraryMatchStrategy(estimateType);
  const targetParts = getPricingLibraryCompositeParts(target.service, target.description, target.specification, target.unit, estimateType);
  const targetDescription = normalizeDescriptionText(target.description);
  const exactKey = buildPricingLibraryCompositeKey(target.service, target.description, target.specification, target.unit, estimateType);

  const exact: PricingCompositeMatch[] = [];
  const possible: PricingCompositeMatch[] = [];

  for (const candidate of candidates) {
    const candidateKey = buildPricingLibraryCompositeKey(candidate.service, candidate.description, candidate.specification, candidate.unit, estimateType);
    if (candidateKey === exactKey) {
      exact.push({ candidate, kind: "exact", label: "Exact match", score: 1000 });
      continue;
    }

    if (strategy === "snow_exact_unit" || strategy === "irrigation_exact_size") {
      continue;
    }

    const parts = getPricingLibraryCompositeParts(candidate.service, candidate.description, candidate.specification, candidate.unit, estimateType);
    const itemMatch = parts.item === targetParts.item;
    const descriptionMatch = parts.description === targetParts.description;
    const sizeMatch = parts.identity === targetParts.identity;
    const targetItemIsGeneric = weakGenericItems.has(targetParts.item);
    const candidateItemIsGeneric = weakGenericItems.has(parts.item);
    const candidateDescription = normalizeDescriptionText(candidate.description);
    const descriptionRelation = getDescriptionRelation(targetDescription, candidateDescription);

    if (!descriptionRelation.related) continue;
    if (itemMatch && sizeMatch && !descriptionMatch && targetItemIsGeneric && candidateItemIsGeneric) continue;

    let score = 120;
    let label = "Possible match";

    if (itemMatch && descriptionMatch && !sizeMatch) {
      score = 400;
      label = "Possible match: same item and description, different size";
    } else if (descriptionMatch && sizeMatch && !itemMatch) {
      score = 360;
      label = "Possible match: same description and size, different item/category";
    } else if (descriptionRelation.reason === "alias") {
      score = 320;
      label = "Possible match: alias or spelling variation";
    } else if (descriptionRelation.reason === "strong_tokens") {
      score = 260;
      label = "Possible match: strong description similarity";
    } else if (descriptionRelation.reason === "similarity") {
      score = 220;
      label = "Possible match: close description similarity";
    } else if (descriptionMatch && !sizeMatch) {
      score = 350;
      label = "Possible match: same description, different size";
    }

    if (sizeMatch) score += 10;
    if (itemMatch && !targetItemIsGeneric && !candidateItemIsGeneric) score += 5;

    possible.push({ candidate, kind: "possible", label, score });
  }

  const rankedPossible = possible
    .sort((left, right) => right.score - left.score)
    .slice(0, 5);

  return {
    exact,
    possible: rankedPossible,
    exactKey,
  };
}

export type PricingDescriptionSizeCandidate = {
  id: string;
  estimate_type?: string | null;
  service: string | null;
  description: string | null;
  specification: string | null;
  unit: string | null;
};

/**
 * Returns candidates that share the same normalized description AND specification
 * as the supplied values, within the same estimate type.
 * Used by the "Prevent duplicate Description + Size" company setting.
 * Reuses normalizePricingLibraryText for consistency with the rest of the library.
 */
export function findDescriptionSizeDuplicates(
  estimateType: EstimateType,
  description: string,
  specification: string,
  candidates: PricingDescriptionSizeCandidate[],
  excludeItemId?: string | null,
): PricingDescriptionSizeCandidate[] {
  const normDesc = normalizePricingLibraryText(description);
  const normSpec = normalizePricingLibraryText(specification);

  if (!normDesc) return [];

  return candidates.filter((c) => {
    if (excludeItemId && c.id === excludeItemId) return false;
    if (c.estimate_type !== undefined && c.estimate_type !== null && c.estimate_type !== estimateType) return false;
    return (
      normalizePricingLibraryText(c.description ?? "") === normDesc &&
      normalizePricingLibraryText(c.specification ?? "") === normSpec
    );
  });
}

export function buildPricingLibrarySearchQuery(draft: PricingLibraryDraft) {
  return [draft.service, draft.description, draft.specification, draft.unit]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(" ");
}

export function buildPricingLibraryMatchKey(draft: PricingLibraryDraft) {
  return normalizePricingLibraryText(buildPricingLibrarySearchQuery(draft));
}

export async function searchPricingLibraryItems({
  estimateType,
  query,
  serviceFilter = null,
  categoryFilter = null,
  supplierFilter = null,
  manufacturerFilter = null,
  activeFilter = "all",
  includeNeedsReview = false,
  quickFilter = "all",
  limit = 12,
}: PricingLibrarySearchParams) {
  const trimmedQuery = query.trim();
  const trimmedServiceFilter = serviceFilter?.trim();
  const trimmedCategoryFilter = categoryFilter?.trim();
  const trimmedSupplierFilter = supplierFilter?.trim();
  const trimmedManufacturerFilter = manufacturerFilter?.trim();

  return supabase.rpc("search_pricing_library", {
    p_estimate_type: (estimateType ?? undefined) as unknown as string,
    p_query: (trimmedQuery || undefined) as unknown as string,
    p_service_filter: (trimmedServiceFilter || undefined) as unknown as string,
    p_category_filter: (trimmedCategoryFilter || undefined) as unknown as string,
    p_supplier_filter: (trimmedSupplierFilter || undefined) as unknown as string,
    p_manufacturer_filter: (trimmedManufacturerFilter || undefined) as unknown as string,
    p_active_filter: activeFilter,
    p_include_needs_review: includeNeedsReview,
    p_quick_filter: quickFilter,
    p_limit: limit,
  });
}

export async function searchPricingLibraryEnterprise(filters: PricingLibraryEnterpriseFilters) {
  const {
    query,
    estimateType,
    categoryId,
    subcategoryId,
    itemGroupId,
    unassignedOnly = false,
    activeFilter = "all",
    reviewStatusFilter = "all",
    favoriteFilter = "all",
    productionModeFilter = "all",
    supplierFilter,
    manufacturerFilter,
    sortBy = "updated_at",
    sortDir = "desc",
    page = 1,
    pageSize = 50,
  } = filters;

  const result = await supabase.rpc("search_pricing_library_enterprise", {
    p_query: (query?.trim() || undefined) as unknown as string,
    p_estimate_type: (estimateType || undefined) as unknown as string,
    p_category_id: (categoryId || undefined) as unknown as string,
    p_subcategory_id: (subcategoryId || undefined) as unknown as string,
    p_item_group_id: (itemGroupId || undefined) as unknown as string,
    p_unassigned_only: Boolean(unassignedOnly),
    p_active_filter: activeFilter,
    p_review_status_filter: reviewStatusFilter,
    p_favorite_filter: favoriteFilter,
    p_production_mode_filter: productionModeFilter,
    p_supplier_filter: (supplierFilter?.trim() || undefined) as unknown as string,
    p_manufacturer_filter: (manufacturerFilter?.trim() || undefined) as unknown as string,
    p_sort_by: sortBy,
    p_sort_dir: sortDir,
    p_page: page,
    p_page_size: pageSize,
  });

  return {
    ...result,
    data: (result.data ?? []) as PricingLibraryEnterpriseRow[],
  };
}
