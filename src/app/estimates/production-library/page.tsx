"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { EstimatesModuleNav } from "@/components/estimates-module-nav";
import { PageHeader } from "@/components/page-header";
import { defaultEstimateType, estimateTypes, type EstimateType } from "@/lib/estimate-types";
import {
  getDefaultProductionProvenance,
  loadProductionProvenanceLookup,
  toProductionProvenanceDisplay,
  type ProductionProvenanceLookup,
} from "@/lib/production-provenance";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type TemplateStatus = "Needs Review" | "Active" | "Inactive";

type ProductionTemplateTableRow = Database["public"]["Tables"]["production_templates"]["Row"];

type ProductionTemplateRow = Pick<
  ProductionTemplateTableRow,
  | "id"
  | "estimate_type"
  | "name"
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
  | "updated_at"
> & {
  estimate_type: EstimateType;
  status: TemplateStatus;
  work_environment: "Indoor" | "Outdoor" | "Both";
};

type TemplateEquipmentRow = {
  id: string;
  template_id: string;
  role: "primary" | "secondary" | "additional";
  equipment_name: string;
  equipment_hours: number;
  equipment_quantity: number;
};

type ProductionUnitRow = Pick<
  Database["public"]["Tables"]["production_units"]["Row"],
  "code" | "label"
>;

type DashboardSummary = {
  totalTemplates: number;
  itemsUsingTemplates: number;
  customProfiles: number;
  needsReview: number;
  inactive: number;
};

type EditorDraft = {
  id: string | null;
  name: string;
  category: string;
  status: TemplateStatus;
  favorite: boolean;
  active: boolean;
  crew_size: string;
  production_quantity: string;
  production_unit: string;
  estimated_labor_hours: string;
  setup_time_minutes: string;
  cleanup_time_minutes: string;
  difficulty: string;
  waste_factor_percent: string;
  material_yield: string;
  packaging_unit: string;
  season: string;
  weather_sensitive: boolean;
  work_environment: "Indoor" | "Outdoor" | "Both";
  notes: string;
  source_id: string | null;
  source_version_id: string | null;
  source_reference: string;
  source_name: string;
  source_version_name: string;
  primary_equipment: string;
  secondary_equipment: string;
  equipment_hours: string;
  equipment_quantity: string;
};

const blankDraft: EditorDraft = {
  id: null,
  name: "",
  category: "General",
  status: "Needs Review",
  favorite: false,
  active: true,
  crew_size: "1",
  production_quantity: "1",
  production_unit: "each",
  estimated_labor_hours: "0",
  setup_time_minutes: "0",
  cleanup_time_minutes: "0",
  difficulty: "1",
  waste_factor_percent: "0",
  material_yield: "1",
  packaging_unit: "",
  season: "",
  weather_sensitive: false,
  work_environment: "Outdoor",
  notes: "",
  source_id: null,
  source_version_id: null,
  source_reference: "",
  source_name: "T&J Company Standard",
  source_version_name: "Current Company Standard",
  primary_equipment: "",
  secondary_equipment: "",
  equipment_hours: "0",
  equipment_quantity: "1",
};

function toNumber(value: string, fallback = 0) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return parsed;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString();
}

function validateDraft(draft: EditorDraft) {
  const requiredText = [
    ["Template Name", draft.name],
    ["Category", draft.category],
    ["Production Unit", draft.production_unit],
  ] as const;

  const missing = requiredText.find(([, value]) => !value.trim());
  if (missing) return `${missing[0]} is required.`;

  const checks: Array<[string, number, boolean]> = [
    ["Crew Size", toNumber(draft.crew_size, -1), true],
    ["Production Quantity", toNumber(draft.production_quantity, -1), false],
    ["Estimated Labor Hours", toNumber(draft.estimated_labor_hours, -1), true],
    ["Setup Time", toNumber(draft.setup_time_minutes, -1), true],
    ["Cleanup Time", toNumber(draft.cleanup_time_minutes, -1), true],
    ["Difficulty", toNumber(draft.difficulty, -1), true],
    ["Waste Factor", toNumber(draft.waste_factor_percent, -1), true],
    ["Material Yield", toNumber(draft.material_yield, -1), false],
    ["Equipment Hours", toNumber(draft.equipment_hours, -1), true],
    ["Equipment Quantity", toNumber(draft.equipment_quantity, -1), true],
  ];

  for (const [label, value, allowZero] of checks) {
    if (value < 0 || (!allowZero && value === 0)) {
      return `${label} must be ${allowZero ? "0 or greater" : "greater than 0"}.`;
    }
  }

  return "";
}

