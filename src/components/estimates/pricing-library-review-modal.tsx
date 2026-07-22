"use client";

import { estimateTypes } from "@/lib/estimate-types";
import {
  compareAlphabeticalDisplayValues,
  compareNaturalDisplayValues,
  sortDisplayValuesAlphabetical,
} from "@/lib/pricing-library";
import type { PricingLibraryDraft, PricingLibrarySearchRow } from "@/lib/pricing-library";

type ModalStage = "form" | "duplicates";

type Props = {
  open: boolean;
  title: string;
  eyebrow: string;
  subtitle: string;
  activeTypeLabel?: string;
  draft: PricingLibraryDraft;
  stage: ModalStage;
  similarItems: PricingLibrarySearchRow[];
  loading: boolean;
  busy: boolean;
  message?: string;
  primaryActionLabel?: string;
  showKeepEstimateOnly?: boolean;
  onClose: () => void;
  onDraftChange: (field: keyof PricingLibraryDraft, value: string | number) => void;
  onCheckSimilar: () => void;
  onCreateNew: () => void;
  onUseExisting: (item?: PricingLibrarySearchRow) => void;
  onKeepEstimateOnly?: () => void;
};

function directCost(draft: PricingLibraryDraft) {
  return draft.material_cost_per_unit + (draft.labor_hours_per_unit * draft.labor_rate) + draft.equipment_cost_per_unit;
}

const sortedEstimateTypes = sortDisplayValuesAlphabetical([...estimateTypes]);

function sortSimilarItemsForDisplay(items: PricingLibrarySearchRow[]) {
  return [...items].sort((left, right) => {
    const descriptionCompare = compareAlphabeticalDisplayValues(left.description, right.description);
    if (descriptionCompare !== 0) return descriptionCompare;

    const itemCompare = compareAlphabeticalDisplayValues(left.service, right.service);
    if (itemCompare !== 0) return itemCompare;

    const sizeCompare = compareNaturalDisplayValues(left.specification, right.specification);
    if (sizeCompare !== 0) return sizeCompare;

    return compareAlphabeticalDisplayValues(left.unit, right.unit);
  });
}

function copyItemCode(itemCode: string | null | undefined) {
  const value = String(itemCode || "").trim();
  if (!value) return;
  if (typeof navigator === "undefined" || !navigator.clipboard) return;
  void navigator.clipboard.writeText(value);
}

