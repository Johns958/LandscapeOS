"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { estimateTypes, type EstimateType } from "@/lib/estimate-types";
import { buildSortedUniquePricingItemOptions, compareAlphabeticalDisplayValues, compareNaturalDisplayValues, normalizePricingLibrarySize, searchPricingLibraryItems, type PricingLibrarySearchRow } from "@/lib/pricing-library";
import { supabase } from "@/lib/supabase";

type LaborHoursDivisionFilter = "Master" | "Landscape" | "Snow Removal" | "Mowing" | "Irrigation";

const laborHoursDivisionOptions: LaborHoursDivisionFilter[] = ["Master", "Landscape", "Snow Removal", "Mowing", "Irrigation"];

const laborHoursDivisionMap: Record<LaborHoursDivisionFilter, EstimateType[]> = {
  Master: ["Residential Landscape", "Commercial Landscape", "Snow Removal", "Mowing", "Irrigation"],
  Landscape: ["Residential Landscape", "Commercial Landscape"],
  "Snow Removal": ["Snow Removal"],
  Mowing: ["Mowing"],
  Irrigation: ["Irrigation"],
};

type PricingRecordRow = {
  id: string;
  estimate_type: EstimateType;
  item: string;
  description: string;
  size: string;
  unit: string;
  labor_hours_per_unit: number;
  last_updated: string | null;
  active: boolean;
};

type PreviewPayload = {
  division: LaborHoursDivisionFilter;
  item: string;
  size: string;
  recordIds: string[];
  rows: PricingRecordRow[];
  newLaborHours: number;
};

