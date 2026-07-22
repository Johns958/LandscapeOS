"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { PricingTaxonomyNav } from "@/components/pricing-taxonomy-nav";
import {
  isPostgrestDuplicateNameError,
  normalizeTaxonomyKey,
  normalizeTaxonomyName,
  type PricingTaxonomyCategoryRow,
  type PricingTaxonomySubcategoryInsert,
  type PricingTaxonomySubcategoryRow,
  type PricingTaxonomySubcategoryUpdate,
} from "@/lib/pricing-taxonomy";
import { supabase } from "@/lib/supabase";

type SubcategoryDraft = {
  id: string | null;
  categoryId: string;
  name: string;
};

const blankDraft: SubcategoryDraft = {
  id: null,
  categoryId: "",
  name: "",
};

export default function PricingTaxonomySubcategoriesPage() {
  const [categories, setCategories] = useState<PricingTaxonomyCategoryRow[]>([]);
  const [rows, setRows] = useState<PricingTaxonomySubcategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<SubcategoryDraft>(blankDraft);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      const [categoriesResult, rowsResult] = await Promise.all([
        supabase
          .from("pricing_taxonomy_categories")
          .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
          .order("name", { ascending: true }),
        supabase
          .from("pricing_taxonomy_subcategories")
          .select("id,category_id,name,normalized_name,archived,created_at,updated_at")
          .order("name", { ascending: true }),
      ]);

      if (!active) return;

      if (categoriesResult.error) {
        setError(`Could not load categories. ${categoriesResult.error.message}`);
      } else {
        const nextCategories = (categoriesResult.data ?? []) as PricingTaxonomyCategoryRow[];
        setCategories(nextCategories);
        if (!draft.categoryId && nextCategories.length > 0) {
          setDraft((current) => ({ ...current, categoryId: nextCategories[0].id }));
        }
      }

      if (rowsResult.error) {
        setError((current) => current || `Could not load subcategories. ${rowsResult.error.message}`);
      } else {
        setRows((rowsResult.data ?? []) as PricingTaxonomySubcategoryRow[]);
      }

      setLoading(false);
    }

    void load();

    return () => {
      active = false;
    };
  }, [draft.categoryId]);

  const categoryById = useMemo(() => {
    return new Map(categories.map((category) => [category.id, category]));
  }, [categories]);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const aCategory = categoryById.get(a.category_id)?.name || "";
      const bCategory = categoryById.get(b.category_id)?.name || "";
      const categoryCompare = aCategory.localeCompare(bCategory);
      if (categoryCompare !== 0) return categoryCompare;
      return a.name.localeCompare(b.name);
    });
  }, [categoryById, rows]);

  function resetDraft() {
    setDraft({
      id: null,
      categoryId: categories[0]?.id || "",
      name: "",
    });
  }

  function beginEdit(row: PricingTaxonomySubcategoryRow) {
    setDraft({
      id: row.id,
      categoryId: row.category_id,
      name: row.name,
    });
    setError("");
    setMessage("");
  }

  function validate(nextDraft: SubcategoryDraft) {
    const name = normalizeTaxonomyName(nextDraft.name);
    if (!nextDraft.categoryId) return "Parent category is required.";
    if (!name) return "Subcategory name is required.";

    const duplicate = rows.find((row) => {
      if (row.id === nextDraft.id) return false;
      if (row.category_id !== nextDraft.categoryId) return false;
      return normalizeTaxonomyKey(row.name) === normalizeTaxonomyKey(name);
    });

    if (duplicate) return "Subcategory name already exists in this category.";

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

    if (draft.id) {
      const payload: PricingTaxonomySubcategoryUpdate = {
        category_id: draft.categoryId,
        name,
      };

      const { data, error: updateError } = await supabase
        .from("pricing_taxonomy_subcategories")
        .update(payload)
        .eq("id", draft.id)
        .select("id,category_id,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (updateError) {
        setError(isPostgrestDuplicateNameError(updateError.message)
          ? "Subcategory name already exists in this category."
          : `Could not update subcategory. ${updateError.message}`);
      } else if (data) {
        const updated = data as PricingTaxonomySubcategoryRow;
        setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)));
        setMessage(`Updated subcategory \"${updated.name}\".`);
      }
    } else {
      const payload: PricingTaxonomySubcategoryInsert = {
        category_id: draft.categoryId,
        name,
        normalized_name: normalizeTaxonomyKey(name),
      };

      const { data, error: insertError } = await supabase
        .from("pricing_taxonomy_subcategories")
        .insert(payload)
        .select("id,category_id,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (insertError) {
        setError(isPostgrestDuplicateNameError(insertError.message)
          ? "Subcategory name already exists in this category."
          : `Could not create subcategory. ${insertError.message}`);
      } else if (data) {
        const created = data as PricingTaxonomySubcategoryRow;
        setRows((current) => [created, ...current]);
        setMessage(`Created subcategory \"${created.name}\".`);
        resetDraft();
      }
    }

    setSaving(false);
  }

  async function setArchived(row: PricingTaxonomySubcategoryRow, archived: boolean) {
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    const { data, error: updateError } = await supabase
      .from("pricing_taxonomy_subcategories")
      .update({ archived })
      .eq("id", row.id)
      .select("id,category_id,name,normalized_name,archived,created_at,updated_at")
      .single();

    if (updateError) {
      setError(`Could not ${archived ? "archive" : "restore"} subcategory. ${updateError.message}`);
    } else if (data) {
      const updated = data as PricingTaxonomySubcategoryRow;
      setRows((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setMessage(`${archived ? "Archived" : "Restored"} subcategory \"${updated.name}\".`);
    }

    setSaving(false);
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Pricing Taxonomy: Subcategories"
          description="Manage subcategories under each pricing category."
        />
        <EstimatesModuleNav />
        <PricingTaxonomyNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Subcategories</h2>
          </div>

          {loading ? (
            <DataState message="Loading subcategories..." />
          ) : sortedRows.length === 0 ? (
            <DataState message="No subcategories created yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Name</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Category</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Status</th>
                    <th className="px-5 py-3 text-right text-sm font-semibold text-slate-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.id} data-testid={`taxonomy-subcategory-row-${row.id}`} className="border-t border-slate-200">
                      <td className="px-5 py-3 text-slate-900">{row.name}</td>
                      <td className="px-5 py-3 text-slate-700">{categoryById.get(row.category_id)?.name || "Unknown"}</td>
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
          <h2 className="text-lg font-semibold text-slate-900">{draft.id ? "Edit Subcategory" : "Create Subcategory"}</h2>

          <div className="mt-4 space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Parent Category</span>
              <select
                data-testid="taxonomy-subcategory-category-select"
                value={draft.categoryId}
                onChange={(event) => setDraft((current) => ({ ...current, categoryId: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="">Select category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}{category.estimate_type ? ` (${category.estimate_type})` : ""}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</span>
              <input
                data-testid="taxonomy-subcategory-name-input"
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                maxLength={120}
              />
            </label>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {draft.id ? <button type="button" onClick={resetDraft} className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel Edit</button> : null}
            <button data-testid="taxonomy-subcategory-save-button" disabled={saving} className="rounded bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400">{saving ? "Saving..." : draft.id ? "Save Subcategory" : "Create Subcategory"}</button>
          </div>
        </form>
      </section>
    </main>
  );
}