export function PricingLibraryReviewModal({
  open,
  title,
  eyebrow,
  subtitle,
  activeTypeLabel,
  draft,
  stage,
  similarItems,
  loading,
  busy,
  message,
  primaryActionLabel = "Create New Library Item",
  showKeepEstimateOnly = false,
  onClose,
  onDraftChange,
  onCheckSimilar,
  onCreateNew,
  onUseExisting,
  onKeepEstimateOnly,
}: Props) {
  if (!open) return null;

  const sortedSimilarItems = sortSimilarItemsForDisplay(similarItems);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-5">
      <div role="dialog" aria-modal="true" aria-labelledby="pricing-library-review-title" className="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-900 px-6 py-5 text-white sm:px-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-emerald-200">{eyebrow}</p>
              <h2 id="pricing-library-review-title" className="mt-2 text-2xl font-semibold">{title}</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-200">{subtitle}</p>
            </div>
            {activeTypeLabel ? <div className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-100">{activeTypeLabel}</div> : null}
          </div>
        </div>

        <div className="grid max-h-[calc(92vh-96px)] gap-0 overflow-y-auto lg:grid-cols-[1.15fr_0.85fr]">
          <form onSubmit={(event) => { event.preventDefault(); onCheckSimilar(); }} className="space-y-5 p-6 sm:p-7">
            {stage === "duplicates" ? <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Duplicate check</p>
              <p className="mt-1">{similarItems.length > 0 ? "Similar items were found. Use an existing item, keep the estimate only, or create a new library item anyway." : "No matching Pricing Library items found. You can create a new library item or keep this estimate line only."}</p>
            </div> : null}

            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type</span>
                <select value={draft.estimate_type} onChange={(event) => onDraftChange("estimate_type", event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5">
                  {sortedEstimateTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item</span>
                <input value={draft.service} onChange={(event) => onDraftChange("service", event.target.value)} placeholder="Autumn Blaze Maple" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="space-y-1 md:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category / Description</span>
                <input value={draft.description} onChange={(event) => onDraftChange("description", event.target.value)} placeholder="Trees" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Size</span>
                <input value={draft.specification} onChange={(event) => onDraftChange("specification", event.target.value)} placeholder='2"' className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Unit</span>
                <input value={draft.unit} onChange={(event) => onDraftChange("unit", event.target.value)} placeholder="EA" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Material Cost</span>
                <input type="number" min="0" step="0.01" value={draft.material_cost_per_unit} onChange={(event) => onDraftChange("material_cost_per_unit", Number(event.target.value || 0))} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Labor Hours</span>
                <input type="number" min="0" step="0.001" value={draft.labor_hours_per_unit} onChange={(event) => onDraftChange("labor_hours_per_unit", Number(event.target.value || 0))} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Labor Rate</span>
                <input type="number" min="0" step="0.01" value={draft.labor_rate} onChange={(event) => onDraftChange("labor_rate", Number(event.target.value || 0))} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Cost</span>
                <input type="number" min="0" step="0.01" value={draft.equipment_cost_per_unit} onChange={(event) => onDraftChange("equipment_cost_per_unit", Number(event.target.value || 0))} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selling Price</span>
                <input type="number" min="0" step="0.01" value={draft.unit_price} onChange={(event) => onDraftChange("unit_price", Number(event.target.value || 0))} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-right" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Supplier</span>
                <input value={draft.supplier} onChange={(event) => onDraftChange("supplier", event.target.value)} placeholder="" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Manufacturer</span>
                <input value={draft.manufacturer} onChange={(event) => onDraftChange("manufacturer", event.target.value)} placeholder="" className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
              </label>
            </div>

            {message ? <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{message}</div> : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50">Cancel</button>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={onCreateNew} className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60">{busy ? "Saving..." : primaryActionLabel}</button>
                <button type="submit" disabled={busy} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400">Check Similar Items</button>
              </div>
            </div>
          </form>

          <aside className="border-t border-slate-200 bg-slate-50 p-6 sm:p-7 lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Duplicate Check</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">Found Similar Items</h3>
              </div>
              {loading ? <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Searching...</span> : null}
            </div>

            <div className="mt-4 space-y-3">
              {sortedSimilarItems.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">No matching Pricing Library items found.</div> : sortedSimilarItems.map((item) => <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{item.service || "Untitled item"}</p>
                    <p className="mt-1 text-sm text-slate-600">{item.description || "-"}</p>
                    <p className="mt-1 text-xs text-slate-500">Code {item.item_code || "-"}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{item.unit || "-"}</span>
                </div>
                <div className="mt-3 grid gap-2 text-sm text-slate-600">
                  <div className="flex justify-between gap-4"><span>Size</span><span className="font-medium text-slate-900">{item.specification || "-"}</span></div>
                  <div className="flex justify-between gap-4"><span>Material Cost</span><span className="font-medium text-slate-900">${Number(item.material_cost_per_unit || 0).toFixed(2)}</span></div>
                  <div className="flex justify-between gap-4"><span>Labor Hours</span><span className="font-medium text-slate-900">{Number(item.labor_hours_per_unit || 0).toFixed(3)}</span></div>
                  <div className="flex justify-between gap-4"><span>Selling Price</span><span className="font-medium text-slate-900">${Number(item.unit_price || 0).toFixed(2)}</span></div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {item.item_code ? <button type="button" onClick={() => copyItemCode(item.item_code)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50">Copy Item Code</button> : null}
                  <button type="button" onClick={() => onUseExisting(item)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50">Use Existing</button>
                </div>
              </div>)}
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
              <p className="font-semibold text-slate-900">Preview</p>
              <div className="mt-3 space-y-2">
                <div className="flex justify-between gap-4"><span>Direct Cost</span><span className="font-medium text-slate-900">${directCost(draft).toFixed(2)}</span></div>
                <div className="flex justify-between gap-4"><span>Selling Price</span><span className="font-medium text-slate-900">${Number(draft.unit_price || 0).toFixed(2)}</span></div>
                <div className="flex justify-between gap-4"><span>Markup</span><span className="font-medium text-slate-900">{directCost(draft) > 0 ? `${Math.max(0, (((draft.unit_price || 0) - directCost(draft)) / directCost(draft)) * 100).toFixed(1)}%` : "-"}</span></div>
              </div>
            </div>

            {showKeepEstimateOnly ? <div className="mt-5 flex flex-wrap gap-2">
              {onKeepEstimateOnly ? <button type="button" onClick={onKeepEstimateOnly} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100">Keep Estimate Only</button> : null}
              <button type="button" disabled={busy} onClick={onCreateNew} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-400">Create New Library Item</button>
            </div> : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
