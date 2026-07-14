"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type CustomerRelation = { company_name: string | null; first_name: string | null; last_name: string | null };
type Estimate = { id: string; estimate_number: string | null; project_name: string; status: string; total_price: number; created_at: string; customers: CustomerRelation | CustomerRelation[] | null };
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const statusStyles: Record<string, string> = { Draft: "bg-slate-100 text-slate-700", Sent: "bg-blue-100 text-blue-700", Approved: "bg-emerald-100 text-emerald-700", Declined: "bg-red-100 text-red-700", Converted: "bg-violet-100 text-violet-700" };

function customerName(relation: Estimate["customers"]) {
  const customer = Array.isArray(relation) ? relation[0] : relation;
  return customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";
}

export default function EstimatesPage() {
  const [rows, setRows] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");

  useEffect(() => {
    let active = true;
    supabase.from("estimates").select("id,estimate_number,project_name,status,total_price,created_at,customers(company_name,first_name,last_name)").order("created_at", { ascending: false }).then(({ data, error: queryError }) => {
      if (!active) return;
      if (queryError) setError(`Could not load estimates. ${queryError.message}`);
      else setRows((data ?? []) as unknown as Estimate[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const filteredRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesText = !query || [row.estimate_number, row.project_name, customerName(row.customers)].some((value) => value?.toLowerCase().includes(query));
    return matchesText && (status === "All" || row.status === status);
  }), [rows, search, status]);

  return <main className="space-y-8 p-5 lg:p-8">
    <PageHeader title="Estimates" description="Create, price, and track landscape proposals." actionHref="/estimates/new" actionLabel="+ New Estimate" />
    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_220px]">
      <label><span className="sr-only">Search estimates</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search estimate, project, or customer" className="w-full rounded-lg border border-slate-300 px-4 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" /></label>
      <label><span className="sr-only">Filter by status</span><select value={status} onChange={(event) => setStatus(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5"><option>All</option><option>Draft</option><option>Sent</option><option>Approved</option><option>Declined</option><option>Converted</option></select></label>
    </section>
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {loading ? <DataState message="Loading estimates..." /> : rows.length === 0 ? <DataState message="No estimates have been added yet." /> : filteredRows.length === 0 ? <DataState message="No estimates match your filters." /> : <div className="overflow-x-auto"><table className="w-full min-w-[820px]"><thead className="bg-slate-100"><tr><th className="px-5 py-4 text-left text-sm font-semibold">Estimate</th><th className="px-5 py-4 text-left text-sm font-semibold">Customer</th><th className="px-5 py-4 text-left text-sm font-semibold">Project</th><th className="px-5 py-4 text-left text-sm font-semibold">Status</th><th className="px-5 py-4 text-left text-sm font-semibold">Created</th><th className="px-5 py-4 text-right text-sm font-semibold">Total</th></tr></thead><tbody>{filteredRows.map((row) => <tr key={row.id} className="border-t border-slate-200 hover:bg-slate-50"><td className="px-5 py-4"><Link href={`/estimates/${row.id}`} className="font-semibold text-emerald-700 hover:underline">{row.estimate_number || "Draft estimate"}</Link></td><td className="px-5 py-4 text-slate-700">{customerName(row.customers)}</td><td className="px-5 py-4 text-slate-700">{row.project_name}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[row.status] ?? statusStyles.Draft}`}>{row.status}</span></td><td className="px-5 py-4 text-slate-600">{new Date(row.created_at).toLocaleDateString()}</td><td className="px-5 py-4 text-right font-semibold">{money.format(Number(row.total_price || 0))}</td></tr>)}</tbody></table></div>}
    </div>
  </main>;
}
