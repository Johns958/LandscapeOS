"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type SourceRow = Pick<
  Database["public"]["Tables"]["production_data_sources"]["Row"],
  "id" | "source_name" | "active"
>;

type VersionRow = Pick<
  Database["public"]["Tables"]["production_source_versions"]["Row"],
  | "id"
  | "source_id"
  | "version_name"
  | "effective_date"
  | "expiration_date"
  | "external_version_reference"
  | "active"
  | "updated_at"
>;

type VersionInsert = Database["public"]["Tables"]["production_source_versions"]["Insert"];
type VersionUpdate = Database["public"]["Tables"]["production_source_versions"]["Update"];
type VersionStatus = "Draft" | "Active" | "Archived";

type VersionDraft = {
  id: string | null;
  source_id: string;
  version_name: string;
  effective_date: string;
  status: VersionStatus;
  notes: string;
};

const blankDraft: VersionDraft = {
  id: null,
  source_id: "",
  version_name: "",
  effective_date: "",
  status: "Draft",
  notes: "",
};

function normalizeText(value: string) {
  return value.trim().toLowerCase();
}

function toStatus(version: VersionRow): VersionStatus {
  if (version.active) return "Active";
  if (version.expiration_date) return "Archived";
  return "Draft";
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString();
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export default function ProductionVersionsPage() {
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<VersionDraft>(blankDraft);

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");

      const [sourcesResult, versionsResult] = await Promise.all([
        supabase
          .from("production_data_sources")
          .select("id,source_name,active")
          .order("source_name", { ascending: true }),
        supabase
          .from("production_source_versions")
          .select("id,source_id,version_name,effective_date,expiration_date,external_version_reference,active,updated_at")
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

  const sourceNameById = useMemo(() => {
    return new Map(sources.map((source) => [source.id, source.source_name]));
  }, [sources]);

  const versionsBySource = useMemo(() => {
    const map = new Map<string, VersionRow[]>();
    for (const version of versions) {
      const list = map.get(version.source_id) || [];
      list.push(version);
      map.set(version.source_id, list);
    }
    for (const [sourceId, list] of map) {
      list.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.version_name.localeCompare(b.version_name);
      });
      map.set(sourceId, list);
    }
    return map;
  }, [versions]);

  function selectForEdit(version: VersionRow) {
    setDraft({
      id: version.id,
      source_id: version.source_id,
      version_name: version.version_name,
      effective_date: version.effective_date || "",
      status: toStatus(version),
      notes: version.external_version_reference || "",
    });
    setError("");
    setMessage("");
  }

  function resetDraft() {
    setDraft(blankDraft);
  }

  function validateDraft(nextDraft: VersionDraft) {
    if (!nextDraft.source_id) return "Source is required.";
    if (!nextDraft.version_name.trim()) return "Version Name is required.";

    const normalizedName = normalizeText(nextDraft.version_name);
    const duplicate = versions.find(
      (entry) =>
        entry.source_id === nextDraft.source_id
        && normalizeText(entry.version_name) === normalizedName
        && entry.id !== nextDraft.id,
    );
    if (duplicate) {
      return "Version Name must be unique for the selected source.";
    }

    if (nextDraft.status === "Active") {
      const existingActive = versions.find(
        (entry) => entry.source_id === nextDraft.source_id && entry.active && entry.id !== nextDraft.id,
      );
      if (existingActive) {
        return `Only one Active version is allowed per source. Archive "${existingActive.version_name}" first.`;
      }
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

    const effectiveDate = draft.effective_date || null;
    const notes = draft.notes.trim() || null;
    const isActive = draft.status === "Active";
    const expirationDate = draft.status === "Archived" ? todayIsoDate() : null;

    if (draft.id) {
      const updates: VersionUpdate = {
        source_id: draft.source_id,
        version_name: draft.version_name.trim(),
        effective_date: effectiveDate,
        external_version_reference: notes,
        active: isActive,
        expiration_date: expirationDate,
      };

      const { data, error: updateError } = await supabase
        .from("production_source_versions")
        .update(updates)
        .eq("id", draft.id)
        .select("id,source_id,version_name,effective_date,expiration_date,external_version_reference,active,updated_at")
        .single();

      if (updateError) {
        setError(`Could not update version. ${updateError.message}`);
      } else if (data) {
        const updated = data as VersionRow;
        setVersions((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
        setMessage(`Updated version "${updated.version_name}".`);
      }
    } else {
      const payload: VersionInsert = {
        source_id: draft.source_id,
        version_name: draft.version_name.trim(),
        effective_date: effectiveDate,
        external_version_reference: notes,
        active: isActive,
        expiration_date: expirationDate,
      };

      const { data, error: insertError } = await supabase
        .from("production_source_versions")
        .insert(payload)
        .select("id,source_id,version_name,effective_date,expiration_date,external_version_reference,active,updated_at")
        .single();

      if (insertError) {
        setError(`Could not create version. ${insertError.message}`);
      } else if (data) {
        const created = data as VersionRow;
        setVersions((current) => [created, ...current]);
        setMessage(`Created version "${created.version_name}".`);
        resetDraft();
      }
    }

    setSaving(false);
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Production Versions"
          description="Manage source versions and control which version is Active for each production source."
        />
        <EstimatesModuleNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="space-y-5">
          {loading ? (
            <DataState message="Loading production versions..." />
          ) : sources.length === 0 ? (
            <DataState message="No production sources found. Create a source first." />
          ) : (
            sources.map((source) => {
              const list = versionsBySource.get(source.id) || [];
              return (
                <article key={source.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid={`version-source-group-${source.id}`}>
                  <div className="border-b border-slate-200 px-5 py-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-lg font-semibold text-slate-900">{source.source_name}</h2>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${source.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {source.active ? "Active Source" : "Inactive Source"}
                      </span>
                    </div>
                  </div>

                  {list.length === 0 ? (
                    <DataState message="No versions yet for this source." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px]">
                        <thead className="bg-slate-100">
                          <tr>
                            <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Version Name</th>
                            <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Effective Date</th>
                            <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Status</th>
                            <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Notes</th>
                            <th className="px-5 py-4 text-right text-sm font-semibold text-slate-700">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {list.map((version) => {
                            const status = toStatus(version);
                            return (
                              <tr key={version.id} className="border-t border-slate-200" data-testid={`version-row-${version.id}`}>
                                <td className="px-5 py-4">
                                  <p className="font-semibold text-slate-900">{version.version_name}</p>
                                  <p className="text-xs text-slate-500">Updated {formatDate(version.updated_at)}</p>
                                </td>
                                <td className="px-5 py-4 text-slate-700">{formatDate(version.effective_date)}</td>
                                <td className="px-5 py-4">
                                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status === "Active" ? "bg-emerald-100 text-emerald-700" : status === "Draft" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                                    {status}
                                  </span>
                                </td>
                                <td className="px-5 py-4 text-slate-700">{version.external_version_reference || "-"}</td>
                                <td className="px-5 py-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => selectForEdit(version)}
                                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                                    data-testid={`edit-version-${version.id}`}
                                  >
                                    Edit
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">{draft.id ? "Edit Version" : "New Version"}</h2>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4" data-testid="version-form">
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Source</span>
              <select
                value={draft.source_id}
                onChange={(event) => setDraft((current) => ({ ...current, source_id: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                data-testid="version-source-select"
              >
                <option value="">Select source</option>
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>{source.source_name}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Version Name</span>
              <input
                value={draft.version_name}
                onChange={(event) => setDraft((current) => ({ ...current, version_name: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                placeholder="Current Company Standard"
                data-testid="version-name-input"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Effective Date</span>
              <input
                type="date"
                value={draft.effective_date}
                onChange={(event) => setDraft((current) => ({ ...current, effective_date: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                data-testid="version-effective-date-input"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Status</span>
              <select
                value={draft.status}
                onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as VersionStatus }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                data-testid="version-status-select"
              >
                <option value="Draft">Draft</option>
                <option value="Active">Active</option>
                <option value="Archived">Archived</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-semibold text-slate-700">Notes</span>
              <textarea
                value={draft.notes}
                onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
                className="min-h-[90px] w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                placeholder="Version notes"
                data-testid="version-notes-input"
              />
            </label>

            <p className="text-xs text-slate-500">Only one version per source may be Active.</p>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                data-testid="save-version-button"
              >
                {saving ? "Saving..." : draft.id ? "Save Version" : "Create Version"}
              </button>
              <button
                type="button"
                onClick={resetDraft}
                className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
                data-testid="reset-version-button"
              >
                Reset
              </button>
            </div>
          </form>

          {draft.source_id ? (
            <p className="mt-4 text-xs text-slate-500">
              Source: {sourceNameById.get(draft.source_id) || "Unknown source"}
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}