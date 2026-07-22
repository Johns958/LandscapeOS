"use client";

import { FormEvent, Fragment, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PricingLibraryReviewModal } from "@/components/estimates/pricing-library-review-modal";
import { defaultEstimateType, estimateTypes, isEstimateType, normalizeEstimateType, type EstimateType } from "@/lib/estimate-types";
import { loadProductionProvenanceLookup, toProductionProvenanceDisplay, type ProductionProvenanceLookup } from "@/lib/production-provenance";
import { buildPricingLibrarySearchQuery, matchPricingLibraryByComposite, searchPricingLibraryItems, type PricingLibraryDraft, type PricingLibrarySearchRow } from "@/lib/pricing-library";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type Option = { id: string; label: string; customer_id?: string };
export type EstimateItem = {
  id?: string;
  item_code?: string | null;
  category: string;
  description: string;
  quantity: number;
  unit: string;
  material_cost: number;
  labor_hours: number;
  labor_rate: number;
  equipment_cost: number;
  unit_price: number;
  unit_cost?: number | null;
  markup_percent?: number | null;
  supplier?: string | null;
  manufacturer?: string | null;
  product_number?: string | null;
  production_profile_mode?: "none" | "template" | "custom" | null;
  production_template_id?: string | null;
  production_template_name_snapshot?: string | null;
  production_quantity?: number | null;
  production_unit?: string | null;
  production_days?: number | null;
  production_required_crews?: number | null;
  production_setup_time_minutes?: number | null;
  production_cleanup_time_minutes?: number | null;
  production_estimated_labor_hours?: number | null;
  production_labor_hours_per_unit?: number | null;
  production_equipment_hours?: number | null;
  production_equipment_quantity?: number | null;
  production_primary_equipment?: string | null;
  production_secondary_equipment?: string | null;
  production_waste_factor_percent?: number | null;
  production_material_yield?: number | null;
  production_packaging_unit?: string | null;
  production_season?: string | null;
  production_weather_sensitive?: boolean | null;
  production_work_environment?: string | null;
  production_notes?: string | null;
  pricing_library_item_id?: string | null;
  review_state?: "linked" | "needs_review" | "estimate_only" | "resolved";
};

type ProductionProjectionRow = {
  profile_mode: "none" | "template" | "custom" | null;
  template_id: string | null;
  template_name: string | null;
  input_quantity: number | null;
  crew_size: number | null;
  production_quantity: number | null;
  production_unit: string | null;
  production_days: number | null;
  required_crews: number | null;
  estimated_labor_hours: number | null;
  labor_hours_per_unit: number | null;
  setup_time_minutes: number | null;
  cleanup_time_minutes: number | null;
  equipment_hours: number | null;
  equipment_quantity: number | null;
  total_equipment_hours: number | null;
  primary_equipment: string | null;
  secondary_equipment: string | null;
  waste_factor_percent: number | null;
  material_yield: number | null;
  effective_material_quantity: number | null;
  packaging_unit: string | null;
  season: string | null;
  weather_sensitive: boolean | null;
  work_environment: string | null;
  notes: string | null;
};

type ProductionRpcResult = ProductionProjectionRow | ProductionProjectionRow[] | null | undefined;

function getProductionProjectionRow(data: ProductionRpcResult) {
  if (Array.isArray(data)) {
    const row = data[0];
    return row && typeof row === "object" ? normalizeProductionProjectionRow(row as Record<string, unknown>) : null;
  }

  return data && typeof data === "object" ? normalizeProductionProjectionRow(data as Record<string, unknown>) : null;
}

function logProductionRpcError(rpcName: string, itemId: string | null | undefined, quantity: number, error: { code?: string | null; message?: string | null; details?: string | null; hint?: string | null } | null | undefined) {
  if (process.env.NODE_ENV !== "development") return;
  console.error("[production-rpc]", {
    rpcName,
    itemId,
    quantity,
    code: error?.code ?? null,
    message: error?.message ?? null,
    details: error?.details ?? null,
    hint: error?.hint ?? null,
  });
}

export type InitialEstimate = {
  id: string;
  customer_id: string | null;
  property_id: string | null;
  estimate_number: string | null;
  project_name: string;
  project_type: string | null;
  status: string;
  estimate_type?: EstimateType | null;
  overhead_percent: number;
  profit_percent: number;
  tax_percent: number;
  valid_until: string | null;
  notes: string | null;
  items: EstimateItem[];
};

type DuplicateTrigger = "manual_add" | "autocomplete" | "pricing_panel";
type DuplicatePrompt = {
  trigger: DuplicateTrigger;
  sourceIndex: number;
  existingIndex: number;
  pricingItem?: PricingLibrarySearchRow;
};

type UpsertPricingLibraryItemResult = Database["public"]["Functions"]["upsert_pricing_library_item"]["Returns"][number];
type UpsertPricingLibraryItemArgs = Database["public"]["Functions"]["upsert_pricing_library_item"]["Args"];

const statuses = ["Draft", "Sent", "Approved", "Declined", "Converted"];
const blankItem = (): EstimateItem => ({ category: "Service", description: "", quantity: 1, unit: "each", material_cost: 0, labor_hours: 0, labor_rate: 0, equipment_cost: 0, unit_price: 0, unit_cost: null, markup_percent: null, supplier: null, manufacturer: null, product_number: null, pricing_library_item_id: null, review_state: undefined });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const defaultEstimateTypeValue = defaultEstimateType;

function lineTotal(item: EstimateItem) {
  const directCost = item.material_cost + item.labor_hours * item.labor_rate + item.equipment_cost;
  return (item.unit_price > 0 ? item.unit_price : directCost) * item.quantity;
}

function parseManufacturerAndProduct(value: string | null | undefined) {
  const text = String(value || "").trim();
  if (!text) return { manufacturer: "", productNumber: "" };

  const split = text.split("|").map((entry) => entry.trim()).filter(Boolean);
  if (split.length >= 2) {
    return { manufacturer: split[0], productNumber: split.slice(1).join(" | ") };
  }

  return { manufacturer: text, productNumber: "" };
}

function estimateItemToPricingDraft(item: EstimateItem): PricingLibraryDraft {
  return {
    estimate_type: defaultEstimateTypeValue,
    service: item.category,
    description: item.description,
    specification: item.unit,
    unit: item.unit,
    material_cost_per_unit: item.material_cost,
    labor_hours_per_unit: item.labor_hours,
    labor_rate: item.labor_rate,
    equipment_cost_per_unit: item.equipment_cost,
    unit_price: item.unit_price,
    supplier: "",
    manufacturer: "",
  };
}

function applyPricingItem(item: EstimateItem, pricingItem: PricingLibrarySearchRow): EstimateItem {
  const materialCost = Number(pricingItem.material_cost_per_unit || 0);
  const laborHours = Number(pricingItem.labor_hours_per_unit || 0);
  const laborRate = Number(pricingItem.labor_rate || 0);
  const equipmentCost = Number(pricingItem.equipment_cost_per_unit || 0);
  const directUnitCost = materialCost + (laborHours * laborRate) + equipmentCost;
  const unitPrice = Number(pricingItem.unit_price || 0);
  const markupPercent = directUnitCost > 0 ? Number((((unitPrice - directUnitCost) / directUnitCost) * 100).toFixed(2)) : null;
  const { manufacturer, productNumber } = parseManufacturerAndProduct(pricingItem.manufacturer);

  return {
    ...item,
    category: pricingItem.service || item.category,
    description: pricingItem.description || item.description,
    unit: pricingItem.specification || pricingItem.unit || item.unit,
    material_cost: materialCost,
    labor_hours: laborHours,
    labor_rate: laborRate,
    equipment_cost: equipmentCost,
    unit_price: unitPrice,
    unit_cost: directUnitCost,
    markup_percent: markupPercent,
    supplier: pricingItem.supplier || null,
    manufacturer: manufacturer || null,
    product_number: productNumber || null,
    item_code: pricingItem.item_code || null,
    pricing_library_item_id: pricingItem.id,
    review_state: "linked",
  };
}

function applyProductionProjection(item: EstimateItem, projection: ProductionProjectionRow | null | undefined): EstimateItem {
  if (!projection) return item;

  return {
    ...item,
    labor_hours: Number(projection.labor_hours_per_unit ?? item.labor_hours ?? 0),
    production_profile_mode: projection.profile_mode,
    production_template_id: projection.template_id,
    production_template_name_snapshot: projection.template_name,
    production_quantity: projection.production_quantity,
    production_unit: projection.production_unit,
    production_days: projection.production_days,
    production_required_crews: projection.required_crews,
    production_setup_time_minutes: projection.setup_time_minutes,
    production_cleanup_time_minutes: projection.cleanup_time_minutes,
    production_estimated_labor_hours: projection.estimated_labor_hours,
    production_labor_hours_per_unit: projection.labor_hours_per_unit,
    production_equipment_hours: projection.total_equipment_hours,
    production_equipment_quantity: projection.equipment_quantity,
    production_primary_equipment: projection.primary_equipment,
    production_secondary_equipment: projection.secondary_equipment,
    production_waste_factor_percent: projection.waste_factor_percent,
    production_material_yield: projection.material_yield,
    production_packaging_unit: projection.packaging_unit,
    production_season: projection.season,
    production_weather_sensitive: projection.weather_sensitive,
    production_work_environment: projection.work_environment,
    production_notes: projection.notes,
  };
}

function normalizeProductionProjectionRow(row: Record<string, unknown>): ProductionProjectionRow {
  const read = (key: string) => row[key];

  return {
    profile_mode: (read("profile_mode") as ProductionProjectionRow["profile_mode"]) ?? null,
    template_id: (read("template_id") as string | null) ?? null,
    template_name: (read("template_name") as string | null) ?? null,
    input_quantity: (read("input_quantity") as number | null) ?? null,
    crew_size: (read("crew_size") as number | null) ?? null,
    production_quantity: (read("production_quantity") as number | null) ?? null,
    production_unit: (read("production_unit") as string | null) ?? null,
    production_days: (read("production_days") as number | null) ?? null,
    required_crews: (read("required_crews") as number | null) ?? null,
    estimated_labor_hours: (read("estimated_labor_hours") as number | null) ?? null,
    labor_hours_per_unit: (read("labor_hours_per_unit") as number | null) ?? null,
    setup_time_minutes: (read("setup_time_minutes") as number | null) ?? null,
    cleanup_time_minutes: (read("cleanup_time_minutes") as number | null) ?? null,
    equipment_hours: (read("equipment_hours") as number | null) ?? null,
    equipment_quantity: (read("equipment_quantity") as number | null) ?? null,
    total_equipment_hours: (read("total_equipment_hours") as number | null) ?? null,
    primary_equipment: (read("primary_equipment") as string | null) ?? null,
    secondary_equipment: (read("secondary_equipment") as string | null) ?? null,
    waste_factor_percent: (read("waste_factor_percent") as number | null) ?? null,
    material_yield: (read("material_yield") as number | null) ?? null,
    effective_material_quantity: (read("effective_material_quantity") as number | null) ?? null,
    packaging_unit: (read("packaging_unit") as string | null) ?? null,
    season: (read("season") as string | null) ?? null,
    weather_sensitive: (read("weather_sensitive") as boolean | null) ?? null,
    work_environment: (read("work_environment") as string | null) ?? null,
    notes: (read("notes") as string | null) ?? null,
  };
}

function scoreAutocompleteMatch(row: PricingLibrarySearchRow, query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery) return 0;

  const itemCode = (row.item_code || "").toLowerCase();
  const itemCodeAlnum = itemCode.replace(/[^a-z0-9]/g, "");
  const queryAlnum = normalizedQuery.replace(/[^a-z0-9]/g, "");
  const itemCodeDigits = itemCode.replace(/[^0-9]/g, "").replace(/^0+/, "") || "0";
  const queryDigits = normalizedQuery.replace(/[^0-9]/g, "").replace(/^0+/, "") || "0";
  const item = (row.service || "").toLowerCase();
  const description = (row.description || "").toLowerCase();
  const size = (row.specification || "").toLowerCase();
  const unit = (row.unit || "").toLowerCase();
  const supplier = (row.supplier || "").toLowerCase();
  const manufacturer = (row.manufacturer || "").toLowerCase();
  const { productNumber } = parseManufacturerAndProduct(row.manufacturer);
  const product = productNumber.toLowerCase();

  if (itemCode && itemCode === normalizedQuery) return 1600;
  if (itemCodeAlnum && itemCodeAlnum === queryAlnum) return 1560;
  if (itemCodeDigits && queryDigits && itemCodeDigits === queryDigits) return 1500;
  if (itemCode && itemCode.includes(normalizedQuery)) return 1350;
  if (item === normalizedQuery) return 1200;
  if (item.startsWith(normalizedQuery)) return 1000;
  if (item.includes(normalizedQuery)) return 800;
  if (description.startsWith(normalizedQuery)) return 620;
  if (description.includes(normalizedQuery)) return 540;
  if (size.includes(normalizedQuery)) return 460;
  if (supplier.includes(normalizedQuery)) return 420;
  if (manufacturer.includes(normalizedQuery)) return 400;
  if (product.includes(normalizedQuery)) return 390;
  if (unit.includes(normalizedQuery)) return 360;
  return 0;
}

