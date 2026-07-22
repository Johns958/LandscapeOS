"use client";

import { useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { defaultEstimateType, estimateTypes, type EstimateType } from "@/lib/estimate-types";
import { comparePricingLibraryItemNames } from "@/lib/pricing-library";
import { supabase } from "@/lib/supabase";

type AssemblyRow = {
  id: string;
  estimate_type: EstimateType;
  name: string;
  category: string;
  description: string | null;
  active: boolean;
  is_archived: boolean;
  archived_at: string | null;
  updated_at: string | null;
  created_at: string;
};

type AssemblyItemRow = {
  id: string;
  assembly_id: string;
  sort_order: number;
  quantity: number;
  pricing_library_item_id: string;
};

type PricingOption = {
  id: string;
  service: string;
  description: string;
  specification: string;
  unit: string;
  unit_price: number;
  material_cost_per_unit: number;
  labor_hours_per_unit: number;
  labor_rate: number;
  equipment_cost_per_unit: number;
};

type ActiveFilter = "all" | "active" | "inactive";

type AssemblyUsageSummary = {
  usedIn: number;
  lastUsedAt: string | null;
};

export default function AssembliesPage() {
  const [activeType, setActiveType] = useState<EstimateType>(defaultEstimateType);
  const [assemblies, setAssemblies] = useState<AssemblyRow[]>([]);
  const [pricingItems, setPricingItems] = useState<PricingOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("active");

  const [createName, setCreateName] = useState("");
  const [createCategory, setCreateCategory] = useState("General");
  const [createDescription, setCreateDescription] = useState("");

  const [selectedAssemblyId, setSelectedAssemblyId] = useState("");
  const [editorDraft, setEditorDraft] = useState<AssemblyRow | null>(null);
  const [editorItems, setEditorItems] = useState<AssemblyItemRow[]>([]);
  const [usageByAssembly, setUsageByAssembly] = useState<Record<string, AssemblyUsageSummary>>({});
  const [newItemId, setNewItemId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      supabase
        .from("estimate_assemblies")
        .select("id,estimate_type,name,category,description,active,is_archived,archived_at,updated_at,created_at")
        .eq("estimate_type", activeType)
        .order("updated_at", { ascending: false }),
      supabase.rpc("search_pricing_library", {
        p_estimate_type: activeType,
        p_query: undefined,
        p_service_filter: undefined,
        p_active_filter: "active",
        p_quick_filter: "all",
        p_limit: 500,
      }),
    ]).then(async ([assembliesResult, pricingResult]) => {
      if (!active) return;

      if (assembliesResult.error) {
        setError(`Could not load assemblies. ${assembliesResult.error.message}`);
        setAssemblies([]);
        setUsageByAssembly({});
      } else {
        const loadedAssemblies = (assembliesResult.data ?? []) as AssemblyRow[];
        setAssemblies(loadedAssemblies);

        const assemblyIds = loadedAssemblies.map((row) => row.id);
        if (!assemblyIds.length) {
          setUsageByAssembly({});
        } else {
          const usageResult = await supabase
            .from("estimate_items")
            .select("source_assembly_id,estimate_id,created_at")
            .in("source_assembly_id", assemblyIds);

          if (usageResult.error) {
            setUsageByAssembly({});
            setMessage(`Could not load assembly usage stats. ${usageResult.error.message}`);
          } else {
            const usageRows = (usageResult.data ?? []) as Array<{ source_assembly_id: string | null; estimate_id: string | null; created_at: string | null }>;
            const nextUsage: Record<string, AssemblyUsageSummary> = {};

            usageRows.forEach((entry) => {
              if (!entry.source_assembly_id) return;
              if (!nextUsage[entry.source_assembly_id]) {
                nextUsage[entry.source_assembly_id] = { usedIn: 0, lastUsedAt: null };
              }
              if (entry.estimate_id) {
                nextUsage[entry.source_assembly_id].usedIn += 1;
              }
              if (entry.created_at && (!nextUsage[entry.source_assembly_id].lastUsedAt || new Date(entry.created_at) > new Date(nextUsage[entry.source_assembly_id].lastUsedAt!))) {
                nextUsage[entry.source_assembly_id].lastUsedAt = entry.created_at;
              }
            });

            const dedupedUsage: Record<string, AssemblyUsageSummary> = {};
            assemblyIds.forEach((assemblyId) => {
              const relatedRows = usageRows.filter((entry) => entry.source_assembly_id === assemblyId && entry.estimate_id);
              const estimateSet = new Set(relatedRows.map((entry) => String(entry.estimate_id)));
              dedupedUsage[assemblyId] = {
                usedIn: estimateSet.size,
                lastUsedAt: nextUsage[assemblyId]?.lastUsedAt || null,
              };
            });

            setUsageByAssembly(dedupedUsage);
          }
        }
      }

      if (pricingResult.error) {
        setMessage(`Could not load pricing items. ${pricingResult.error.message}`);
        setPricingItems([]);
      } else {
        setPricingItems(((pricingResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          service: String(row.service || ""),
          description: String(row.description || ""),
          specification: String(row.specification || ""),
          unit: String(row.unit || ""),
          unit_price: Number(row.unit_price || 0),
          material_cost_per_unit: Number(row.material_cost_per_unit || 0),
          labor_hours_per_unit: Number(row.labor_hours_per_unit || 0),
          labor_rate: Number(row.labor_rate || 0),
          equipment_cost_per_unit: Number(row.equipment_cost_per_unit || 0),
        })));
      }

      setLoading(false);
      setPricingLoading(false);
    });

    return () => {
      active = false;
    };
  }, [activeType]);

  useEffect(() => {
    if (!selectedAssemblyId) return;

    let active = true;
    supabase
      .from("estimate_assembly_items")
      .select("id,assembly_id,sort_order,quantity,pricing_library_item_id")
      .eq("assembly_id", selectedAssemblyId)
      .order("sort_order")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setEditorItems([]);
          setMessage(`Could not load assembly items. ${error.message}`);
          return;
        }

        setEditorItems((data ?? []) as AssemblyItemRow[]);
      });

    return () => {
      active = false;
    };
  }, [assemblies, selectedAssemblyId]);

  const categoryOptions = useMemo(() => ["All", ...Array.from(new Set(assemblies.map((entry) => entry.category).filter(Boolean))).sort((a, b) => a.localeCompare(b))], [assemblies]);

  const filteredAssemblies = useMemo(() => {
    const query = search.trim().toLowerCase();
    return assemblies.filter((assembly) => {
      const matchesText = !query || [assembly.name, assembly.category, assembly.description || ""].some((value) => value.toLowerCase().includes(query));
      const matchesCategory = categoryFilter === "All" || assembly.category === categoryFilter;
      const matchesActive = activeFilter === "all" || (activeFilter === "active" ? assembly.active && !assembly.is_archived : !assembly.active || assembly.is_archived);
      return matchesText && matchesCategory && matchesActive;
    });
  }, [assemblies, search, categoryFilter, activeFilter]);

  const selectedAssembly = useMemo(() => editorDraft || null, [editorDraft]);

  const selectedAssemblyPreview = useMemo(() => {
    return editorItems
      .map((item) => {
        const pricingItem = pricingItems.find((entry) => entry.id === item.pricing_library_item_id);
        if (!pricingItem) return null;
        return { ...item, pricingItem };
      })
      .filter(Boolean) as Array<AssemblyItemRow & { pricingItem: PricingOption }>;
  }, [editorItems, pricingItems]);

  const sortedPricingItems = useMemo(() => {
    return [...pricingItems].sort((left, right) => {
      const byItem = comparePricingLibraryItemNames(left.service, right.service);
      if (byItem !== 0) return byItem;
      return left.description.trim().toLocaleLowerCase().localeCompare(right.description.trim().toLocaleLowerCase());
    });
  }, [pricingItems]);

  function resetEditor(nextAssembly: AssemblyRow | null) {
    setSelectedAssemblyId(nextAssembly?.id || "");
    setEditorDraft(nextAssembly);
    setMessage("");
  }

  async function createAssembly() {
    if (!createName.trim()) {
      setError("Assembly name is required.");
      return;
    }

    setSaving(true);
    setError("");

    const { data, error: createError } = await supabase
      .from("estimate_assemblies")
      .insert({
        estimate_type: activeType,
        name: createName.trim(),
        category: createCategory.trim() || "General",
        description: createDescription.trim() || null,
        active: true,
        is_archived: false,
      })
      .select("id,estimate_type,name,category,description,active,is_archived,archived_at,updated_at,created_at")
      .single();

    setSaving(false);

    if (createError || !data) {
      setError(`Could not create assembly. ${createError?.message || "Unknown error"}`);
      return;
    }

    setAssemblies((current) => [data as AssemblyRow, ...current]);
    resetEditor(data as AssemblyRow);
    setCreateName("");
    setCreateDescription("");
    setCreateCategory("General");
    setMessage("Assembly created.");
  }

  async function saveAssembly() {
    if (!selectedAssembly || !editorDraft) return;
    setSaving(true);
    setError("");

    const { error: updateError } = await supabase
      .from("estimate_assemblies")
      .update({
        name: editorDraft.name.trim(),
        category: editorDraft.category.trim() || "General",
        description: editorDraft.description?.trim() || null,
        active: editorDraft.active,
        is_archived: editorDraft.is_archived,
        archived_at: editorDraft.is_archived ? (editorDraft.archived_at || new Date().toISOString()) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editorDraft.id);

    if (updateError) {
      setSaving(false);
      setError(`Could not save assembly. ${updateError.message}`);
      return;
    }

    const { error: deleteError } = await supabase.from("estimate_assembly_items").delete().eq("assembly_id", editorDraft.id);
    if (deleteError) {
      setSaving(false);
      setError(`Assembly saved, but item refresh failed. ${deleteError.message}`);
      return;
    }

    if (editorItems.length) {
      const insertPayload = editorItems.map((item, index) => ({
        assembly_id: editorDraft.id,
        pricing_library_item_id: item.pricing_library_item_id,
        sort_order: index,
        quantity: Number(item.quantity || 1),
      }));
      const { error: insertError } = await supabase.from("estimate_assembly_items").insert(insertPayload);
      if (insertError) {
        setSaving(false);
        setError(`Assembly saved, but item insert failed. ${insertError.message}`);
        return;
      }
    }

    const updatedAssembly = { ...editorDraft, updated_at: new Date().toISOString() };
    setAssemblies((current) => current.map((row) => row.id === updatedAssembly.id ? updatedAssembly : row));
    setEditorDraft(updatedAssembly);
    setSaving(false);
    setMessage("Assembly saved.");
  }

  async function duplicateAssembly(row: AssemblyRow) {
    const { data: itemData, error: itemError } = await supabase
      .from("estimate_assembly_items")
      .select("id,assembly_id,sort_order,quantity,pricing_library_item_id")
      .eq("assembly_id", row.id)
      .order("sort_order");

    if (itemError) {
      setError(`Could not duplicate assembly items. ${itemError.message}`);
      return;
    }

    const { data: duplicateData, error: duplicateError } = await supabase
      .from("estimate_assemblies")
      .insert({
        estimate_type: row.estimate_type,
        name: `${row.name} Copy`,
        category: row.category,
        description: row.description,
        active: row.active,
        is_archived: false,
      })
      .select("id,estimate_type,name,category,description,active,is_archived,archived_at,updated_at,created_at")
      .single();

    if (duplicateError || !duplicateData) {
      setError(`Could not duplicate assembly. ${duplicateError?.message || "Unknown error"}`);
      return;
    }

    const clonedRow = duplicateData as AssemblyRow;
    if ((itemData ?? []).length) {
      const { error: insertError } = await supabase.from("estimate_assembly_items").insert((itemData ?? []).map((item, index) => ({
        assembly_id: clonedRow.id,
        pricing_library_item_id: item.pricing_library_item_id,
        sort_order: index,
        quantity: Number(item.quantity || 1),
      })));

      if (insertError) {
        setError(`Assembly duplicated, but item copy failed. ${insertError.message}`);
        return;
      }
    }

    setAssemblies((current) => [clonedRow, ...current]);
    setMessage(`Duplicated ${row.name}.`);
  }

  async function archiveAssembly(row: AssemblyRow) {
    const { error: archiveError } = await supabase
      .from("estimate_assemblies")
      .update({ active: false, is_archived: true, archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", row.id);

    if (archiveError) {
      setError(`Could not archive assembly. ${archiveError.message}`);
      return;
    }

    setAssemblies((current) => current.map((entry) => entry.id === row.id ? { ...entry, active: false, is_archived: true, archived_at: new Date().toISOString(), updated_at: new Date().toISOString() } : entry));
    if (selectedAssemblyId === row.id) {
      setSelectedAssemblyId("");
      setEditorDraft(null);
      setEditorItems([]);
    }
    setMessage(`${row.name} archived.`);
  }

  async function deleteAssembly(row: AssemblyRow) {
    const usageCount = usageByAssembly[row.id]?.usedIn || 0;
    const confirmation = usageCount === 0
      ? "This assembly has never been used.\n\nDelete this assembly?"
      : `This assembly has been used in ${usageCount} estimate(s).\n\nDeleting it will NOT modify any historical estimates because estimates store snapshots.\n\nDelete anyway?`;

    if (!window.confirm(confirmation)) return;

    const { error: deleteError } = await supabase
      .from("estimate_assemblies")
      .delete()
      .eq("id", row.id);

    if (deleteError) {
      setError(`Could not delete assembly. ${deleteError.message}`);
      return;
    }

    setAssemblies((current) => current.filter((entry) => entry.id !== row.id));
    setUsageByAssembly((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    if (selectedAssemblyId === row.id) {
      setSelectedAssemblyId("");
      setEditorDraft(null);
      setEditorItems([]);
    }
    setMessage(`${row.name} deleted. Historical estimates and Pricing Library items were not modified.`);
  }

  function addAssemblyItem() {
    if (!newItemId) return;
    const nextItem = pricingItems.find((entry) => entry.id === newItemId);
    if (!nextItem) return;

    setEditorItems((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        assembly_id: selectedAssemblyId,
        sort_order: current.length,
        quantity: 1,
        pricing_library_item_id: nextItem.id,
      },
    ]);
    setNewItemId("");
  }

  function updateAssemblyItem(index: number, field: keyof AssemblyItemRow, value: string | number) {
    setEditorItems((current) => current.map((item, rowIndex) => rowIndex !== index ? item : {
      ...item,
      [field]: field === "pricing_library_item_id" ? String(value) : Number(value),
    }));
  }

  function removeAssemblyItem(index: number) {
    setEditorItems((current) => current.filter((_, rowIndex) => rowIndex !== index).map((item, rowIndex) => ({ ...item, sort_order: rowIndex })));
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Assemblies" description="Reusable estimating assemblies that reference current Pricing Library items." actionHref="/estimates" actionLabel="Back to Estimates" />
      <EstimatesModuleNav />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Business Division</span>
            <select value={activeType} onChange={(event) => {
              setLoading(true);
              setPricingLoading(true);
              setSelectedAssemblyId("");
              setEditorDraft(null);
              setEditorItems([]);
              setCreateCategory("General");
              setMessage("");
              setError("");
              setActiveType(event.target.value as EstimateType);
            }} className="w-full rounded-lg border border-slate-300 px-3 py-2">
              {estimateTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search assemblies" className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
              {categoryOptions.map((entry) => <option key={entry}>{entry}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active / Inactive</span>
            <select value={activeFilter} onChange={(event) => setActiveFilter(event.target.value as ActiveFilter)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive / Archived</option>
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
        <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-lg font-semibold text-slate-950">Create Assembly</h2>
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</span>
              <input value={createName} onChange={(event) => setCreateName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Assembly name" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
              <input value={createCategory} onChange={(event) => setCreateCategory(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="General" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</span>
              <textarea value={createDescription} onChange={(event) => setCreateDescription(event.target.value)} className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Assembly description" />
            </label>
            <button type="button" onClick={() => void createAssembly()} disabled={saving || pricingLoading} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300">
              {saving ? "Saving..." : "Create Assembly"}
            </button>
            {message ? <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div> : null}
            {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div> : null}
          </div>

          <div className="space-y-4">
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="border-b border-slate-200 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">Assemblies</div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px]">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Name</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Category</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Division</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Status</th>
                      <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Used In</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Last Used</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Updated</th>
                      <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? <tr><td colSpan={8}><DataState message="Loading assemblies..." /></td></tr> : null}
                    {!loading && filteredAssemblies.length === 0 ? <tr><td colSpan={8}><DataState message="No assemblies match your filters." /></td></tr> : null}
                    {filteredAssemblies.map((row) => (
                      <tr key={row.id} className={`border-t border-slate-200 ${selectedAssemblyId === row.id ? "bg-emerald-50/50" : ""}`}>
                        <td className="px-3 py-2">
                          <button type="button" onClick={() => resetEditor(row)} className="text-left font-semibold text-emerald-700 hover:underline">{row.name}</button>
                          <p className="text-xs text-slate-500">{row.description || "No description"}</p>
                        </td>
                        <td className="px-3 py-2 text-sm text-slate-700">{row.category}</td>
                        <td className="px-3 py-2 text-sm text-slate-700">{row.estimate_type}</td>
                        <td className="px-3 py-2 text-sm text-slate-700">{row.is_archived ? "Archived" : row.active ? "Active" : "Inactive"}</td>
                        <td className="px-3 py-2 text-right text-sm text-slate-700">{usageByAssembly[row.id]?.usedIn || 0}</td>
                        <td className="px-3 py-2 text-sm text-slate-600">{usageByAssembly[row.id]?.lastUsedAt ? new Date(usageByAssembly[row.id].lastUsedAt as string).toLocaleDateString() : "-"}</td>
                        <td className="px-3 py-2 text-sm text-slate-600">{row.updated_at ? new Date(row.updated_at).toLocaleString() : new Date(row.created_at).toLocaleString()}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => resetEditor(row)} className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold">Edit</button>
                            <button type="button" onClick={() => void duplicateAssembly(row)} className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold">Duplicate</button>
                            <button type="button" onClick={() => void archiveAssembly(row)} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">Archive</button>
                            <button type="button" onClick={() => void deleteAssembly(row)} className="rounded border border-red-300 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedAssembly ? <div className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-950">Edit Assembly</h3>
                  <p className="text-sm text-slate-500">Reference current Pricing Library items only. No pricing is stored on the assembly itself.</p>
                </div>
                <button type="button" onClick={() => void saveAssembly()} disabled={saving} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300">{saving ? "Saving..." : "Save Changes"}</button>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</span>
                  <input value={editorDraft?.name || ""} onChange={(event) => setEditorDraft((current) => current ? { ...current, name: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
                  <input value={editorDraft?.category || ""} onChange={(event) => setEditorDraft((current) => current ? { ...current, category: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block space-y-1 xl:col-span-1">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Active</span>
                  <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2">
                    <input type="checkbox" checked={Boolean(editorDraft?.active)} onChange={(event) => setEditorDraft((current) => current ? { ...current, active: event.target.checked } : current)} />
                    <span>{editorDraft?.active ? "Active" : "Inactive"}</span>
                  </label>
                </label>
                <label className="block space-y-1 md:col-span-2 xl:col-span-3">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</span>
                  <textarea value={editorDraft?.description || ""} onChange={(event) => setEditorDraft((current) => current ? { ...current, description: event.target.value } : current)} className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>

              <div className="mt-5 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="min-w-[260px] flex-1 space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add Pricing Library Item</span>
                    <select value={newItemId} onChange={(event) => setNewItemId(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                      <option value="">Select item</option>
                      {sortedPricingItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.service} - {entry.description}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={addAssemblyItem} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">+ Add Item</button>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="border-b border-slate-200 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">Assembly Items</div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px]">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Order</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Item</th>
                          <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Qty</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Current Unit</th>
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editorItems.length === 0 ? <tr><td colSpan={5}><div className="p-6 text-center text-slate-500">No items added yet.</div></td></tr> : null}
                        {editorItems.map((item, index) => {
                          const pricingItem = pricingItems.find((entry) => entry.id === item.pricing_library_item_id);
                          return (
                            <tr key={item.id} className="border-t border-slate-200">
                              <td className="px-3 py-2 text-sm text-slate-600">{index + 1}</td>
                              <td className="px-3 py-2 text-sm text-slate-700">
                                <select value={item.pricing_library_item_id} onChange={(event) => updateAssemblyItem(index, "pricing_library_item_id", event.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                                  {sortedPricingItems.map((entry) => <option key={entry.id} value={entry.id}>{entry.service} - {entry.description}</option>)}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                <input type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateAssemblyItem(index, "quantity", Number(event.target.value))} className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-right text-sm" />
                              </td>
                              <td className="px-3 py-2 text-sm text-slate-700">{pricingItem?.unit || "-"}</td>
                              <td className="px-3 py-2">
                                <button type="button" onClick={() => removeAssemblyItem(index)} className="rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-700">Remove</button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
                <div className="border-b border-slate-200 bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">Live Preview</div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1200px]">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Item</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Description</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Size</th>
                        <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Unit</th>
                        <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Labor Hrs/Unit</th>
                        <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500">Unit Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedAssemblyPreview.map((item) => (
                        <tr key={item.id} className="border-t border-slate-200">
                          <td className="px-3 py-2 text-sm text-slate-700">{item.pricingItem.service}</td>
                          <td className="px-3 py-2 text-sm text-slate-700">{item.pricingItem.description}</td>
                          <td className="px-3 py-2 text-sm text-slate-700">{item.pricingItem.specification || "-"}</td>
                          <td className="px-3 py-2 text-sm text-slate-700">{item.pricingItem.unit}</td>
                          <td className="px-3 py-2 text-right text-sm text-slate-700">{item.pricingItem.labor_hours_per_unit.toFixed(3)}</td>
                          <td className="px-3 py-2 text-right text-sm text-slate-700">{item.pricingItem.unit_price.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div> : <div className="rounded-xl border border-slate-200 p-6 text-sm text-slate-500">Select an assembly to edit it.</div>}
          </div>
        </div>
      </section>
    </main>
  );
}
