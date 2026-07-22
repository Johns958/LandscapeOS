"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Row = Record<string, unknown> & { id: string };

const columns = [{"key": "common_name", "label": "Common name"}, {"key": "botanical_name", "label": "Botanical name"}, {"key": "category", "label": "Category"}, {"key": "sell_price", "label": "Sell price"}];

export default function ModulePage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [repairing, setRepairing] = useState(false);
  const [repairReport, setRepairReport] = useState<Record<string, unknown> | null>(null);
  const [repairError, setRepairError] = useState("");

  useEffect(() => {
    supabase.from("plants").select("*").order("created_at", { ascending: false }).then(({ data, error }) => {
      if (error) setError(error.message);
      setRows((data ?? []) as Row[]);
      setLoading(false);
    });
  }, []);

  async function repairLinks() {
    setRepairing(true);
    setRepairError("");
    setRepairReport(null);

    try {
      const response = await fetch("/api/admin/repair-plant-pricing", { method: "POST" });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Repair failed.");
      }

      setRepairReport(payload.report as Record<string, unknown>);
      const { data } = await supabase.from("plants").select("*").order("created_at", { ascending: false });
      setRows((data ?? []) as Row[]);
    } catch (fetchError) {
      setRepairError(fetchError instanceof Error ? fetchError.message : "Repair failed.");
    } finally {
      setRepairing(false);
    }
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader
        title="Plants"
        description="Build a searchable plant library for estimating and design."
        actionHref="/plants/new"
        actionLabel="+ Add Plant"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={repairLinks}
          disabled={repairing}
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
        >
          {repairing ? "Repairing..." : "Repair Plant ↔ Pricing Library Links"}
        </button>
        {repairError ? <p className="text-sm text-red-700">{repairError}</p> : null}
      </div>
      {repairReport ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-semibold">Repair report</p>
          <p>Total plants processed: {String(repairReport.total_plants ?? "—")}</p>
          <p>Linked plants: {String(repairReport.linked_plants ?? "—")}</p>
          <p>Created records: {String(repairReport.created_records ?? "—")}</p>
          <p>Reused records: {String(repairReport.reused_records ?? "—")}</p>
          <p>Skipped duplicates: {String(repairReport.skipped_duplicates ?? "—")}</p>
          <p>Plants without links: {String(repairReport.plants_without_links ?? "—")}</p>
          <p>Orphan pricing items: {String(repairReport.orphan_pricing_items ?? "—")}</p>
          <p>Deactivated pricing items: {String(repairReport.deactivated_pricing_items ?? "—")}</p>
        </div>
      ) : null}
      {error ? <div className="rounded-lg bg-red-50 p-4 text-red-700">{error}</div> : null}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <DataState message="Loading plants..." /> : rows.length === 0 ? <DataState message="No plants have been added yet." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="bg-slate-100"><tr>{columns.map((column) => <th key={column.key} className="px-5 py-4 text-left text-sm font-semibold">{column.label}</th>)}<th className="px-5 py-4 text-right text-sm font-semibold">Actions</th></tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-200">{columns.map((column) => <td key={column.key} className="px-5 py-4 text-slate-700">{String(row[column.key] ?? "—")}</td>)}<td className="px-5 py-4 text-right"><Link href={`/plants/${row.id}/edit`} className="font-semibold text-emerald-700 hover:underline">Edit</Link></td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
