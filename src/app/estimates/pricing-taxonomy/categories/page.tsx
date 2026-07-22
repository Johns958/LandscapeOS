"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { PricingTaxonomyNav } from "@/components/pricing-taxonomy-nav";
import { estimateTypes } from "@/lib/estimate-types";
import {
  isPostgrestDuplicateNameError,
  normalizeTaxonomyKey,
  normalizeTaxonomyName,
  type PricingTaxonomyCategoryInsert,
  type PricingTaxonomyCategoryRow,
  type PricingTaxonomyCategoryUpdate,
} from "@/lib/pricing-taxonomy";
import { supabase } from "@/lib/supabase";

type CategoryDraft = {
  id: string | null;
  name: string;
  estimateType: string;
};

const ALL_ESTIMATE_TYPES = "all";

const blankDraft: CategoryDraft = {
  id: null,
  name: "",
  estimateType: ALL_ESTIMATE_TYPES,
};

export default function PricingTaxonomyCategoriesPage() {
  const [rows, setRows] = useState<PricingTaxonomyCategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<CategoryDraft>(blankDraft);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      const { data, error: queryError } = await supabase
        .from("pricing_taxonomy_categories")
        .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
        .order("estimate_type", { ascending: true, nullsFirst: false })
        .order("name", { ascending: true });

      if (!active) return;

      if (queryError) {
        setError(`Could not load categories. ${queryError.message}`);
      } else {
        setRows((data ?? []) as PricingTaxonomyCategoryRow[]);
      }

      setLoading(false);
    }

    void load();

    return () => {
      active = false;
    };
  }, []);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const typeCompare = String(a.estimate_type || "").localeCompare(String(b.estimate_type || ""));
      if (typeCompare !== 0) return typeCompare;
      return a.name.localeCompare(b.name);
    });
  }, [rows]);

  function resetDraft() {
    setDraft(blankDraft);
  }

  function beginEdit(row: PricingTaxonomyCategoryRow) {
    setDraft({
      id: row.id,
      name: row.name,
      estimateType: row.estimate_type || ALL_ESTIMATE_TYPES,
    });
    setError("");
    setMessage("");
  }

  function validate(nextDraft: CategoryDraft) {
    const name = normalizeTaxonomyName(nextDraft.name);
    if (!name) return "Category name is required.";

    const estimateType = nextDraft.estimateType === ALL_ESTIMATE_TYPES ? null : nextDraft.estimateType;
    const duplicate = rows.find((row) => {
      if (row.id === nextDraft.id) return false;
      if ((row.estimate_type || null) !== estimateType) return false;
      return normalizeTaxonomyKey(row.name) === normalizeTaxonomyKey(name);
    });

    if (duplicate) {
      return "Category name already exists for this estimate type scope.";
    }

    return "";
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setError("");
    setMessage("");

    const validation = validate(draft);
    if (validation) {
      setError(validation);
      return;
    }

    setSaving(true);

    const name = normalizeTaxonomyName(draft.name);
    const estimateType = draft.estimateType === ALL_ESTIMATE_TYPES ? null : draft.estimateType;

    if (draft.id) {
      const payload: PricingTaxonomyCategoryUpdate = {
        name,
        estimate_type: estimateType,
      };

      const { data, error: updateError } = await supabase
        .from("pricing_taxonomy_categories")
        .update(payload)
        .eq("id", draft.id)
        .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (updateError) {
        setError(isPostgrestDuplicateNameError(updateError.message)
          ? "Category name already exists for this estimate type scope."
          : `Could not update category. ${updateError.message}`);
      } else if (data) {
        const updated = data as PricingTaxonomyCategoryRow;
        setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)));
        setMessage(`Updated category \"${updated.name}\".`);
      }
    } else {
      const payload: PricingTaxonomyCategoryInsert = {
        name,
        estimate_type: estimateType,
        normalized_name: normalizeTaxonomyKey(name),
      };

      const { data, error: insertError } = await supabase
        .from("pricing_taxonomy_categories")
        .insert(payload)
        .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (insertError) {
        setError(isPostgrestDuplicateNameError(insertError.message)
          ? "Category name already exists for this estimate type scope."
          : `Could not create category. ${insertError.message}`);
      } else if (data) {
        const created = data as PricingTaxonomyCategoryRow;
        setRows((current) => [created, ...current]);
        setMessage(`Created category \"${created.name}\".`);
        resetDraft();
      }
    }

    setSaving(false);
  }

  async function setArchived(row: PricingTaxonomyCategoryRow, archived: boolean) {
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");

    const { data, error: updateError } = await supabase
      .from("pricing_taxonomy_categories")
      .update({ archived })
      .eq("id", row.id)
      .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
      .single();

    if (updateError) {
      setError(`Could not ${archived ? "archive" : "restore"} category. ${updateError.message}`);
    } else if (data) {
      const updated = data as PricingTaxonomyCategoryRow;
      setRows((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setMessage(`${archived ? "Archived" : "Restored"} category \"${updated.name}\".`);
    }

    setSaving(false);
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Pricing Taxonomy: Categories"
          description="Manage top-level category names for normalized pricing taxonomy."
        />
        <EstimatesModuleNav />
        <PricingTaxonomyNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Categories</h2>
          </div>

          {loading ? (
            <DataState message="Loading categories..." />
          ) : sortedRows.length === 0 ? (
            <DataState message="No categories created yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Name</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Estimate Type</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Status</th>
                    <th className="px-5 py-3 text-right text-sm font-semibold text-slate-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.id} data-testid={`taxonomy-category-row-${row.id}`} className="border-t border-slate-200">
                      <td className="px-5 py-3 text-slate-900">{row.name}</td>
                      <td className="px-5 py-3 text-slate-700">{row.estimate_type || "All Estimate Types"}</td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.archived ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                          {row.archived ? "Archived" : "Active"}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex gap-2">
                          <button type="button" onClick={() => beginEdit(row)} className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-50">Edit</button>
                          <button
                            type="button"
                            onClick={() => void setArchived(row, !row.archived)}
                            className={`rounded px-2.5 py-1 text-xs font-semibold ${row.archived ? "border border-emerald-300 text-emerald-800 hover:bg-emerald-50" : "border border-amber-300 text-amber-900 hover:bg-amber-50"}`}
                          >
                            {row.archived ? "Restore" : "Archive"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form onSubmit={(event) => void saveDraft(event)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{draft.id ? "Edit Category" : "Create Category"}</h2>

          <div className="mt-4 space-y-3">
            <label className="space-y-1 block">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</span>
              <input
                data-testid="taxonomy-category-name-input"
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                maxLength={120}
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type Scope</span>
              <select
                data-testid="taxonomy-category-estimate-type-select"
                value={draft.estimateType}
                onChange={(event) => setDraft((current) => ({ ...current, estimateType: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value={ALL_ESTIMATE_TYPES}>All Estimate Types</option>
                {estimateTypes.map((typeName) => (
                  <option key={typeName} value={typeName}>{typeName}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {draft.id ? <button type="button" onClick={resetDraft} className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel Edit</button> : null}
            <button data-testid="taxonomy-category-save-button" disabled={saving} className="rounded bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400">{saving ? "Saving..." : draft.id ? "Save Category" : "Create Category"}</button>
          </div>
        </form>
      </section>
    </main>
  );
}
