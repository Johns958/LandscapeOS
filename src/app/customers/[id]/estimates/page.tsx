"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CustomerTabs } from "@/components/customer-tabs";
import { supabase } from "@/lib/supabase";

type Estimate = {
  id: string;
  estimate_number: string | null;
  project_name: string | null;
  project_type: string | null;
  status: string | null;
  total_price: number | null;
};

export default function CustomerEstimatesPage() {
  const { id: customerId } = useParams<{ id: string }>();
  const [rows, setRows] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!customerId) return;
    supabase
      .from("estimates")
      .select("id,estimate_number,project_name,project_type,status,total_price")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(error.message);
        setRows(data ?? []);
        setLoading(false);
      });
  }, [customerId]);

  return (
    <main className="space-y-7 p-5 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href={`/customers/${customerId}`} className="text-sm font-semibold text-emerald-700 hover:underline">← Back to Customer</Link>
          <h1 className="mt-3 text-4xl font-bold">Estimates</h1>
          <p className="mt-2 text-slate-600">Estimates for this customer.</p>
        </div>
        <Link href={`/customers/${customerId}/estimates/new`} className="rounded-lg bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700">+ New Estimate</Link>
      </div>

      <CustomerTabs customerId={customerId} />
      {error ? <p className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p> : null}

      <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
        {loading ? <p className="p-6">Loading estimates...</p> : rows.length === 0 ? <p className="p-6 text-slate-500">No estimates have been added.</p> : (
          <table className="w-full">
            <thead className="bg-slate-100"><tr><th className="p-4 text-left">Estimate</th><th className="p-4 text-left">Project</th><th className="p-4 text-left">Status</th><th className="p-4 text-right">Total</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-200"><td className="p-4 font-medium"><Link href={`/estimates/${row.id}`} className="text-emerald-700 hover:underline">{row.estimate_number || "Draft"}</Link></td><td className="p-4">{row.project_name || row.project_type || "—"}</td><td className="p-4">{row.status || "Draft"}</td><td className="p-4 text-right">${Number(row.total_price || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </main>
  );
}
