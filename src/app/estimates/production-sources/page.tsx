"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type SourceRow = Pick<
  Database["public"]["Tables"]["production_data_sources"]["Row"],
  "id" | "source_name" | "source_type" | "active" | "description" | "updated_at"
>;

type VersionRow = Pick<
  Database["public"]["Tables"]["production_source_versions"]["Row"],
  "id" | "source_id" | "version_name" | "active" | "updated_at"
>;

type SourceTypeValue = Database["public"]["Tables"]["production_data_sources"]["Row"]["source_type"];
type SourceInsert = Database["public"]["Tables"]["production_data_sources"]["Insert"];
type SourceUpdate = Database["public"]["Tables"]["production_data_sources"]["Update"];

type SourceDraft = {
  id: string | null;
  source_name: string;
  source_type: SourceTypeValue;
  active: boolean;
  description: string;
};

const sourceTypeOptions: Array<{ value: SourceTypeValue; label: string }> = [
  { value: "tj_internal", label: "T&J Internal" },
  { value: "vendor", label: "Vendor" },
  { value: "industry_benchmark", label: "Industry Benchmark" },
  { value: "licensed_rsmeans", label: "RSMeans Licensed" },
  { value: "custom_import", label: "Custom Import" },
];

const sourceTypeLabelMap: Record<SourceTypeValue, string> = {
  tj_internal: "T&J Internal",
  vendor: "Vendor",
  industry_benchmark: "Industry Benchmark",
  licensed_rsmeans: "RSMeans Licensed",
  custom_import: "Custom Import",
};

const blankDraft: SourceDraft = {
  id: null,
  source_name: "",
  source_type: "tj_internal",
  active: true,
  description: "",
};

function normalizeText(value: string) {
  return value.trim().toLowerCase();
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString();
}

export default function ProductionSourcesPage() {
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<SourceDraft>(blankDraft);

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");

      const [sourcesResult, versionsResult] = await Promise.all([
        supabase
          .from("production_data_sources")
          .select("id,source_name,source_type,active,description,updated_at")
          .order("source_name", { ascending: true }),
        supabase
          .from("production_source_versions")
          .select("id,source_id,version_name,active,updated_at")
          .order("updated_at", { ascending: false }),
      ]);

      if (!active) return;

      if (sourcesResult.error) {
        setError(`Could not load production sources. ${sourcesResult.error.message}`);
      } else {
        setSources((sourcesResult.data ?? []) as SourceRow[]);
      }

      if (versionsResult.error) {
        setError((current) => current || `Could not load production versions. ${versionsResult.error.message}`);
      } else {
        setVersions((versionsResult.data ?? []) as VersionRow[]);
      }

      setLoading(false);
    }

    loadData();

    return () => {
      active = false;
    };
  }, []);

  const activeVersionNameBySource = useMemo(() => {
    const map = new Map<string, string>();
    for (const version of versions) {
      if (!version.active) continue;
      if (!map.has(version.source_id)) {
        map.set(version.source_id, version.version_name);
      }
    }
    return map;
  }, [versions]);

  const sortedSources = useMemo(() => {
    return [...sources].sort((a, b) => a.source_name.localeCompare(b.source_name));
  }, [sources]);

  function selectForEdit(source: SourceRow) {
    setDraft({
      id: source.id,
      source_name: source.source_name,
      source_type: source.source_type,
      active: source.active,
      description: source.description || "",
    });
    setError("");
    setMessage("");
  }

  function resetDraft() {
    setDraft(blankDraft);
  }

  function validateDraft(nextDraft: SourceDraft) {
    const name = nextDraft.source_name.trim();
    if (!name) return "Source Name is required.";

    const normalized = normalizeText(name);
    const duplicate = sources.find((entry) => normalizeText(entry.source_name) === normalized && entry.id !== nextDraft.id);
    if (duplicate) {
      return "Source Name must be unique.";
    }

    return "";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setError("");
    setMessage("");

    const validation = validateDraft(draft);
    if (validation) {
      setError(validation);
      return;
    }

    setSaving(true);

    const sourceName = draft.source_name.trim();
    const description = draft.description.trim() || null;

    if (draft.id) {
      const updates: SourceUpdate = {
        source_name: sourceName,
        source_type: draft.source_type,
        active: draft.active,
        description,
      };

      const { data, error: updateError } = await supabase
        .from("production_data_sources")
        .update(updates)
        .eq("id", draft.id)
        .select("id,source_name,source_type,active,description,updated_at")
        .single();

      if (updateError) {
        setError(`Could not update source. ${updateError.message}`);
      } else if (data) {
        const updated = data as SourceRow;
        setSources((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
        setMessage(`Updated source "${updated.source_name}".`);
      }
    } else {
      const payload: SourceInsert = {
        source_name: sourceName,
        source_type: draft.source_type,
        active: draft.active,
        description,
        is_internal: draft.source_type === "tj_internal",
      };

      const { data, error: insertError } = await supabase
        .from("production_data_sources")
        .insert(payload)
        .select("id,source_name,source_type,active,description,updated_at")
        .single();

      if (insertError) {
        setError(`Could not create source. ${insertError.message}`);
      } else if (data) {
        const created = data as SourceRow;
        setSources((current) => [created, ...current]);
        setMessage(`Created source "${created.source_name}".`);
        resetDraft();
      }
    }

    setSaving(false);
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Production Sources"
          description="Manage production data sources and track the active version in use by templates and profiles."
        />
        <EstimatesModuleNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Sources</h2>
          </div>

          {loading ? (
            <DataState message="Loading production sources..." />
          ) : sortedSources.length === 0 ? (
            <DataState message="No production sources have been created yet." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Source Name</th>
                    <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Organization</th>
                    <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Status</th>
                    <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Active Version</th>
                    <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Description</th>
                    <th className="px-5 py-4 text-right text-sm font-semibold text-slate-700">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSources.map((source) => (
                    <tr key={source.id} className="border-t border-slate-200" data-testid={`source-row-${source.id}`}>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">{source.source_name}</p>
                        <p className="text-xs text-slate-500">Updated {formatDate(source.updated_at)}</p>
                      </td>
                      <td className="px-5 py-4 text-slate-700">{sourceTypeLabelMap[source.source_type]}</td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${source.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {source.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-700">{activeVersionNameBySource.get(source.id) || "-"}</td>
                      <td className="px-5 py-4 text-slate-700">{source.description || "-"}</td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => selectForEdit(source)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                          data-testid={`edit-source-${source.id}`}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{draft.id ? "Edit Source" : "New Source"}</h2>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4" data-testid="source-form">
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Source Name</span>
              <input
                value={draft.source_name}
                onChange={(event) => setDraft((current) => ({ ...current, source_name: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                placeholder="T&J Company Standard"
                data-testid="source-name-input"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Organization</span>
              <select
                value={draft.source_type}
                onChange={(event) => setDraft((current) => ({ ...current, source_type: event.target.value as SourceTypeValue }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                data-testid="source-organization-select"
              >
                {sourceTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Description</span>
              <textarea
                value={draft.description}
                onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
                className="min-h-[90px] w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                placeholder="How this source is maintained"
                data-testid="source-description-input"
              />
            </label>

            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) => setDraft((current) => ({ ...current, active: event.target.checked }))}
                className="h-4 w-4 rounded border-slate-300"
                data-testid="source-active-checkbox"
              />
              Active Source
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                data-testid="save-source-button"
              >
                {saving ? "Saving..." : draft.id ? "Save Source" : "Create Source"}
              </button>
              <button
                type="button"
                onClick={resetDraft}
                className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                data-testid="reset-source-button"
              >
                Reset
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}