function templateToDraft(template: ProductionTemplateRow, equipment: TemplateEquipmentRow[], lookup: ProductionProvenanceLookup) {
  const primary = equipment.find((entry) => entry.role === "primary");
  const secondary = equipment.find((entry) => entry.role === "secondary");
  const totalEquipmentHours = equipment.reduce((sum, entry) => sum + Number(entry.equipment_hours || 0), 0);
  const totalEquipmentQty = equipment.reduce((sum, entry) => sum + Number(entry.equipment_quantity || 0), 0);

  const provenance = toProductionProvenanceDisplay(
    {
      source_id: template.source_id,
      source_version_id: template.source_version_id,
      source_reference: template.source_reference,
    },
    lookup,
  );

  return {
    id: template.id,
    name: template.name,
    category: template.category,
    status: template.status,
    favorite: template.favorite,
    active: template.active,
    crew_size: String(template.crew_size ?? 0),
    production_quantity: String(template.production_quantity ?? 0),
    production_unit: template.production_unit || "each",
    estimated_labor_hours: String(template.estimated_labor_hours ?? 0),
    setup_time_minutes: String(template.setup_time_minutes ?? 0),
    cleanup_time_minutes: String(template.cleanup_time_minutes ?? 0),
    difficulty: String(template.difficulty ?? 1),
    waste_factor_percent: String(template.waste_factor_percent ?? 0),
    material_yield: String(template.material_yield ?? 1),
    packaging_unit: template.packaging_unit || "",
    season: template.season || "",
    weather_sensitive: Boolean(template.weather_sensitive),
    work_environment: template.work_environment || "Outdoor",
    notes: template.notes || "",
    source_id: template.source_id,
    source_version_id: template.source_version_id,
    source_reference: template.source_reference || "",
    source_name: provenance.sourceName,
    source_version_name: provenance.versionName,
    primary_equipment: primary?.equipment_name || "",
    secondary_equipment: secondary?.equipment_name || "",
    equipment_hours: String(totalEquipmentHours),
    equipment_quantity: String(totalEquipmentQty || 1),
  } as EditorDraft;
}

