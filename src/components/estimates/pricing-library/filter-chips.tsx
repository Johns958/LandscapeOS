type PricingLibraryFilterChipsProps = {
  hasCategory: boolean;
  hasSubcategory: boolean;
  hasItemGroup: boolean;
  unassignedOnly: boolean;
  favoriteFilter: "all" | "favorites" | "not_favorites";
  productionFilter: "all" | "none" | "template" | "custom" | "needs_review";
};

export function PricingLibraryFilterChips({
  hasCategory,
  hasSubcategory,
  hasItemGroup,
  unassignedOnly,
  favoriteFilter,
  productionFilter,
}: PricingLibraryFilterChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {hasCategory ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Category</span> : null}
      {hasSubcategory ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Subcategory</span> : null}
      {hasItemGroup ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Item Group</span> : null}
      {unassignedOnly ? <span className="rounded-full bg-amber-50/70 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">Legacy Unassigned</span> : null}
      {favoriteFilter !== "all" ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">{favoriteFilter}</span> : null}
      {productionFilter !== "all" ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">Production: {productionFilter}</span> : null}
    </div>
  );
}