function lineHasEnoughInfo(item: EstimateItem) {
  return Boolean(item.category.trim() && item.description.trim() && item.unit.trim());
}

function normalizeDuplicateText(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase();
}

function duplicateSignature(item: EstimateItem) {
  const normalizedItem = normalizeDuplicateText(item.category);
  const normalizedDescription = normalizeDuplicateText(item.description);
  const normalizedSize = normalizeDuplicateText(item.unit);
  const normalizedUnit = normalizeDuplicateText(item.unit);
  return `${normalizedItem}||${normalizedDescription}||${normalizedSize}||${normalizedUnit}`;
}

type LineStatus = "linked" | "estimate_only" | "needs_review" | "none";
type WorkspaceTab = "workspace" | "line-items" | "pricing" | "review" | "notes" | "print";
type DetailsTab = "General" | "Pricing" | "Production" | "Suppliers" | "Cost History" | "Attachments";
type WorkspaceCategoryFilter = "all" | "service" | "material" | "labor" | "equipment";
type WorkspaceEditableColumn = "quantity" | "description" | "unit" | "unit_price" | "notes";
type WorkspaceStatus = "complete" | "missing_production" | "missing_supplier" | "missing_cost";
type ProductionTemplateLookupRow = Pick<
  Database["public"]["Tables"]["production_templates"]["Row"],
  "id" | "source_id" | "source_version_id"
>;

const workspaceTabs: Array<{ id: WorkspaceTab; label: string }> = [
  { id: "workspace", label: "Workspace" },
  { id: "line-items", label: "Line Items" },
  { id: "pricing", label: "Pricing" },
  { id: "review", label: "Review" },
  { id: "notes", label: "Notes" },
  { id: "print", label: "Print" },
];

const STICKY_TAB_TOP = 96;
const STICKY_ADD_ITEM_TOP = 156;
const STICKY_ACTIVE_ITEM_TOP = 276;
const WORKSPACE_ROW_HEIGHT = 54;
const WORKSPACE_VIEWPORT_HEIGHT = 420;
const WORKSPACE_OVERSCAN = 6;
const WORKSPACE_EDITABLE_COLUMNS: WorkspaceEditableColumn[] = ["quantity", "description", "unit", "unit_price", "notes"];
const detailsTabs: DetailsTab[] = ["General", "Pricing", "Production", "Suppliers", "Cost History", "Attachments"];

function getLineStatus(item: EstimateItem): LineStatus {
  if (item.pricing_library_item_id) return "linked";
  if (item.review_state === "estimate_only") return "estimate_only";
  if (lineHasEnoughInfo(item)) return "needs_review";
  return "none";
}

function lineNeedsReview(item: EstimateItem) {
  return getLineStatus(item) === "needs_review";
}

function hasLineResolution(item: EstimateItem) {
  const status = getLineStatus(item);
  return status === "linked" || status === "estimate_only";
}

function friendlyError(message: string, action: string) {
  if (/fetch failed|network/i.test(message)) return `Could not ${action}. Check your internet connection and try again.`;
  if (/foreign key/i.test(message)) return `Could not ${action} because a related customer or property is no longer available.`;
  if (/duplicate|unique/i.test(message)) return "That estimate number is already in use. Choose a different number.";
  return `Could not ${action}. ${message}`;
}