export default function ProductionLibraryPage() {
  const [activeType, setActiveType] = useState<EstimateType>(defaultEstimateType);
  const [templates, setTemplates] = useState<ProductionTemplateRow[]>([]);
  const [equipmentRows, setEquipmentRows] = useState<TemplateEquipmentRow[]>([]);
  const [units, setUnits] = useState<ProductionUnitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TemplateStatus>("all");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorDraft, setEditorDraft] = useState<EditorDraft>(blankDraft);
  const [provenanceLookup, setProvenanceLookup] = useState<ProductionProvenanceLookup>({
    sourcesById: {},
    versionsById: {},
    defaultSourceId: null,
    defaultVersionId: null,
    defaultSourceName: "T&J Company Standard",
    defaultVersionName: "Current Company Standard",
  });

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");
      setMessage("");

      const [templateResult, equipmentResult, unitResult, lookup] = await Promise.all([
        supabase
          .from("production_templates")
          .select("id, estimate_type, name, category, status, favorite, active, crew_size, production_quantity, production_unit, estimated_labor_hours, setup_time_minutes, cleanup_time_minutes, difficulty, waste_factor_percent, material_yield, packaging_unit, season, weather_sensitive, work_environment, notes, source_id, source_version_id, source_reference, updated_at")
          .eq("estimate_type", activeType)
          .order("favorite", { ascending: false })
          .order("updated_at", { ascending: false }),
        supabase
          .from("production_template_equipment")
          .select("id, template_id, role, equipment_name, equipment_hours, equipment_quantity"),
        supabase
          .from("production_units")
          .select("code, label")
          .eq("active", true)
          .order("sort_order", { ascending: true }),
        loadProductionProvenanceLookup(supabase),
      ]);

      if (!active) return;

      if (templateResult.error) {
        setError(`Could not load production templates. ${templateResult.error.message}`);
        setTemplates([]);
      } else {
        setTemplates((templateResult.data ?? []) as ProductionTemplateRow[]);
      }

      setProvenanceLookup(lookup);

      if (equipmentResult.error) {
        setMessage(`Could not load production equipment rows. ${equipmentResult.error.message}`);
        setEquipmentRows([]);
      } else {
        setEquipmentRows((equipmentResult.data ?? []) as TemplateEquipmentRow[]);
      }

      if (unitResult.error) {
        setMessage((current) => current || `Could not load production units. ${unitResult.error.message}`);
        setUnits([]);
      } else {
        setUnits((unitResult.data ?? []) as ProductionUnitRow[]);
      }

      setLoading(false);
    }

    void loadData();

    return () => {
      active = false;
    };
  }, [activeType]);

  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return templates.filter((template) => {
      if (statusFilter !== "all" && template.status !== statusFilter) return false;
      if (!query) return true;
      return [template.name, template.category, template.production_unit, template.notes || ""].some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [search, statusFilter, templates]);

  const summary = useMemo<DashboardSummary>(() => {
    const totalTemplates = templates.length;
    const needsReview = templates.filter((template) => template.status === "Needs Review").length;
    const inactive = templates.filter((template) => !template.active || template.status === "Inactive").length;

    const itemsUsingTemplates = new Set<string>();
    templates.forEach((template) => {
      if (!template.id) return;
      itemsUsingTemplates.add(template.id);
    });

    const customProfiles = 0;

    return {
      totalTemplates,
      itemsUsingTemplates: itemsUsingTemplates.size,
      customProfiles,
      needsReview,
      inactive,
    };
  }, [templates]);

  function openCreateEditor() {
    const defaults = getDefaultProductionProvenance(provenanceLookup);
    setEditorDraft({
      ...blankDraft,
      production_unit: units[0]?.code || "each",
      source_id: defaults.sourceId,
      source_version_id: defaults.sourceVersionId,
      source_name: defaults.sourceName,
      source_version_name: defaults.versionName,
    });
    setEditorOpen(true);
    setMessage("");
  }

  function openEditEditor(template: ProductionTemplateRow) {
    const templateEquipment = equipmentRows.filter((entry) => entry.template_id === template.id);
    setEditorDraft(templateToDraft(template, templateEquipment, provenanceLookup));
    setEditorOpen(true);
    setMessage("");
  }

  async function handleEditorSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const validationMessage = validateDraft(editorDraft);
    if (validationMessage) {
      setMessage(validationMessage);
      return;
    }

    setSaving(true);
    setMessage("");

    const payload = {
      estimate_type: activeType,
      name: editorDraft.name.trim(),
      category: editorDraft.category.trim(),
      status: editorDraft.status,
      favorite: editorDraft.favorite,
      active: editorDraft.active,
      crew_size: toNumber(editorDraft.crew_size),
      production_quantity: toNumber(editorDraft.production_quantity),
      production_unit: editorDraft.production_unit,
      estimated_labor_hours: toNumber(editorDraft.estimated_labor_hours),
      setup_time_minutes: toNumber(editorDraft.setup_time_minutes),
      cleanup_time_minutes: toNumber(editorDraft.cleanup_time_minutes),
      difficulty: toNumber(editorDraft.difficulty),
      waste_factor_percent: toNumber(editorDraft.waste_factor_percent),
      material_yield: toNumber(editorDraft.material_yield),
      packaging_unit: editorDraft.packaging_unit.trim() || null,
      season: editorDraft.season.trim() || null,
      weather_sensitive: editorDraft.weather_sensitive,
      work_environment: editorDraft.work_environment,
      notes: editorDraft.notes.trim() || null,
      source_id: editorDraft.source_id,
      source_version_id: editorDraft.source_version_id,
      source_reference: editorDraft.source_reference.trim() || null,
    };

    const write = editorDraft.id
      ? supabase.from("production_templates").update(payload).eq("id", editorDraft.id).select("id").single()
      : supabase.from("production_templates").insert(payload).select("id").single();

    const { data, error: writeError } = await write;

    if (writeError || !data?.id) {
      setSaving(false);
      setMessage(`Could not save production template. ${writeError?.message || "Unknown error."}`);
      return;
    }

    const templateId = data.id as string;

    const equipmentPayload = [
      {
        template_id: templateId,
        role: "primary" as const,
        equipment_name: editorDraft.primary_equipment.trim(),
        equipment_hours: toNumber(editorDraft.equipment_hours),
        equipment_quantity: toNumber(editorDraft.equipment_quantity),
        sort_order: 10,
      },
      {
        template_id: templateId,
        role: "secondary" as const,
        equipment_name: editorDraft.secondary_equipment.trim(),
        equipment_hours: toNumber(editorDraft.equipment_hours),
        equipment_quantity: toNumber(editorDraft.equipment_quantity),
        sort_order: 20,
      },
    ].filter((entry) => entry.equipment_name);

    const { error: deleteEquipmentError } = await supabase
      .from("production_template_equipment")
      .delete()
      .eq("template_id", templateId);

    if (deleteEquipmentError) {
      setSaving(false);
      setMessage(`Template saved, but equipment rows could not be refreshed. ${deleteEquipmentError.message}`);
      return;
    }

    if (equipmentPayload.length > 0) {
      const { error: equipmentError } = await supabase
        .from("production_template_equipment")
        .insert(equipmentPayload);

      if (equipmentError) {
        setSaving(false);
        setMessage(`Template saved, but equipment rows failed. ${equipmentError.message}`);
        return;
      }
    }

    setSaving(false);
    setEditorOpen(false);
    setMessage("Production template saved.");

    const [templateResult, equipmentResult] = await Promise.all([
      supabase
        .from("production_templates")
        .select("id, estimate_type, name, category, status, favorite, active, crew_size, production_quantity, production_unit, estimated_labor_hours, setup_time_minutes, cleanup_time_minutes, difficulty, waste_factor_percent, material_yield, packaging_unit, season, weather_sensitive, work_environment, notes, source_id, source_version_id, source_reference, updated_at")
        .eq("estimate_type", activeType)
        .order("favorite", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase
        .from("production_template_equipment")
        .select("id, template_id, role, equipment_name, equipment_hours, equipment_quantity"),
    ]);

    if (!templateResult.error) {
      setTemplates((templateResult.data ?? []) as ProductionTemplateRow[]);
    }

    if (!equipmentResult.error) {
      setEquipmentRows((equipmentResult.data ?? []) as TemplateEquipmentRow[]);
    }
  }

  async function toggleFavorite(template: ProductionTemplateRow) {
    const { error: updateError } = await supabase
      .from("production_templates")
      .update({ favorite: !template.favorite })
      .eq("id", template.id);

    if (updateError) {
      setMessage(`Could not update favorite state. ${updateError.message}`);
      return;
    }

    setTemplates((current) => current.map((entry) => entry.id === template.id ? { ...entry, favorite: !entry.favorite } : entry));
  }

  async function toggleActive(template: ProductionTemplateRow) {
    const nextActive = !template.active;
    const nextStatus: TemplateStatus = nextActive ? (template.status === "Inactive" ? "Needs Review" : template.status) : "Inactive";

    const { error: updateError } = await supabase
      .from("production_templates")
      .update({ active: nextActive, status: nextStatus })
      .eq("id", template.id);

    if (updateError) {
      setMessage(`Could not update template status. ${updateError.message}`);
      return;
    }

    setTemplates((current) => current.map((entry) => entry.id === template.id ? { ...entry, active: nextActive, status: nextStatus } : entry));
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Production Library" description="Manage production templates, labor assumptions, and equipment planning profiles." />
      <EstimatesModuleNav />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ["Total Templates", String(summary.totalTemplates)],
          ["Items Using Templates", String(summary.itemsUsingTemplates)],
          ["Custom Profiles", String(summary.customProfiles)],
          ["Needs Review", String(summary.needsReview)],
          ["Inactive", String(summary.inactive)],
        ].map(([label, value]) => (
          <article key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type</span>
            <select
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={activeType}
              onChange={(event) => setActiveType(event.target.value as EstimateType)}
            >
              {estimateTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span>
            <select
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "all" | TemplateStatus)}
            >
              <option value="all">All</option>
              <option value="Needs Review">Needs Review</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </label>

          <label className="grow space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search</span>
            <input
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search templates, category, notes, or production unit"
            />
          </label>

          <button
            type="button"
            onClick={openCreateEditor}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + New Template
          </button>
        </div>
      </section>

      {message ? <DataState message={message} /> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {loading ? <DataState message="Loading production templates..." /> : null}
        {!loading && error ? <DataState message={`Production Library unavailable: ${error}`} /> : null}
        {!loading && !error ? <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Crew</th>
                <th className="px-3 py-2">Equipment</th>
                <th className="px-3 py-2">Production Rate</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Favorite</th>
                <th className="px-3 py-2">Last Updated</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredTemplates.map((template) => {
                const templateEquipment = equipmentRows.filter((entry) => entry.template_id === template.id);
                const primary = templateEquipment.find((entry) => entry.role === "primary")?.equipment_name || "-";
                const secondary = templateEquipment.find((entry) => entry.role === "secondary")?.equipment_name || "-";
                const provenance = toProductionProvenanceDisplay(
                  {
                    source_id: template.source_id,
                    source_version_id: template.source_version_id,
                    source_reference: template.source_reference,
                  },
                  provenanceLookup,
                );
                return (
                  <tr key={template.id} className="bg-white hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-slate-900">
                      <p>{template.name}</p>
                      <p className="mt-1 text-xs font-normal text-slate-500">Source: {provenance.sourceName} · Version: {provenance.versionName}{provenance.reference ? ` · Ref: ${provenance.reference}` : ""}</p>
                    </td>
                    <td className="px-3 py-2">{template.category}</td>
                    <td className="px-3 py-2">{Number(template.crew_size || 0)}</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{primary}{secondary !== "-" ? ` + ${secondary}` : ""}</td>
                    <td className="px-3 py-2">{Number(template.production_quantity || 0)} {template.production_unit}</td>
                    <td className="px-3 py-2">{template.status}</td>
                    <td className="px-3 py-2">{template.favorite ? "Yes" : "No"}</td>
                    <td className="px-3 py-2">{formatDate(template.updated_at)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50" onClick={() => openEditEditor(template)}>Edit</button>
                        <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50" onClick={() => void toggleFavorite(template)}>{template.favorite ? "Unfavorite" : "Favorite"}</button>
                        <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold hover:bg-slate-50" onClick={() => void toggleActive(template)}>{template.active ? "Deactivate" : "Activate"}</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredTemplates.length === 0 ? <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-sm text-slate-500">No production templates found for current filters.</td>
              </tr> : null}
            </tbody>
          </table>
        </div> : null}
      </section>

      {editorOpen ? <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{editorDraft.id ? "Edit Production Template" : "Create Production Template"}</h2>
          <button type="button" className="rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50" onClick={() => setEditorOpen(false)}>Close</button>
        </div>

        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => void handleEditorSubmit(event)}>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Template Name</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.name} onChange={(event) => setEditorDraft((current) => ({ ...current, name: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.category} onChange={(event) => setEditorDraft((current) => ({ ...current, category: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span>
            <select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.status} onChange={(event) => setEditorDraft((current) => ({ ...current, status: event.target.value as TemplateStatus }))}>
              <option value="Needs Review">Needs Review</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Source</span>
            <input className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700" value={editorDraft.source_name} readOnly />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Version</span>
            <input className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700" value={editorDraft.source_version_name} readOnly />
          </label>

          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Reference</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-700"
              value={editorDraft.source_reference || ""}
              placeholder="No source reference"
              readOnly
            />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Crew Size</span>
            <input type="number" min="0" step="0.01" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.crew_size} onChange={(event) => setEditorDraft((current) => ({ ...current, crew_size: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Quantity</span>
            <input type="number" min="0.001" step="0.001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.production_quantity} onChange={(event) => setEditorDraft((current) => ({ ...current, production_quantity: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Unit</span>
            <select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.production_unit} onChange={(event) => setEditorDraft((current) => ({ ...current, production_unit: event.target.value }))}>
              {units.map((unit) => <option key={unit.code} value={unit.code}>{unit.label}</option>)}
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimated Labor Hours</span>
            <input type="number" min="0" step="0.001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.estimated_labor_hours} onChange={(event) => setEditorDraft((current) => ({ ...current, estimated_labor_hours: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Setup Time (minutes)</span>
            <input type="number" min="0" step="0.01" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.setup_time_minutes} onChange={(event) => setEditorDraft((current) => ({ ...current, setup_time_minutes: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cleanup Time (minutes)</span>
            <input type="number" min="0" step="0.01" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.cleanup_time_minutes} onChange={(event) => setEditorDraft((current) => ({ ...current, cleanup_time_minutes: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Difficulty</span>
            <input type="number" min="0" step="0.01" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.difficulty} onChange={(event) => setEditorDraft((current) => ({ ...current, difficulty: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Waste Factor %</span>
            <input type="number" min="0" step="0.01" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.waste_factor_percent} onChange={(event) => setEditorDraft((current) => ({ ...current, waste_factor_percent: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Material Yield</span>
            <input type="number" min="0.0001" step="0.0001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.material_yield} onChange={(event) => setEditorDraft((current) => ({ ...current, material_yield: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Packaging Unit</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.packaging_unit} onChange={(event) => setEditorDraft((current) => ({ ...current, packaging_unit: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Primary Equipment</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.primary_equipment} onChange={(event) => setEditorDraft((current) => ({ ...current, primary_equipment: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Secondary Equipment</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.secondary_equipment} onChange={(event) => setEditorDraft((current) => ({ ...current, secondary_equipment: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Hours</span>
            <input type="number" min="0" step="0.001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.equipment_hours} onChange={(event) => setEditorDraft((current) => ({ ...current, equipment_hours: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Quantity</span>
            <input type="number" min="0" step="0.001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.equipment_quantity} onChange={(event) => setEditorDraft((current) => ({ ...current, equipment_quantity: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Season</span>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.season} onChange={(event) => setEditorDraft((current) => ({ ...current, season: event.target.value }))} />
          </label>

          <label className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Indoor/Outdoor</span>
            <select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={editorDraft.work_environment} onChange={(event) => setEditorDraft((current) => ({ ...current, work_environment: event.target.value as "Indoor" | "Outdoor" | "Both" }))}>
              <option value="Indoor">Indoor</option>
              <option value="Outdoor">Outdoor</option>
              <option value="Both">Both</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={editorDraft.weather_sensitive} onChange={(event) => setEditorDraft((current) => ({ ...current, weather_sensitive: event.target.checked }))} />
            Weather Sensitive
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={editorDraft.favorite} onChange={(event) => setEditorDraft((current) => ({ ...current, favorite: event.target.checked }))} />
            Favorite
          </label>

          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={editorDraft.active} onChange={(event) => setEditorDraft((current) => ({ ...current, active: event.target.checked }))} />
            Active
          </label>

          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</span>
            <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" rows={3} value={editorDraft.notes} onChange={(event) => setEditorDraft((current) => ({ ...current, notes: event.target.value }))} />
          </label>

          <div className="md:col-span-2 flex flex-wrap justify-end gap-2">
            <button type="button" className="rounded border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50" onClick={() => setEditorOpen(false)}>Cancel</button>
            <button type="submit" className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60" disabled={saving}>{saving ? "Saving..." : "Save Template"}</button>
          </div>
        </form>
      </section> : null}
    </div>
  );
}
