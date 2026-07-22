"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { displayEstimateType, estimateTypes } from "@/lib/estimate-types";
import { supabase } from "@/lib/supabase";

type CustomerRelation = { company_name: string | null; first_name: string | null; last_name: string | null };
type PropertyRelation = { property_name: string | null };
type Estimate = {
  id: string;
  estimate_number: string | null;
  estimate_name: string | null;
  project_name: string | null;
  estimate_type: string | null;
  status: string;
  total_price: number;
  is_archived: boolean | null;
  updated_at: string | null;
  created_at: string;
  customers: CustomerRelation | CustomerRelation[] | null;
  properties: PropertyRelation | PropertyRelation[] | null;
};
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const statusStyles: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-700",
  "Ready for Review": "bg-amber-100 text-amber-700",
  Sent: "bg-blue-100 text-blue-700",
  Viewed: "bg-cyan-100 text-cyan-700",
  Approved: "bg-emerald-100 text-emerald-700",
  Declined: "bg-red-100 text-red-700",
  Expired: "bg-stone-100 text-stone-700",
  Converted: "bg-violet-100 text-violet-700",
  "Converted to Job": "bg-violet-100 text-violet-700",
};
const estimateTypeFilters = ["All", ...estimateTypes];
const statusOptions = ["All", "Draft", "Ready for Review", "Sent", "Viewed", "Approved", "Declined", "Expired", "Converted", "Converted to Job"];

function customerName(relation: Estimate["customers"]) {
  const customer = Array.isArray(relation) ? relation[0] : relation;
  return customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";
}

function propertyName(relation: Estimate["properties"]) {
  const property = Array.isArray(relation) ? relation[0] : relation;
  return property?.property_name || "No property";
}

