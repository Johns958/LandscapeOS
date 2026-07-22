"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { defaultEstimateType, estimateTypes, type EstimateType } from "@/lib/estimate-types";
import { supabase } from "@/lib/supabase";

type TemplateRow = {
  id: string;
  template_name: string;
  estimate_type: EstimateType;
  description: string | null;
  is_archived: boolean;
  active: boolean;
  updated_at: string | null;
};

export default function EstimateTemplatesPage() {
  const [rows, setRows] = useState<TemplateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [activeType, setActiveType] = useState<EstimateType>(defaultEstimateType);
  const [search, setSearch] = useState("");
  const [archiveFilter, setArchiveFilter] = useState<"active" | "archived" | "all">("active");

  const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({});
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});

  async function loadTemplates() {
    setLoading(true);
    setError("");

    const { data, error: queryError } = await supabase
      .from("estimate_templates")
      .select("id,template_name,estimate_type,description,is_archived,active,updated_at")
      .order("updated_at", { ascending: false });

    if (queryError) {
      setRows([]);
      setError(`Could not load templates. ${queryError.message}`);
      setLoading(false);
      return;
    }

    const templates = (data ?? []) as TemplateRow[];
    setRows(templates);

    const templateIds = templates.map((row) => row.id);
    if (templateIds.length === 0) {
      setSectionCounts({});
      setItemCounts({});
      setLoading(false);
      return;
    }

    const [sectionsResult, itemsResult] = await Promise.all([
      supabase.from("estimate_template_sections").select("template_id"),
      supabase.from("estimate_template_items").select("template_id"),
    ]);

    const nextSectionCounts: Record<string, number> = {};
    const nextItemCounts: Record<string, number> = {};

    (sectionsResult.data ?? []).forEach((row) => {
      const templateId = String(row.template_id);
      if (!templateIds.includes(templateId)) return;
      nextSectionCounts[templateId] = (nextSectionCounts[templateId] || 0) + 1;
    });

    (itemsResult.data ?? []).forEach((row) => {
      const templateId = String(row.template_id);
      if (!templateIds.includes(templateId)) return;
      nextItemCounts[templateId] = (nextItemCounts[templateId] || 0) + 1;
    });

    setSectionCounts(nextSectionCounts);
    setItemCounts(nextItemCounts);
    setLoading(false);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTemplates();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesType = row.estimate_type === activeType;
      const matchesArchive = archiveFilter === "all"
        ? true
        : archiveFilter === "archived"
          ? row.is_archived
          : !row.is_archived;
      const matchesSearch = !query
        || row.template_name.toLowerCase().includes(query)
        || (row.description || "").toLowerCase().includes(query);
      return matchesType && matchesArchive && matchesSearch;
    });
  }, [rows, activeType, archiveFilter, search]);

  async function createTemplate() {
    setError("");
    setMessage("");
    const { data, error: rpcError } = await supabase.rpc("create_estimate_template", {
      p_template_name: `New ${activeType} Template`,
      p_estimate_type: activeType,
      p_description: undefined,
    });

    const newTemplateId = Array.isArray(data) ? data[0] : data;
    if (rpcError || !newTemplateId) {
      setError(`Could not create template. ${rpcError?.message || "No record returned."}`);
      return;
    }

    window.location.href = `/estimates/templates/${newTemplateId}`;
  }

  async function duplicateTemplate(templateId: string) {
    setError("");
    setMessage("");
    const { data, error: rpcError } = await supabase.rpc("duplicate_estimate_template", {
      p_template_id: templateId,
      p_new_name: undefined,
    });

    if (rpcError) {
      setError(`Could not duplicate template. ${rpcError.message}`);
      return;
    }

    setMessage("Template duplicated.");
    const newTemplateId = Array.isArray(data) ? data[0] : data;
    if (newTemplateId) {
      window.location.assign(`/estimates/templates/${newTemplateId}`);
      return;
    }
    void loadTemplates();
  }

  async function setTemplateArchived(templateId: string, archived: boolean) {
    setError("");
    setMessage("");
    const { error: rpcError } = await supabase.rpc("set_estimate_template_archived", {
      p_template_id: templateId,
      p_archived: archived,
    });

    if (rpcError) {
      setError(`Could not update template state. ${rpcError.message}`);
      return;
    }

    setMessage(archived ? "Template archived." : "Template restored.");
    void loadTemplates();
  }

  return <main className="space-y-8 p-5 lg:p-8">
    <PageHeader title="Estimate Templates" description="Reusable estimate templates for all LandscapeOS divisions." />
    <EstimatesModuleNav />

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {estimateTypes.map((type) => <button key={type} type="button" onClick={() => setActiveType(type)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeType === type ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{type}</button>)}
        </div>
        <button type="button" onClick={createTemplate} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">New Template</button>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3 lg:grid-cols-4">
        <label className="space-y-1 md:col-span-2 lg:col-span-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search templates" className="w-full rounded-lg border border-slate-300 px-3 py-2.5" />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active / Archived</span>
          <select value={archiveFilter} onChange={(event) => setArchiveFilter(event.target.value as "active" | "archived" | "all")} className="w-full rounded-lg border border-slate-300 px-3 py-2.5">
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </label>
        <div className="flex items-end">
          <button type="button" onClick={() => { setSearch(""); setArchiveFilter("active"); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold hover:bg-slate-50">Reset Filters</button>
        </div>
      </div>
    </section>

    {message ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1180px]">
          <thead className="bg-slate-100">
            <tr>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Template Name</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Division</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Description</th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Sections</th>
              <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Items</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Last Updated</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">State</th>
              <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={8}><div className="p-8 text-center text-slate-500">Loading templates...</div></td></tr> : null}
            {!loading && filteredRows.length === 0 ? <tr><td colSpan={8}><div className="p-8 text-center text-slate-500">No templates match your filters.</div></td></tr> : null}
            {filteredRows.map((row) => <tr key={row.id} className="border-t border-slate-200 align-top">
              <td className="px-3 py-3 text-sm font-semibold text-slate-900">{row.template_name}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.estimate_type}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.description || "-"}</td>
              <td className="px-3 py-3 text-right text-sm text-slate-700">{sectionCounts[row.id] || 0}</td>
              <td className="px-3 py-3 text-right text-sm text-slate-700">{itemCounts[row.id] || 0}</td>
              <td className="px-3 py-3 text-sm text-slate-700">{row.updated_at ? new Date(row.updated_at).toLocaleString() : "-"}</td>
              <td className="px-3 py-3 text-sm">{row.is_archived ? <span className="rounded bg-slate-200 px-2 py-1 text-slate-700">Archived</span> : <span className="rounded bg-emerald-100 px-2 py-1 text-emerald-700">Active</span>}</td>
              <td className="px-3 py-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Link href={`/estimates/templates/${row.id}`} className="rounded border border-slate-300 px-2 py-1 font-semibold hover:bg-slate-50">Open</Link>
                  <button type="button" onClick={() => void duplicateTemplate(row.id)} className="rounded border border-slate-300 px-2 py-1 font-semibold hover:bg-slate-50">Duplicate</button>
                  {!row.is_archived ? <button type="button" onClick={() => void setTemplateArchived(row.id, true)} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-800">Archive</button> : <button type="button" onClick={() => void setTemplateArchived(row.id, false)} className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">Restore</button>}
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  </main>;
}