function normalizeText(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export default function LaborHoursPage() {
  const [accessRestricted, setAccessRestricted] = useState(false);
  const [records, setRecords] = useState<PricingRecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [divisionFilter, setDivisionFilter] = useState<LaborHoursDivisionFilter>("Master");
  const [itemFilter, setItemFilter] = useState("");
  const [sizeFilter, setSizeFilter] = useState("");
  const [newLaborHours, setNewLaborHours] = useState("0");
  const [busy, setBusy] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const itemFilterRef = useRef(itemFilter);
  const sizeFilterRef = useRef(sizeFilter);

  useEffect(() => {
    itemFilterRef.current = itemFilter;
  }, [itemFilter]);

  useEffect(() => {
    sizeFilterRef.current = sizeFilter;
  }, [sizeFilter]);

  function isPermissionDenied(message: string, code?: string) {
    const normalized = normalizeText(message || "");
    return code === "42501"
      || normalized.includes("restricted")
      || normalized.includes("permission denied");
  }

  function refreshGroups() {
    setLoading(true);
    setRefreshTick((current) => current + 1);
  }

  useEffect(() => {
    let active = true;
    const mappedDivisions = laborHoursDivisionMap[divisionFilter];
    Promise.all(mappedDivisions.map((estimateType) => searchPricingLibraryItems({
      estimateType,
      query: "",
      serviceFilter: null,
      activeFilter: "active",
      quickFilter: "all",
      limit: 5000,
    }))).then((results) => {
      if (!active) return;
      const queryError = results.find((result) => result.error)?.error;
      if (queryError) {
        if (isPermissionDenied(queryError.message, queryError.code)) {
          setAccessRestricted(true);
        }
        setRecords([]);
        setLoading(false);
        setError(`Could not load pricing library records. ${queryError.message}`);
        return;
      }

      setAccessRestricted(false);
      const byId = new Map<string, PricingRecordRow>();
      results.forEach((result, index) => {
        const estimateType = mappedDivisions[index];
        ((result.data ?? []) as PricingLibrarySearchRow[]).forEach((row) => {
          const id = String(row.id || "");
          if (!id || byId.has(id)) return;
          const rowEstimateType = String((row as { estimate_type?: string | null }).estimate_type || "");
          const resolvedEstimateType = estimateTypes.includes(rowEstimateType as EstimateType)
            ? (rowEstimateType as EstimateType)
            : estimateType;
          byId.set(id, {
            id,
            estimate_type: resolvedEstimateType,
            item: String(row.service || ""),
            description: String(row.description || ""),
            size: String(row.specification || ""),
            unit: String(row.unit || ""),
            labor_hours_per_unit: Number(row.labor_hours_per_unit || 0),
            last_updated: row.updated_at ? String(row.updated_at) : null,
            active: Boolean(row.active),
          });
        });
      });

      const mapped = Array.from(byId.values());

      const nextNormalizedItem = normalizeText(itemFilterRef.current);
      const nextItemStillValid = !nextNormalizedItem || mapped.some((row) => normalizeText(row.item) === nextNormalizedItem);
      const nextNormalizedSize = normalizePricingLibrarySize(sizeFilterRef.current);
      const nextSizeStillValid = nextItemStillValid
        && !!nextNormalizedItem
        && !!nextNormalizedSize
        && mapped.some((row) => normalizeText(row.item) === nextNormalizedItem && normalizePricingLibrarySize(row.size) === nextNormalizedSize);

      if (!nextItemStillValid) {
        setItemFilter("");
        setSizeFilter("");
        setPreview(null);
      } else if (sizeFilterRef.current.trim() && !nextSizeStillValid) {
        setSizeFilter("");
        setPreview(null);
      }

      setRecords(mapped);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [divisionFilter, refreshTick]);

  const itemOptions = useMemo(
    () => buildSortedUniquePricingItemOptions(records.map((row) => row.item), { selectedValue: itemFilter }),
    [records, itemFilter],
  );
  const sizeOptions = useMemo(() => {
    const normalizedItem = normalizeText(itemFilter);
    const grouped = new Map<string, string>();
    records
      .filter((row) => !normalizedItem || normalizeText(row.item) === normalizedItem)
      .forEach((row) => {
        const normalizedSize = normalizePricingLibrarySize(row.size);
        if (!normalizedSize) return;
        if (!grouped.has(normalizedSize)) grouped.set(normalizedSize, row.size || normalizedSize);
      });
    return Array.from(grouped.values()).sort((a, b) => compareNaturalDisplayValues(normalizePricingLibrarySize(a), normalizePricingLibrarySize(b)));
  }, [records, itemFilter]);

  const matchingRecords = useMemo(() => {
    if (!itemFilter.trim() || !sizeFilter.trim()) return [];
    const normalizedItem = normalizeText(itemFilter);
    const normalizedSize = normalizePricingLibrarySize(sizeFilter);
    return records.filter((row) => normalizeText(row.item) === normalizedItem && normalizePricingLibrarySize(row.size) === normalizedSize);
  }, [records, itemFilter, sizeFilter]);

  const previewRows = useMemo(() => {
    return matchingRecords
      .map((row) => ({ row, normalizedSize: normalizePricingLibrarySize(row.size) }))
      .sort((left, right) => {
        const descriptionCompare = compareAlphabeticalDisplayValues(left.row.description, right.row.description);
        if (descriptionCompare !== 0) return descriptionCompare;
        const sizeCompare = compareNaturalDisplayValues(left.normalizedSize, right.normalizedSize);
        if (sizeCompare !== 0) return sizeCompare;
        return compareAlphabeticalDisplayValues(left.row.unit, right.row.unit);
      })
      .map((entry) => entry.row);
  }, [matchingRecords]);

  async function executeBulkUpdate(payload: PreviewPayload) {
    setBusy(true);
    setError("");
    setSuccess("");

    const { error: updateError } = await supabase
      .from("estimate_labor_unit_defaults")
      .update({
        labor_hours_per_unit: payload.newLaborHours,
        updated_at: new Date().toISOString(),
      })
      .in("id", payload.recordIds);

    setBusy(false);

    if (updateError) {
      if (isPermissionDenied(updateError.message, updateError.code)) {
        setAccessRestricted(true);
      }
      setError(`Bulk update failed. ${updateError.message}`);
      return;
    }

    setSuccess(`Updated Labor Hours per Unit for ${payload.recordIds.length} pricing items.`);
    setConfirmOpen(false);
    setPreview(null);
    refreshGroups();
  }

  function handlePreview() {
    setError("");
    setSuccess("");

    if (!itemFilter.trim()) {
      setPreview(null);
      setError("Select an item.");
      return;
    }

    if (!sizeFilter.trim()) {
      setPreview(null);
      setError("Select a size.");
      return;
    }

    const parsedNewValue = Number(newLaborHours);
    if (!Number.isFinite(parsedNewValue)) {
      setPreview(null);
      setError("Enter a valid Labor Hrs/Unit value.");
      return;
    }

    if (parsedNewValue < 0) {
      setPreview(null);
      setError("New Labor Hrs/Unit cannot be negative.");
      return;
    }

    if (!matchingRecords.length) {
      setPreview(null);
      setError("No Pricing Library records match this Item and Size.");
      return;
    }

    setPreview({
      division: divisionFilter,
      item: itemFilter.trim(),
      size: normalizePricingLibrarySize(sizeFilter),
      recordIds: matchingRecords.map((row) => row.id),
      rows: previewRows,
      newLaborHours: parsedNewValue,
    });
  }

  function handleApply() {
    if (!preview) {
      handlePreview();
      return;
    }

    setConfirmOpen(true);
  }

  const noDataMessage = useMemo(() => {
    if (loading) return "Loading pricing library records...";
    if (records.length === 0) return "No Pricing Library items found for this division.";
    if (!itemFilter.trim()) return "Select an item.";
    if (!sizeFilter.trim()) return sizeOptions.length === 0 ? "No sizes found for this item." : "Select a size.";
    if (matchingRecords.length === 0) return "No Pricing Library records match this Item and Size.";
    return "";
  }, [loading, records.length, itemFilter, sizeFilter, sizeOptions.length, matchingRecords.length]);

  if (accessRestricted) {
    return <main className="space-y-6 p-5 lg:p-8">
      <PageHeader title="Labor Hours" description="Manage labor-hour standards by Business Division, Item, and Size. Changes apply to future estimates only." actionHref="/estimates" actionLabel="Back to Estimates" />
      <EstimatesModuleNav />
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">Access restricted. Only authorized office and estimator roles can manage labor-hour standards.</div>
    </main>;
  }

  return <main className="space-y-6 p-5 lg:p-8">
    <PageHeader title="Labor Hours" description="Manage labor-hour standards by Business Division, Item, and Size. Changes apply to future estimates only." actionHref="/estimates" actionLabel="Back to Estimates" />
    <EstimatesModuleNav />

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Division</span>
          <select value={divisionFilter} onChange={(event) => { setDivisionFilter(event.target.value as LaborHoursDivisionFilter); setItemFilter(""); setSizeFilter(""); setPreview(null); setError(""); setSuccess(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5">
            {laborHoursDivisionOptions.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item</span>
          <select value={itemFilter} onChange={(event) => { setItemFilter(event.target.value); setSizeFilter(""); setPreview(null); setError(""); setSuccess(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5">
            <option value="">Select an item</option>
            {itemOptions.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Size</span>
          <select value={sizeFilter} onChange={(event) => { setSizeFilter(event.target.value); setPreview(null); setError(""); setSuccess(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" disabled={!itemFilter.trim()}>
            <option value="">Select a size</option>
            {sizeOptions.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">New Labor Hrs/Unit</span>
          <input type="number" min="0" step="0.001" value={newLaborHours} onChange={(event) => { setNewLaborHours(event.target.value); setPreview(null); setError(""); setSuccess(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-right" />
        </label>
        <div className="flex items-end">
          <button type="button" onClick={handlePreview} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold hover:bg-slate-50">Preview Changes</button>
        </div>
        <div className="flex items-end">
          <button type="button" disabled={busy} onClick={handleApply} className="w-full rounded-lg bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400">{busy ? "Applying..." : "Apply Update"}</button>
        </div>
      </div>
    </section>

    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}
    {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{success}</div> : null}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px]">
          <thead className="bg-slate-100">
            <tr>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Business Division</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Item</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Description</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Size</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Unit</th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Matching Pricing Records</th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Current Labor Hrs/Unit</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Last Updated</th>
            </tr>
          </thead>
          <tbody>
            {noDataMessage ? <tr><td colSpan={8}><div className="p-8 text-center text-slate-500">{noDataMessage}</div></td></tr> : null}
            {!noDataMessage ? previewRows.map((row) => <tr key={row.id} className="border-t border-slate-200 align-top">
              <td className="px-3 py-3 text-sm text-slate-700">{row.estimate_type}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.item}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.description || "-"}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{normalizePricingLibrarySize(row.size) || row.size || "(Blank)"}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.unit || "-"}</td>
              <td className="px-3 py-3 text-right text-sm text-slate-700">1</td>
              <td className="px-3 py-3 text-right text-sm font-semibold text-slate-800">{row.labor_hours_per_unit.toFixed(3)}</td>
              <td className="px-3 py-3 text-sm text-slate-600">{row.last_updated ? new Date(row.last_updated).toLocaleString() : "-"}</td>
            </tr>) : null}
          </tbody>
        </table>
      </div>
    </section>

    {preview ? <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <h2 className="text-lg font-semibold text-slate-900">Preview Changes</h2>
      <dl className="mt-4 space-y-2 text-sm text-slate-700">
        <div className="flex justify-between"><dt>Division</dt><dd className="font-semibold">{preview.division}</dd></div>
        <div className="flex justify-between"><dt>Item</dt><dd className="font-semibold">{preview.item}</dd></div>
        <div className="flex justify-between"><dt>Size</dt><dd className="font-semibold">{preview.size}</dd></div>
        <div className="flex justify-between"><dt>New Labor Hrs/Unit</dt><dd className="font-semibold">{preview.newLaborHours.toFixed(3)}</dd></div>
        <div className="flex justify-between"><dt>Total records to change</dt><dd className="font-semibold">{preview.recordIds.length}</dd></div>
      </dl>
      <div className="mt-4">
        <p className="text-sm font-semibold text-slate-800">Matched Pricing Library record IDs</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
          {preview.recordIds.map((value) => <li key={value}>{value}</li>)}
        </ul>
      </div>
    </section> : null}

    {confirmOpen && preview ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <h3 className="text-lg font-semibold text-slate-900">Confirm Labor Hours Update</h3>
        <p className="mt-1 text-sm text-slate-600">This updates active Pricing Library records matching the selected Division, Item, and normalized Size.</p>

        <dl className="mt-4 space-y-2 text-sm text-slate-700">
          <div className="flex justify-between"><dt>Division</dt><dd className="font-semibold">{preview.division}</dd></div>
          <div className="flex justify-between"><dt>Item</dt><dd className="font-semibold">{preview.item}</dd></div>
          <div className="flex justify-between"><dt>Size</dt><dd className="font-semibold">{preview.size}</dd></div>
          <div className="flex justify-between"><dt>Total matching Pricing Library records</dt><dd className="font-semibold">{preview.recordIds.length}</dd></div>
          <div className="flex justify-between"><dt>New Labor Hrs/Unit</dt><dd className="font-semibold">{preview.newLaborHours.toFixed(3)}</dd></div>
        </dl>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirmOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
          <button type="button" disabled={busy} onClick={() => void executeBulkUpdate(preview)} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400">{busy ? "Applying..." : "Confirm Apply"}</button>
        </div>
      </div>
    </div> : null}
  </main>;
}
