"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Row = Record<string, unknown> & { id: string };

const columns = [{"key": "product_name", "label": "Product"}, {"key": "manufacturer", "label": "Manufacturer"}, {"key": "category", "label": "Category"}, {"key": "sell_price", "label": "Sell price"}];

export default function ModulePage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.from("products").select("*").order("created_at", { ascending: false }).then(({ data, error }) => {
      if (error) setError(error.message);
      setRows((data ?? []) as Row[]);
      setLoading(false);
    });
  }, []);

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Products" description="Manage hardscape, irrigation, lighting and landscape materials." actionHref="/products/new" actionLabel="+ Add Product" />
      {error ? <div className="rounded-lg bg-red-50 p-4 text-red-700">{error}</div> : null}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <DataState message="Loading products..." /> : rows.length === 0 ? <DataState message="No products have been added yet." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead className="bg-slate-100"><tr>{columns.map((column) => <th key={column.key} className="px-5 py-4 text-left text-sm font-semibold">{column.label}</th>)}</tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-200">{columns.map((column) => <td key={column.key} className="px-5 py-4 text-slate-700">{String(row[column.key] ?? "—")}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