export function EstimateForm({ initial, defaultCustomerId = "" }: { initial?: InitialEstimate; defaultCustomerId?: string }) {
  const router = useRouter();
  const [customers, setCustomers] = useState<Option[]>([]);
  const [properties, setProperties] = useState<Option[]>([]);
  const [customerId, setCustomerId] = useState(initial?.customer_id ?? defaultCustomerId);
  const [propertyId, setPropertyId] = useState(initial?.property_id ?? "");
  const [items, setItems] = useState<EstimateItem[]>(initial?.items?.length ? initial.items : [blankItem()]);
  const [estimateType] = useState<EstimateType>(defaultEstimateTypeValue);
  const [status, setStatus] = useState(initial?.status ?? "Draft");
  const [overheadPercent, setOverheadPercent] = useState(Number(initial?.overhead_percent ?? 10));
  const [profitPercent, setProfitPercent] = useState(Number(initial?.profit_percent ?? 20));
  const [taxPercent, setTaxPercent] = useState(Number(initial?.tax_percent ?? 0));
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [activeLineIndex, setActiveLineIndex] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLineIndex, setReviewLineIndex] = useState<number | null>(null);
  const [reviewDraft, setReviewDraft] = useState<PricingLibraryDraft>(estimateItemToPricingDraft(blankItem()));
  const [reviewSimilarItems, setReviewSimilarItems] = useState<PricingLibrarySearchRow[]>([]);
  const [reviewStage, setReviewStage] = useState<"form" | "duplicates">("form");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [productionBusyIndex, setProductionBusyIndex] = useState<number | null>(null);
  const [lineAutocompleteResults, setLineAutocompleteResults] = useState<Record<number, PricingLibrarySearchRow[]>>({});
  const [lineAutocompleteOpen, setLineAutocompleteOpen] = useState<Record<number, boolean>>({});
  const [lineAutocompleteLoading, setLineAutocompleteLoading] = useState<Record<number, boolean>>({});
  const [lineAutocompleteHighlight, setLineAutocompleteHighlight] = useState<Record<number, number>>({});
  const [lineAutocompleteQuery, setLineAutocompleteQuery] = useState<Record<number, string>>({});
  const [showNeedsReviewItems, setShowNeedsReviewItems] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("workspace");
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("General");
  const [workspaceCategory, setWorkspaceCategory] = useState<WorkspaceCategoryFilter>("all");
  const [workspaceScrollTop, setWorkspaceScrollTop] = useState(0);
  const [selectedLineIndexes, setSelectedLineIndexes] = useState<number[]>([0]);
  const [expandedLineIndexes, setExpandedLineIndexes] = useState<number[]>([]);
  const [workspaceClipboardLine, setWorkspaceClipboardLine] = useState<EstimateItem | null>(null);
  const [workspaceContextMenu, setWorkspaceContextMenu] = useState<{ x: number; y: number; rowIndex: number } | null>(null);
  const [productionLookup, setProductionLookup] = useState<ProductionProvenanceLookup>({
    sourcesById: {},
    versionsById: {},
    defaultSourceId: null,
    defaultVersionId: null,
    defaultSourceName: "T&J Company Standard",
    defaultVersionName: "Current Company Standard",
  });
  const [productionTemplateById, setProductionTemplateById] = useState<Record<string, ProductionTemplateLookupRow>>({});
  const [duplicatePrompt, setDuplicatePrompt] = useState<DuplicatePrompt | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const workspaceCellRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const workspaceGridViewportRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const lineAutocompleteTimers = useRef<Record<number, ReturnType<typeof setTimeout> | undefined>>({});

  const legacyProjectType = useMemo(() => {
    const projectType = initial?.project_type;
    if (!projectType || projectType === "Landscape") return "";
    return isEstimateType(projectType) ? "" : projectType;
  }, [initial?.project_type]);

  const selectedProjectType = useMemo(() => {
    if (legacyProjectType) return legacyProjectType;
    return normalizeEstimateType(initial?.project_type ?? initial?.estimate_type ?? defaultEstimateTypeValue);
  }, [initial?.project_type, initial?.estimate_type, legacyProjectType]);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name"),
      supabase.from("properties").select("id,property_name,customer_id").order("property_name"),
    ]).then(([customerResult, propertyResult]) => {
      if (!active) return;
      const loadError = customerResult.error ?? propertyResult.error;
      if (loadError) setMessage(friendlyError(loadError.message, "load customers and properties"));
      setCustomers((customerResult.data ?? []).map((row) => ({ id: row.id, label: row.company_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || "Unnamed customer" })));
      setProperties((propertyResult.data ?? []).map((row) => ({ id: row.id, label: row.property_name || "Unnamed property", customer_id: row.customer_id ?? undefined })));
      setLoadingOptions(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!reviewOpen || reviewLineIndex === null) return;

    const query = buildPricingLibrarySearchQuery(reviewDraft);
    if (!query.trim()) return;

    let active = true;
    const timer = setTimeout(() => {
      setReviewLoading(true);
      searchPricingLibraryItems({ estimateType, query, activeFilter: "all", includeNeedsReview: showNeedsReviewItems, quickFilter: "all", limit: 6 }).then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setReviewSimilarItems([]);
          setReviewMessage(`Could not search the Pricing Library. ${error.message}`);
          setReviewLoading(false);
          return;
        }

        const rows = ((data ?? []) as PricingLibrarySearchRow[]);
        const candidates = rows.map((row) => ({ id: row.id, service: row.service, description: row.description, specification: row.specification, unit: row.unit }));
        const match = matchPricingLibraryByComposite({ service: reviewDraft.service, description: reviewDraft.description, specification: reviewDraft.specification, unit: reviewDraft.unit }, candidates, { estimateType });
        const rankedIds = [...match.exact.map((entry) => entry.candidate.id), ...match.possible.map((entry) => entry.candidate.id)];
        const rowMap = new Map(rows.map((row) => [row.id, row]));
        const ranked = rankedIds
          .map((id) => rowMap.get(id))
          .filter(Boolean) as PricingLibrarySearchRow[];
        setReviewSimilarItems(ranked);
        setReviewLoading(false);
      });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [estimateType, reviewDraft, reviewLineIndex, reviewOpen, showNeedsReviewItems]);

  useEffect(() => () => {
    Object.values(lineAutocompleteTimers.current).forEach((timer) => {
      if (timer) clearTimeout(timer);
    });
  }, []);

  useEffect(() => {
    let active = true;

    loadProductionProvenanceLookup(supabase).then((lookup) => {
      if (!active) return;
      setProductionLookup(lookup);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const templateIds = Array.from(new Set(items.map((item) => item.production_template_id).filter((value): value is string => Boolean(value))));

    if (templateIds.length === 0) {
      queueMicrotask(() => {
        if (active) setProductionTemplateById({});
      });
      return () => {
        active = false;
      };
    }

    supabase
      .from("production_templates")
      .select("id,source_id,source_version_id")
      .in("id", templateIds)
      .then((result) => {
        if (!active || result.error) return;
        const map: Record<string, ProductionTemplateLookupRow> = {};
        for (const row of (result.data || []) as ProductionTemplateLookupRow[]) {
          map[row.id] = row;
        }
        setProductionTemplateById(map);
      });

    return () => {
      active = false;
    };
  }, [items]);

  const availableProperties = properties.filter((property) => !customerId || property.customer_id === customerId);
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + lineTotal(item), 0), [items]);
  const materialTotal = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.material_cost || 0) * Number(item.quantity || 0)), 0),
    [items],
  );
  const laborTotal = useMemo(
    () => items.reduce((sum, item) => sum + ((Number(item.labor_hours || 0) * Number(item.labor_rate || 0)) * Number(item.quantity || 0)), 0),
    [items],
  );
  const overheadAmount = subtotal * overheadPercent / 100;
  const profitAmount = (subtotal + overheadAmount) * profitPercent / 100;
  const taxAmount = (subtotal + overheadAmount + profitAmount) * taxPercent / 100;
  const total = subtotal + overheadAmount + profitAmount + taxAmount;
  const unresolvedLines = useMemo(() => items.map((item, index) => ({ item, index })).filter(({ item }) => lineNeedsReview(item)), [items]);
  const printRoute = initial?.id ? `/estimates/${initial.id}/print` : "";
  const hasUnsavedChanges = useMemo(() => {
    if (!initial?.id) {
      return Boolean(customerId || propertyId || items.length > 1 || (items[0] && lineHasEnoughInfo(items[0])));
    }

    const initialSnapshot = JSON.stringify({
      customerId: initial.customer_id ?? "",
      propertyId: initial.property_id ?? "",
      status: initial.status ?? "Draft",
      overheadPercent: Number(initial.overhead_percent ?? 10),
      profitPercent: Number(initial.profit_percent ?? 20),
      taxPercent: Number(initial.tax_percent ?? 0),
      items: (initial.items ?? []).map((item) => ({
        category: item.category,
        description: item.description,
        quantity: Number(item.quantity || 0),
        unit: item.unit,
        material_cost: Number(item.material_cost || 0),
        labor_hours: Number(item.labor_hours || 0),
        labor_rate: Number(item.labor_rate || 0),
        equipment_cost: Number(item.equipment_cost || 0),
        unit_price: Number(item.unit_price || 0),
        pricing_library_item_id: item.pricing_library_item_id || null,
      })),
    });

    const currentSnapshot = JSON.stringify({
      customerId,
      propertyId,
      status,
      overheadPercent,
      profitPercent,
      taxPercent,
      items: items.map((item) => ({
        category: item.category,
        description: item.description,
        quantity: Number(item.quantity || 0),
        unit: item.unit,
        material_cost: Number(item.material_cost || 0),
        labor_hours: Number(item.labor_hours || 0),
        labor_rate: Number(item.labor_rate || 0),
        equipment_cost: Number(item.equipment_cost || 0),
        unit_price: Number(item.unit_price || 0),
        pricing_library_item_id: item.pricing_library_item_id || null,
      })),
    });

    return initialSnapshot !== currentSnapshot;
  }, [
    customerId,
    propertyId,
    status,
    overheadPercent,
    profitPercent,
    taxPercent,
    items,
    initial,
  ]);

  const selectedItem = items[activeLineIndex] || items[0] || blankItem();
  const selectedItemIndex = items[activeLineIndex] ? activeLineIndex : 0;

  const equipmentTotal = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.equipment_cost || 0) * Number(item.quantity || 0)), 0),
    [items],
  );
  const subcontractTotal = 0;
  const directCostTotal = materialTotal + laborTotal + equipmentTotal + subcontractTotal;
  const sellingPrice = subtotal + overheadAmount + profitAmount;
  const marginPercent = sellingPrice > 0 ? ((sellingPrice - directCostTotal) / sellingPrice) * 100 : 0;

  const filteredWorkspaceIndexes = useMemo(() => {
    const next: number[] = [];
    items.forEach((item, index) => {
      if (workspaceCategory === "all") {
        next.push(index);
        return;
      }

      const category = item.category.trim().toLowerCase();
      if (workspaceCategory === "service") {
        if (category.includes("service") || category.includes("install") || category.includes("labor")) next.push(index);
        return;
      }
      if (workspaceCategory === "material") {
        if (category.includes("material") || category.includes("plant") || category.includes("mulch")) next.push(index);
        return;
      }
      if (workspaceCategory === "labor") {
        if (Number(item.labor_hours || 0) > 0) next.push(index);
        return;
      }
      if (workspaceCategory === "equipment") {
        if (Number(item.equipment_cost || 0) > 0) next.push(index);
      }
    });
    return next;
  }, [items, workspaceCategory]);

  const workspaceVisibleRange = useMemo(() => {
    const visibleCount = Math.max(1, Math.ceil(WORKSPACE_VIEWPORT_HEIGHT / WORKSPACE_ROW_HEIGHT));
    const start = Math.max(0, Math.floor(workspaceScrollTop / WORKSPACE_ROW_HEIGHT) - WORKSPACE_OVERSCAN);
    const end = Math.min(filteredWorkspaceIndexes.length, start + visibleCount + WORKSPACE_OVERSCAN * 2);
    return { start, end };
  }, [filteredWorkspaceIndexes.length, workspaceScrollTop]);

  const visibleWorkspaceIndexes = useMemo(
    () => filteredWorkspaceIndexes.slice(workspaceVisibleRange.start, workspaceVisibleRange.end),
    [filteredWorkspaceIndexes, workspaceVisibleRange.start, workspaceVisibleRange.end],
  );

  const topWorkspaceSpacer = workspaceVisibleRange.start * WORKSPACE_ROW_HEIGHT;
  const bottomWorkspaceSpacer = Math.max(0, (filteredWorkspaceIndexes.length - workspaceVisibleRange.end) * WORKSPACE_ROW_HEIGHT);

  function getWorkspaceStatus(item: EstimateItem): WorkspaceStatus {
    const hasCost = Number(item.material_cost || 0) > 0 || Number(item.equipment_cost || 0) > 0 || Number(item.labor_hours || 0) > 0 || Number(item.unit_price || 0) > 0;
    const hasSupplier = Boolean(String(item.supplier || "").trim());
    const hasProduction = Boolean(item.production_template_id || Number(item.production_estimated_labor_hours || 0) > 0 || Number(item.production_required_crews || 0) > 0);

    if (!hasCost) return "missing_cost";
    if (!hasProduction) return "missing_production";
    if (!hasSupplier) return "missing_supplier";
    return "complete";
  }

  function getWorkspaceStatusLabel(statusValue: WorkspaceStatus) {
    if (statusValue === "complete") return "Complete";
    if (statusValue === "missing_production") return "Missing Production";
    if (statusValue === "missing_supplier") return "Missing Supplier";
    return "Missing Cost";
  }

  function getWorkspaceStatusClasses(statusValue: WorkspaceStatus) {
    if (statusValue === "complete") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    if (statusValue === "missing_production") return "border-amber-200 bg-amber-50 text-amber-700";
    if (statusValue === "missing_supplier") return "border-orange-200 bg-orange-50 text-orange-700";
    return "border-rose-200 bg-rose-50 text-rose-700";
  }

  const normalizedSelectedLineIndexes = useMemo(() => {
    const normalized = selectedLineIndexes.filter((index) => index >= 0 && index < items.length);
    if (normalized.length) return normalized;
    return items.length ? [Math.min(activeLineIndex, items.length - 1)] : [];
  }, [activeLineIndex, items.length, selectedLineIndexes]);

  const normalizedExpandedLineIndexes = useMemo(
    () => expandedLineIndexes.filter((index) => index >= 0 && index < items.length),
    [expandedLineIndexes, items.length],
  );

  const selectedTemplate = selectedItem.production_template_id
    ? productionTemplateById[selectedItem.production_template_id] || null
    : null;
  const selectedProvenance = toProductionProvenanceDisplay(
    {
      source_id: selectedTemplate?.source_id || null,
      source_version_id: selectedTemplate?.source_version_id || null,
      source_reference: null,
    },
    productionLookup,
  );
  const productionRate = Number(selectedItem.production_estimated_labor_hours || 0) > 0
    ? Number(selectedItem.production_quantity || 0) / Number(selectedItem.production_estimated_labor_hours || 0)
    : 0;

  function updateItem(index: number, field: keyof EstimateItem, value: string) {
    const textFields: (keyof EstimateItem)[] = ["description", "category", "unit", "production_notes"];
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? {
      ...item,
      [field]: textFields.includes(field) ? value : Number(value),
      ...(field === "quantity" ? {} : { review_state: item.pricing_library_item_id ? item.review_state : undefined }),
    } : item));

    if (field === "category") {
      setLineAutocompleteQuery((current) => ({ ...current, [index]: value }));
      setLineAutocompleteOpen((current) => ({ ...current, [index]: Boolean(value.trim()) }));
      setLineAutocompleteHighlight((current) => ({ ...current, [index]: 0 }));
    }
  }

  function closeLineAutocomplete(index: number) {
    setLineAutocompleteOpen((current) => ({ ...current, [index]: false }));
    setLineAutocompleteLoading((current) => ({ ...current, [index]: false }));
    setLineAutocompleteHighlight((current) => ({ ...current, [index]: 0 }));
  }

  function rankLineAutocompleteResults(rows: PricingLibrarySearchRow[], query: string) {
    const byId = new Map<string, PricingLibrarySearchRow>();
    rows.forEach((row) => {
      if (!byId.has(row.id)) byId.set(row.id, row);
    });

    return Array.from(byId.values())
      .map((row) => ({ row, score: scoreAutocompleteMatch(row, query) }))
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 8)
      .map((entry) => entry.row);
  }

  function findDuplicateLineIndex(candidate: EstimateItem, sourceIndex: number) {
    if (!lineHasEnoughInfo(candidate)) return null;

    const candidateSignature = duplicateSignature(candidate);
    if (!candidateSignature.replace(/\|/g, "").trim()) return null;

    const duplicateIndex = items.findIndex((existing, index) => {
      if (index === sourceIndex) return false;
      return duplicateSignature(existing) === candidateSignature;
    });

    return duplicateIndex >= 0 ? duplicateIndex : null;
  }

  function openDuplicatePrompt(trigger: DuplicateTrigger, sourceIndex: number, existingIndex: number, pricingItem?: PricingLibrarySearchRow) {
    setDuplicatePrompt({ trigger, sourceIndex, existingIndex, pricingItem });
  }

  function runLineAutocompleteSearch(index: number, query: string) {
    const trimmed = query.trim();
    if (!trimmed) {
      setLineAutocompleteResults((current) => ({ ...current, [index]: [] }));
      closeLineAutocomplete(index);
      return;
    }

    if (lineAutocompleteTimers.current[index]) {
      clearTimeout(lineAutocompleteTimers.current[index]);
    }

    setLineAutocompleteLoading((current) => ({ ...current, [index]: true }));
    lineAutocompleteTimers.current[index] = setTimeout(async () => {
      const [primaryResult, secondaryResult, broadResult] = await Promise.all([
        searchPricingLibraryItems({ estimateType, query: trimmed, activeFilter: "all", includeNeedsReview: showNeedsReviewItems, quickFilter: "all", limit: 12 }),
        searchPricingLibraryItems({ estimateType, query: "", serviceFilter: trimmed, activeFilter: "all", includeNeedsReview: showNeedsReviewItems, quickFilter: "all", limit: 12 }),
        searchPricingLibraryItems({ estimateType, query: "", activeFilter: "all", includeNeedsReview: showNeedsReviewItems, quickFilter: "all", limit: 120 }),
      ]);

      const primaryError = primaryResult.error;
      const secondaryError = secondaryResult.error;
      const broadError = broadResult.error;
      if (primaryError && secondaryError && broadError) {
        setLineAutocompleteResults((current) => ({ ...current, [index]: [] }));
        setLineAutocompleteLoading((current) => ({ ...current, [index]: false }));
        setMessage(`Could not load autocomplete results. ${primaryError.message}`);
        return;
      }

      const merged = [
        ...((primaryResult.data ?? []) as PricingLibrarySearchRow[]),
        ...((secondaryResult.data ?? []) as PricingLibrarySearchRow[]),
        ...((broadResult.data ?? []) as PricingLibrarySearchRow[]),
      ];
      const ranked = rankLineAutocompleteResults(merged, trimmed);
      setLineAutocompleteResults((current) => ({ ...current, [index]: ranked }));
      setLineAutocompleteOpen((current) => ({ ...current, [index]: ranked.length > 0 }));
      setLineAutocompleteHighlight((current) => ({ ...current, [index]: 0 }));
      setLineAutocompleteLoading((current) => ({ ...current, [index]: false }));
    }, 220);
  }

  function applyLineAutocompleteSelection(index: number, pricingItem: PricingLibrarySearchRow) {
    const sourceItem = items[index];
    if (!sourceItem) return;

    const candidate = {
      ...applyPricingItem(sourceItem, pricingItem),
      review_state: "linked" as const,
    };
    const duplicateIndex = findDuplicateLineIndex(candidate, index);
    if (duplicateIndex !== null) {
      openDuplicatePrompt("autocomplete", index, duplicateIndex, pricingItem);
      closeLineAutocomplete(index);
      return;
    }

    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      return candidate;
    }));

    setLineAutocompleteQuery((current) => ({ ...current, [index]: pricingItem.service || "" }));
    closeLineAutocomplete(index);
    setMessage("");

    void (async () => {
      const quantity = Number(candidate.quantity || 0);
      const { data, error } = await supabase.rpc("get_pricing_item_production_projection", {
        p_pricing_library_item_id: pricingItem.id,
        p_quantity: quantity,
      });

      if (error) {
        logProductionRpcError("get_pricing_item_production_projection", pricingItem.id, quantity, error);
        setMessage(`Production projection unavailable. ${error.message}`);
        return;
      }

      const projection = getProductionProjectionRow(data as ProductionRpcResult);
      if (!projection) return;

      setItems((current) => current.map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const mapped = applyProductionProjection(item, projection);
        if (process.env.NODE_ENV === "development") {
          console.debug("[production-rpc]", {
            rpcName: "get_pricing_item_production_projection",
            itemId: pricingItem.id,
            quantity,
            resolvedMode: projection.profile_mode,
            sourceName: projection.template_name,
            projection,
            mappedFields: {
              production_profile_mode: mapped.production_profile_mode,
              production_template_name_snapshot: mapped.production_template_name_snapshot,
              production_quantity: mapped.production_quantity,
              production_unit: mapped.production_unit,
              production_days: mapped.production_days,
              production_required_crews: mapped.production_required_crews,
              production_setup_time_minutes: mapped.production_setup_time_minutes,
              production_cleanup_time_minutes: mapped.production_cleanup_time_minutes,
              production_estimated_labor_hours: mapped.production_estimated_labor_hours,
              production_labor_hours_per_unit: mapped.production_labor_hours_per_unit,
            },
          });
        }
        return mapped;
      }));
    })();
  }

  async function recalculateLineProduction(index: number) {
    const row = items[index];
    if (!row?.pricing_library_item_id) {
      setMessage("Link this line to a Pricing Library item before recalculating production.");
      return;
    }

    setProductionBusyIndex(index);
    const { data, error } = await supabase.rpc("get_pricing_item_production_projection", {
      p_pricing_library_item_id: row.pricing_library_item_id,
      p_quantity: Number(row.quantity || 0),
    });
    setProductionBusyIndex(null);

    if (error) {
      logProductionRpcError("get_pricing_item_production_projection", row.pricing_library_item_id, Number(row.quantity || 0), error);
      setMessage(`Could not recalculate production. ${error.message}`);
      return;
    }

    const projection = getProductionProjectionRow(data as ProductionRpcResult);
    if (!projection) {
      setMessage("No production profile was found for this line.");
      return;
    }

    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const mapped = applyProductionProjection(item, projection);
      if (process.env.NODE_ENV === "development") {
        console.debug("[production-rpc]", {
          rpcName: "get_pricing_item_production_projection",
          itemId: row.pricing_library_item_id,
          quantity: Number(row.quantity || 0),
          resolvedMode: projection.profile_mode,
          sourceName: projection.template_name,
          projection,
          mappedFields: {
            production_profile_mode: mapped.production_profile_mode,
            production_template_name_snapshot: mapped.production_template_name_snapshot,
            production_quantity: mapped.production_quantity,
            production_unit: mapped.production_unit,
            production_days: mapped.production_days,
            production_required_crews: mapped.production_required_crews,
            production_setup_time_minutes: mapped.production_setup_time_minutes,
            production_cleanup_time_minutes: mapped.production_cleanup_time_minutes,
            production_estimated_labor_hours: mapped.production_estimated_labor_hours,
            production_labor_hours_per_unit: mapped.production_labor_hours_per_unit,
          },
        });
      }
      return mapped;
    }));
    setMessage("Production recalculated for selected line item.");
  }

  function handleLineAutocompleteKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    const results = lineAutocompleteResults[index] || [];
    const highlighted = lineAutocompleteHighlight[index] || 0;

    if (!results.length) {
      if (event.key === "Escape") closeLineAutocomplete(index);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setLineAutocompleteOpen((current) => ({ ...current, [index]: true }));
      setLineAutocompleteHighlight((current) => ({
        ...current,
        [index]: (current[index] ?? 0) >= results.length - 1 ? 0 : (current[index] ?? 0) + 1,
      }));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setLineAutocompleteOpen((current) => ({ ...current, [index]: true }));
      setLineAutocompleteHighlight((current) => ({
        ...current,
        [index]: (current[index] ?? 0) <= 0 ? results.length - 1 : (current[index] ?? 0) - 1,
      }));
      return;
    }

    if (event.key === "Enter" && lineAutocompleteOpen[index]) {
      event.preventDefault();
      const selected = results[highlighted];
      if (selected) applyLineAutocompleteSelection(index, selected);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeLineAutocomplete(index);
    }
  }

  function openReviewForLine(index: number) {
    const item = items[index];
    if (!item) return;
    setReviewLineIndex(index);
    setReviewDraft(estimateItemToPricingDraft(item));
    setReviewSimilarItems([]);
    setReviewMessage("");
    setReviewStage("form");
    setReviewOpen(true);
  }

  function closeReviewModal() {
    setReviewOpen(false);
    setReviewLineIndex(null);
    setReviewSimilarItems([]);
    setReviewStage("form");
    setReviewMessage("");
    setReviewLoading(false);
    setReviewBusy(false);
  }

  function keepEstimateOnly(index: number) {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, review_state: "estimate_only" } : item));
    setMessage("");
  }

  function scrollToLine(index: number) {
    lineRefs.current[index]?.scrollIntoView({ behavior: "smooth", block: "center" });
    const firstFocusable = lineRefs.current[index]?.querySelector("input, button, select, textarea") as HTMLElement | null;
    firstFocusable?.focus();
    setActiveLineIndex(index);
  }

  function handleAddLineItem() {
    const unresolved = items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => lineNeedsReview(item));

    if (unresolved.length > 0) {
      setMessage("Resolve this item before adding another line. Choose Review & Add or Keep Estimate Only.");
      scrollToLine(unresolved[0].index);
      return;
    }

    const candidateIndex = activeLineIndex >= 0 && activeLineIndex < items.length ? activeLineIndex : Math.max(0, items.length - 1);
    const candidate = items[candidateIndex];

    if (candidate && lineHasEnoughInfo(candidate) && !hasLineResolution(candidate)) {
      setMessage("Resolve this item before adding another line. Choose Review & Add or Keep Estimate Only.");
      scrollToLine(candidateIndex);
      return;
    }

    if (candidate && lineHasEnoughInfo(candidate)) {
      const duplicateIndex = findDuplicateLineIndex(candidate, candidateIndex);
      if (duplicateIndex !== null) {
        openDuplicatePrompt("manual_add", candidateIndex, duplicateIndex);
        setMessage("");
        return;
      }
    }

    setMessage("");
    setItems((current) => [...current, blankItem()]);
    setActiveLineIndex(items.length);
  }

  function setSingleRowSelection(index: number) {
    setSelectedLineIndexes([index]);
    setActiveLineIndex(index);
  }

  function toggleExpandedRow(index: number) {
    setExpandedLineIndexes((current) => current.includes(index) ? current.filter((entry) => entry !== index) : [...current, index]);
  }

  function handleWorkspaceRowClick(index: number, event?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }) {
    const hasRange = Boolean(event?.shiftKey && normalizedSelectedLineIndexes.length);
    const hasToggle = Boolean(event?.ctrlKey || event?.metaKey);

    if (hasRange) {
      const anchor = normalizedSelectedLineIndexes[normalizedSelectedLineIndexes.length - 1] ?? index;
      const start = Math.min(anchor, index);
      const end = Math.max(anchor, index);
      const range = Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
      setSelectedLineIndexes(range);
      setActiveLineIndex(index);
      return;
    }

    if (hasToggle) {
      setSelectedLineIndexes((current) => {
        if (current.includes(index)) {
          const next = current.filter((entry) => entry !== index);
          return next.length ? next : [index];
        }
        return [...current, index].sort((a, b) => a - b);
      });
      setActiveLineIndex(index);
      return;
    }

    setSingleRowSelection(index);
  }

  function duplicateLine(index: number) {
    const source = items[index];
    if (!source) return;

    setItems((current) => {
      const clone = { ...source, id: undefined, item_code: null };
      const next = [...current];
      next.splice(index + 1, 0, clone);
      return next;
    });
    setExpandedLineIndexes([]);
    setSingleRowSelection(index + 1);
  }

  function insertLineAt(index: number) {
    setItems((current) => {
      const next = [...current];
      next.splice(index, 0, blankItem());
      return next;
    });
    setExpandedLineIndexes([]);
    setSingleRowSelection(index);
  }

  function deleteLines(targetIndexes: number[]) {
    const unique = Array.from(new Set(targetIndexes)).filter((index) => index >= 0 && index < items.length).sort((a, b) => a - b);
    if (!unique.length || unique.length >= items.length) {
      setMessage("Keep at least one line item in the estimate.");
      return;
    }

    setItems((current) => current.filter((_, index) => !unique.includes(index)));
    setExpandedLineIndexes([]);
    const nextAnchor = Math.max(0, unique[0] - 1);
    setSingleRowSelection(nextAnchor);
  }

  function duplicateSelectedLines() {
    if (!normalizedSelectedLineIndexes.length) return;

    const ordered = [...normalizedSelectedLineIndexes].sort((a, b) => a - b);
    setItems((current) => {
      const next = [...current];
      let inserted = 0;
      ordered.forEach((index) => {
        const source = current[index];
        if (!source) return;
        const clone = { ...source, id: undefined, item_code: null };
        next.splice(index + 1 + inserted, 0, clone);
        inserted += 1;
      });
      return next;
    });
    setExpandedLineIndexes([]);
    setMessage("Selected rows duplicated.");
  }

  function deleteSelectedLines() {
    deleteLines(normalizedSelectedLineIndexes);
  }

  function applyPlaceholderCategoryToSelection() {
    if (!normalizedSelectedLineIndexes.length) return;
    setItems((current) => current.map((item, index) => normalizedSelectedLineIndexes.includes(index) ? { ...item, category: `${item.category || "Service"} (Reclassify)` } : item));
    setMessage("Category change placeholder applied to selected rows.");
  }

  function getNextCell(rowIndex: number, column: WorkspaceEditableColumn, direction: "next" | "prev" | "down" | "up") {
    const columnIndex = WORKSPACE_EDITABLE_COLUMNS.indexOf(column);
    if (columnIndex < 0) return { rowIndex, column };

    if (direction === "down") {
      return { rowIndex: Math.min(items.length - 1, rowIndex + 1), column };
    }
    if (direction === "up") {
      return { rowIndex: Math.max(0, rowIndex - 1), column };
    }

    const linear = rowIndex * WORKSPACE_EDITABLE_COLUMNS.length + columnIndex;
    const delta = direction === "next" ? 1 : -1;
    const nextLinear = Math.max(0, Math.min(items.length * WORKSPACE_EDITABLE_COLUMNS.length - 1, linear + delta));
    const nextRow = Math.floor(nextLinear / WORKSPACE_EDITABLE_COLUMNS.length);
    const nextColumn = WORKSPACE_EDITABLE_COLUMNS[nextLinear % WORKSPACE_EDITABLE_COLUMNS.length];
    return { rowIndex: nextRow, column: nextColumn };
  }

  function focusWorkspaceCell(rowIndex: number, column: WorkspaceEditableColumn) {
    const key = `${rowIndex}:${column}`;
    const input = workspaceCellRefs.current[key];
    if (input) {
      input.focus();
      input.select();
      return;
    }

    if (workspaceGridViewportRef.current) {
      workspaceGridViewportRef.current.scrollTop = Math.max(0, rowIndex * WORKSPACE_ROW_HEIGHT - WORKSPACE_ROW_HEIGHT * 2);
      requestAnimationFrame(() => {
        const nextInput = workspaceCellRefs.current[key];
        nextInput?.focus();
        nextInput?.select();
      });
    }
  }

  function handleWorkspaceCellKeyDown(event: KeyboardEvent<HTMLInputElement>, rowIndex: number, column: WorkspaceEditableColumn) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      formRef.current?.requestSubmit();
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      (event.currentTarget as HTMLInputElement).blur();
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const next = getNextCell(rowIndex, column, "next");
      focusWorkspaceCell(next.rowIndex, next.column);
      return;
    }

    if (event.key === "Tab") {
      event.preventDefault();
      const next = getNextCell(rowIndex, column, event.shiftKey ? "prev" : "next");
      focusWorkspaceCell(next.rowIndex, next.column);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = getNextCell(rowIndex, column, "down");
      focusWorkspaceCell(next.rowIndex, next.column);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const next = getNextCell(rowIndex, column, "up");
      focusWorkspaceCell(next.rowIndex, next.column);
    }
  }

  function moveRow(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) return;

    setItems((current) => {
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });

    setSelectedLineIndexes((current) => current.map((index) => {
      if (index === fromIndex) return toIndex;
      if (fromIndex < toIndex && index > fromIndex && index <= toIndex) return index - 1;
      if (toIndex < fromIndex && index >= toIndex && index < fromIndex) return index + 1;
      return index;
    }));
    setExpandedLineIndexes((current) => current.map((index) => {
      if (index === fromIndex) return toIndex;
      if (fromIndex < toIndex && index > fromIndex && index <= toIndex) return index - 1;
      if (toIndex < fromIndex && index >= toIndex && index < fromIndex) return index + 1;
      return index;
    }));
    setActiveLineIndex(toIndex);
  }

  function handleWorkspaceContextAction(action: "duplicate" | "insert_above" | "insert_below" | "delete" | "copy" | "paste" | "assign_production" | "open_pricing") {
    if (!workspaceContextMenu) return;
    const index = workspaceContextMenu.rowIndex;
    const targetItem = items[index];
    if (!targetItem) return;

    if (action === "duplicate") duplicateLine(index);
    if (action === "insert_above") insertLineAt(index);
    if (action === "insert_below") insertLineAt(index + 1);
    if (action === "delete") deleteLines([index]);
    if (action === "copy") {
      setWorkspaceClipboardLine({ ...targetItem, id: undefined, item_code: null });
      setMessage("Line copied.");
    }
    if (action === "paste") {
      if (!workspaceClipboardLine) {
        setMessage("Copy a row before pasting.");
      } else {
        setItems((current) => {
          const next = [...current];
          next.splice(index + 1, 0, { ...workspaceClipboardLine, id: undefined, item_code: null });
          return next;
        });
        setExpandedLineIndexes([]);
      }
    }
    if (action === "assign_production") {
      void recalculateLineProduction(index);
    }
    if (action === "open_pricing") {
      setActiveTab("pricing");
      setMessage("Pricing Library panel opened for this line.");
    }

    setWorkspaceContextMenu(null);
  }

  function resolveDuplicateUseExisting() {
    if (!duplicatePrompt) return;
    const existingIndex = duplicatePrompt.existingIndex;
    setDuplicatePrompt(null);
    setMessage("");
    scrollToLine(existingIndex);
  }

  function resolveDuplicateAddQuantity() {
    if (!duplicatePrompt) return;

    const { sourceIndex, existingIndex, pricingItem } = duplicatePrompt;
    const sourceRow = items[sourceIndex];
    if (!sourceRow || !items[existingIndex]) {
      setDuplicatePrompt(null);
      return;
    }

    const candidate = pricingItem ? applyPricingItem(sourceRow, pricingItem) : sourceRow;
    const quantityToAdd = Number(candidate.quantity || 0);

    setItems((current) => {
      const mutable = [...current];
      const existingRow = mutable[existingIndex];
      if (!existingRow) return current;

      mutable[existingIndex] = {
        ...existingRow,
        quantity: Number(existingRow.quantity || 0) + quantityToAdd,
      };

      if (sourceIndex !== existingIndex) {
        mutable.splice(sourceIndex, 1);
      }

      return mutable;
    });

    const targetIndex = sourceIndex < existingIndex ? existingIndex - 1 : existingIndex;
    setDuplicatePrompt(null);
    setMessage("");
    requestAnimationFrame(() => scrollToLine(targetIndex));
  }

  function resolveDuplicateAddAnyway() {
    if (!duplicatePrompt) return;

    const { trigger, sourceIndex, pricingItem } = duplicatePrompt;

    if (trigger === "manual_add") {
      setItems((current) => [...current, blankItem()]);
      setActiveLineIndex(items.length);
      setDuplicatePrompt(null);
      setMessage("");
      return;
    }

    if (!pricingItem) {
      setDuplicatePrompt(null);
      return;
    }

    setItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== sourceIndex) return item;
      if (trigger === "autocomplete") {
        return {
          ...applyPricingItem(item, pricingItem),
          review_state: "linked",
        };
      }
      return applyPricingItem(item, pricingItem);
    }));

    if (trigger === "autocomplete") {
      setLineAutocompleteQuery((current) => ({ ...current, [sourceIndex]: pricingItem.service || "" }));
      closeLineAutocomplete(sourceIndex);
    }

    if (trigger === "pricing_panel") {
      closeReviewModal();
    }

    setDuplicatePrompt(null);
    setMessage("");
  }

  function openFirstUnresolvedLine() {
    if (!unresolvedLines.length) return;
    const firstIndex = unresolvedLines[0].index;
    setActiveTab("line-items");
    scrollToLine(firstIndex);
  }

  async function searchAndResolveReview() {
    if (reviewBusy || reviewLineIndex === null) return;

    const query = buildPricingLibrarySearchQuery(reviewDraft);
    if (!query.trim()) {
      setReviewMessage("Enter item, description, size, and unit before checking for duplicates.");
      return;
    }

    setReviewBusy(true);
    const { data, error } = await searchPricingLibraryItems({ estimateType, query, activeFilter: "all", includeNeedsReview: showNeedsReviewItems, quickFilter: "all", limit: 6 });

    if (error) {
      setReviewBusy(false);
      setReviewMessage(`Could not search the Pricing Library. ${error.message}`);
      return;
    }

    const rows = ((data ?? []) as PricingLibrarySearchRow[]);
    const candidates = rows.map((row) => ({ id: row.id, service: row.service, description: row.description, specification: row.specification, unit: row.unit }));
    const match = matchPricingLibraryByComposite({ service: reviewDraft.service, description: reviewDraft.description, specification: reviewDraft.specification, unit: reviewDraft.unit }, candidates, { estimateType });
    const similarIds = [...match.exact.map((entry) => entry.candidate.id), ...match.possible.map((entry) => entry.candidate.id)];
    const rowMap = new Map(rows.map((row) => [row.id, row]));
    const similar = similarIds
      .map((id) => rowMap.get(id))
      .filter(Boolean) as PricingLibrarySearchRow[];
    setReviewSimilarItems(similar);
    setReviewBusy(false);

    if (similar.length > 0) {
      setReviewStage("duplicates");
      return;
    }

    setReviewStage("duplicates");
    setReviewMessage("No matching Pricing Library items found.");
  }

  async function createLibraryItemFromReview() {
    if (reviewBusy || reviewLineIndex === null) return;

    const itemIndex = reviewLineIndex;
    const payload = {
      p_item_id: null,
      p_estimate_type: estimateType,
      p_service: reviewDraft.service.trim(),
      p_description: reviewDraft.description.trim(),
      p_specification: reviewDraft.specification.trim(),
      p_unit: reviewDraft.unit.trim(),
      p_material_cost_per_unit: Number(reviewDraft.material_cost_per_unit || 0),
      p_labor_hours_per_unit: Number(reviewDraft.labor_hours_per_unit || 0),
      p_labor_rate: Number(reviewDraft.labor_rate || 0),
      p_equipment_cost_per_unit: Number(reviewDraft.equipment_cost_per_unit || 0),
      p_unit_price: Number(reviewDraft.unit_price || 0),
      p_favorite: false,
      p_active: true,
      p_resolution: "create" as const,
      p_change_reason: undefined,
      p_confirm_update: false,
    };

    setReviewBusy(true);
    // p_item_id=null is accepted by the underlying RPC for create-path calls.
    const { data, error } = await supabase.rpc("upsert_pricing_library_item", payload as unknown as UpsertPricingLibraryItemArgs);
    setReviewBusy(false);

    if (error) {
      setReviewMessage(`Could not create the Pricing Library item. ${error.message}`);
      return;
    }

    const created = (Array.isArray(data) ? data[0] : data) as UpsertPricingLibraryItemResult | undefined;
    if (created?.item_id) {
      const createdItemCode = "item_code" in created && typeof created.item_code === "string" ? created.item_code : "";
      setItems((current) => current.map((item, index) => index === itemIndex ? {
        ...applyPricingItem(item, { id: created.item_id, item_code: createdItemCode, favorite: false, estimate_type: reviewDraft.estimate_type, service: reviewDraft.service, description: reviewDraft.description, specification: reviewDraft.specification, unit: reviewDraft.unit, material_cost_per_unit: reviewDraft.material_cost_per_unit, labor_hours_per_unit: reviewDraft.labor_hours_per_unit, labor_rate: reviewDraft.labor_rate, equipment_cost_per_unit: reviewDraft.equipment_cost_per_unit, unit_price: reviewDraft.unit_price, usage_count: 0, last_used_at: null, active: true, pricing_status: "Needs Review", pricing_reviewed_at: null, updated_at: new Date().toISOString(), supplier: reviewDraft.supplier, manufacturer: reviewDraft.manufacturer }),
        review_state: "linked",
      } : item));
    }

    closeReviewModal();
    setMessage("");
  }

  function linkExistingFromReview(pricingItem: PricingLibrarySearchRow) {
    if (reviewLineIndex === null) return;
    applyLineAutocompleteSelection(reviewLineIndex, pricingItem);
    closeReviewModal();
  }

  function updateReviewDraft(field: keyof PricingLibraryDraft, value: string | number) {
    setReviewDraft((current) => ({ ...current, [field]: value as PricingLibraryDraft[keyof PricingLibraryDraft] }));
    setReviewStage("form");
    setReviewMessage("");
  }

  function validate(projectName: string) {
    if (!customerId) return "Select a customer before saving the estimate.";
    if (!projectName.trim()) return "Enter a project name.";
    if (propertyId && !availableProperties.some((property) => property.id === propertyId)) return "Select a property that belongs to the selected customer.";
    if (items.length === 0) return "Add at least one estimate item.";
    if (items.some((item) => !item.description.trim())) return "Add a description to every estimate item, or remove the blank item.";
    if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) return "Every estimate item must have a quantity greater than zero.";
    if (items.some((item) => [item.material_cost, item.labor_hours, item.labor_rate, item.equipment_cost, item.unit_price].some((value) => !Number.isFinite(value) || value < 0))) return "Costs, hours, rates, and prices cannot be negative.";
    if ([overheadPercent, profitPercent, taxPercent].some((value) => !Number.isFinite(value) || value < 0 || value > 100)) return "Overhead, profit, and tax percentages must be between 0 and 100.";
    if (status !== "Draft") {
      const unresolved = items.map((item, index) => ({ item, index })).filter(({ item }) => lineNeedsReview(item));
      if (unresolved.length) {
        return `Items ${unresolved.map(({ index }) => index + 1).join(", ")} still need review before finalizing the estimate.`;
      }
    }
    return "";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const projectName = String(form.get("project_name") || "").trim();
    const validationMessage = validate(projectName);
    if (validationMessage) { setMessage(validationMessage); return; }
    setSaving(true);
    const rawProjectType = String(form.get("project_type") || "").trim();
    const normalizedProjectType = rawProjectType === "Landscape" ? "Residential Landscape" : rawProjectType;

    const estimateRecord = {
      customer_id: customerId,
      property_id: propertyId || null,
      estimate_number: String(form.get("estimate_number") || "").trim() || null,
      project_name: projectName,
      project_type: normalizedProjectType || null,
      status,
      subtotal, overhead_percent: overheadPercent, profit_percent: profitPercent, tax_percent: taxPercent,
      overhead_amount: overheadAmount, profit_amount: profitAmount, tax_amount: taxAmount, total_price: total,
      valid_until: String(form.get("valid_until") || "") || null,
      notes: String(form.get("notes") || "").trim() || null,
    };
    const itemRows = items.map((item, index) => ({
      category: item.category.trim() || "Service", description: item.description.trim(), quantity: item.quantity,
      unit: item.unit.trim() || "each", material_cost: item.material_cost, labor_hours: item.labor_hours,
      labor_rate: item.labor_rate, equipment_cost: item.equipment_cost, unit_price: item.unit_price,
      pricing_library_item_id: item.pricing_library_item_id || null,
      production_profile_mode: item.production_profile_mode || null,
      production_template_id: item.production_template_id || null,
      production_template_name_snapshot: item.production_template_name_snapshot || null,
      production_quantity: item.production_quantity ?? null,
      production_unit: item.production_unit || null,
      production_days: item.production_days ?? null,
      production_required_crews: item.production_required_crews ?? null,
      production_setup_time_minutes: item.production_setup_time_minutes ?? null,
      production_cleanup_time_minutes: item.production_cleanup_time_minutes ?? null,
      production_estimated_labor_hours: item.production_estimated_labor_hours ?? null,
      production_labor_hours_per_unit: item.production_labor_hours_per_unit ?? null,
      production_equipment_hours: item.production_equipment_hours ?? null,
      production_equipment_quantity: item.production_equipment_quantity ?? null,
      production_primary_equipment: item.production_primary_equipment || null,
      production_secondary_equipment: item.production_secondary_equipment || null,
      production_waste_factor_percent: item.production_waste_factor_percent ?? null,
      production_material_yield: item.production_material_yield ?? null,
      production_packaging_unit: item.production_packaging_unit || null,
      production_season: item.production_season || null,
      production_weather_sensitive: item.production_weather_sensitive ?? null,
      production_work_environment: item.production_work_environment || null,
      production_notes: item.production_notes || null,
      line_total: lineTotal(item), sort_order: index,
    }));

    let estimateId = initial?.id;
    let createdEstimate = false;
    if (estimateId) {
      const { error } = await supabase.from("estimates").update(estimateRecord).eq("id", estimateId);
      if (error) { setSaving(false); setMessage(friendlyError(error.message, "update the estimate")); return; }
    } else {
      const { data, error } = await supabase.from("estimates").insert(estimateRecord).select("id").single();
      if (error || !data) { setSaving(false); setMessage(friendlyError(error?.message || "No estimate was returned.", "create the estimate")); return; }
      estimateId = data.id;
      createdEstimate = true;
    }

    const { data: insertedItems, error: insertError } = await supabase.from("estimate_items").insert(itemRows.map((item) => ({ ...item, estimate_id: estimateId }))).select("id");
    if (insertError) {
      if (createdEstimate) await supabase.from("estimates").delete().eq("id", estimateId);
      setSaving(false);
      setMessage(friendlyError(insertError.message, "save the estimate items"));
      return;
    }

    const oldItemIds = initial?.items.map((item) => item.id).filter((id): id is string => Boolean(id)) ?? [];
    if (oldItemIds.length) {
      const { error: deleteError } = await supabase.from("estimate_items").delete().in("id", oldItemIds);
      if (deleteError) {
        const newItemIds = (insertedItems ?? []).map((item) => item.id);
        if (newItemIds.length) await supabase.from("estimate_items").delete().in("id", newItemIds);
        setSaving(false);
        setMessage(friendlyError(deleteError.message, "replace the previous estimate items"));
        return;
      }
    }

    router.push(`/estimates/${estimateId}`);
    router.refresh();
  }

  const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";
  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-7" noValidate>
      <section className="sticky z-20 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90 lg:p-4" style={{ top: STICKY_TAB_TOP }}>
        <div className="flex flex-wrap gap-2">
          {workspaceTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
              }}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${activeTab === tab.id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {activeTab === "workspace" ? <section className="space-y-5" data-testid="estimate-workspace-layout" onClick={() => { if (workspaceContextMenu) setWorkspaceContextMenu(null); }}>
        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_330px]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="workspace-left-nav">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Categories</h2>
            <div className="mt-3 grid gap-2">
              {([
                ["all", "All Items"],
                ["service", "Services"],
                ["material", "Materials"],
                ["labor", "Labor"],
                ["equipment", "Equipment"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWorkspaceCategory(id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm font-semibold transition ${workspaceCategory === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-slate-500">Line Items</h3>
            <div className="mt-2 max-h-[440px] space-y-2 overflow-y-auto pr-1" data-testid="workspace-left-nav-list">
              {items.map((item, index) => (
                <button
                  key={item.id ?? index}
                  type="button"
                  onClick={(event) => handleWorkspaceRowClick(index, event)}
                  className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${normalizedSelectedLineIndexes.includes(index) ? "border-emerald-500 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"}`}
                  data-testid={`workspace-line-row-${index}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">Item {index + 1}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getWorkspaceStatusClasses(getWorkspaceStatus(item))}`}>{getWorkspaceStatusLabel(getWorkspaceStatus(item))}</span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{item.description || item.category || "Untitled item"}</p>
                </button>
              ))}
            </div>
          </aside>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="workspace-line-grid">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Line Item Grid</h2>
                <p className="text-sm text-slate-500">Inline edit with keyboard flow, bulk tools, and drag reorder.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={handleAddLineItem} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">+ Add Line Item</button>
                <button type="button" onClick={duplicateSelectedLines} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="workspace-bulk-duplicate">Duplicate</button>
                <button type="button" onClick={deleteSelectedLines} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50" data-testid="workspace-bulk-delete">Delete</button>
                <button type="button" onClick={applyPlaceholderCategoryToSelection} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" data-testid="workspace-bulk-category-placeholder">Category Placeholder</button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px]">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="w-10 px-2 py-2" aria-label="Select row" />
                    <th className="w-10 px-2 py-2" aria-label="Reorder row" />
                    <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Item</th>
                    <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Description</th>
                    <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Qty</th>
                    <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Unit</th>
                    <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Unit Price</th>
                    <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Notes</th>
                    <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">Status</th>
                    <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">Line Total</th>
                    <th className="w-10 px-2 py-2" aria-label="Expand row" />
                    <th className="w-10 px-2 py-2" aria-label="Row menu" />
                  </tr>
                </thead>
              </table>
              <div
                ref={workspaceGridViewportRef}
                className="overflow-y-auto border-x border-b border-slate-200"
                style={{ maxHeight: `${WORKSPACE_VIEWPORT_HEIGHT}px` }}
                onScroll={(event) => {
                  setWorkspaceScrollTop((event.currentTarget as HTMLDivElement).scrollTop);
                  if (workspaceContextMenu) setWorkspaceContextMenu(null);
                }}
                data-testid="workspace-grid-viewport"
              >
                <table className="w-full min-w-[1180px]">
                  <tbody>
                    {topWorkspaceSpacer > 0 ? <tr><td colSpan={12} style={{ height: `${topWorkspaceSpacer}px` }} /></tr> : null}
                    {visibleWorkspaceIndexes.map((index) => {
                      const item = items[index];
                      if (!item) return null;
                      const statusValue = getWorkspaceStatus(item);
                      const isSelected = normalizedSelectedLineIndexes.includes(index);
                      const isExpanded = normalizedExpandedLineIndexes.includes(index);
                      return (
                        <Fragment key={`${item.id ?? index}-fragment`}>
                          <tr
                            key={`${item.id ?? index}-row`}
                            className={`border-t border-slate-200 ${isSelected ? "bg-emerald-50" : "hover:bg-slate-50"}`}
                            onClick={(event) => handleWorkspaceRowClick(index, event)}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              handleWorkspaceRowClick(index, event);
                              setWorkspaceContextMenu({ x: event.clientX, y: event.clientY, rowIndex: index });
                            }}
                            draggable
                            onDragStart={(event) => {
                              event.dataTransfer.setData("text/plain", String(index));
                              event.dataTransfer.effectAllowed = "move";
                            }}
                            onDragOver={(event) => {
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              const from = Number(event.dataTransfer.getData("text/plain"));
                              if (Number.isFinite(from)) moveRow(from, index);
                            }}
                            data-testid={`workspace-grid-row-${index}`}
                          >
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(event) => {
                                  event.stopPropagation();
                                  handleWorkspaceRowClick(index, { ctrlKey: true });
                                }}
                                data-testid={`workspace-select-row-${index}`}
                              />
                            </td>
                            <td className="px-2 py-2 text-center text-slate-400" data-testid={`workspace-drag-handle-${index}`}>≡</td>
                            <td className="px-3 py-2 text-sm text-slate-800">{item.category || "Service"}</td>
                            <td className="px-3 py-2 text-sm text-slate-700">
                              <input
                                ref={(element) => { workspaceCellRefs.current[`${index}:description`] = element; }}
                                value={item.description}
                                onFocus={() => setSingleRowSelection(index)}
                                onChange={(event) => updateItem(index, "description", event.target.value)}
                                onKeyDown={(event) => handleWorkspaceCellKeyDown(event, index, "description")}
                                className="w-full rounded border border-slate-300 px-2 py-1"
                                data-testid={`workspace-cell-description-${index}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                ref={(element) => { workspaceCellRefs.current[`${index}:quantity`] = element; }}
                                value={item.quantity}
                                onFocus={() => setSingleRowSelection(index)}
                                onChange={(event) => updateItem(index, "quantity", event.target.value)}
                                onKeyDown={(event) => handleWorkspaceCellKeyDown(event, index, "quantity")}
                                type="number"
                                min="0.01"
                                step="0.01"
                                className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                                data-testid={`workspace-cell-quantity-${index}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-sm text-slate-700">
                              <input
                                ref={(element) => { workspaceCellRefs.current[`${index}:unit`] = element; }}
                                value={item.unit}
                                onFocus={() => setSingleRowSelection(index)}
                                onChange={(event) => updateItem(index, "unit", event.target.value)}
                                onKeyDown={(event) => handleWorkspaceCellKeyDown(event, index, "unit")}
                                className="w-full rounded border border-slate-300 px-2 py-1"
                                data-testid={`workspace-cell-unit-${index}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-right">
                              <input
                                ref={(element) => { workspaceCellRefs.current[`${index}:unit_price`] = element; }}
                                value={item.unit_price}
                                onFocus={() => setSingleRowSelection(index)}
                                onChange={(event) => updateItem(index, "unit_price", event.target.value)}
                                onKeyDown={(event) => handleWorkspaceCellKeyDown(event, index, "unit_price")}
                                type="number"
                                min="0"
                                step="0.01"
                                className="w-28 rounded border border-slate-300 px-2 py-1 text-right"
                                data-testid={`workspace-cell-unit-price-${index}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-sm text-slate-700">
                              <input
                                ref={(element) => { workspaceCellRefs.current[`${index}:notes`] = element; }}
                                value={String(item.production_notes || "")}
                                onFocus={() => setSingleRowSelection(index)}
                                onChange={(event) => updateItem(index, "production_notes", event.target.value)}
                                onKeyDown={(event) => handleWorkspaceCellKeyDown(event, index, "notes")}
                                className="w-full rounded border border-slate-300 px-2 py-1"
                                placeholder="Notes"
                                data-testid={`workspace-cell-notes-${index}`}
                              />
                            </td>
                            <td className="px-3 py-2 text-xs">
                              <span className={`rounded-full border px-2 py-1 font-semibold ${getWorkspaceStatusClasses(statusValue)}`} data-testid={`workspace-status-${index}`}>{getWorkspaceStatusLabel(statusValue)}</span>
                            </td>
                            <td className="px-3 py-2 text-right text-sm font-semibold text-slate-900">{money.format(lineTotal(item))}</td>
                            <td className="px-2 py-2 text-right">
                              <button type="button" onClick={(event) => { event.stopPropagation(); toggleExpandedRow(index); }} className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" data-testid={`workspace-expand-row-${index}`}>{isExpanded ? "-" : "+"}</button>
                            </td>
                            <td className="px-2 py-2 text-right">
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  const rect = (event.currentTarget as HTMLButtonElement).getBoundingClientRect();
                                  handleWorkspaceRowClick(index);
                                  setWorkspaceContextMenu({ x: rect.left, y: rect.bottom + 4, rowIndex: index });
                                }}
                                className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                data-testid={`workspace-row-menu-${index}`}
                              >
                                ...
                              </button>
                            </td>
                          </tr>
                          {isExpanded ? <tr key={`${item.id ?? index}-expanded`} className="border-t border-slate-100 bg-slate-50" data-testid={`workspace-expanded-row-${index}`}>
                            <td colSpan={12} className="px-4 py-3">
                              <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-3">
                                <div><span className="font-semibold text-slate-700">Material Cost:</span> {money.format(Number(item.material_cost || 0) * Number(item.quantity || 0))}</div>
                                <div><span className="font-semibold text-slate-700">Labor Cost:</span> {money.format(Number(item.labor_hours || 0) * Number(item.labor_rate || 0) * Number(item.quantity || 0))}</div>
                                <div><span className="font-semibold text-slate-700">Equipment:</span> {money.format(Number(item.equipment_cost || 0) * Number(item.quantity || 0))}</div>
                                <div><span className="font-semibold text-slate-700">Supplier:</span> {item.supplier || "Not set"}</div>
                                <div><span className="font-semibold text-slate-700">Production:</span> {item.production_template_name_snapshot || "Not assigned"}</div>
                                <div><span className="font-semibold text-slate-700">Notes:</span> {item.production_notes || "-"}</div>
                              </div>
                            </td>
                          </tr> : null}
                        </Fragment>
                      );
                    })}
                    {bottomWorkspaceSpacer > 0 ? <tr><td colSpan={12} style={{ height: `${bottomWorkspaceSpacer}px` }} /></tr> : null}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-2 border border-t-0 border-slate-200 bg-slate-50 px-3 py-2 text-sm sm:grid-cols-5" data-testid="workspace-bottom-totals">
                <div><p className="text-xs font-semibold uppercase text-slate-500">Material</p><p className="font-semibold text-slate-900" data-testid="workspace-bottom-material">{money.format(materialTotal)}</p></div>
                <div><p className="text-xs font-semibold uppercase text-slate-500">Labor</p><p className="font-semibold text-slate-900" data-testid="workspace-bottom-labor">{money.format(laborTotal)}</p></div>
                <div><p className="text-xs font-semibold uppercase text-slate-500">Equipment</p><p className="font-semibold text-slate-900" data-testid="workspace-bottom-equipment">{money.format(equipmentTotal)}</p></div>
                <div><p className="text-xs font-semibold uppercase text-slate-500">Total</p><p className="font-semibold text-slate-900" data-testid="workspace-bottom-total">{money.format(total)}</p></div>
                <div><p className="text-xs font-semibold uppercase text-slate-500">Margin</p><p className="font-semibold text-slate-900" data-testid="workspace-bottom-margin">{marginPercent.toFixed(2)}%</p></div>
              </div>
            </div>
          </article>

          <aside className="rounded-2xl border border-slate-200 bg-slate-950 p-4 text-white shadow-sm" data-testid="workspace-live-summary">
            <h2 className="text-lg font-semibold">Live Summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt>Material Cost</dt><dd data-testid="summary-material-cost">{money.format(materialTotal)}</dd></div>
              <div className="flex justify-between"><dt>Labor Cost</dt><dd data-testid="summary-labor-cost">{money.format(laborTotal)}</dd></div>
              <div className="flex justify-between"><dt>Equipment Cost</dt><dd data-testid="summary-equipment-cost">{money.format(equipmentTotal)}</dd></div>
              <div className="flex justify-between"><dt>Subcontract</dt><dd data-testid="summary-subcontract">{money.format(subcontractTotal)}</dd></div>
              <div className="flex justify-between border-t border-slate-700 pt-2"><dt>Direct Cost</dt><dd data-testid="summary-direct-cost">{money.format(directCostTotal)}</dd></div>
              <div className="flex justify-between"><dt>Overhead</dt><dd data-testid="summary-overhead">{money.format(overheadAmount)}</dd></div>
              <div className="flex justify-between"><dt>Profit</dt><dd data-testid="summary-profit">{money.format(profitAmount)}</dd></div>
              <div className="flex justify-between border-t border-slate-700 pt-2 text-base font-semibold"><dt>Selling Price</dt><dd data-testid="summary-selling-price">{money.format(sellingPrice)}</dd></div>
              <div className="flex justify-between text-base font-semibold"><dt>Margin</dt><dd data-testid="summary-margin">{marginPercent.toFixed(2)}%</dd></div>
            </dl>
          </aside>
        </div>

        {workspaceContextMenu ? <div className="fixed z-50 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-xl" style={{ left: `${workspaceContextMenu.x}px`, top: `${workspaceContextMenu.y}px` }} data-testid="workspace-context-menu">
          {([
            ["duplicate", "Duplicate"],
            ["insert_above", "Insert Above"],
            ["insert_below", "Insert Below"],
            ["delete", "Delete"],
            ["copy", "Copy"],
            ["paste", "Paste"],
            ["assign_production", "Assign Production"],
            ["open_pricing", "Open Pricing Library"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleWorkspaceContextAction(id)}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
              data-testid={`workspace-context-${id}`}
            >
              {label}
            </button>
          ))}
        </div> : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid="workspace-details-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h2 className="text-lg font-semibold text-slate-900">Line Item Details: Item {selectedItemIndex + 1} {normalizedSelectedLineIndexes.length > 1 ? `(${normalizedSelectedLineIndexes.length} selected)` : ""}</h2>
            <div className="flex flex-wrap gap-2">
              {detailsTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDetailsTab(tab)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${detailsTab === tab ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                  data-testid={`details-tab-${tab.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {detailsTab === "General" ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Item</span><input value={selectedItem.category} onChange={(event) => updateItem(selectedItemIndex, "category", event.target.value)} className={fieldClass} /></label>
            <label className="space-y-1 md:col-span-2 xl:col-span-2"><span className="text-xs font-medium text-slate-600">Description</span><input value={selectedItem.description} onChange={(event) => updateItem(selectedItemIndex, "description", event.target.value)} className={fieldClass} data-testid="details-description-input" /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Quantity</span><input value={selectedItem.quantity} onChange={(event) => updateItem(selectedItemIndex, "quantity", event.target.value)} type="number" min="0.01" step="0.01" className={fieldClass} data-testid="details-quantity-input" /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Unit</span><input value={selectedItem.unit} onChange={(event) => updateItem(selectedItemIndex, "unit", event.target.value)} className={fieldClass} /></label>
          </div> : null}

          {detailsTab === "Pricing" ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Material Cost</span><input value={selectedItem.material_cost} onChange={(event) => updateItem(selectedItemIndex, "material_cost", event.target.value)} type="number" min="0" step="0.01" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor Hours</span><input value={selectedItem.labor_hours} onChange={(event) => updateItem(selectedItemIndex, "labor_hours", event.target.value)} type="number" min="0" step="0.01" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor Rate</span><input value={selectedItem.labor_rate} onChange={(event) => updateItem(selectedItemIndex, "labor_rate", event.target.value)} type="number" min="0" step="0.01" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Equipment Cost</span><input value={selectedItem.equipment_cost} onChange={(event) => updateItem(selectedItemIndex, "equipment_cost", event.target.value)} type="number" min="0" step="0.01" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Selling Price / Unit</span><input value={selectedItem.unit_price} onChange={(event) => updateItem(selectedItemIndex, "unit_price", event.target.value)} type="number" min="0" step="0.01" className={fieldClass} /></label>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Line Total</p><p className="text-lg font-semibold text-slate-900">{money.format(lineTotal(selectedItem))}</p></div>
          </div> : null}

          {detailsTab === "Production" ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="details-production-panel">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Source</p><p className="font-semibold text-slate-900" data-testid="production-source-value">{selectedProvenance.sourceName}</p></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Version</p><p className="font-semibold text-slate-900" data-testid="production-version-value">{selectedProvenance.versionName}</p></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Crew</p><p className="font-semibold text-slate-900" data-testid="production-crew-value">{Number(selectedItem.production_required_crews || 0)}</p></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Hours</p><p className="font-semibold text-slate-900" data-testid="production-hours-value">{Number(selectedItem.production_estimated_labor_hours || 0).toFixed(2)}</p></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Production Rate</p><p className="font-semibold text-slate-900" data-testid="production-rate-value">{productionRate > 0 ? `${productionRate.toFixed(2)} ${selectedItem.production_unit || "unit"}/hr` : "-"}</p></div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Equipment</p><p className="font-semibold text-slate-900" data-testid="production-equipment-value">{selectedItem.production_primary_equipment || "-"}{selectedItem.production_secondary_equipment ? ` + ${selectedItem.production_secondary_equipment}` : ""}</p></div>
          </div> : null}

          {detailsTab === "Suppliers" ? <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"><div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Supplier</p><p className="font-semibold text-slate-900">{selectedItem.supplier || "Not set"}</p></div><div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Manufacturer</p><p className="font-semibold text-slate-900">{selectedItem.manufacturer || "Not set"}</p></div><div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"><p className="text-xs font-medium text-slate-500">Product Number</p><p className="font-semibold text-slate-900">{selectedItem.product_number || "Not set"}</p></div></div> : null}

          {detailsTab === "Cost History" ? <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">Cost history integration placeholder. Historical cost tracking will appear here in a later phase.</div> : null}
          {detailsTab === "Attachments" ? <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">Attachments integration placeholder. Line-level files and media will appear here in a later phase.</div> : null}
        </section>
      </section> : null}

      {activeTab === "review" ? <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6"><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><div><h2 className="text-xl font-semibold">Estimate Review</h2><p className="mt-1 text-sm text-slate-500">Review line-item Pricing Library resolution before saving non-draft statuses.</p></div><div className={`rounded-lg border px-3 py-2 text-sm font-semibold ${unresolvedLines.length ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>{unresolvedLines.length ? `${unresolvedLines.length} item(s) need review` : "All items resolved"}</div></div>{unresolvedLines.length ? <button type="button" onClick={openFirstUnresolvedLine} className="mt-4 rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50">Go to first unresolved line</button> : null}</section> : null}

      {activeTab === "print" ? <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
        <h2 className="text-xl font-semibold">Print Estimate</h2>
        <p className="mt-2 text-sm text-slate-600">Open the dedicated print view to print or save as PDF with clean Letter-size formatting.</p>
        {!initial?.id ? <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Save this estimate before printing so we can generate a full print document.
        </div> : null}
        {initial?.id && hasUnsavedChanges ? <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Save before printing to include your latest edits in the print preview.
        </div> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {initial?.id ? <Link href={printRoute} className={`rounded-lg px-4 py-2 font-semibold ${hasUnsavedChanges ? "cursor-not-allowed border border-slate-300 bg-slate-100 text-slate-500" : "bg-emerald-700 text-white hover:bg-emerald-800"}`} aria-disabled={hasUnsavedChanges} onClick={(event) => { if (hasUnsavedChanges) event.preventDefault(); }}>
            Print Estimate
          </Link> : <button type="button" disabled className="cursor-not-allowed rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 font-semibold text-slate-500">Print Estimate</button>}
          <button type="button" onClick={() => setActiveTab("workspace")} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50">Back to workspace</button>
        </div>
        {initial?.id && !hasUnsavedChanges ? <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-sm font-medium text-slate-700">Preview ready</p>
          <iframe title="Estimate print preview" src={printRoute} className="mt-3 h-[72vh] w-full rounded-lg border border-slate-200 bg-white" />
        </div> : null}
      </section> : null}

      <section className={`grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:p-6 ${activeTab === "workspace" ? "hidden" : ""}`}>
        <div className="md:col-span-2"><h2 className="text-xl font-semibold">Estimate details</h2><p className="mt-1 text-sm text-slate-500">Fields marked with * are required.</p></div>
        <label className="space-y-2"><span className="text-sm font-medium">Customer *</span><select aria-required="true" value={customerId} disabled={loadingOptions || saving} onChange={(event) => { setCustomerId(event.target.value); setPropertyId(""); }} className={fieldClass}><option value="">{loadingOptions ? "Loading customers..." : "Select customer"}</option>{customers.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Property</span><select value={propertyId} disabled={loadingOptions || saving || !customerId} onChange={(event) => setPropertyId(event.target.value)} className={fieldClass}><option value="">{customerId ? "No property selected" : "Select a customer first"}</option>{availableProperties.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Estimate number</span><input name="estimate_number" defaultValue={initial?.estimate_number ?? ""} placeholder="Optional" className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Status</span><select name="status" value={status} onChange={(event) => setStatus(event.target.value)} className={fieldClass}>{statuses.map((statusOption) => <option key={statusOption}>{statusOption}</option>)}</select></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Project name *</span><input name="project_name" aria-required="true" defaultValue={initial?.project_name ?? ""} maxLength={160} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Project type</span><select name="project_type" defaultValue={selectedProjectType} className={fieldClass}>{legacyProjectType ? <option value={legacyProjectType}>{legacyProjectType} (Legacy)</option> : null}{estimateTypes.map((typeOption) => <option key={typeOption} value={typeOption}>{typeOption}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Valid until</span><input name="valid_until" type="date" defaultValue={initial?.valid_until ?? ""} className={fieldClass} /></label>
      </section>

      <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6 ${activeTab === "line-items" || activeTab === "pricing" || activeTab === "review" ? "" : "hidden"}`}>
        <div className="sticky z-30 -mx-2 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-white/90 lg:-mx-3 lg:p-3" style={{ top: STICKY_ADD_ITEM_TOP }}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Estimate items</h2>
            <p className="mt-1 text-sm text-slate-500">Enter cost details or a selling price. Use the Item field to search the Pricing Library directly.</p>
            <button type="button" onClick={() => { if (unresolvedLines.length) scrollToLine(unresolvedLines[0].index); }} className={`mt-3 rounded-full border px-4 py-2 text-sm font-semibold ${unresolvedLines.length ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100" : "border-slate-300 bg-slate-50 text-slate-600"}`}>
              Items Needing Review: {unresolvedLines.length}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleAddLineItem} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50">+ Add Line Item</button>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={showNeedsReviewItems} onChange={(event) => setShowNeedsReviewItems(event.target.checked)} />
              Show Needs Review Items
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-3 lg:min-w-[320px]">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Material Total</p><p className="font-semibold text-slate-900">{money.format(materialTotal)}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Labor Total</p><p className="font-semibold text-slate-900">{money.format(laborTotal)}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Total</p><p className="font-semibold text-slate-900">{money.format(total)}</p></div>
          </div>
        </div>
        </div>

        <div className="mt-5 space-y-4">
            {items.map((item, index) => (
              <div key={item.id ?? index} ref={(element) => { lineRefs.current[index] = element; }} data-testid={`estimate-line-item-${index}`} className={`scroll-mt-[340px] rounded-xl border p-4 ${activeLineIndex === index ? "sticky z-20 max-h-[68vh] overflow-y-auto border-emerald-500 bg-white shadow-md" : "border-slate-200 bg-slate-50"}`} style={activeLineIndex === index ? { top: STICKY_ACTIVE_ITEM_TOP } : undefined} onClick={() => setActiveLineIndex(index)}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">Item {index + 1}{activeLineIndex === index ? " (Active Editor)" : ""}</p>
                  {item.item_code ? <span className="text-xs text-slate-500">Code {item.item_code}</span> : null}
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        void recalculateLineProduction(index);
                      }}
                      className="rounded border border-emerald-300 px-2 py-1 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                      disabled={productionBusyIndex === index}
                    >
                      {productionBusyIndex === index ? "Recalculating..." : "Recalculate Production"}
                    </button>
                    <button type="button" aria-label={`Remove item ${index + 1}`} onClick={(event) => { event.stopPropagation(); setItems((current) => current.filter((_, itemIndex) => itemIndex !== index)); }} className="rounded border border-red-300 px-2 py-1 text-sm font-semibold text-red-700 hover:bg-red-50">Remove</button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="space-y-1 relative">
                    <span className="text-xs font-medium text-slate-600">Item</span>
                    <input
                      value={item.category}
                      onChange={(event) => {
                        const value = event.target.value;
                        updateItem(index, "category", value);
                        runLineAutocompleteSearch(index, value);
                      }}
                      onKeyDown={(event) => handleLineAutocompleteKeyDown(event, index)}
                      onFocus={() => {
                        const query = lineAutocompleteQuery[index] ?? item.category;
                        if (query.trim()) runLineAutocompleteSearch(index, query);
                      }}
                      onBlur={() => {
                        setTimeout(() => closeLineAutocomplete(index), 120);
                      }}
                      autoComplete="off"
                      className={fieldClass}
                    />

                    {lineAutocompleteOpen[index] ? <div className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                      {lineAutocompleteLoading[index] ? <div className="px-3 py-2 text-sm text-slate-500">Searching Pricing Library...</div> : null}
                      {!lineAutocompleteLoading[index] && (lineAutocompleteResults[index] || []).length === 0 ? <div className="px-3 py-2 text-sm text-slate-500">No matching items found.</div> : null}
                      {!lineAutocompleteLoading[index] ? (lineAutocompleteResults[index] || []).map((result, resultIndex) => {
                        const { manufacturer, productNumber } = parseManufacturerAndProduct(result.manufacturer);
                        const highlighted = (lineAutocompleteHighlight[index] || 0) === resultIndex;
                        return (
                          <button
                            key={`${index}-${result.id}`}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => applyLineAutocompleteSelection(index, result)}
                            className={`w-full border-b border-emerald-600 bg-emerald-700 px-3 py-2 text-left text-white last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-inset ${highlighted ? "ring-1 ring-emerald-300" : "hover:bg-emerald-700"}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-white">{result.service || "Untitled item"}</p>
                              <span className="text-xs font-semibold text-white/90">{result.unit || "-"}</span>
                            </div>
                            <p className="text-xs text-white/90">{result.description || "-"}</p>
                            <p className="mt-1 text-xs text-white/90">Code {result.item_code || "-"} · Size {result.specification || "-"} · Mat {money.format(Number(result.material_cost_per_unit || 0))} · Sell {money.format(Number(result.unit_price || 0))}</p>
                            {(result.supplier || manufacturer || productNumber) ? <p className="mt-1 text-xs text-white/90">{result.supplier ? `Supplier ${result.supplier}` : ""}{result.supplier && (manufacturer || productNumber) ? " · " : ""}{manufacturer ? `Manufacturer ${manufacturer}` : ""}{manufacturer && productNumber ? " · " : ""}{productNumber ? `Product # ${productNumber}` : ""}</p> : null}
                          </button>
                        );
                      }) : null}
                    </div> : null}
                  </label>
                  <label className="space-y-1 sm:col-span-2"><span className="text-xs font-medium text-slate-600">Description *</span><input value={item.description} onChange={(e) => updateItem(index, "description", e.target.value)} maxLength={300} className={fieldClass} /></label>
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-slate-600">Size</span>
                    <input value={item.unit} onChange={(e) => updateItem(index, "unit", e.target.value)} className={fieldClass} />
                    {(() => {
                      const lineStatus = getLineStatus(item);
                      if (lineStatus === "linked") {
                        return <div className="mt-2 inline-flex rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">Linked</div>;
                      }
                      if (lineStatus === "estimate_only") {
                        return <div className="mt-2 inline-flex rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">Estimate Only</div>;
                      }
                      if (lineStatus === "needs_review") {
                        return <div className="mt-2 space-y-2"><div className="inline-flex rounded-full border-2 border-red-500 bg-red-200 px-3 py-1 text-xs font-bold uppercase tracking-wide text-red-900 shadow-sm ring-2 ring-red-300">Needs Review</div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => openReviewForLine(index)} className="rounded border border-red-300 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50">Review &amp; Add</button><button type="button" onClick={() => keepEstimateOnly(index)} className="rounded border border-amber-300 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-50">Keep Estimate Only</button></div></div>;
                      }
                      return null;
                    })()}
                  </label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Quantity *</span><input value={item.quantity} onChange={(e) => updateItem(index, "quantity", e.target.value)} type="number" step="0.01" min="0.01" className={fieldClass} /></label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Material cost</span><input value={item.material_cost} onChange={(e) => updateItem(index, "material_cost", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor hours</span><input value={item.labor_hours} onChange={(e) => updateItem(index, "labor_hours", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor rate</span><input value={item.labor_rate} onChange={(e) => updateItem(index, "labor_rate", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Equipment cost</span><input value={item.equipment_cost} onChange={(e) => updateItem(index, "equipment_cost", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
                  <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Selling price per unit</span><input value={item.unit_price} onChange={(e) => updateItem(index, "unit_price", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
                  <div className="flex items-end justify-between rounded-lg bg-white px-3 py-2.5 lg:col-span-2"><span className="text-sm text-slate-500">Line total</span><strong>{money.format(lineTotal(item))}</strong></div>
                </div>

                {(item.production_profile_mode && item.production_profile_mode !== "none") || item.production_template_name_snapshot ? <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production</p>
                  <div className="mt-2 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
                    <p><span className="font-semibold">Template:</span> {item.production_template_name_snapshot || "Custom"}</p>
                    <p><span className="font-semibold">Crew:</span> {Number(item.production_required_crews || 0)} crew(s)</p>
                    <p><span className="font-semibold">Production:</span> {Number(item.production_quantity || 0)} {item.production_unit || "unit"}</p>
                    <p><span className="font-semibold">Labor Hours:</span> {Number(item.production_estimated_labor_hours || 0).toFixed(2)}</p>
                    <p><span className="font-semibold">Equipment:</span> {item.production_primary_equipment || "-"}{item.production_secondary_equipment ? ` + ${item.production_secondary_equipment}` : ""}</p>
                    <p><span className="font-semibold">Equipment Hours:</span> {Number(item.production_equipment_hours || 0).toFixed(2)}</p>
                    <p><span className="font-semibold">Production Days:</span> {Number(item.production_days || 0).toFixed(2)}</p>
                    <p><span className="font-semibold">Waste:</span> {Number(item.production_waste_factor_percent || 0).toFixed(2)}%</p>
                  </div>
                </div> : null}
              </div>
            ))}
        </div>
      </section>

      <PricingLibraryReviewModal
        open={reviewOpen}
        title="Review and Add"
        eyebrow="Pricing Library Review"
        subtitle="Check similar items, link an existing record, or create a new library item for this estimate line."
        activeTypeLabel={estimateType}
        draft={reviewDraft}
        stage={reviewStage}
        similarItems={reviewSimilarItems}
        loading={reviewLoading}
        busy={reviewBusy}
        message={reviewMessage}
        showKeepEstimateOnly
        onClose={closeReviewModal}
        onDraftChange={updateReviewDraft}
        onCheckSimilar={() => void searchAndResolveReview()}
        onCreateNew={reviewStage === "duplicates" ? () => void createLibraryItemFromReview() : () => void searchAndResolveReview()}
        onUseExisting={(item) => { if (item) linkExistingFromReview(item); }}
        onKeepEstimateOnly={reviewLineIndex === null ? undefined : () => { keepEstimateOnly(reviewLineIndex); closeReviewModal(); }}
      />

      {duplicatePrompt ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
        <div role="alertdialog" aria-modal="true" aria-labelledby="duplicate-item-title" className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl lg:p-6">
          <h3 id="duplicate-item-title" className="text-lg font-semibold text-slate-900">Duplicate Item Found</h3>
          <p className="mt-2 text-sm text-slate-700">This Item, Description, Size, and Unit already exist on this estimate.</p>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={resolveDuplicateUseExisting} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Use Existing Item</button>
            <button type="button" onClick={resolveDuplicateAddQuantity} className="rounded-lg border border-emerald-700 bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Add Quantity to Existing</button>
            <button type="button" onClick={resolveDuplicateAddAnyway} className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100">Add as Duplicate Anyway</button>
            <button type="button" onClick={() => setDuplicatePrompt(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
          </div>
        </div>
      </div> : null}

      <section className={`grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:p-6 ${activeTab === "pricing" || activeTab === "review" || activeTab === "notes" ? "" : "hidden"}`}>
        <div className="grid gap-4 sm:grid-cols-3">
          {[["Overhead %", overheadPercent, setOverheadPercent], ["Profit %", profitPercent, setProfitPercent], ["Tax %", taxPercent, setTaxPercent]] .map(([label, value, setter]) => <label key={String(label)} className="space-y-2"><span className="text-sm font-medium">{String(label)}</span><input value={Number(value)} onChange={(e) => (setter as (value: number) => void)(Number(e.target.value))} type="number" min="0" max="100" step="0.1" className={fieldClass} /></label>)}
          <label className="space-y-2 sm:col-span-3"><span className="text-sm font-medium">Notes</span><textarea name="notes" rows={5} defaultValue={initial?.notes ?? ""} maxLength={2000} className={fieldClass} /></label>
        </div>
        <div className="rounded-xl bg-slate-950 p-5 text-white"><h3 className="font-semibold">Estimate summary</h3><dl className="mt-4 space-y-2 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(subtotal)}</dd></div><div className="flex justify-between"><dt>Overhead</dt><dd>{money.format(overheadAmount)}</dd></div><div className="flex justify-between"><dt>Profit</dt><dd>{money.format(profitAmount)}</dd></div><div className="flex justify-between"><dt>Tax</dt><dd>{money.format(taxAmount)}</dd></div><div className="mt-3 flex justify-between border-t border-slate-700 pt-3 text-lg font-bold"><dt>Total</dt><dd>{money.format(total)}</dd></div></dl></div>
      </section>

      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><p className="font-semibold">Please check the estimate</p><p className="mt-1 text-sm">{message}</p></div> : null}
      <div className="flex flex-col-reverse gap-3 sm:flex-row"><button type="button" disabled={saving} onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold hover:bg-slate-50 disabled:opacity-50">Cancel</button><button disabled={saving || loadingOptions} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving estimate..." : initial ? "Save changes" : "Create estimate"}</button></div>
    </form>
  );
}
