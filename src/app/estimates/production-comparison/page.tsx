"use client";

import { useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { getDefaultProductionProvenance, loadProductionProvenanceLookup, type ProductionProvenanceLookup } from "@/lib/production-provenance";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type SourceRow = Pick<
  Database["public"]["Tables"]["production_data_sources"]["Row"],
  "id" | "source_name" | "source_type" | "is_internal" | "active"
>;

type VersionRow = Pick<
  Database["public"]["Tables"]["production_source_versions"]["Row"],
  "id" | "source_id" | "version_name" | "active"
>;

type TemplateRow = Pick<
  Database["public"]["Tables"]["production_templates"]["Row"],
  | "id"
  | "name"
  | "estimate_type"
  | "category"
  | "status"
  | "favorite"
  | "active"
  | "crew_size"
  | "production_quantity"
  | "production_unit"
  | "estimated_labor_hours"
  | "setup_time_minutes"
  | "cleanup_time_minutes"
  | "difficulty"
  | "waste_factor_percent"
  | "material_yield"
  | "packaging_unit"
  | "season"
  | "weather_sensitive"
  | "work_environment"
  | "notes"
  | "source_id"
  | "source_version_id"
  | "source_reference"
  | "production_review_status"
  | "production_reviewed_at"
  | "production_reviewed_by"
  | "external_record_id"
  | "imported_at"
>;

type TemplateInsert = Database["public"]["Tables"]["production_templates"]["Insert"];

type EquipmentRow = Pick<
  Database["public"]["Tables"]["production_template_equipment"]["Row"],
  "id" | "template_id" | "role" | "equipment_name" | "equipment_hours" | "equipment_quantity" | "sort_order"
>;

type EquipmentInsert = Database["public"]["Tables"]["production_template_equipment"]["Insert"];

type ComparisonHistoryInsert = Database["public"]["Tables"]["production_source_comparison_history"]["Insert"];

type ComparisonSideDraft = {
  sourceId: string;
  versionId: string;
  templateId: string;
};

type ComparisonField = {
  label: string;
  valueA: string;
  valueB: string;
  different: boolean;
};

const emptySide: ComparisonSideDraft = {
  sourceId: "",
  versionId: "",
  templateId: "",
};

function formatRate(template: TemplateRow) {
  if (!template.estimated_labor_hours || template.estimated_labor_hours <= 0) return "-";
  const rate = template.production_quantity / template.estimated_labor_hours;
  if (!Number.isFinite(rate)) return "-";
  return `${rate.toFixed(2)} ${template.production_unit}/hr`;
}

function formatEquipmentList(templateId: string, equipmentRows: EquipmentRow[]) {
  const rows = equipmentRows.filter((entry) => entry.template_id === templateId);
  if (rows.length === 0) return "-";

  const sorted = [...rows].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.equipment_name.localeCompare(b.equipment_name);
  });

  return sorted
    .map((entry) => `${entry.role}: ${entry.equipment_name} x${entry.equipment_quantity}`)
    .join("; ");
}

function formatEquipmentHours(templateId: string, equipmentRows: EquipmentRow[]) {
  const rows = equipmentRows.filter((entry) => entry.template_id === templateId);
  if (rows.length === 0) return "0";
  const total = rows.reduce((sum, entry) => sum + Number(entry.equipment_hours || 0), 0);
  return total.toFixed(2);
}

function buildComparisonFields(templateA: TemplateRow, templateB: TemplateRow, equipmentRows: EquipmentRow[]): ComparisonField[] {
  const fields: Array<{ label: string; a: string; b: string }> = [
    { label: "Labor Hours", a: String(templateA.estimated_labor_hours), b: String(templateB.estimated_labor_hours) },
    { label: "Crew Size", a: String(templateA.crew_size), b: String(templateB.crew_size) },
    { label: "Production Rate", a: formatRate(templateA), b: formatRate(templateB) },
    { label: "Equipment", a: formatEquipmentList(templateA.id, equipmentRows), b: formatEquipmentList(templateB.id, equipmentRows) },
    { label: "Equipment Hours", a: formatEquipmentHours(templateA.id, equipmentRows), b: formatEquipmentHours(templateB.id, equipmentRows) },
    { label: "Difficulty Factor", a: String(templateA.difficulty), b: String(templateB.difficulty) },
    { label: "Seasonal Factor", a: templateA.season || "-", b: templateB.season || "-" },
    { label: "Notes", a: templateA.notes || "-", b: templateB.notes || "-" },
  ];

  return fields.map((entry) => ({
    label: entry.label,
    valueA: entry.a,
    valueB: entry.b,
    different: entry.a !== entry.b,
  }));
}

