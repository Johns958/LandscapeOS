import { useRef } from "react";
import { type ProductionProvenanceLookup } from "@/lib/production-provenance";
import {
  type ProductionAssignmentRow,
  type ProductionCustomProfileRow,
  type ProductionTemplateEquipmentSummaryRow,
  type ProductionTemplateSummaryRow,
} from "@/lib/pricing-library-production-metadata";
import { type PricingItemForProductionDrawer } from "./production-editor-state";
import { useProductionEditor } from "./use-production-editor";

type PricingLibraryProductionDrawerProps = {
  item: PricingItemForProductionDrawer | null;
  onClose: () => void;
  productionTemplates: ProductionTemplateSummaryRow[];
  productionAssignments: Record<string, ProductionAssignmentRow>;
  productionProfiles: Record<string, ProductionCustomProfileRow>;
  productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]>;
  productionProvenanceLookup: ProductionProvenanceLookup;
  refreshProductionMetadata: () => Promise<void>;
};

export function PricingLibraryProductionDrawer({
  item,
  onClose,
  productionTemplates,
  productionAssignments,
  productionProfiles,
  productionTemplateEquipment,
  productionProvenanceLookup,
  refreshProductionMetadata,
}: PricingLibraryProductionDrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const {
    draft,
    setDraft,
    busy,
    message,
    templateSearch,
    setTemplateSearch,
    templateCategoryFilter,
    setTemplateCategoryFilter,
    hasUnsavedChanges,
    currentStatusLabel,
    getTemplateUsageCount,
    getTemplateProvenance,
    getCustomProfileProvenance,
    saveDraft,
  } = useProductionEditor({
    item,
    productionTemplates,
    productionAssignments,
    productionProfiles,
    productionTemplateEquipment,
    productionProvenanceLookup,
    refreshProductionMetadata,
  });

  if (!item || !draft) {
    return null;
  }

  function requestClose() {
    if (hasUnsavedChanges) {
      const confirmed = window.confirm("You have unsaved production changes. Close anyway?");
      if (!confirmed) {
        return;
      }
    }

    onClose();
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-slate-950/45"
        onMouseDown={(event) => {
          event.preventDefault();
          requestClose();
        }}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="production-drawer-title"
        data-testid="production-drawer"
        className="fixed inset-y-0 right-0 z-50 w-full max-w-[42rem] overflow-y-auto border-l border-slate-200 bg-white shadow-2xl outline-none"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            requestClose();
          }
        }}
        tabIndex={-1}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Production Drawer</p>
              <h4 id="production-drawer-title" className="mt-1 text-lg font-semibold text-slate-900">{item.service || "Untitled item"}</h4>
              <p className="mt-1 text-sm text-slate-600">{item.item_code || "No item code"} · {item.description || "No description"}</p>
              <p className="mt-1 text-xs text-slate-500">Assignment mode: {draft.mode === "none" ? "No Production" : draft.mode === "template" ? "Production Template" : "Custom Production Profile"}</p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={requestClose}
              aria-label="Close production drawer"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100"
            >
              X
            </button>
          </div>

          <div className="flex-1 space-y-5 px-5 py-5">
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item Code</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{item.item_code || "-"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Review</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{draft.productionReviewStatus}</p>
              </div>
              <div className="md:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current Assignment</p>
                <p className="mt-1 text-sm text-slate-700">{currentStatusLabel}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" data-testid="production-mode-none" disabled={busy} onClick={() => setDraft((current) => current ? { ...current, mode: "none" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${draft.mode === "none" ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}>No Production</button>
              <button type="button" data-testid="production-mode-template" disabled={busy} onClick={() => setDraft((current) => current ? { ...current, mode: "template" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${draft.mode === "template" ? "bg-blue-700 text-white" : "border border-blue-300 bg-white text-blue-800 hover:bg-blue-50"}`}>Production Template</button>
              <button type="button" data-testid="production-mode-custom" disabled={busy} onClick={() => setDraft((current) => current ? { ...current, mode: "custom" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${draft.mode === "custom" ? "bg-violet-700 text-white" : "border border-violet-300 bg-white text-violet-800 hover:bg-violet-50"}`}>Custom Production Profile</button>
            </div>

            {draft.mode === "none" ? <div data-testid="production-none-message" className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              This item will not use automatic production calculations.
            </div> : null}

            {draft.mode === "template" ? <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 disabled:opacity-70">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search Templates</span>
                  <input
                    type="search"
                    value={templateSearch}
                    onChange={(event) => setTemplateSearch(event.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    placeholder="Search by template name or category"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
                  <select value={templateCategoryFilter} onChange={(event) => setTemplateCategoryFilter(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                    <option value="all">All Categories</option>
                    {Array.from(new Set(productionTemplates.map((template) => template.category))).sort().map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
              </div>

              <label className="space-y-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Template</span>
                <select value={draft.productionTemplateId} onChange={(event) => setDraft((current) => current ? { ...current, productionTemplateId: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">No template</option>
                  {productionTemplates.filter((template) => {
                    const search = templateSearch.trim().toLowerCase();
                    const matchesSearch = !search || template.name.toLowerCase().includes(search) || template.category.toLowerCase().includes(search);
                    const matchesCategory = templateCategoryFilter === "all" || template.category === templateCategoryFilter;
                    return matchesSearch && matchesCategory;
                  }).map((template) => <option key={template.id} value={template.id}>{template.name} · {template.category}</option>)}
                </select>
              </label>

              {draft.productionTemplateId ? (() => {
                const template = productionTemplates.find((entry) => entry.id === draft.productionTemplateId);
                if (!template) return null;
                const provenance = getTemplateProvenance(template.id);
                return <div className="rounded-xl border border-blue-200 bg-white p-4 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">{template.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{template.category} · {template.crew_size} crew · {template.production_quantity} {template.production_unit}</p>
                  <p className="mt-2 text-xs text-slate-600">Setup {template.setup_time_minutes} min · Cleanup {template.cleanup_time_minutes} min · Used by {getTemplateUsageCount(template.id)} items</p>
                  <p className="mt-2 text-xs text-slate-600">Review status: {template.production_review_status}</p>
                  <div className="mt-3 grid gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 md:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</p>
                      <p data-testid="production-source-name" className="mt-1 text-sm font-semibold text-slate-900">{provenance.sourceName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Version</p>
                      <p data-testid="production-source-version" className="mt-1 text-sm font-semibold text-slate-900">{provenance.versionName}</p>
                    </div>
                    {provenance.reference ? <div className="md:col-span-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Reference</p>
                      <p data-testid="production-source-reference" className="mt-1 text-sm text-slate-700">{provenance.reference}</p>
                    </div> : null}
                  </div>
                </div>;
              })() : null}

            </fieldset> : null}

            {draft.mode === "custom" ? <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50 p-4 disabled:opacity-70">
              {(() => {
                const provenance = getCustomProfileProvenance();
                return <div className="grid gap-2 rounded-lg border border-violet-100 bg-white p-3 md:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</p>
                    <p data-testid="production-source-name" className="mt-1 text-sm font-semibold text-slate-900">{provenance.sourceName}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Version</p>
                    <p data-testid="production-source-version" className="mt-1 text-sm font-semibold text-slate-900">{provenance.versionName}</p>
                  </div>
                  {provenance.reference ? <div className="md:col-span-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Reference</p>
                    <p data-testid="production-source-reference" className="mt-1 text-sm text-slate-700">{provenance.reference}</p>
                  </div> : null}
                </div>;
              })()}

              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Profile Name</span><input value={draft.profileName} onChange={(event) => setDraft((current) => current ? { ...current, profileName: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Crew Size</span><input type="number" min="0" step="1" value={draft.crewSize} onChange={(event) => setDraft((current) => current ? { ...current, crewSize: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Quantity</span><input type="number" min="0" step="0.01" value={draft.productionQuantity} onChange={(event) => setDraft((current) => current ? { ...current, productionQuantity: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Unit</span><input value={draft.productionUnit} onChange={(event) => setDraft((current) => current ? { ...current, productionUnit: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimated Labor Hours</span><input type="number" min="0" step="0.01" value={draft.estimatedLaborHours} onChange={(event) => setDraft((current) => current ? { ...current, estimatedLaborHours: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Setup Minutes</span><input type="number" min="0" step="1" value={draft.setupTimeMinutes} onChange={(event) => setDraft((current) => current ? { ...current, setupTimeMinutes: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cleanup Minutes</span><input type="number" min="0" step="1" value={draft.cleanupTimeMinutes} onChange={(event) => setDraft((current) => current ? { ...current, cleanupTimeMinutes: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Difficulty</span><input type="number" min="0" step="0.01" value={draft.difficulty} onChange={(event) => setDraft((current) => current ? { ...current, difficulty: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Waste Factor %</span><input type="number" min="0" step="0.01" value={draft.wasteFactorPercent} onChange={(event) => setDraft((current) => current ? { ...current, wasteFactorPercent: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Material Yield</span><input type="number" min="0" step="0.0001" value={draft.materialYield} onChange={(event) => setDraft((current) => current ? { ...current, materialYield: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Packaging Unit</span><input value={draft.packagingUnit} onChange={(event) => setDraft((current) => current ? { ...current, packagingUnit: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Season</span><input value={draft.season} onChange={(event) => setDraft((current) => current ? { ...current, season: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Work Environment</span><select value={draft.workEnvironment} onChange={(event) => setDraft((current) => current ? { ...current, workEnvironment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="Indoor">Indoor</option><option value="Outdoor">Outdoor</option><option value="Both">Both</option></select></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Primary Equipment</span><input value={draft.primaryEquipment} onChange={(event) => setDraft((current) => current ? { ...current, primaryEquipment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Secondary Equipment</span><input value={draft.secondaryEquipment} onChange={(event) => setDraft((current) => current ? { ...current, secondaryEquipment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Quantity</span><input type="number" min="0" step="1" value={draft.equipmentQuantity} onChange={(event) => setDraft((current) => current ? { ...current, equipmentQuantity: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Hours</span><input type="number" min="0" step="0.01" value={draft.equipmentHours} onChange={(event) => setDraft((current) => current ? { ...current, equipmentHours: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1 md:col-span-3"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</span><textarea value={draft.notes} onChange={(event) => setDraft((current) => current ? { ...current, notes: event.target.value } : current)} rows={4} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Review Status</span><select value={draft.productionReviewStatus} onChange={(event) => setDraft((current) => current ? { ...current, productionReviewStatus: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="needs_review">Needs Review</option><option value="approved">Approved</option><option value="inactive">Inactive</option></select></label>
              </div>

              {message ? <p className="text-sm text-slate-700">{message}</p> : null}

            </fieldset> : null}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
              <button type="button" data-testid="production-save-keep-open" disabled={busy} onClick={() => void saveDraft()} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400">Save &amp; Keep Open</button>
              <button type="button" data-testid="production-save-close" disabled={busy} onClick={() => void saveDraft({ closeAfterSave: true, onClose })} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-500">Save &amp; Close</button>
              <button type="button" disabled={busy} onClick={requestClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
