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
  type PricingTaxonomyAssignmentInsert,
  type PricingTaxonomyAssignmentRow,
  type PricingTaxonomyCategoryRow,
  type PricingTaxonomyItemGroupInsert,
  type PricingTaxonomyItemGroupRow,
  type PricingTaxonomyItemGroupUpdate,
  type PricingTaxonomySubcategoryRow,
} from "@/lib/pricing-taxonomy";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type PricingItemRow = Pick<
  Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Row"],
  "id" | "item_code" | "service" | "description" | "specification" | "unit" | "estimate_type"
>;

type ItemGroupDraft = {
  id: string | null;
  subcategoryId: string;
  name: string;
};

const blankDraft: ItemGroupDraft = {
  id: null,
  subcategoryId: "",
  name: "",
};

export default function PricingTaxonomyItemGroupsPage() {
  const [categories, setCategories] = useState<PricingTaxonomyCategoryRow[]>([]);
  const [subcategories, setSubcategories] = useState<PricingTaxonomySubcategoryRow[]>([]);
  const [groups, setGroups] = useState<PricingTaxonomyItemGroupRow[]>([]);
  const [assignments, setAssignments] = useState<PricingTaxonomyAssignmentRow[]>([]);
  const [pricingItems, setPricingItems] = useState<PricingItemRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<ItemGroupDraft>(blankDraft);
  const [assignSearch, setAssignSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      const [categoriesResult, subcategoriesResult, groupsResult, assignmentsResult, itemsResult] = await Promise.all([
        supabase
          .from("pricing_taxonomy_categories")
          .select("id,estimate_type,name,normalized_name,archived,created_at,updated_at")
          .order("name", { ascending: true }),
        supabase
          .from("pricing_taxonomy_subcategories")
          .select("id,category_id,name,normalized_name,archived,created_at,updated_at")
          .order("name", { ascending: true }),
        supabase
          .from("pricing_taxonomy_item_groups")
          .select("id,subcategory_id,name,normalized_name,archived,created_at,updated_at")
          .order("name", { ascending: true }),
        supabase
          .from("pricing_taxonomy_item_group_assignments")
          .select("pricing_library_item_id,item_group_id,assigned_at,updated_at"),
        supabase
          .from("estimate_labor_unit_defaults")
          .select("id,item_code,service,description,specification,unit,estimate_type")
          .order("updated_at", { ascending: false })
          .limit(600),
      ]);

      if (!active) return;

      if (categoriesResult.error) {
        setError(`Could not load categories. ${categoriesResult.error.message}`);
      } else {
        setCategories((categoriesResult.data ?? []) as PricingTaxonomyCategoryRow[]);
      }

      if (subcategoriesResult.error) {
        setError((current) => current || `Could not load subcategories. ${subcategoriesResult.error.message}`);
      } else {
        setSubcategories((subcategoriesResult.data ?? []) as PricingTaxonomySubcategoryRow[]);
      }

      if (groupsResult.error) {
        setError((current) => current || `Could not load item groups. ${groupsResult.error.message}`);
      } else {
        const nextGroups = (groupsResult.data ?? []) as PricingTaxonomyItemGroupRow[];
        setGroups(nextGroups);
        if (!selectedGroupId && nextGroups.length > 0) {
          setSelectedGroupId(nextGroups[0].id);
        }
        if (!draft.subcategoryId && nextGroups.length > 0) {
          const firstGroup = nextGroups[0];
          setDraft((current) => ({ ...current, subcategoryId: firstGroup.subcategory_id }));
        }
      }

      if (assignmentsResult.error) {
        setError((current) => current || `Could not load assignments. ${assignmentsResult.error.message}`);
      } else {
        setAssignments((assignmentsResult.data ?? []) as PricingTaxonomyAssignmentRow[]);
      }

      if (itemsResult.error) {
        setError((current) => current || `Could not load pricing items. ${itemsResult.error.message}`);
      } else {
        setPricingItems((itemsResult.data ?? []) as PricingItemRow[]);
      }

      setLoading(false);
    }

    void load();

    return () => {
      active = false;
    };
  }, [draft.subcategoryId, selectedGroupId]);

  const categoryById = useMemo(() => {
    return new Map(categories.map((row) => [row.id, row]));
  }, [categories]);

  const subcategoryById = useMemo(() => {
    return new Map(subcategories.map((row) => [row.id, row]));
  }, [subcategories]);

  const groupById = useMemo(() => {
    return new Map(groups.map((row) => [row.id, row]));
  }, [groups]);

  const assignmentByItemId = useMemo(() => {
    const map = new Map<string, PricingTaxonomyAssignmentRow>();
    assignments.forEach((assignment) => {
      map.set(assignment.pricing_library_item_id, assignment);
    });
    return map;
  }, [assignments]);

  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const aSub = subcategoryById.get(a.subcategory_id)?.name || "";
      const bSub = subcategoryById.get(b.subcategory_id)?.name || "";
      const subCompare = aSub.localeCompare(bSub);
      if (subCompare !== 0) return subCompare;
      return a.name.localeCompare(b.name);
    });
  }, [groups, subcategoryById]);

  const visibleItems = useMemo(() => {
    const query = assignSearch.trim().toLowerCase();
    return pricingItems.filter((item) => {
      if (!query) return true;
      return [item.item_code, item.service, item.description, item.specification, item.unit, item.estimate_type]
        .some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [assignSearch, pricingItems]);

  function resetDraft() {
    setDraft({
      id: null,
      subcategoryId: subcategories[0]?.id || "",
      name: "",
    });
  }

  function beginEdit(row: PricingTaxonomyItemGroupRow) {
    setDraft({
      id: row.id,
      subcategoryId: row.subcategory_id,
      name: row.name,
    });
    setError("");
    setMessage("");
  }

  function validate(nextDraft: ItemGroupDraft) {
    const name = normalizeTaxonomyName(nextDraft.name);
    if (!nextDraft.subcategoryId) return "Parent subcategory is required.";
    if (!name) return "Item group name is required.";

    const duplicate = groups.find((row) => {
      if (row.id === nextDraft.id) return false;
      if (row.subcategory_id !== nextDraft.subcategoryId) return false;
      return normalizeTaxonomyKey(row.name) === normalizeTaxonomyKey(name);
    });

    if (duplicate) return "Item group name already exists in this subcategory.";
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
      const payload: PricingTaxonomyItemGroupUpdate = {
        subcategory_id: draft.subcategoryId,
        name,
      };

      const { data, error: updateError } = await supabase
        .from("pricing_taxonomy_item_groups")
        .update(payload)
        .eq("id", draft.id)
        .select("id,subcategory_id,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (updateError) {
        setError(isPostgrestDuplicateNameError(updateError.message)
          ? "Item group name already exists in this subcategory."
          : `Could not update item group. ${updateError.message}`);
      } else if (data) {
        const updated = data as PricingTaxonomyItemGroupRow;
        setGroups((current) => current.map((row) => (row.id === updated.id ? updated : row)));
        setMessage(`Updated item group \"${updated.name}\".`);
      }
    } else {
      const payload: PricingTaxonomyItemGroupInsert = {
        subcategory_id: draft.subcategoryId,
        name,
        normalized_name: normalizeTaxonomyKey(name),
      };

      const { data, error: insertError } = await supabase
        .from("pricing_taxonomy_item_groups")
        .insert(payload)
        .select("id,subcategory_id,name,normalized_name,archived,created_at,updated_at")
        .single();

      if (insertError) {
        setError(isPostgrestDuplicateNameError(insertError.message)
          ? "Item group name already exists in this subcategory."
          : `Could not create item group. ${insertError.message}`);
      } else if (data) {
        const created = data as PricingTaxonomyItemGroupRow;
        setGroups((current) => [created, ...current]);
        setMessage(`Created item group \"${created.name}\".`);
        setSelectedGroupId(created.id);
        resetDraft();
      }
    }

    setSaving(false);
  }

  async function setArchived(row: PricingTaxonomyItemGroupRow, archived: boolean) {
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    const { data, error: updateError } = await supabase
      .from("pricing_taxonomy_item_groups")
      .update({ archived })
      .eq("id", row.id)
      .select("id,subcategory_id,name,normalized_name,archived,created_at,updated_at")
      .single();

    if (updateError) {
      setError(`Could not ${archived ? "archive" : "restore"} item group. ${updateError.message}`);
    } else if (data) {
      const updated = data as PricingTaxonomyItemGroupRow;
      setGroups((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setMessage(`${archived ? "Archived" : "Restored"} item group \"${updated.name}\".`);
    }

    setSaving(false);
  }

  async function assignPricingItem(item: PricingItemRow) {
    if (!selectedGroupId || saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    const payload: PricingTaxonomyAssignmentInsert = {
      pricing_library_item_id: item.id,
      item_group_id: selectedGroupId,
    };

    const { data, error: upsertError } = await supabase
      .from("pricing_taxonomy_item_group_assignments")
      .upsert(payload, { onConflict: "pricing_library_item_id" })
      .select("pricing_library_item_id,item_group_id,assigned_at,updated_at")
      .single();

    if (upsertError) {
      setError(`Could not assign pricing item. ${upsertError.message}`);
    } else if (data) {
      const updated = data as PricingTaxonomyAssignmentRow;
      setAssignments((current) => {
        const rest = current.filter((entry) => entry.pricing_library_item_id !== updated.pricing_library_item_id);
        return [updated, ...rest];
      });
      const groupName = groupById.get(selectedGroupId)?.name || "selected item group";
      setMessage(`Assigned \"${item.service || item.description || item.id}\" to \"${groupName}\".`);
    }

    setSaving(false);
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Pricing Taxonomy: Item Groups"
          description="Manage item groups and assign pricing items to normalized taxonomy."
        />
        <EstimatesModuleNav />
        <PricingTaxonomyNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Item Groups</h2>
          </div>

          {loading ? (
            <DataState message="Loading item groups..." />
          ) : sortedGroups.length === 0 ? (
            <DataState message="No item groups created yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Name</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Subcategory</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Category</th>
                    <th className="px-5 py-3 text-left text-sm font-semibold text-slate-700">Status</th>
                    <th className="px-5 py-3 text-right text-sm font-semibold text-slate-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedGroups.map((row) => {
                    const subcategory = subcategoryById.get(row.subcategory_id);
                    const category = subcategory ? categoryById.get(subcategory.category_id) : null;
                    return (
                      <tr key={row.id} data-testid={`taxonomy-item-group-row-${row.id}`} className="border-t border-slate-200">
                        <td className="px-5 py-3 text-slate-900">{row.name}</td>
                        <td className="px-5 py-3 text-slate-700">{subcategory?.name || "Unknown"}</td>
                        <td className="px-5 py-3 text-slate-700">{category?.name || "Unknown"}</td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.archived ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                            {row.archived ? "Archived" : "Active"}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <button type="button" onClick={() => setSelectedGroupId(row.id)} className="rounded border border-blue-300 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50">Assign Item</button>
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <form onSubmit={(event) => void saveDraft(event)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{draft.id ? "Edit Item Group" : "Create Item Group"}</h2>

          <div className="mt-4 space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Parent Subcategory</span>
              <select
                data-testid="taxonomy-item-group-subcategory-select"
                value={draft.subcategoryId}
                onChange={(event) => setDraft((current) => ({ ...current, subcategoryId: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="">Select subcategory</option>
                {subcategories.map((subcategory) => {
                  const category = categoryById.get(subcategory.category_id);
                  return (
                    <option key={subcategory.id} value={subcategory.id}>
                      {subcategory.name} {category ? `- ${category.name}` : ""}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Name</span>
              <input
                data-testid="taxonomy-item-group-name-input"
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                maxLength={120}
              />
            </label>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {draft.id ? <button type="button" onClick={resetDraft} className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel Edit</button> : null}
            <button data-testid="taxonomy-item-group-save-button" disabled={saving} className="rounded bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400">{saving ? "Saving..." : draft.id ? "Save Item Group" : "Create Item Group"}</button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Assign Pricing Items</h2>
          <div className="text-sm text-slate-700">
            Selected Group: <span className="font-semibold">{groupById.get(selectedGroupId)?.name || "None"}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(220px,auto)]">
          <input
            data-testid="taxonomy-assignment-search-input"
            value={assignSearch}
            onChange={(event) => setAssignSearch(event.target.value)}
            placeholder="Search by item code, item, description, size, unit, estimate type"
            className="rounded-lg border border-slate-300 px-3 py-2"
          />
          <select
            data-testid="taxonomy-assignment-group-select"
            value={selectedGroupId}
            onChange={(event) => setSelectedGroupId(event.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">Select item group</option>
            {sortedGroups.map((row) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="mt-4"><DataState message="Loading assignment candidates..." /></div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Code</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Item</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Description</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Size</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Unit</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Estimate Type</th>
                  <th className="px-3 py-2 text-left font-semibold text-slate-700">Assigned Group</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-700">Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => {
                  const assignment = assignmentByItemId.get(item.id);
                  const assignedGroup = assignment ? groupById.get(assignment.item_group_id) : null;
                  return (
                    <tr key={item.id} className="border-t border-slate-200" data-testid={`taxonomy-assignment-item-row-${item.id}`}>
                      <td className="px-3 py-2 text-slate-700">{item.item_code || "-"}</td>
                      <td className="px-3 py-2 text-slate-900">{item.service || "Untitled item"}</td>
                      <td className="px-3 py-2 text-slate-700">{item.description || "-"}</td>
                      <td className="px-3 py-2 text-slate-700">{item.specification || "-"}</td>
                      <td className="px-3 py-2 text-slate-700">{item.unit || "-"}</td>
                      <td className="px-3 py-2 text-slate-700">{item.estimate_type || "-"}</td>
                      <td className="px-3 py-2 text-slate-700">{assignedGroup?.name || "Unassigned"}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          data-testid={`taxonomy-assign-item-${item.id}`}
                          disabled={!selectedGroupId || saving}
                          onClick={() => void assignPricingItem(item)}
                          className="rounded border border-blue-300 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50"
                        >
                          Assign
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-slate-600">No pricing items match this search.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
