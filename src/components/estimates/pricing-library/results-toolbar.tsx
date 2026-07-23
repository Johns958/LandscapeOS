import type { PricingLibraryEnterpriseSortBy } from "@/lib/pricing-library";

type PricingLibraryResultsToolbarProps = {
  searchLoading: boolean;
  countUnavailable: boolean;
  visibleCount: number;
  totalSearchCount: number;
  sortBy: PricingLibraryEnterpriseSortBy;
  sortDir: "asc" | "desc";
  onSortByChange: (nextSortBy: PricingLibraryEnterpriseSortBy) => void;
  onSortDirChange: (nextSortDir: "asc" | "desc") => void;
};

export function PricingLibraryResultsToolbar({
  searchLoading,
  countUnavailable,
  visibleCount,
  totalSearchCount,
  sortBy,
  sortDir,
  onSortByChange,
  onSortDirChange,
}: PricingLibraryResultsToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
      <p className="text-[11px] text-slate-700">
        {searchLoading
          ? "Searching..."
          : countUnavailable
            ? `${visibleCount.toLocaleString()} items shown (total count unavailable)`
            : `${visibleCount.toLocaleString()} of ${totalSearchCount.toLocaleString()} items found`}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="text-slate-600">Sort by</span>
        <select
          aria-label="Sort Field"
          value={sortBy}
          onChange={(event) => onSortByChange(event.target.value as PricingLibraryEnterpriseSortBy)}
          className="h-6 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
        >
          <option value="item_code">Item Code</option>
          <option value="service">Item / Service</option>
          <option value="description">Description</option>
          <option value="specification">Size / Specification</option>
          <option value="supplier">Supplier</option>
          <option value="updated_at">Updated</option>
          <option value="usage_count">Usage</option>
        </select>
        <select
          aria-label="Sort Direction"
          value={sortDir}
          onChange={(event) => onSortDirChange(event.target.value as "asc" | "desc")}
          className="h-6 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
        >
          <option value="asc">A-Z</option>
          <option value="desc">Z-A</option>
        </select>
        <span className="text-slate-600">Page Size: 25</span>
      </div>
    </div>
  );
}
