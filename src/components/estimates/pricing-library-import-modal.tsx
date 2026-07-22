"use client";

import { useMemo, useState } from "react";
import {
  pricingImportAcceptedExtensions,
  pricingImportFieldLabels,
  type PricingImportColumnMapping,
  type PricingImportField,
} from "@/lib/pricing-import-types";

type DryRunResponse = {
  importId: string;
  dryRun: true;
  detectedColumns: string[];
  sampleRows: Record<string, string>[];
  mapping: PricingImportColumnMapping;
  rowOutcomes: Array<{
    rowNumber: number;
    action: "insert" | "update" | "skip";
    itemCode: string;
    issues: Array<{ level: "error" | "warning"; code: string; message: string }>;
  }>;
  summary: {
    rowsProcessed: number;
    rowsValidated: number;
    rowsImported: number;
    rowsUpdated: number;
    duplicatesSkipped: number;
    rowsRejected: number;
  };
  errorReportCsv: string;
};

type ConfirmResponse = {
  importId: string;
  dryRun: false;
  summary: {
    rowsProcessed: number;
    rowsValidated: number;
    rowsImported: number;
    rowsUpdated: number;
    duplicatesSkipped: number;
    rowsRejected: number;
  };
  rowOutcomes: Array<{
    rowNumber: number;
    action: "insert" | "update" | "skip";
    itemCode: string;
    issues: Array<{ level: "error" | "warning"; code: string; message: string }>;
  }>;
  errorReportCsv: string;
};

const requiredFields: PricingImportField[] = ["estimate_type", "service", "unit"];
const orderedFields = Object.keys(pricingImportFieldLabels) as PricingImportField[];

function fileLooksSupported(file: File): boolean {
  const lower = file.name.toLowerCase();
  return pricingImportAcceptedExtensions.some((extension) => lower.endsWith(extension));
}