function isUuidLike(value: string | null | undefined) {
  return Boolean(value && /^[0-9a-fA-F-]{36}$/.test(value));
}

export default function ProductionComparisonPage() {
  const [sources, setSources] = useState<SourceRow[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [equipmentRows, setEquipmentRows] = useState<EquipmentRow[]>([]);
  const [lookup, setLookup] = useState<ProductionProvenanceLookup>({
    sourcesById: {},
    versionsById: {},
    defaultSourceId: null,
    defaultVersionId: null,
    defaultSourceName: "T&J Company Standard",
    defaultVersionName: "Current Company Standard",
  });

  const [sideA, setSideA] = useState<ComparisonSideDraft>(emptySide);
  const [sideB, setSideB] = useState<ComparisonSideDraft>(emptySide);
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [historyWarning, setHistoryWarning] = useState("");
  const [comparisonRows, setComparisonRows] = useState<ComparisonField[]>([]);

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");

      const [sourcesResult, versionsResult, templatesResult, equipmentResult, loadedLookup] = await Promise.all([
        supabase
          .from("production_data_sources")
          .select("id,source_name,source_type,is_internal,active")
          .order("source_name", { ascending: true }),
        supabase
          .from("production_source_versions")
          .select("id,source_id,version_name,active")
          .order("version_name", { ascending: true }),
        supabase
          .from("production_templates")
          .select("id,name,estimate_type,category,status,favorite,active,crew_size,production_quantity,production_unit,estimated_labor_hours,setup_time_minutes,cleanup_time_minutes,difficulty,waste_factor_percent,material_yield,packaging_unit,season,weather_sensitive,work_environment,notes,source_id,source_version_id,source_reference,production_review_status,production_reviewed_at,production_reviewed_by,external_record_id,imported_at")
          .order("name", { ascending: true }),
        supabase
          .from("production_template_equipment")
          .select("id,template_id,role,equipment_name,equipment_hours,equipment_quantity,sort_order"),
        loadProductionProvenanceLookup(supabase),
      ]);

      if (!active) return;

      if (sourcesResult.error) {
        setError(`Could not load production sources. ${sourcesResult.error.message}`);
      } else {
        setSources((sourcesResult.data || []) as SourceRow[]);
      }

      if (versionsResult.error) {
        setError((current) => current || `Could not load production versions. ${versionsResult.error.message}`);
      } else {
        setVersions((versionsResult.data || []) as VersionRow[]);
      }

      if (templatesResult.error) {
        setError((current) => current || `Could not load production templates. ${templatesResult.error.message}`);
      } else {
        setTemplates((templatesResult.data || []) as TemplateRow[]);
      }

      if (equipmentResult.error) {
        setError((current) => current || `Could not load template equipment. ${equipmentResult.error.message}`);
      } else {
        setEquipmentRows((equipmentResult.data || []) as EquipmentRow[]);
      }

      setLookup(loadedLookup);

      const defaults = getDefaultProductionProvenance(loadedLookup);
      const versionForDefaultSource = (versionsResult.data || []).find((entry) => entry.source_id === defaults.sourceId)?.id || "";
      setSideA({
        sourceId: defaults.sourceId || "",
        versionId: defaults.sourceVersionId || versionForDefaultSource,
        templateId: "",
      });

      const secondSource = (sourcesResult.data || []).find((entry) => entry.id !== defaults.sourceId);
      const sideBSource = secondSource?.id || defaults.sourceId || "";
      const sideBVersion = (versionsResult.data || []).find((entry) => entry.source_id === sideBSource)?.id || "";
      setSideB({
        sourceId: sideBSource,
        versionId: sideBVersion,
        templateId: "",
      });

      setLoading(false);
    }

    loadData();

    return () => {
      active = false;
    };
  }, []);

  const versionsBySource = useMemo(() => {
    const map = new Map<string, VersionRow[]>();
    for (const version of versions) {
      const entries = map.get(version.source_id) || [];
      entries.push(version);
      map.set(version.source_id, entries);
    }
    for (const [sourceId, entries] of map) {
      entries.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.version_name.localeCompare(b.version_name);
      });
      map.set(sourceId, entries);
    }
    return map;
  }, [versions]);

  const templatesBySourceVersion = useMemo(() => {
    const map = new Map<string, TemplateRow[]>();
    for (const template of templates) {
      if (!template.source_id || !template.source_version_id) continue;
      const key = `${template.source_id}::${template.source_version_id}`;
      const entries = map.get(key) || [];
      entries.push(template);
      map.set(key, entries);
    }
    for (const [key, entries] of map) {
      entries.sort((a, b) => a.name.localeCompare(b.name));
      map.set(key, entries);
    }
    return map;
  }, [templates]);

  const selectedTemplateA = useMemo(
    () => templates.find((entry) => entry.id === sideA.templateId) || null,
    [templates, sideA.templateId],
  );

  const selectedTemplateB = useMemo(
    () => templates.find((entry) => entry.id === sideB.templateId) || null,
    [templates, sideB.templateId],
  );

  function getTemplateOptions(side: ComparisonSideDraft) {
    if (!side.sourceId || !side.versionId) return [];
    return templatesBySourceVersion.get(`${side.sourceId}::${side.versionId}`) || [];
  }

  function handleSourceChange(side: "A" | "B", sourceId: string) {
    const availableVersions = versionsBySource.get(sourceId) || [];
    const nextVersionId = availableVersions[0]?.id || "";
    const nextTemplateId = "";

    if (side === "A") {
      setSideA({ sourceId, versionId: nextVersionId, templateId: nextTemplateId });
    } else {
      setSideB({ sourceId, versionId: nextVersionId, templateId: nextTemplateId });
    }

    setComparisonRows([]);
  }

  function handleVersionChange(side: "A" | "B", versionId: string) {
    if (side === "A") {
      setSideA((current) => ({ ...current, versionId, templateId: "" }));
    } else {
      setSideB((current) => ({ ...current, versionId, templateId: "" }));
    }

    setComparisonRows([]);
  }

  function handleTemplateChange(side: "A" | "B", templateId: string) {
    if (side === "A") {
      setSideA((current) => ({ ...current, templateId }));
    } else {
      setSideB((current) => ({ ...current, templateId }));
    }

    setComparisonRows([]);
  }

  async function recordComparisonHistory() {
    setHistoryWarning("");

    if (!sideA.sourceId || !sideA.versionId || !sideB.sourceId || !sideB.versionId) return;

    const user = await supabase.auth.getUser();
    const comparedBy = isUuidLike(user.data.user?.id || null) ? String(user.data.user?.id) : null;

    const payload: ComparisonHistoryInsert = {
      compared_by: comparedBy,
      compared_at: new Date().toISOString(),
      source_a_id: sideA.sourceId,
      source_a_version_id: sideA.versionId,
      template_a_id: sideA.templateId || null,
      source_b_id: sideB.sourceId,
      source_b_version_id: sideB.versionId,
      template_b_id: sideB.templateId || null,
    };

    const { error: insertError } = await supabase
      .from("production_source_comparison_history")
      .insert(payload);

    if (insertError) {
      setHistoryWarning(`Comparison completed, but history logging failed: ${insertError.message}`);
    }
  }

  async function runComparison() {
    setError("");
    setMessage("");

    if (!selectedTemplateA || !selectedTemplateB) {
      setError("Select both templates before comparing.");
      return;
    }

    setComparing(true);
    const rows = buildComparisonFields(selectedTemplateA, selectedTemplateB, equipmentRows);
    setComparisonRows(rows);
    await recordComparisonHistory();
    setComparing(false);
  }

  async function copyIntoNewTjStandard() {
    setError("");
    setMessage("");

    if (!selectedTemplateA) {
      setError("Select Template A to copy.");
      return;
    }

    const defaults = getDefaultProductionProvenance(lookup);
    if (!defaults.sourceId || !defaults.sourceVersionId) {
      setError("Could not resolve the default T&J source and active version.");
      return;
    }

    setCopying(true);

    const suffix = new Date().toISOString().replace(/[:.]/g, "-");
    const copiedName = `${selectedTemplateA.name} - T&J Standard Copy ${suffix}`;

    const payload: TemplateInsert = {
      name: copiedName,
      estimate_type: selectedTemplateA.estimate_type,
      category: selectedTemplateA.category,
      status: selectedTemplateA.status,
      favorite: false,
      active: selectedTemplateA.active,
      crew_size: selectedTemplateA.crew_size,
      production_quantity: selectedTemplateA.production_quantity,
      production_unit: selectedTemplateA.production_unit,
      estimated_labor_hours: selectedTemplateA.estimated_labor_hours,
      setup_time_minutes: selectedTemplateA.setup_time_minutes,
      cleanup_time_minutes: selectedTemplateA.cleanup_time_minutes,
      difficulty: selectedTemplateA.difficulty,
      waste_factor_percent: selectedTemplateA.waste_factor_percent,
      material_yield: selectedTemplateA.material_yield,
      packaging_unit: selectedTemplateA.packaging_unit,
      season: selectedTemplateA.season,
      weather_sensitive: selectedTemplateA.weather_sensitive,
      work_environment: selectedTemplateA.work_environment,
      notes: selectedTemplateA.notes,
      source_id: defaults.sourceId,
      source_version_id: defaults.sourceVersionId,
      source_reference: null,
      external_record_id: selectedTemplateA.external_record_id,
      imported_at: selectedTemplateA.imported_at,
      production_review_status: selectedTemplateA.production_review_status,
      production_reviewed_at: selectedTemplateA.production_reviewed_at,
      production_reviewed_by: selectedTemplateA.production_reviewed_by,
    };

    const { data: insertedTemplate, error: insertError } = await supabase
      .from("production_templates")
      .insert(payload)
      .select("id,name,estimate_type,category,status,favorite,active,crew_size,production_quantity,production_unit,estimated_labor_hours,setup_time_minutes,cleanup_time_minutes,difficulty,waste_factor_percent,material_yield,packaging_unit,season,weather_sensitive,work_environment,notes,source_id,source_version_id,source_reference,production_review_status,production_reviewed_at,production_reviewed_by,external_record_id,imported_at")
      .single();

    if (insertError) {
      setError(`Could not copy template. ${insertError.message}`);
      setCopying(false);
      return;
    }

    const newTemplate = insertedTemplate as TemplateRow;
    const sourceEquipment = equipmentRows.filter((entry) => entry.template_id === selectedTemplateA.id);

    if (sourceEquipment.length > 0) {
      const equipmentPayload: EquipmentInsert[] = sourceEquipment.map((entry) => ({
        template_id: newTemplate.id,
        role: entry.role,
        equipment_name: entry.equipment_name,
        equipment_hours: entry.equipment_hours,
        equipment_quantity: entry.equipment_quantity,
        sort_order: entry.sort_order,
      }));

      const { data: insertedEquipment, error: equipmentError } = await supabase
        .from("production_template_equipment")
        .insert(equipmentPayload)
        .select("id,template_id,role,equipment_name,equipment_hours,equipment_quantity,sort_order");

      if (equipmentError) {
        setError(`Template copied, but equipment rows failed to copy. ${equipmentError.message}`);
        setCopying(false);
        return;
      }

      setEquipmentRows((current) => current.concat((insertedEquipment || []) as EquipmentRow[]));
    }

    setTemplates((current) => [newTemplate, ...current]);
    setMessage(`Copied "${selectedTemplateA.name}" into new T&J standard template "${newTemplate.name}".`);
    setCopying(false);
  }

  const sourceOptions = useMemo(() => {
    return [...sources].sort((a, b) => a.source_name.localeCompare(b.source_name));
  }, [sources]);

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <div className="space-y-3">
        <PageHeader
          title="Production Source Comparison"
          description="Read-only side-by-side comparison across production sources and versions."
        />
        <EstimatesModuleNav />
      </div>

      {message ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{message}</div> : null}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}
      {historyWarning ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-800">{historyWarning}</div> : null}

      {loading ? (
        <DataState message="Loading comparison workspace..." />
      ) : (
        <section className="space-y-6">
          <div className="grid gap-4 xl:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="comparison-side-a">
              <h2 className="text-lg font-semibold text-slate-900">Source A</h2>
              <div className="mt-4 space-y-3">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Source A</span>
                  <select
                    value={sideA.sourceId}
                    onChange={(event) => handleSourceChange("A", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="source-a-select"
                  >
                    <option value="">Select source</option>
                    {sourceOptions.map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.source_name}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Version A</span>
                  <select
                    value={sideA.versionId}
                    onChange={(event) => handleVersionChange("A", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="version-a-select"
                  >
                    <option value="">Select version</option>
                    {(versionsBySource.get(sideA.sourceId) || []).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.version_name}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Template A</span>
                  <select
                    value={sideA.templateId}
                    onChange={(event) => handleTemplateChange("A", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="template-a-select"
                  >
                    <option value="">Select template</option>
                    {getTemplateOptions(sideA).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="comparison-side-b">
              <h2 className="text-lg font-semibold text-slate-900">Source B</h2>
              <div className="mt-4 space-y-3">
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Source B</span>
                  <select
                    value={sideB.sourceId}
                    onChange={(event) => handleSourceChange("B", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="source-b-select"
                  >
                    <option value="">Select source</option>
                    {sourceOptions.map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.source_name}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Version B</span>
                  <select
                    value={sideB.versionId}
                    onChange={(event) => handleVersionChange("B", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="version-b-select"
                  >
                    <option value="">Select version</option>
                    {(versionsBySource.get(sideB.sourceId) || []).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.version_name}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Template B</span>
                  <select
                    value={sideB.templateId}
                    onChange={(event) => handleTemplateChange("B", event.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    data-testid="template-b-select"
                  >
                    <option value="">Select template</option>
                    {getTemplateOptions(sideB).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            </article>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={runComparison}
              disabled={comparing}
              className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              data-testid="run-comparison-button"
            >
              {comparing ? "Comparing..." : "Compare"}
            </button>

            <button
              type="button"
              onClick={copyIntoNewTjStandard}
              disabled={!selectedTemplateA || copying}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              data-testid="copy-into-tj-button"
            >
              {copying ? "Copying..." : "Copy Into New T&J Standard"}
            </button>
          </div>

          {comparisonRows.length === 0 ? (
            <DataState message="Select Source/Version/Template pairs and click Compare to view differences." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="comparison-results-table">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="text-lg font-semibold text-slate-900">Comparison Results</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px]">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Field</th>
                      <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Source A</th>
                      <th className="px-5 py-4 text-left text-sm font-semibold text-slate-700">Source B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisonRows.map((row) => (
                      <tr key={row.label} className="border-t border-slate-200" data-testid={`comparison-row-${row.label.replace(/\s+/g, "-").toLowerCase()}`}>
                        <td className="px-5 py-4 font-semibold text-slate-900">{row.label}</td>
                        <td className={`px-5 py-4 text-slate-700 ${row.different ? "bg-amber-50 font-semibold text-amber-900" : ""}`}>{row.valueA}</td>
                        <td className={`px-5 py-4 text-slate-700 ${row.different ? "bg-amber-50 font-semibold text-amber-900" : ""}`}>{row.valueB}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
