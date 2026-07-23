import { compareAlphabeticalDisplayValues } from "@/lib/pricing-library";
import type { PricingTaxonomyCategoryRow } from "@/lib/pricing-taxonomy";

export type CategoryOption = {
  id: string;
  label: string;
  estimateType: string | null;
  normalizedName: string;
};

function normalizeOptionName(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase();
}

function formatScopedLabel(name: string, estimateType: string | null | undefined) {
  const scoped = String(estimateType || "").trim();
  if (!scoped) return name;
  return `${name} - ${scoped}`;
}

export function buildCategoryFilterOptions(
  categories: PricingTaxonomyCategoryRow[],
  selectedEstimateType: string | null,
) {
  const visible = categories
    .filter((entry) => !entry.archived)
    .filter((entry) => {
      if (!selectedEstimateType) return true;
      return !entry.estimate_type || entry.estimate_type === selectedEstimateType;
    });

  // Safety: guard against any accidental duplicated ids in client state.
  const uniqueById = new Map<string, PricingTaxonomyCategoryRow>();
  visible.forEach((entry) => {
    if (!uniqueById.has(entry.id)) {
      uniqueById.set(entry.id, entry);
    }
  });

  const uniqueRows = Array.from(uniqueById.values());

  const duplicateNameCounts = new Map<string, number>();
  uniqueRows.forEach((entry) => {
    const key = normalizeOptionName(entry.name);
    duplicateNameCounts.set(key, (duplicateNameCounts.get(key) || 0) + 1);
  });

  return uniqueRows
    .map((entry) => {
      const key = normalizeOptionName(entry.name);
      const duplicateCount = duplicateNameCounts.get(key) || 0;
      const label = duplicateCount > 1
        ? formatScopedLabel(entry.name, entry.estimate_type)
        : entry.name;

      return {
        id: entry.id,
        label,
        estimateType: entry.estimate_type,
        normalizedName: key,
      } satisfies CategoryOption;
    })
    .sort((left, right) => {
      const labelCompare = compareAlphabeticalDisplayValues(left.label, right.label);
      if (labelCompare !== 0) return labelCompare;
      return left.id.localeCompare(right.id);
    });
}