export default function EstimatesPage() {
  const [rows, setRows] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info] = useState(() => {
    if (typeof window === "undefined") return "";
    const message = sessionStorage.getItem("estimates-list-message") || "";
    if (message) sessionStorage.removeItem("estimates-list-message");
    return message;
  });
  const [search, setSearch] = useState("");
  const [estimateType, setEstimateType] = useState("All");
  const [status, setStatus] = useState("All");
  const [archiveFilter, setArchiveFilter] = useState<"active" | "archived" | "all">("active");
  const [canManageArchive, setCanManageArchive] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("estimates").select("id,estimate_number,estimate_name,project_name,estimate_type,status,total_price,is_archived,updated_at,created_at,customers(company_name,first_name,last_name),properties(property_name)").order("updated_at", { ascending: false }),
      supabase.rpc("estimate_can_manage_dangerous_actions"),
    ]).then(([rowsResult, roleResult]) => {
      if (!active) return;
      if (rowsResult.error) {
        setError(`Could not load estimates. ${rowsResult.error.message}`);
      } else {
        setRows((rowsResult.data ?? []) as unknown as Estimate[]);
      }
      setCanManageArchive(Boolean(roleResult.data));
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const filteredRows = useMemo(() => rows.filter((row) => {
    const query = search.trim().toLowerCase();
    const matchesText = !query || [
      row.estimate_number,
      row.estimate_name,
      row.project_name,
      displayEstimateType(row.estimate_type),
      customerName(row.customers),
      propertyName(row.properties),
    ].some((value) => value?.toLowerCase().includes(query));
    const matchesType = estimateType === "All" || displayEstimateType(row.estimate_type) === estimateType;
    const matchesStatus = status === "All" || row.status === status;
    const isArchived = Boolean(row.is_archived);
    const matchesArchive = archiveFilter === "all" || (archiveFilter === "archived" ? isArchived : !isArchived);
    return matchesText && matchesType && matchesStatus && matchesArchive;
  }), [rows, search, estimateType, status, archiveFilter]);

  const metrics = useMemo(() => ({
    draftCount: rows.filter((row) => row.status === "Draft").length,
    sentCount: rows.filter((row) => row.status === "Sent").length,
    approvedCount: rows.filter((row) => row.status === "Approved").length,
    totalEstimateValue: rows.reduce((sum, row) => sum + Number(row.total_price || 0), 0),
  }), [rows]);

  return <main className="space-y-8 p-5 lg:p-8">
    <div className="space-y-3">
      <PageHeader title="Estimates" description="Professional estimating across residential landscape, commercial landscape, snow removal, mowing, and irrigation." actionHref="/estimates/new" actionLabel="+ New Estimate" />
      <EstimatesModuleNav />
    </div>

    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Draft</p><p className="mt-2 text-3xl font-bold text-slate-900">{metrics.draftCount}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Sent</p><p className="mt-2 text-3xl font-bold text-blue-700">{metrics.sentCount}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Approved</p><p className="mt-2 text-3xl font-bold text-emerald-700">{metrics.approvedCount}</p></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Total Estimate Value</p><p className="mt-2 text-3xl font-bold text-slate-900">{money.format(metrics.totalEstimateValue)}</p></article>
    </section>

    <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_220px_220px]">
      <label className="space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search</span>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search estimate, project, or customer" className="w-full rounded-lg border border-slate-300 px-4 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
      </label>
      <label className="space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type</span>
        <select value={estimateType} onChange={(event) => setEstimateType(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5">{estimateTypeFilters.map((type) => <option key={type}>{type}</option>)}</select>
      </label>
      <label className="space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span>
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5">{statusOptions.map((entry) => <option key={entry}>{entry}</option>)}</select>
      </label>
      {canManageArchive ? <label className="space-y-1 sm:col-span-2 xl:col-span-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">View</span>
        <select value={archiveFilter} onChange={(event) => setArchiveFilter(event.target.value as "active" | "archived" | "all")} className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5"><option value="active">Active Estimates</option><option value="archived">Archived Estimates</option><option value="all">All Estimates</option></select>
      </label> : null}
    </section>

    {info ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{info}</div> : null}
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-lg font-semibold text-slate-900">Recent Estimates</h2>
      </div>
      {loading ? <DataState message="Loading estimates..." /> : rows.length === 0 ? <DataState message="No estimates have been added yet." /> : filteredRows.length === 0 ? <DataState message="No estimates match your filters." /> : <div className="overflow-x-auto"><table className="w-full min-w-[1100px]"><thead className="bg-slate-100"><tr><th className="px-5 py-4 text-left text-sm font-semibold">Estimate Number</th><th className="px-5 py-4 text-left text-sm font-semibold">Type</th><th className="px-5 py-4 text-left text-sm font-semibold">Customer</th><th className="px-5 py-4 text-left text-sm font-semibold">Property</th><th className="px-5 py-4 text-left text-sm font-semibold">Status</th><th className="px-5 py-4 text-right text-sm font-semibold">Total</th><th className="px-5 py-4 text-left text-sm font-semibold">Updated Date</th></tr></thead><tbody>{filteredRows.map((row) => <tr key={row.id} className="border-t border-slate-200 hover:bg-slate-50"><td className="px-5 py-4"><Link href={`/estimates/${row.id}`} className="font-semibold text-emerald-700 hover:underline">{row.estimate_number || "Draft estimate"}</Link><p className="text-xs text-slate-500">{row.estimate_name || row.project_name || "Untitled estimate"}</p></td><td className="px-5 py-4 text-slate-700">{displayEstimateType(row.estimate_type)}</td><td className="px-5 py-4 text-slate-700">{customerName(row.customers)}</td><td className="px-5 py-4 text-slate-700">{propertyName(row.properties)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[row.status] ?? statusStyles.Draft}`}>{row.status}</span></td><td className="px-5 py-4 text-right font-semibold">{money.format(Number(row.total_price || 0))}</td><td className="px-5 py-4 text-slate-600">{new Date(row.updated_at || row.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>}
    </div>
  </main>;
}