function downloadCsv(name: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PricingLibraryImportModal(props: {
  open: boolean;
  onClose: () => void;
  onImportComplete?: () => void;
}) {
  const { open, onClose, onImportComplete } = props;

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<PricingImportColumnMapping>({});
  const [duplicateStrategy, setDuplicateStrategy] = useState<"skip" | "update">("skip");
  const [exactMatchStrategy, setExactMatchStrategy] = useState<"skip" | "update">("update");
  const [dryRunResult, setDryRunResult] = useState<DryRunResponse | null>(null);
  const [confirmResult, setConfirmResult] = useState<ConfirmResponse | null>(null);
  const [detectedColumns, setDetectedColumns] = useState<string[]>([]);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const hasMappedRequiredColumns = useMemo(() => {
    return requiredFields.every((field) => Boolean(mapping[field]));
  }, [mapping]);

  if (!open) return null;

  const resetState = () => {
    setSelectedFile(null);
    setMapping({});
    setDuplicateStrategy("skip");
    setExactMatchStrategy("update");
    setDryRunResult(null);
    setConfirmResult(null);
    setDetectedColumns([]);
    setError("");
    setBusy(false);
  };

  const close = () => {
    resetState();
    onClose();
  };

  const submitDryRun = async () => {
    if (!selectedFile) {
      setError("Please choose a file first.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const formData = new FormData();
      formData.set("file", selectedFile);
      formData.set("mapping", JSON.stringify(mapping));
      formData.set(
        "options",
        JSON.stringify({
          duplicateStrategy,
          exactMatchStrategy,
        }),
      );

      const response = await fetch("/api/pricing-library/import/dry-run", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as DryRunResponse | { error?: string };
      const isDryRunPayload = (value: unknown): value is DryRunResponse =>
        Boolean(value) && typeof value === "object" && (value as { dryRun?: unknown }).dryRun === true;

      if (!response.ok || !isDryRunPayload(payload)) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload
            ? (payload as { error?: string }).error || "Dry run failed."
            : "Dry run failed.";
        throw new Error(message);
      }

      setDryRunResult(payload);
      setDetectedColumns(payload.detectedColumns);
      setMapping((current) => ({ ...payload.mapping, ...current }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dry run failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitConfirm = async () => {
    if (!selectedFile) {
      setError("Please choose a file first.");
      return;
    }

    if (!dryRunResult) {
      setError("Run a dry run first.");
      return;
    }

    setBusy(true);
    setError("");

    try {
      const formData = new FormData();
      formData.set("file", selectedFile);
      formData.set("mapping", JSON.stringify(mapping));
      formData.set(
        "options",
        JSON.stringify({
          duplicateStrategy,
          exactMatchStrategy,
        }),
      );

      const response = await fetch("/api/pricing-library/import/confirm", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as ConfirmResponse | { error?: string };
      const isConfirmPayload = (value: unknown): value is ConfirmResponse =>
        Boolean(value) && typeof value === "object" && (value as { dryRun?: unknown }).dryRun === false;

      if (!response.ok || !isConfirmPayload(payload)) {
        const message =
          typeof payload === "object" && payload !== null && "error" in payload
            ? (payload as { error?: string }).error || "Import failed."
            : "Import failed.";
        throw new Error(message);
      }

      setConfirmResult(payload);
      onImportComplete?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center bg-slate-900/55 p-4 lg:p-8">
      <div className="w-full max-w-6xl rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Import Excel</h2>
            <p className="text-xs text-slate-600">Dry run first, then confirm import. Supported: .xlsx, .xls, .csv.</p>
          </div>
          <button
            type="button"
            onClick={close}
            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="grid gap-4 p-5 lg:grid-cols-[1.2fr_2fr]">
          <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">Spreadsheet File</label>
              <input
                data-testid="pricing-library-import-file-input"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setDryRunResult(null);
                  setConfirmResult(null);
                  setDetectedColumns([]);
                  setError("");
                  if (!file) {
                    setSelectedFile(null);
                    return;
                  }
                  if (!fileLooksSupported(file)) {
                    setSelectedFile(null);
                    setError("Only .xlsx, .xls, and .csv files are accepted.");
                    return;
                  }
                  setSelectedFile(file);
                }}
                className="w-full rounded border border-slate-300 bg-white px-2 py-2 text-xs"
              />
              {selectedFile ? (
                <p className="text-xs text-slate-600">
                  Selected: <span className="font-semibold text-slate-800">{selectedFile.name}</span> ({Math.ceil(selectedFile.size / 1024)} KB)
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">Duplicate Handling</label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="radio"
                  name="duplicateStrategy"
                  checked={duplicateStrategy === "skip"}
                  onChange={() => setDuplicateStrategy("skip")}
                />
                Skip rows when normalized duplicates exist
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="radio"
                  name="duplicateStrategy"
                  checked={duplicateStrategy === "update"}
                  onChange={() => setDuplicateStrategy("update")}
                />
                Update existing rows when normalized duplicates exist
              </label>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">Exact Item Code Match</label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="radio"
                  name="exactMatchStrategy"
                  checked={exactMatchStrategy === "skip"}
                  onChange={() => setExactMatchStrategy("skip")}
                />
                Skip exact item code matches
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="radio"
                  name="exactMatchStrategy"
                  checked={exactMatchStrategy === "update"}
                  onChange={() => setExactMatchStrategy("update")}
                />
                Update exact item code matches
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                data-testid="pricing-library-dry-run-button"
                type="button"
                disabled={busy || !selectedFile}
                onClick={() => void submitDryRun()}
                className="rounded-md border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Running..." : "Dry Run / Review"}
              </button>
              <button
                data-testid="pricing-library-confirm-import-button"
                type="button"
                disabled={busy || !selectedFile || !dryRunResult || !hasMappedRequiredColumns}
                onClick={() => void submitConfirm()}
                className="rounded-md border border-blue-700 bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Importing..." : "Confirm Import"}
              </button>
            </div>

            {error ? <p data-testid="pricing-library-import-error" className="rounded bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">{error}</p> : null}
          </section>

          <section className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Column Mapping</h3>
              <div className="grid gap-2 md:grid-cols-2">
                {orderedFields.map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-xs">
                    <span className="font-semibold text-slate-700">
                      {pricingImportFieldLabels[field]}
                      {requiredFields.includes(field) ? <span className="text-rose-600"> *</span> : null}
                    </span>
                    <select
                      value={mapping[field] || ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        setMapping((current) => ({
                          ...current,
                          [field]: value || undefined,
                        }));
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                    >
                      <option value="">Not Mapped</option>
                      {detectedColumns.map((column) => (
                        <option key={`${field}-${column}`} value={column}>
                          {column}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">Map required fields before confirming import.</p>
            </div>

            {dryRunResult ? (
              <div data-testid="pricing-library-import-summary" className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-semibold text-slate-800">Dry Run Summary</h3>
                <div className="mt-2 grid gap-2 text-xs md:grid-cols-3">
                  <p>Rows processed: <strong>{dryRunResult.summary.rowsProcessed}</strong></p>
                  <p>Rows validated: <strong>{dryRunResult.summary.rowsValidated}</strong></p>
                  <p>Rows rejected: <strong>{dryRunResult.summary.rowsRejected}</strong></p>
                  <p>Would import: <strong>{dryRunResult.summary.rowsImported}</strong></p>
                  <p>Would update: <strong>{dryRunResult.summary.rowsUpdated}</strong></p>
                  <p>Duplicates skipped: <strong>{dryRunResult.summary.duplicatesSkipped}</strong></p>
                </div>

                <div className="mt-3 max-h-44 overflow-auto rounded border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-2 py-1 text-left font-semibold text-slate-700">Row</th>
                        <th className="px-2 py-1 text-left font-semibold text-slate-700">Item</th>
                        <th className="px-2 py-1 text-left font-semibold text-slate-700">Action</th>
                        <th className="px-2 py-1 text-left font-semibold text-slate-700">Issues</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {dryRunResult.rowOutcomes.slice(0, 40).map((row) => (
                        <tr key={`dry-row-${row.rowNumber}`}>
                          <td className="px-2 py-1 text-slate-700">{row.rowNumber}</td>
                          <td className="px-2 py-1 text-slate-700">{row.itemCode}</td>
                          <td className="px-2 py-1 text-slate-700">{row.action}</td>
                          <td className="px-2 py-1 text-slate-700">
                            {row.issues.length
                              ? row.issues.map((issue) => `${issue.level.toUpperCase()}: ${issue.message}`).join(" | ")
                              : "None"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {dryRunResult.errorReportCsv ? (
                  <button
                    type="button"
                    onClick={() => downloadCsv("pricing-import-dry-run-errors.csv", dryRunResult.errorReportCsv)}
                    className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Download Dry Run Error Report
                  </button>
                ) : null}
              </div>
            ) : null}

            {confirmResult ? (
              <div data-testid="pricing-library-import-complete" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <h3 className="text-sm font-semibold text-emerald-900">Import Completed</h3>
                <div className="mt-2 grid gap-2 text-xs text-emerald-900 md:grid-cols-3">
                  <p>Rows processed: <strong>{confirmResult.summary.rowsProcessed}</strong></p>
                  <p>Rows imported: <strong>{confirmResult.summary.rowsImported}</strong></p>
                  <p>Rows updated: <strong>{confirmResult.summary.rowsUpdated}</strong></p>
                  <p>Duplicates skipped: <strong>{confirmResult.summary.duplicatesSkipped}</strong></p>
                  <p>Rows rejected: <strong>{confirmResult.summary.rowsRejected}</strong></p>
                  <p>Rows validated: <strong>{confirmResult.summary.rowsValidated}</strong></p>
                </div>

                {confirmResult.errorReportCsv ? (
                  <button
                    type="button"
                    onClick={() => downloadCsv("pricing-import-result-errors.csv", confirmResult.errorReportCsv)}
                    className="mt-3 rounded border border-emerald-300 bg-white px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    Download Import Error Report
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="ml-2 mt-3 rounded border border-emerald-700 bg-emerald-700 px-2 py-1 text-xs font-semibold text-white"
                >
                  Refresh Pricing Library
                </button>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
