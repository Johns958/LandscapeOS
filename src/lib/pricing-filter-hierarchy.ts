export type EnterpriseFilterSelection = {
  categoryId: string;
  subcategoryId: string;
  itemGroupId: string;
};

export function sanitizeFilterHierarchy(
  current: EnterpriseFilterSelection,
  validCategoryIds: Set<string>,
  validSubcategoryIds: Set<string>,
  validItemGroupIds: Set<string>,
): EnterpriseFilterSelection {
  if (current.categoryId && !validCategoryIds.has(current.categoryId)) {
    return { categoryId: "", subcategoryId: "", itemGroupId: "" };
  }

  if (current.subcategoryId && !validSubcategoryIds.has(current.subcategoryId)) {
    return { categoryId: current.categoryId, subcategoryId: "", itemGroupId: "" };
  }

  if (current.itemGroupId && !validItemGroupIds.has(current.itemGroupId)) {
    return { categoryId: current.categoryId, subcategoryId: current.subcategoryId, itemGroupId: "" };
  }

  return current;
}
