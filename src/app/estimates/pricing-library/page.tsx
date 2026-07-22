"use client";

/**
 * Pricing Library Management Page
 * Unified filter-based interface for managing one master pricing dataset
 * Supports All Items + canonical estimate-type views
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { PricingLibraryImportModal } from "@/components/estimates/pricing-library-import-modal";
import { estimateTypes, isEstimateType, type EstimateType } from "@/lib/estimate-types";
import {
  getDefaultProductionProvenance,
  loadProductionProvenanceLookup,
  toProductionProvenanceDisplay,
  type ProductionProvenanceLookup,
} from "@/lib/production-provenance";
import {
  type PricingTaxonomyAssignmentRow,
  type PricingTaxonomyCategoryRow,
  type PricingTaxonomyItemGroupRow,
  type PricingTaxonomySubcategoryRow,
} from "@/lib/pricing-taxonomy";
import {
  compareAlphabeticalDisplayValues,
  compareNaturalDisplayValues,
  searchPricingLibraryEnterprise,
  sortDisplayValuesAlphabetical,
  type PricingLibraryEnterpriseRow,
  type PricingLibraryEnterpriseSortBy,
} from "@/lib/pricing-library";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

const COMPANY_SETTINGS_ROW_ID = 1;
const ALL_ITEMS_FILTER = "all" as const;
type EstimateTypeFilter = typeof ALL_ITEMS_FILTER | EstimateType;

interface FilterState {
  estimateTypeFilter: EstimateTypeFilter;
  statusFilter: "all" | "active" | "inactive" | "needs_review";
}

interface EnterpriseFilterState {
  categoryId: string;
  subcategoryId: string;
  itemGroupId: string;
  unassignedOnly: boolean;
  supplier: string;
  manufacturer: string;
  favoriteFilter: "all" | "favorites" | "not_favorites";
  sortBy: PricingLibraryEnterpriseSortBy;
  sortDir: "asc" | "desc";
  page: number;
  pageSize: number;
}

type EstimateLaborUnitDefaultsRow = Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Row"];

type PricingLibraryRow = Pick<
  EstimateLaborUnitDefaultsRow,
  | "id"
  | "item_code"
  | "estimate_type"
  | "service"
  | "description"
  | "specification"
  | "unit"
  | "unit_price"
  | "material_cost_per_unit"
  | "labor_hours_per_unit"
  | "labor_rate"
  | "equipment_cost_per_unit"
  | "supplier"
  | "manufacturer"
  | "active"
  | "favorite"
  | "usage_count"
  | "last_used_at"
  | "pricing_status"
  | "pricing_reviewed_at"
  | "created_at"
  | "updated_at"
>;

type ProductionAssignmentMode = "none" | "template" | "custom";

type ProductionSummaryRow = {
  total_templates: number | null;
  active_templates: number | null;
  inactive_templates: number | null;
  templates_needing_review: number | null;
  items_using_templates: number | null;
  items_using_custom_profiles: number | null;
  items_without_production: number | null;
  custom_profiles_needing_review: number | null;
  favorite_templates: number | null;
};

function toProductionSummaryRow(
  value:
    | Array<{
      total_templates: number;
      active_templates: number;
      inactive_templates: number;
      templates_needing_review: number;
      items_using_templates: number;
      items_using_custom_profiles: number;
      items_without_production: number;
      custom_profiles_needing_review: number;
      favorite_templates: number;
    }>
    | null
    | undefined,
): ProductionSummaryRow | null {
  const row = value?.[0];
  if (!row) return null;

  return {
    total_templates: row.total_templates,
    active_templates: row.active_templates,
    inactive_templates: row.inactive_templates,
    templates_needing_review: row.templates_needing_review,
    items_using_templates: row.items_using_templates,
    items_using_custom_profiles: row.items_using_custom_profiles,
    items_without_production: row.items_without_production,
    custom_profiles_needing_review: row.custom_profiles_needing_review,
    favorite_templates: row.favorite_templates,
  };
}

type ProductionTemplatesRow = Database["public"]["Tables"]["production_templates"]["Row"];
type ProductionAssignmentsRow = Database["public"]["Tables"]["pricing_library_production_assignments"]["Row"];
type ProductionCustomProfilesRow = Database["public"]["Tables"]["pricing_library_custom_production_profiles"]["Row"];
type ProductionTemplateEquipmentRow = Database["public"]["Tables"]["production_template_equipment"]["Row"];

type ProductionTemplateSummaryRow = Pick<
  ProductionTemplatesRow,
  | "id"
  | "name"
  | "category"
  | "crew_size"
  | "production_quantity"
  | "production_unit"
  | "setup_time_minutes"
  | "cleanup_time_minutes"
  | "status"
  | "favorite"
  | "active"
  | "updated_at"
  | "production_review_status"
  | "source_id"
  | "source_version_id"
  | "source_reference"
> & { usage_count?: number | null };

type ProductionAssignmentRow = Pick<
  ProductionAssignmentsRow,
  "pricing_library_item_id" | "profile_mode" | "production_template_id"
> & { profile_mode: ProductionAssignmentMode | null };

type ProductionCustomProfileRow = Pick<
  ProductionCustomProfilesRow,
  | "pricing_library_item_id"
  | "template_source_id"
  | "profile_name"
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
  | "production_review_status"
  | "production_reviewed_at"
  | "updated_at"
  | "source_id"
  | "source_version_id"
  | "source_reference"
>;

type ProductionTemplateEquipmentSummaryRow = Pick<
  ProductionTemplateEquipmentRow,
  "template_id" | "role" | "equipment_name" | "equipment_hours" | "equipment_quantity"
>;

type ProductionEditorDraft = {
  itemId: string;
  mode: ProductionAssignmentMode;
  productionTemplateId: string;
  profileName: string;
  crewSize: string;
  productionQuantity: string;
  productionUnit: string;
  estimatedLaborHours: string;
  setupTimeMinutes: string;
  cleanupTimeMinutes: string;
  difficulty: string;
  wasteFactorPercent: string;
  materialYield: string;
  packagingUnit: string;
  season: string;
  weatherSensitive: boolean;
  workEnvironment: string;
  notes: string;
  primaryEquipment: string;
  secondaryEquipment: string;
  equipmentQuantity: string;
  equipmentHours: string;
  productionReviewStatus: string;
};

type DuplicateGroup = {
  key: string;
  rows: PricingLibraryRow[];
};

type EditDraft = {
  id: string;
  service: string;
  description: string;
  specification: string;
  unit: string;
  unit_price: string;
  active: boolean;
};

type GroupedItemRow = {
  key: string;
  itemLabel: string;
  rows: PricingLibraryRow[];
  activeCount: number;
  bestScore: number;
  source: "taxonomy" | "legacy";
  taxonomyPath: string | null;
  serviceLabel: string | null;
};

type GroupAddDraft = {
  name: string;
  estimateType: EstimateTypeFilter;
  category: string;
  notes: string;
};

type GroupEditDraft = {
  key: string;
  currentName: string;
  nextName: string;
  estimateType: EstimateTypeFilter;
  category: string;
  activeMode: "all_active" | "all_inactive";
};

type MergeConflict = {
  sourceRow: PricingLibraryRow;
  conflictRow: PricingLibraryRow;
};

type PricingStatus = "Needs Review" | "Active" | "Inactive";
type SummaryCardKey = "active" | "needs_review" | "inactive" | "favorites" | "recently_added";
type ProductionFilter = "all" | "none" | "template" | "custom" | "needs_review";

type BulkReviewDraft = {
  supplier: string;
  category: string;
  estimateType: EstimateTypeFilter;
};

function normalizeText(value: string | null | undefined) {
  return String(value || "").trim().toLowerCase();
}

function duplicateKey(item: PricingLibraryRow) {
  return [
    normalizeText(item.service),
    normalizeText(item.description),
    normalizeText(item.specification),
    normalizeText(item.unit),
  ].join("||");
}

function estimateTypeFilterLabel(value: EstimateTypeFilter) {
  return value === ALL_ITEMS_FILTER ? "All Items" : value;
}

const divisionTabs: Array<{ label: string; value: EstimateTypeFilter }> = [
  { label: "Residential Landscape", value: "Residential Landscape" },
  { label: "Commercial Landscape", value: "Commercial Landscape" },
  { label: "Irrigation", value: "Irrigation" },
  { label: "Mowing", value: "Mowing" },
  { label: "Snow Removal", value: "Snow Removal" },
  { label: "Equipment", value: ALL_ITEMS_FILTER },
  { label: "All Divisions", value: ALL_ITEMS_FILTER },
];

function compareBlankLastAlphabetical(left: string | null | undefined, right: string | null | undefined) {
  const leftTrimmed = String(left || "").trim();
  const rightTrimmed = String(right || "").trim();
  const leftBlank = !leftTrimmed;
  const rightBlank = !rightTrimmed;

  if (leftBlank && rightBlank) return 0;
  if (leftBlank) return 1;
  if (rightBlank) return -1;
  return compareAlphabeticalDisplayValues(leftTrimmed, rightTrimmed);
}

function compareBlankLastNatural(left: string | null | undefined, right: string | null | undefined) {
  const leftTrimmed = String(left || "").trim();
  const rightTrimmed = String(right || "").trim();
  const leftBlank = !leftTrimmed;
  const rightBlank = !rightTrimmed;

  if (leftBlank && rightBlank) return 0;
  if (leftBlank) return 1;
  if (rightBlank) return -1;
  return compareNaturalDisplayValues(leftTrimmed, rightTrimmed);
}

function normalizeItemKey(value: string | null | undefined) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeGroupName(value: string) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function normalizeDuplicateValue(value: string | null | undefined) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function asPricingStatus(value: string | null | undefined): PricingStatus {
  if (value === "Active" || value === "Inactive") return value;
  return "Needs Review";
}

function isValidNonNegativeNumber(value: number | null | undefined) {
  return Number.isFinite(value) && Number(value) >= 0;
}

function missingPricingFields(row: PricingLibraryRow) {
  const missing: string[] = [];
  if (!isValidNonNegativeNumber(row.material_cost_per_unit)) missing.push("Material Cost");
  if (!isValidNonNegativeNumber(row.labor_hours_per_unit)) missing.push("Labor Hours");
  if (!isValidNonNegativeNumber(row.labor_rate)) missing.push("Labor Rate");
  if (!isValidNonNegativeNumber(row.equipment_cost_per_unit)) missing.push("Equipment Cost");
  if (!Number.isFinite(row.unit_price) || Number(row.unit_price) <= 0) missing.push("Unit Price");
  return missing;
}

function needsReviewedZeroConfirmation(row: PricingLibraryRow) {
  if (row.pricing_reviewed_at) return false;
  return [
    Number(row.material_cost_per_unit || 0),
    Number(row.labor_hours_per_unit || 0),
    Number(row.labor_rate || 0),
    Number(row.equipment_cost_per_unit || 0),
  ].some((value) => value === 0);
}

function duplicateVariationKey(item: PricingLibraryRow, serviceOverride?: string | null) {
  return [
    normalizeDuplicateValue(item.estimate_type),
    normalizeDuplicateValue(serviceOverride ?? item.service),
    normalizeDuplicateValue(item.description),
    normalizeDuplicateValue(item.specification),
    normalizeDuplicateValue(item.unit),
  ].join("||");
}

function extractCategoryFromDescription(value: string | null | undefined) {
  const text = String(value || "").trim();
  if (!text) return "";
  const dividerIndex = text.indexOf(" - ");
  if (dividerIndex > 0) {
    return text.slice(0, dividerIndex).trim();
  }
  return "";
}

function mapEnterpriseRowToPricingRow(row: PricingLibraryEnterpriseRow): PricingLibraryRow {
  return {
    id: row.id,
    item_code: row.item_code || "",
    estimate_type: row.estimate_type || "",
    service: row.service || "",
    description: row.description,
    specification: row.specification,
    unit: row.unit || "",
    unit_price: Number(row.unit_price || 0),
    material_cost_per_unit: Number(row.material_cost_per_unit || 0),
    labor_hours_per_unit: Number(row.labor_hours_per_unit || 0),
    labor_rate: Number(row.labor_rate || 0),
    equipment_cost_per_unit: Number(row.equipment_cost_per_unit || 0),
    supplier: row.supplier || "",
    manufacturer: row.manufacturer || "",
    active: Boolean(row.active),
    favorite: Boolean(row.favorite),
    usage_count: Number(row.usage_count || 0),
    last_used_at: row.last_used_at,
    pricing_status: row.pricing_status || "Needs Review",
    pricing_reviewed_at: row.pricing_reviewed_at,
    created_at: row.updated_at,
    updated_at: row.updated_at,
  };
}

export default function PricingLibraryPage() {
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [filterState, setFilterState] = useState<FilterState>({
    estimateTypeFilter: ALL_ITEMS_FILTER,
    statusFilter: "active",
  });

  const [activeCard, setActiveCard] = useState<SummaryCardKey | null>(null);

  const [requireUniqueDescSpec, setRequireUniqueDescSpec] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(true);
  const [enterpriseFilters, setEnterpriseFilters] = useState<EnterpriseFilterState>({
    categoryId: "",
    subcategoryId: "",
    itemGroupId: "",
    unassignedOnly: false,
    supplier: "",
    manufacturer: "",
    favoriteFilter: "all",
    sortBy: "item_code",
    sortDir: "asc",
    page: 1,
    pageSize: 25,
  });
  const [totalSearchCount, setTotalSearchCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<PricingLibraryRow[]>([]);
  const [taxonomyCategories, setTaxonomyCategories] = useState<PricingTaxonomyCategoryRow[]>([]);
  const [taxonomySubcategories, setTaxonomySubcategories] = useState<PricingTaxonomySubcategoryRow[]>([]);
  const [taxonomyItemGroups, setTaxonomyItemGroups] = useState<PricingTaxonomyItemGroupRow[]>([]);
  const [taxonomyAssignments, setTaxonomyAssignments] = useState<PricingTaxonomyAssignmentRow[]>([]);
  const [activeItemGroupKey, setActiveItemGroupKey] = useState<string | null>(null);
  const [activeItemGroupLabel, setActiveItemGroupLabel] = useState("");
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const [groupActionMessage, setGroupActionMessage] = useState("");
  const [productionFilter, setProductionFilter] = useState<ProductionFilter>("all");
  const [productionSummary, setProductionSummary] = useState<ProductionSummaryRow | null>(null);
  const [productionSummaryError, setProductionSummaryError] = useState("");
  const [productionTemplates, setProductionTemplates] = useState<ProductionTemplateSummaryRow[]>([]);
  const [productionAssignments, setProductionAssignments] = useState<Record<string, ProductionAssignmentRow>>({});
  const [productionProfiles, setProductionProfiles] = useState<Record<string, ProductionCustomProfileRow>>({});
  const [productionTemplateEquipment, setProductionTemplateEquipment] = useState<Record<string, ProductionTemplateEquipmentSummaryRow[]>>({});
  const [productionProvenanceLookup, setProductionProvenanceLookup] = useState<ProductionProvenanceLookup>({
    sourcesById: {},
    versionsById: {},
    defaultSourceId: null,
    defaultVersionId: null,
    defaultSourceName: "T&J Company Standard",
    defaultVersionName: "Current Company Standard",
  });
  const [selectedProductionItem, setSelectedProductionItem] = useState<PricingLibraryRow | null>(null);
  const [productionEditorOpen, setProductionEditorOpen] = useState(false);
  const [productionEditorDraft, setProductionEditorDraft] = useState<ProductionEditorDraft | null>(null);
  const [productionEditorBusy, setProductionEditorBusy] = useState(false);
  const [productionEditorMessage, setProductionEditorMessage] = useState("");
  const [productionTemplateSearch, setProductionTemplateSearch] = useState("");
  const [productionTemplateCategoryFilter, setProductionTemplateCategoryFilter] = useState("all");
  const [addGroupOpen, setAddGroupOpen] = useState(false);
  const [addGroupBusy, setAddGroupBusy] = useState(false);
  const [addGroupMessage, setAddGroupMessage] = useState("");
  const [addGroupExistingKey, setAddGroupExistingKey] = useState<string | null>(null);
  const [addGroupDraft, setAddGroupDraft] = useState<GroupAddDraft>({
    name: "",
    estimateType: ALL_ITEMS_FILTER,
    category: "",
    notes: "",
  });
  const [editGroupOpen, setEditGroupOpen] = useState(false);
  const [editGroupBusy, setEditGroupBusy] = useState(false);
  const [editGroupMessage, setEditGroupMessage] = useState("");
  const [editGroupExistingTargetKey, setEditGroupExistingTargetKey] = useState<string | null>(null);
  const [mergePreviewOpen, setMergePreviewOpen] = useState(false);
  const [mergeConflicts, setMergeConflicts] = useState<MergeConflict[]>([]);
  const [moveGroupTarget, setMoveGroupTarget] = useState("");
  const [editGroupDraft, setEditGroupDraft] = useState<GroupEditDraft | null>(null);
  const [selectedReviewRows, setSelectedReviewRows] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkDraft, setBulkDraft] = useState<BulkReviewDraft>({ supplier: "", category: "", estimateType: ALL_ITEMS_FILTER });
  const [recentWindowStart, setRecentWindowStart] = useState(0);
  const productionDrawerPanelRef = useRef<HTMLDivElement | null>(null);
  const productionDrawerCloseRef = useRef<HTMLButtonElement | null>(null);

  function copyItemCode(itemCode: string | null | undefined) {
    const value = String(itemCode || "").trim();
    if (!value) {
      setBulkMessage("This record does not have an Item Code yet.");
      return;
    }

    if (typeof navigator === "undefined" || !navigator.clipboard) {
      setBulkMessage("Clipboard is not available in this browser.");
      return;
    }

    navigator.clipboard.writeText(value)
      .then(() => setBulkMessage(`Copied Item Code ${value}`))
      .catch(() => setBulkMessage("Could not copy Item Code."));
  }

  function getProductionTemplateUsageCount(templateId: string) {
    return productionTemplates.find((template) => template.id === templateId)?.usage_count ?? 0;
  }

  function getTemplateProvenance(templateId: string | null | undefined) {
    const defaults = getDefaultProductionProvenance(productionProvenanceLookup);
    const template = templateId ? productionTemplates.find((entry) => entry.id === templateId) : null;
    if (!template) {
      return {
        sourceName: defaults.sourceName,
        versionName: defaults.versionName,
        reference: null as string | null,
      };
    }

    return toProductionProvenanceDisplay(
      {
        source_id: template.source_id,
        source_version_id: template.source_version_id,
        source_reference: template.source_reference,
      },
      productionProvenanceLookup,
    );
  }

  function getCustomProfileProvenance(itemId: string | null | undefined) {
    const defaults = getDefaultProductionProvenance(productionProvenanceLookup);
    if (!itemId) {
      return {
        sourceName: defaults.sourceName,
        versionName: defaults.versionName,
        reference: null as string | null,
      };
    }

    const profile = productionProfiles[itemId];
    if (!profile) {
      return {
        sourceName: defaults.sourceName,
        versionName: defaults.versionName,
        reference: null as string | null,
      };
    }

    return toProductionProvenanceDisplay(
      {
        source_id: profile.source_id,
        source_version_id: profile.source_version_id,
        source_reference: profile.source_reference,
      },
      productionProvenanceLookup,
    );
  }

  async function refreshProductionMetadata() {
    const [summaryResult, templateResult, assignmentResult, profileResult, equipmentResult, usageResult, provenanceLookup] = await Promise.all([
      supabase.rpc("production_library_dashboard_summary"),
      supabase
        .from("production_templates")
        .select("id, name, category, crew_size, production_quantity, production_unit, setup_time_minutes, cleanup_time_minutes, status, favorite, active, updated_at, production_review_status, source_id, source_version_id, source_reference")
        .order("favorite", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase
        .from("pricing_library_production_assignments")
        .select("pricing_library_item_id, profile_mode, production_template_id"),
      supabase
        .from("pricing_library_custom_production_profiles")
        .select("pricing_library_item_id, template_source_id, profile_name, crew_size, production_quantity, production_unit, estimated_labor_hours, setup_time_minutes, cleanup_time_minutes, difficulty, waste_factor_percent, material_yield, packaging_unit, season, weather_sensitive, work_environment, notes, production_review_status, production_reviewed_at, updated_at, source_id, source_version_id, source_reference"),
      supabase
        .from("production_template_equipment")
        .select("template_id, role, equipment_name, equipment_hours, equipment_quantity"),
      supabase
        .from("production_template_usage_counts")
        .select("template_id, usage_count, last_assigned_at"),
      loadProductionProvenanceLookup(supabase),
    ]);

    setProductionProvenanceLookup(provenanceLookup);

    if (!summaryResult.error) {
      setProductionSummary(toProductionSummaryRow(summaryResult.data));
      setProductionSummaryError("");
    } else {
      setProductionSummaryError(summaryResult.error.message);
      setProductionSummary(null);
    }

    if (!templateResult.error) {
      const usageMap = new Map<string, number>();
      if (!usageResult.error) {
        (usageResult.data ?? []).forEach((row) => {
          const typed = row as { template_id: string; usage_count: number | null };
          usageMap.set(typed.template_id, Number(typed.usage_count || 0));
        });
      }

      setProductionTemplates(((templateResult.data ?? []) as ProductionTemplateSummaryRow[]).map((template) => ({
        ...template,
        usage_count: usageMap.get(template.id) ?? 0,
      })));
    }

    if (assignmentResult.error) {
      setProductionAssignments({});
    } else {
      const nextAssignments: Record<string, ProductionAssignmentRow> = {};
      (assignmentResult.data ?? []).forEach((row) => {
        const typed = row as ProductionAssignmentRow;
        nextAssignments[typed.pricing_library_item_id] = typed;
      });
      setProductionAssignments(nextAssignments);
    }

    if (profileResult.error) {
      setProductionProfiles({});
    } else {
      const nextProfiles: Record<string, ProductionCustomProfileRow> = {};
      (profileResult.data ?? []).forEach((row) => {
        const typed = row as ProductionCustomProfileRow;
        nextProfiles[typed.pricing_library_item_id] = typed;
      });
      setProductionProfiles(nextProfiles);
    }

    if (equipmentResult.error) {
      setProductionTemplateEquipment({});
    } else {
      const nextEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]> = {};
      (equipmentResult.data ?? []).forEach((row) => {
        const typed = row as ProductionTemplateEquipmentSummaryRow;
        if (!nextEquipment[typed.template_id]) nextEquipment[typed.template_id] = [];
        nextEquipment[typed.template_id].push(typed);
      });
      setProductionTemplateEquipment(nextEquipment);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchInput);
    }, 180);

    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;

    async function loadPricingLibrary() {
      setLoading(true);
      setError("");
      setProductionSummaryError("");

      try {
        const settingsResult = await supabase
          .from("company_settings")
          .select("pricing_require_unique_description_specification")
          .eq("id", COMPANY_SETTINGS_ROW_ID)
          .maybeSingle();

        let nextRequireUniqueDescSpec = false;
        if (settingsResult.error) {
          console.error("Pricing Library settings query failed", {
            message: settingsResult.error?.message,
            details: settingsResult.error?.details,
            hint: settingsResult.error?.hint,
            code: settingsResult.error?.code,
            error: settingsResult.error,
          });
        } else {
          nextRequireUniqueDescSpec = Boolean(settingsResult.data?.pricing_require_unique_description_specification);
        }

        if (cancelled) {
          return;
        }

        setRequireUniqueDescSpec(nextRequireUniqueDescSpec);
        setRecentWindowStart(new Date().getTime() - (1000 * 60 * 60 * 24 * 7));

        const [summaryResult, templateResult, assignmentResult, profileResult, equipmentResult, usageResult, provenanceLookup, taxonomyCategoriesResult, taxonomySubcategoriesResult, taxonomyItemGroupsResult] = await Promise.all([
          supabase.rpc("production_library_dashboard_summary"),
          supabase
            .from("production_templates")
            .select("id, name, category, crew_size, production_quantity, production_unit, setup_time_minutes, cleanup_time_minutes, status, favorite, active, updated_at, production_review_status, source_id, source_version_id, source_reference")
            .order("favorite", { ascending: false })
            .order("updated_at", { ascending: false }),
          supabase
            .from("pricing_library_production_assignments")
            .select("pricing_library_item_id, profile_mode, production_template_id"),
          supabase
            .from("pricing_library_custom_production_profiles")
            .select("pricing_library_item_id, template_source_id, profile_name, crew_size, production_quantity, production_unit, estimated_labor_hours, setup_time_minutes, cleanup_time_minutes, difficulty, waste_factor_percent, material_yield, packaging_unit, season, weather_sensitive, work_environment, notes, production_review_status, production_reviewed_at, updated_at, source_id, source_version_id, source_reference"),
          supabase
            .from("production_template_equipment")
            .select("template_id, role, equipment_name, equipment_hours, equipment_quantity"),
          supabase
            .from("production_template_usage_counts")
            .select("template_id, usage_count, last_assigned_at"),
          loadProductionProvenanceLookup(supabase),
          supabase
            .from("pricing_taxonomy_categories")
            .select("id, estimate_type, name, normalized_name, archived, created_at, updated_at"),
          supabase
            .from("pricing_taxonomy_subcategories")
            .select("id, category_id, name, normalized_name, archived, created_at, updated_at"),
          supabase
            .from("pricing_taxonomy_item_groups")
            .select("id, subcategory_id, name, normalized_name, archived, created_at, updated_at"),
        ]);

        setProductionProvenanceLookup(provenanceLookup);

        if (summaryResult.error) {
          setProductionSummaryError(summaryResult.error.message);
          setProductionSummary(null);
        } else {
          setProductionSummary(toProductionSummaryRow(summaryResult.data));
        }

        if (!templateResult.error) {
          const usageMap = new Map<string, number>();
          if (!usageResult.error) {
            (usageResult.data ?? []).forEach((row) => {
              const typed = row as { template_id: string; usage_count: number | null };
              usageMap.set(typed.template_id, Number(typed.usage_count || 0));
            });
          }

          setProductionTemplates(((templateResult.data ?? []) as ProductionTemplateSummaryRow[]).map((template) => ({
            ...template,
            usage_count: usageMap.get(template.id) ?? 0,
          })));
        }

        if (assignmentResult.error) {
          setProductionAssignments({});
        } else {
          const nextAssignments: Record<string, ProductionAssignmentRow> = {};
          (assignmentResult.data ?? []).forEach((row) => {
            const typed = row as ProductionAssignmentRow;
            nextAssignments[typed.pricing_library_item_id] = typed;
          });
          setProductionAssignments(nextAssignments);
        }

        if (profileResult.error) {
          setProductionProfiles({});
        } else {
          const nextProfiles: Record<string, ProductionCustomProfileRow> = {};
          (profileResult.data ?? []).forEach((row) => {
            const typed = row as ProductionCustomProfileRow;
            nextProfiles[typed.pricing_library_item_id] = typed;
          });
          setProductionProfiles(nextProfiles);
        }

        if (equipmentResult.error) {
          setProductionTemplateEquipment({});
        } else {
          const nextEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]> = {};
          (equipmentResult.data ?? []).forEach((row) => {
            const typed = row as ProductionTemplateEquipmentSummaryRow;
            if (!nextEquipment[typed.template_id]) nextEquipment[typed.template_id] = [];
            nextEquipment[typed.template_id].push(typed);
          });
          setProductionTemplateEquipment(nextEquipment);
        }

        setTaxonomyCategories(taxonomyCategoriesResult.error ? [] : (taxonomyCategoriesResult.data ?? []) as PricingTaxonomyCategoryRow[]);
        setTaxonomySubcategories(taxonomySubcategoriesResult.error ? [] : (taxonomySubcategoriesResult.data ?? []) as PricingTaxonomySubcategoryRow[]);
        setTaxonomyItemGroups(taxonomyItemGroupsResult.error ? [] : (taxonomyItemGroupsResult.data ?? []) as PricingTaxonomyItemGroupRow[]);
        setTaxonomyAssignments([]);
      } catch (libraryError) {
        const errorWithDetails = libraryError as {
          message?: string;
          details?: string;
          hint?: string;
          code?: string;
        };

        console.error("Failed to load pricing library", {
          message: errorWithDetails?.message,
          details: errorWithDetails?.details,
          hint: errorWithDetails?.hint,
          code: errorWithDetails?.code,
          error: libraryError,
        });

        if (!cancelled) {
          const message =
            errorWithDetails?.message ||
            errorWithDetails?.details ||
            "Unknown database error while loading the Pricing Library.";
          setError(message);
          setItems([]);
          setTotalSearchCount(0);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadPricingLibrary();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadEnterpriseSearch() {
      if (loading) return;

      setSearchLoading(true);
      setError("");

      const activeFilter =
        filterState.statusFilter === "needs_review"
          ? "all"
          : filterState.statusFilter;
      const reviewStatusFilter =
        filterState.statusFilter === "needs_review"
          ? "needs_review"
          : "all";

      const productionModeFilter =
        productionFilter === "needs_review"
          ? "all"
          : productionFilter;

      try {
        const result = await searchPricingLibraryEnterprise({
          query: debouncedSearchTerm,
          estimateType: filterState.estimateTypeFilter === ALL_ITEMS_FILTER ? null : filterState.estimateTypeFilter,
          categoryId: enterpriseFilters.categoryId || null,
          subcategoryId: enterpriseFilters.subcategoryId || null,
          itemGroupId: enterpriseFilters.itemGroupId || null,
          unassignedOnly: enterpriseFilters.unassignedOnly,
          activeFilter,
          reviewStatusFilter,
          favoriteFilter: activeCard === "favorites" ? "favorites" : enterpriseFilters.favoriteFilter,
          productionModeFilter,
          supplierFilter: enterpriseFilters.supplier,
          manufacturerFilter: enterpriseFilters.manufacturer,
          sortBy: enterpriseFilters.sortBy,
          sortDir: enterpriseFilters.sortDir,
          page: enterpriseFilters.page,
          pageSize: enterpriseFilters.pageSize,
        });

        if (cancelled) return;

        if (result.error) {
          setError(result.error.message);
          setItems([]);
          setTaxonomyAssignments([]);
          setTotalSearchCount(0);
          return;
        }

        const rows = result.data ?? [];

        if (rows.length === 0 && enterpriseFilters.page > 1) {
          setEnterpriseFilters((current) => ({ ...current, page: 1 }));
          return;
        }

        const mapped = rows.map(mapEnterpriseRowToPricingRow);

        setItems(mapped);
        setTotalSearchCount(Number(rows[0]?.total_count ?? 0));
        setTaxonomyAssignments(rows
          .filter((row) => Boolean(row.taxonomy_item_group_id))
          .map((row) => ({
            pricing_library_item_id: row.id,
            item_group_id: row.taxonomy_item_group_id as string,
            assigned_at: row.updated_at,
            updated_at: row.updated_at,
          })));
      } catch (searchError) {
        if (cancelled) return;
        const message = searchError instanceof Error ? searchError.message : "Unable to run enterprise pricing search.";
        setError(message);
        setItems([]);
        setTaxonomyAssignments([]);
        setTotalSearchCount(0);
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }

    void loadEnterpriseSearch();

    return () => {
      cancelled = true;
    };
  }, [
    loading,
    debouncedSearchTerm,
    filterState.estimateTypeFilter,
    filterState.statusFilter,
    activeCard,
    productionFilter,
    enterpriseFilters.categoryId,
    enterpriseFilters.subcategoryId,
    enterpriseFilters.itemGroupId,
    enterpriseFilters.unassignedOnly,
    enterpriseFilters.supplier,
    enterpriseFilters.manufacturer,
    enterpriseFilters.favoriteFilter,
    enterpriseFilters.sortBy,
    enterpriseFilters.sortDir,
    enterpriseFilters.page,
    enterpriseFilters.pageSize,
  ]);

  const scopedItems = useMemo(() => {
    return items.filter((item) => {
      if (activeCard === "recently_added") {
        const createdAt = item.created_at ? new Date(item.created_at).getTime() : 0;
        if (!createdAt) return false;
        if (createdAt < recentWindowStart) return false;
      }

      return true;
    });
  }, [activeCard, items, recentWindowStart]);

  const needsReviewRows = useMemo(
    () => scopedItems.filter((item) => asPricingStatus(item.pricing_status) === "Needs Review"),
    [scopedItems],
  );

  const completion = useMemo(() => {
    const total = items.length;
    const activeCount = items.filter((item) => asPricingStatus(item.pricing_status) === "Active").length;
    const needsReviewCount = items.filter((item) => asPricingStatus(item.pricing_status) === "Needs Review").length;
    const inactiveCount = items.filter((item) => asPricingStatus(item.pricing_status) === "Inactive").length;
    const favoritesCount = items.filter((item) => item.favorite).length;
    const recentlyAddedCount = items.filter((item) => {
      const createdAt = item.created_at ? new Date(item.created_at).getTime() : 0;
      if (!createdAt) return false;
      return createdAt >= recentWindowStart;
    }).length;
    const percent = total > 0 ? Math.round((activeCount / total) * 100) : 0;
    return { total, activeCount, needsReviewCount, inactiveCount, favoritesCount, recentlyAddedCount, percent };
  }, [items, recentWindowStart]);

  const taxonomyCategoryById = useMemo(() => {
    const map = new Map<string, PricingTaxonomyCategoryRow>();
    taxonomyCategories.forEach((entry) => {
      map.set(entry.id, entry);
    });
    return map;
  }, [taxonomyCategories]);

  const taxonomySubcategoryById = useMemo(() => {
    const map = new Map<string, PricingTaxonomySubcategoryRow>();
    taxonomySubcategories.forEach((entry) => {
      map.set(entry.id, entry);
    });
    return map;
  }, [taxonomySubcategories]);

  const taxonomyItemGroupById = useMemo(() => {
    const map = new Map<string, PricingTaxonomyItemGroupRow>();
    taxonomyItemGroups.forEach((entry) => {
      map.set(entry.id, entry);
    });
    return map;
  }, [taxonomyItemGroups]);

  const taxonomyAssignmentByItemId = useMemo(() => {
    const map = new Map<string, PricingTaxonomyAssignmentRow>();
    taxonomyAssignments.forEach((entry) => {
      map.set(entry.pricing_library_item_id, entry);
    });
    return map;
  }, [taxonomyAssignments]);

  const groupedItemRows = useMemo<GroupedItemRow[]>(() => {
    const groups = new Map<string, GroupedItemRow>();

    function resolveTaxonomyPath(groupId: string | null | undefined) {
      if (!groupId) return null;
      const group = taxonomyItemGroupById.get(groupId);
      if (!group || group.archived) return null;
      const subcategory = taxonomySubcategoryById.get(group.subcategory_id);
      if (!subcategory || subcategory.archived) return null;
      const category = taxonomyCategoryById.get(subcategory.category_id);
      if (!category || category.archived) return null;
      return {
        groupId: group.id,
        groupName: group.name,
        path: `${category.name} / ${subcategory.name} / ${group.name}`,
      };
    }

    scopedItems.forEach((item) => {
      const taxonomyAssignment = taxonomyAssignmentByItemId.get(item.id);
      const taxonomyPath = resolveTaxonomyPath(taxonomyAssignment?.item_group_id);
      const legacyLabel = String(item.service || "").trim() || "Untitled item";
      const legacyKey = normalizeItemKey(item.service);
      const itemKey = taxonomyPath ? `tax:${taxonomyPath.groupId}` : `legacy:${legacyKey}`;
      if (!taxonomyPath && !legacyKey) return;

      const existing = groups.get(itemKey);
      if (existing) {
        existing.rows.push(item);
        existing.bestScore = Math.max(existing.bestScore, 0);
        if (item.active) existing.activeCount += 1;
        return;
      }

      groups.set(itemKey, {
        key: itemKey,
        itemLabel: taxonomyPath?.groupName || legacyLabel,
        rows: [item],
        activeCount: item.active ? 1 : 0,
        bestScore: 0,
        source: taxonomyPath ? "taxonomy" : "legacy",
        taxonomyPath: taxonomyPath?.path || null,
        serviceLabel: taxonomyPath ? legacyLabel : null,
      });
    });

    const grouped = Array.from(groups.values()).map((group) => ({
      ...group,
      rows: [...group.rows].sort((left, right) => {
        const descriptionCompare = compareBlankLastAlphabetical(left.description, right.description);
        if (descriptionCompare !== 0) return descriptionCompare;

        const sizeCompare = compareBlankLastNatural(left.specification, right.specification);
        if (sizeCompare !== 0) return sizeCompare;

        const unitCompare = compareBlankLastAlphabetical(left.unit, right.unit);
        if (unitCompare !== 0) return unitCompare;

        return left.id.localeCompare(right.id);
      }),
    }));

    return grouped.sort((left, right) => {
      const labelCompare = compareBlankLastAlphabetical(left.itemLabel, right.itemLabel);
      if (labelCompare !== 0) return labelCompare;
      return right.activeCount - left.activeCount;
    });
  }, [scopedItems, taxonomyAssignmentByItemId, taxonomyCategoryById, taxonomyItemGroupById, taxonomySubcategoryById]);

  const groupedItemsByKey = useMemo(() => {
    const map = new Map<string, GroupedItemRow>();
    groupedItemRows.forEach((group) => {
      map.set(group.key, group);
    });
    return map;
  }, [groupedItemRows]);

  const duplicateGroups = useMemo<DuplicateGroup[]>(() => {
    const groups = new Map<string, PricingLibraryRow[]>();

    items
      .filter((item) => item.active)
      .forEach((item) => {
        const key = duplicateKey(item);
        if (!key.replace(/\|/g, "").trim()) return;
        const existing = groups.get(key);
        if (existing) {
          existing.push(item);
        } else {
          groups.set(key, [item]);
        }
      });

    return Array.from(groups.entries())
      .filter(([, rows]) => rows.length > 1)
      .map(([key, rows]) => ({ key, rows }))
      .sort((a, b) => b.rows.length - a.rows.length);
  }, [items]);

  const estimateTypeViewOptions: EstimateTypeFilter[] = useMemo(() => {
    const sortedTypes = sortDisplayValuesAlphabetical([...estimateTypes]) as EstimateType[];
    return [ALL_ITEMS_FILTER, ...sortedTypes];
  }, []);

  const categoryFilterOptions = useMemo(() => {
    const selectedEstimateType = filterState.estimateTypeFilter === ALL_ITEMS_FILTER ? null : filterState.estimateTypeFilter;
    return taxonomyCategories
      .filter((entry) => !entry.archived)
      .filter((entry) => {
        if (!selectedEstimateType) return true;
        return !entry.estimate_type || entry.estimate_type === selectedEstimateType;
      })
      .sort((left, right) => compareAlphabeticalDisplayValues(left.name, right.name));
  }, [filterState.estimateTypeFilter, taxonomyCategories]);

  const subcategoryFilterOptions = useMemo(() => {
    if (!enterpriseFilters.categoryId) return [];
    return taxonomySubcategories
      .filter((entry) => !entry.archived && entry.category_id === enterpriseFilters.categoryId)
      .sort((left, right) => compareAlphabeticalDisplayValues(left.name, right.name));
  }, [enterpriseFilters.categoryId, taxonomySubcategories]);

  const itemGroupFilterOptions = useMemo(() => {
    if (!enterpriseFilters.subcategoryId) return [];
    return taxonomyItemGroups
      .filter((entry) => !entry.archived && entry.subcategory_id === enterpriseFilters.subcategoryId)
      .sort((left, right) => compareAlphabeticalDisplayValues(left.name, right.name));
  }, [enterpriseFilters.subcategoryId, taxonomyItemGroups]);

  const totalPages = Math.max(1, Math.ceil(totalSearchCount / Math.max(1, enterpriseFilters.pageSize)));

  const groupedRows = useMemo(() => {
    if (!activeItemGroupKey) return [];
    const activeGroup = groupedItemsByKey.get(activeItemGroupKey);
    if (!activeGroup) return [];

    return [...activeGroup.rows]
      .sort((left, right) => {
        const descriptionCompare = compareBlankLastAlphabetical(left.description, right.description);
        if (descriptionCompare !== 0) return descriptionCompare;

        const sizeCompare = compareBlankLastNatural(left.specification, right.specification);
        if (sizeCompare !== 0) return sizeCompare;

        const unitCompare = compareBlankLastAlphabetical(left.unit, right.unit);
        if (unitCompare !== 0) return unitCompare;

        const estimateTypeCompare = compareBlankLastAlphabetical(left.estimate_type, right.estimate_type);
        if (estimateTypeCompare !== 0) return estimateTypeCompare;

        return left.id.localeCompare(right.id);
      });
  }, [activeItemGroupKey, groupedItemsByKey]);

  const activeGroupedItem = useMemo(
    () => (activeItemGroupKey ? groupedItemsByKey.get(activeItemGroupKey) || null : null),
    [activeItemGroupKey, groupedItemsByKey],
  );

  const productionFilteredGroups = useMemo(() => {
    return groupedItemRows.filter((group) => {
      if (productionFilter === "all") return true;

      const firstRow = group.rows[0];
      const assignment = firstRow ? productionAssignments[firstRow.id] : undefined;
      const profile = firstRow ? productionProfiles[firstRow.id] : undefined;
      const templateMatch = assignment?.production_template_id ? productionTemplates.find((template) => template.id === assignment.production_template_id) : null;
      const needsReview = Boolean(templateMatch && templateMatch.production_review_status === "needs_review") || Boolean(profile && profile.production_review_status === "needs_review");

      if (productionFilter === "none") {
        return !assignment || assignment.profile_mode === "none";
      }

      if (productionFilter === "template") {
        return assignment?.profile_mode === "template";
      }

      if (productionFilter === "custom") {
        return assignment?.profile_mode === "custom" || Boolean(profile);
      }

      if (productionFilter === "needs_review") {
        return needsReview;
      }

      return true;
    });
  }, [groupedItemRows, productionAssignments, productionFilter, productionProfiles, productionTemplates]);

  const activeStatusFilterValue = filterState.statusFilter === "inactive"
    ? "inactive"
    : filterState.statusFilter === "active"
      ? "active"
      : "all";
  const reviewStatusFilterValue = filterState.statusFilter === "needs_review" ? "needs_review" : "all";

  const visibleRows = items.filter((row) => {
    if (productionFilter === "all") return true;
    const mode = getProductionModeForRow(row);
    const template = getProductionTemplateForRow(row);
    const profile = getProductionProfileForRow(row);
    const needsReview = Boolean(template && template.production_review_status === "needs_review") || Boolean(profile && profile.production_review_status === "needs_review");

    if (productionFilter === "none") return mode === "none";
    if (productionFilter === "template") return mode === "template";
    if (productionFilter === "custom") return mode === "custom";
    if (productionFilter === "needs_review") return needsReview;
    return true;
  });

  function getProductionAssignmentForRow(row: PricingLibraryRow) {
    return productionAssignments[row.id] || null;
  }

  function getProductionModeForRow(row: PricingLibraryRow): ProductionAssignmentMode {
    const assignment = getProductionAssignmentForRow(row);
    if (!assignment) return "none";
    return assignment.profile_mode || "none";
  }

  function getProductionTemplateForRow(row: PricingLibraryRow) {
    const assignment = getProductionAssignmentForRow(row);
    if (!assignment?.production_template_id) return null;
    return productionTemplates.find((template) => template.id === assignment.production_template_id) || null;
  }

  function getProductionProfileForRow(row: PricingLibraryRow) {
    return productionProfiles[row.id] || null;
  }

  function getProductionStatusLabel(row: PricingLibraryRow) {
    const mode = getProductionModeForRow(row);
    if (mode === "template") {
      const template = getProductionTemplateForRow(row);
      const review = template?.production_review_status === "needs_review" ? "Needs Review" : "Ready";
      return template ? `Template: ${template.name} (${review})` : "Template assigned";
    }

    if (mode === "custom") {
      const profile = getProductionProfileForRow(row);
      const review = profile?.production_review_status === "needs_review" ? "Needs Review" : "Ready";
      return profile?.profile_name ? `Custom: ${profile.profile_name} (${review})` : `Custom profile (${review})`;
    }

    return "No Production Assigned";
  }

  function openItemGroupFromGroup(group: GroupedItemRow) {
    setActiveItemGroupKey(group.key);
    setActiveItemGroupLabel(group.itemLabel);
    setGroupModalOpen(true);
    setEditDraft(null);
    setEditMessage("");
  }

  function groupForRow(row: PricingLibraryRow) {
    return groupedItemRows.find((group) => group.rows.some((member) => member.id === row.id)) || null;
  }

  function openItemGroupForRow(row: PricingLibraryRow) {
    const group = groupForRow(row);
    if (!group) {
      setGroupActionMessage("This item could not be mapped to a group. Refresh and try again.");
      return;
    }
    openItemGroupFromGroup(group);
  }

  function openEditGroupForRow(row: PricingLibraryRow) {
    const group = groupForRow(row);
    if (!group) {
      setGroupActionMessage("This item could not be mapped to a group. Refresh and try again.");
      return;
    }
    openEditGroup(group);
  }

  function applySummaryCard(card: SummaryCardKey) {
    setActiveCard(card);
    setEnterpriseFilters((current) => ({ ...current, page: 1 }));
    if (card === "active") {
      setFilterState((current) => ({ ...current, statusFilter: "active" }));
    } else if (card === "needs_review") {
      setFilterState((current) => ({ ...current, statusFilter: "needs_review" }));
    } else if (card === "inactive") {
      setFilterState((current) => ({ ...current, statusFilter: "inactive" }));
    } else {
      setFilterState((current) => ({ ...current, statusFilter: "all" }));
    }
  }

  async function updateRowStatus(row: PricingLibraryRow, nextStatus: PricingStatus) {
    const reviewedAt = nextStatus === "Needs Review" ? null : (row.pricing_reviewed_at || new Date().toISOString());
    const payload = {
      pricing_status: nextStatus,
      active: nextStatus !== "Inactive",
      pricing_reviewed_at: reviewedAt,
      updated_at: new Date().toISOString(),
    };

    const { error: updateError } = await supabase
      .from("estimate_labor_unit_defaults")
      .update(payload)
      .eq("id", row.id);

    if (updateError) {
      throw updateError;
    }

    setItems((current) => current.map((item) => item.id === row.id ? {
      ...item,
      pricing_status: nextStatus,
      active: nextStatus !== "Inactive",
      pricing_reviewed_at: reviewedAt,
      updated_at: payload.updated_at,
    } : item));
  }

  async function activateRow(row: PricingLibraryRow) {
    const missing = missingPricingFields(row);
    if (missing.length > 0) {
      setBulkMessage(`Cannot Activate\n\nThe following fields still require review:\n\n${missing.map((field) => `- ${field}`).join("\n")}`);
      return;
    }

    if (needsReviewedZeroConfirmation(row)) {
      const confirmed = window.confirm("This item has one or more zero-value cost components. Confirm these zero values are intentionally reviewed before activation.");
      if (!confirmed) {
        setBulkMessage("Activation cancelled. Confirm zero-value components before activating this record.");
        return;
      }
    }

    const exactDuplicate = items.find((item) => item.id !== row.id && duplicateVariationKey(item) === duplicateVariationKey(row));
    if (exactDuplicate) {
      setBulkMessage(`Cannot activate due to duplicate variation conflict with record ${exactDuplicate.id}.`);
      return;
    }

    await updateRowStatus(row, "Active");
    setBulkMessage("Item activated and now available in Estimate Workspace.");
  }

  async function bulkUpdateSelected(action: "activate" | "inactive" | "assign_supplier" | "assign_type") {
    if (!selectedReviewRows.length || bulkBusy) return;

    setBulkBusy(true);
    setBulkMessage("");

    const selectedItems = items.filter((item) => selectedReviewRows.includes(item.id));
    const failures: string[] = [];

    for (const row of selectedItems) {
      try {
        if (action === "activate") {
          const missing = missingPricingFields(row);
          if (missing.length > 0) {
            failures.push(`${row.service || "Item"}: missing ${missing.join(", ")}`);
            continue;
          }

          if (needsReviewedZeroConfirmation(row)) {
            failures.push(`${row.service || "Item"}: zero-value components require per-item reviewed confirmation`);
            continue;
          }

          const exactDuplicate = items.find((item) => item.id !== row.id && duplicateVariationKey(item) === duplicateVariationKey(row));
          if (exactDuplicate) {
            failures.push(`${row.service || "Item"}: duplicate conflict`);
            continue;
          }

          await updateRowStatus(row, "Active");
          continue;
        }

        if (action === "inactive") {
          await updateRowStatus(row, "Inactive");
          continue;
        }

        if (action === "assign_supplier") {
          const supplier = bulkDraft.supplier.trim();
          if (!supplier) {
            failures.push(`${row.service || "Item"}: supplier is required`);
            continue;
          }

          const updatedAt = new Date().toISOString();
          const { error: supplierError } = await supabase
            .from("estimate_labor_unit_defaults")
            .update({ supplier, updated_at: updatedAt })
            .eq("id", row.id);

          if (supplierError) {
            failures.push(`${row.service || "Item"}: ${supplierError.message}`);
            continue;
          }

          setItems((current) => current.map((item) => item.id === row.id ? { ...item, supplier, updated_at: updatedAt } : item));
          continue;
        }

        if (action === "assign_type") {
          if (bulkDraft.estimateType === ALL_ITEMS_FILTER) {
            failures.push(`${row.service || "Item"}: select a specific estimate type`);
            continue;
          }

          const updatedAt = new Date().toISOString();
          const { error: typeError } = await supabase
            .from("estimate_labor_unit_defaults")
            .update({ estimate_type: bulkDraft.estimateType, updated_at: updatedAt })
            .eq("id", row.id);

          if (typeError) {
            failures.push(`${row.service || "Item"}: ${typeError.message}`);
            continue;
          }

          setItems((current) => current.map((item) => item.id === row.id ? { ...item, estimate_type: bulkDraft.estimateType, updated_at: updatedAt } : item));
        }
      } catch (rowError) {
        failures.push(`${row.service || "Item"}: ${rowError instanceof Error ? rowError.message : "Unknown error"}`);
      }
    }

    setBulkBusy(false);
    if (failures.length > 0) {
      setBulkMessage(`Some selected records could not be updated:\n${failures.slice(0, 8).map((entry) => `- ${entry}`).join("\n")}`);
    } else {
      setBulkMessage("Bulk action completed.");
    }
  }

  function openExistingGroupByKey(key: string) {
    const group = groupedItemsByKey.get(key);
    if (!group) return;
    setAddGroupOpen(false);
    setEditGroupOpen(false);
    setMergePreviewOpen(false);
    openItemGroupFromGroup(group);
  }

  function openAddGroup() {
    setAddGroupDraft({
      name: "",
      estimateType: filterState.estimateTypeFilter,
      category: "",
      notes: "",
    });
    setAddGroupExistingKey(null);
    setAddGroupMessage("");
    setAddGroupOpen(true);
  }

  function openEditGroup(group: GroupedItemRow) {
    if (group.source === "taxonomy") {
      setGroupActionMessage("This group is managed by normalized taxonomy. Use Taxonomy Item Groups to rename, move, archive, or restore it.");
      return;
    }

    const first = group.rows[0];
    setEditGroupDraft({
      key: group.key,
      currentName: group.itemLabel,
      nextName: group.itemLabel,
      estimateType: first && isEstimateType(first.estimate_type) ? first.estimate_type : ALL_ITEMS_FILTER,
      category: extractCategoryFromDescription(first?.description),
      activeMode: group.activeCount === 0 ? "all_inactive" : "all_active",
    });
    setEditGroupMessage("");
    setEditGroupExistingTargetKey(null);
    setMoveGroupTarget("");
    setMergeConflicts([]);
    setEditGroupOpen(true);
  }

  function checkGroupDuplicateConflicts(sourceRows: PricingLibraryRow[], targetRows: PricingLibraryRow[], renamedService: string) {
    const targetByKey = new Map<string, PricingLibraryRow>();
    targetRows.forEach((row) => {
      targetByKey.set(duplicateVariationKey(row), row);
    });

    const conflicts: MergeConflict[] = [];
    sourceRows.forEach((row) => {
      const key = duplicateVariationKey(row, renamedService);
      const existing = targetByKey.get(key);
      if (existing) {
        conflicts.push({ sourceRow: row, conflictRow: existing });
      }
    });

    return conflicts;
  }

  function applyLocalGroupUpdate(previousServiceKey: string, nextServiceName: string, updates?: { active?: boolean | null; estimateType?: EstimateTypeFilter }) {
    if (previousServiceKey.startsWith("tax:")) {
      return;
    }

    const normalizedPrevious = previousServiceKey.startsWith("legacy:")
      ? previousServiceKey.slice("legacy:".length)
      : previousServiceKey;
    const normalizedNext = normalizeGroupName(nextServiceName);
    const nowIso = new Date().toISOString();

    setItems((current) => current.map((item) => {
      if (normalizeItemKey(item.service) !== normalizedPrevious) return item;
      return {
        ...item,
        service: normalizedNext,
        active: typeof updates?.active === "boolean" ? updates.active : item.active,
        estimate_type: updates?.estimateType && updates.estimateType !== ALL_ITEMS_FILTER ? updates.estimateType : item.estimate_type,
        updated_at: nowIso,
      };
    }));
  }

  async function handleAddGroupSubmit() {
    if (addGroupBusy) return;

    const normalizedName = normalizeGroupName(addGroupDraft.name);
    if (!normalizedName) {
      setAddGroupMessage("Group Name / Item is required.");
      return;
    }

    if (addGroupDraft.notes.trim()) {
      setAddGroupMessage("Group-level notes are not stored in the current schema. Save notes on individual pricing items.");
      return;
    }

    const existingGroup = groupedItemRows.find((group) =>
      group.source === "legacy" && normalizeItemKey(group.itemLabel) === normalizeItemKey(normalizedName),
    );
    if (existingGroup) {
      setAddGroupExistingKey(existingGroup.key);
      setAddGroupMessage("Group already exists. Open Existing Group or Cancel.");
      return;
    }

    setAddGroupBusy(true);
    setAddGroupMessage("");
    setAddGroupBusy(false);

    setAddGroupOpen(false);
    setGroupActionMessage("Group created as a derived heading. Add the first pricing variation using your existing add-item flow.");

    const syntheticGroup: GroupedItemRow = {
      key: `legacy:${normalizeItemKey(normalizedName)}`,
      itemLabel: normalizedName,
      rows: [],
      activeCount: 0,
      bestScore: 0,
      source: "legacy",
      taxonomyPath: null,
      serviceLabel: null,
    };

    setActiveItemGroupKey(syntheticGroup.key);
    setActiveItemGroupLabel(syntheticGroup.itemLabel);
    setGroupModalOpen(true);
  }

  async function renameGroupAcrossMembers(sourceKey: string, nextName: string, options?: { forceEstimateType?: EstimateTypeFilter; forceActive?: boolean }) {
    const sourceGroup = groupedItemsByKey.get(sourceKey);
    if (!sourceGroup || sourceGroup.rows.length === 0) {
      throw new Error("This group has no persisted items to update.");
    }

    const rowIds = sourceGroup.rows.map((row) => row.id);
    const updatePayload: {
      service: string;
      updated_at: string;
      estimate_type?: string;
      active?: boolean;
    } = {
      service: nextName,
      updated_at: new Date().toISOString(),
    };

    if (options?.forceEstimateType && options.forceEstimateType !== ALL_ITEMS_FILTER) {
      updatePayload.estimate_type = options.forceEstimateType;
    }

    if (typeof options?.forceActive === "boolean") {
      updatePayload.active = options.forceActive;
    }

    const { error: updateError } = await supabase
      .from("estimate_labor_unit_defaults")
      .update(updatePayload)
      .in("id", rowIds);

    if (updateError) {
      throw updateError;
    }

    applyLocalGroupUpdate(sourceKey, nextName, {
      active: options?.forceActive,
      estimateType: options?.forceEstimateType,
    });
  }

  async function handleEditGroupSave() {
    if (!editGroupDraft || editGroupBusy) return;

    const normalizedNextName = normalizeGroupName(editGroupDraft.nextName);
    if (!normalizedNextName) {
      setEditGroupMessage("Group name is required.");
      return;
    }

    const sourceGroup = groupedItemsByKey.get(editGroupDraft.key);
    if (!sourceGroup || sourceGroup.rows.length === 0) {
      setEditGroupMessage("Cannot edit an empty derived group. Add at least one pricing variation first.");
      return;
    }
    if (sourceGroup.source !== "legacy") {
      setEditGroupMessage("This group is taxonomy-managed. Use Taxonomy Item Groups for group-level edits.");
      return;
    }

    const affectedCount = sourceGroup.rows.length;
    const destinationKey = `legacy:${normalizeItemKey(normalizedNextName)}`;
    const renamingToDifferentGroup = destinationKey !== editGroupDraft.key;
    const destinationGroup = renamingToDifferentGroup ? groupedItemsByKey.get(destinationKey) : undefined;

    if (destinationGroup) {
      const conflicts = checkGroupDuplicateConflicts(sourceGroup.rows, destinationGroup.rows, normalizedNextName);
      setEditGroupExistingTargetKey(destinationGroup.key);

      if (conflicts.length > 0) {
        setMergeConflicts(conflicts);
        setMergePreviewOpen(true);
        setEditGroupMessage(`Group already exists. Merge blocked: ${conflicts.length} duplicate variation conflict(s) detected.`);
        return;
      }

      setMergeConflicts([]);
      setMergePreviewOpen(true);
      setEditGroupMessage("Group already exists. Review merge preview, then Merge Into Existing Group.");
      return;
    }

    if (renamingToDifferentGroup) {
      const confirmed = window.confirm(`Rename Pricing Library Group\n\nRenaming ${editGroupDraft.currentName} to ${normalizedNextName} will update ${affectedCount} pricing-library items. Continue?`);
      if (!confirmed) return;
    }

    setEditGroupBusy(true);
    setEditGroupMessage("");

    try {
      await renameGroupAcrossMembers(editGroupDraft.key, normalizedNextName, {
        forceEstimateType: editGroupDraft.estimateType,
        forceActive: editGroupDraft.activeMode === "all_active",
      });

      setGroupActionMessage(`Group updated. ${affectedCount} member item(s) were updated atomically.`);
      setEditGroupOpen(false);

      const updatedKey = `legacy:${normalizeItemKey(normalizedNextName)}`;
      setActiveItemGroupKey(updatedKey);
      setActiveItemGroupLabel(normalizedNextName);
      setGroupModalOpen(true);
    } catch (groupUpdateError) {
      const messageText = groupUpdateError instanceof Error ? groupUpdateError.message : "Unknown error";
      setEditGroupMessage(`Could not update group. ${messageText}`);
    } finally {
      setEditGroupBusy(false);
    }
  }

  async function handleMergeIntoExistingGroup() {
    if (!editGroupDraft || !editGroupExistingTargetKey || editGroupBusy) return;
    if (mergeConflicts.length > 0) {
      setEditGroupMessage("Merge blocked because duplicate variations would be created.");
      return;
    }

    const sourceGroup = groupedItemsByKey.get(editGroupDraft.key);
    const targetGroup = groupedItemsByKey.get(editGroupExistingTargetKey);
    if (!sourceGroup || !targetGroup) {
      setEditGroupMessage("Could not locate source or target group for merge.");
      return;
    }
    if (sourceGroup.source !== "legacy" || targetGroup.source !== "legacy") {
      setEditGroupMessage("Merge is only available for legacy service-derived groups in this phase.");
      return;
    }

    const confirmed = window.confirm(`Group Already Exists\n\nMerge ${sourceGroup.itemLabel} into ${targetGroup.itemLabel}? This will move ${sourceGroup.rows.length} item(s) and keep all variation-level data.`);
    if (!confirmed) return;

    setEditGroupBusy(true);
    setEditGroupMessage("");

    try {
      await renameGroupAcrossMembers(sourceGroup.key, targetGroup.itemLabel, {
        forceEstimateType: editGroupDraft.estimateType,
        forceActive: editGroupDraft.activeMode === "all_active",
      });

      setEditGroupOpen(false);
      setMergePreviewOpen(false);
      setGroupActionMessage(`Merged ${sourceGroup.rows.length} item(s) into ${targetGroup.itemLabel}.`);
      openExistingGroupByKey(targetGroup.key);
    } catch (groupUpdateError) {
      const messageText = groupUpdateError instanceof Error ? groupUpdateError.message : "Unknown error";
      setEditGroupMessage(`Could not merge groups. ${messageText}`);
    } finally {
      setEditGroupBusy(false);
    }
  }

  async function handleMoveItemsToAnotherGroup() {
    if (!editGroupDraft || editGroupBusy) return;

    const destinationName = normalizeGroupName(moveGroupTarget);
    if (!destinationName) {
      setEditGroupMessage("Enter a destination group name.");
      return;
    }

    const sourceGroup = groupedItemsByKey.get(editGroupDraft.key);
    if (!sourceGroup || sourceGroup.rows.length === 0) {
      setEditGroupMessage("This group has no persisted items to move.");
      return;
    }
    if (sourceGroup.source !== "legacy") {
      setEditGroupMessage("Move is only available for legacy service-derived groups in this phase.");
      return;
    }

    const destinationGroup = groupedItemRows.find((group) =>
      group.source === "legacy" && normalizeItemKey(group.itemLabel) === normalizeItemKey(destinationName),
    );
    if (!destinationGroup) {
      setEditGroupMessage("Destination group was not found.");
      return;
    }
    if (destinationGroup.source !== "legacy") {
      setEditGroupMessage("Destination must be a legacy service-derived group in this phase.");
      return;
    }

    if (destinationGroup.key === sourceGroup.key) {
      setEditGroupMessage("Destination group must be different from the current group.");
      return;
    }

    const conflicts = checkGroupDuplicateConflicts(sourceGroup.rows, destinationGroup.rows, destinationGroup.itemLabel);
    if (conflicts.length > 0) {
      setMergeConflicts(conflicts);
      setMergePreviewOpen(true);
      setEditGroupMessage(`Move blocked: ${conflicts.length} duplicate variation conflict(s) detected in destination group.`);
      return;
    }

    const confirmed = window.confirm(`Move Items to Another Group\n\nMove ${sourceGroup.rows.length} item(s) from ${sourceGroup.itemLabel} to ${destinationGroup.itemLabel}?`);
    if (!confirmed) return;

    setEditGroupBusy(true);
    setEditGroupMessage("");

    try {
      await renameGroupAcrossMembers(sourceGroup.key, destinationGroup.itemLabel);
      setEditGroupOpen(false);
      setGroupActionMessage(`Moved ${sourceGroup.rows.length} item(s) to ${destinationGroup.itemLabel}.`);
      openExistingGroupByKey(destinationGroup.key);
    } catch (moveError) {
      const messageText = moveError instanceof Error ? moveError.message : "Unknown error";
      setEditGroupMessage(`Could not move items. ${messageText}`);
    } finally {
      setEditGroupBusy(false);
    }
  }

  function beginEdit(item: PricingLibraryRow) {
    setEditDraft({
      id: item.id,
      service: String(item.service || ""),
      description: String(item.description || ""),
      specification: String(item.specification || ""),
      unit: String(item.unit || ""),
      unit_price: Number(item.unit_price || 0).toFixed(2),
      active: Boolean(item.active),
    });
    setEditMessage("");
  }

  function closeProductionEditor() {
    setProductionEditorOpen(false);
    setSelectedProductionItem(null);
    setProductionEditorDraft(null);
    setProductionEditorMessage("");
    setProductionTemplateSearch("");
    setProductionTemplateCategoryFilter("all");
  }

  function hasUnsavedProductionChanges() {
    if (!selectedProductionItem || !productionEditorDraft) return false;

    const assignment = productionAssignments[selectedProductionItem.id];
    const profile = productionProfiles[selectedProductionItem.id];
    const currentMode = assignment?.profile_mode || (profile ? "custom" : "none");
    const currentTemplateId = assignment?.production_template_id || "";

    return (
      productionEditorDraft.mode !== currentMode ||
      productionEditorDraft.productionTemplateId !== currentTemplateId ||
      productionEditorDraft.profileName !== String(profile?.profile_name || selectedProductionItem.service || "") ||
      productionEditorDraft.crewSize !== String(profile?.crew_size ?? 1) ||
      productionEditorDraft.productionQuantity !== String(profile?.production_quantity ?? 1) ||
      productionEditorDraft.productionUnit !== String(profile?.production_unit || selectedProductionItem.unit || "each") ||
      productionEditorDraft.estimatedLaborHours !== String(profile?.estimated_labor_hours ?? Number(selectedProductionItem.labor_hours_per_unit || 0)) ||
      productionEditorDraft.setupTimeMinutes !== String(profile?.setup_time_minutes ?? 0) ||
      productionEditorDraft.cleanupTimeMinutes !== String(profile?.cleanup_time_minutes ?? 0) ||
      productionEditorDraft.difficulty !== String(profile?.difficulty ?? 1) ||
      productionEditorDraft.wasteFactorPercent !== String(profile?.waste_factor_percent ?? 0) ||
      productionEditorDraft.materialYield !== String(profile?.material_yield ?? 1) ||
      productionEditorDraft.packagingUnit !== String(profile?.packaging_unit || "") ||
      productionEditorDraft.season !== String(profile?.season || "") ||
      productionEditorDraft.weatherSensitive !== Boolean(profile?.weather_sensitive) ||
      productionEditorDraft.workEnvironment !== String(profile?.work_environment || "Outdoor") ||
      productionEditorDraft.notes !== String(profile?.notes || "") ||
      productionEditorDraft.primaryEquipment !== String(productionTemplateEquipment[currentTemplateId]?.find((entry) => entry.role === "primary")?.equipment_name || "") ||
      productionEditorDraft.secondaryEquipment !== String(productionTemplateEquipment[currentTemplateId]?.find((entry) => entry.role === "secondary")?.equipment_name || "") ||
      productionEditorDraft.equipmentQuantity !== String(productionTemplateEquipment[currentTemplateId]?.[0]?.equipment_quantity || 1) ||
      productionEditorDraft.equipmentHours !== String(productionTemplateEquipment[currentTemplateId]?.[0]?.equipment_hours || 0) ||
      productionEditorDraft.productionReviewStatus !== String(profile?.production_review_status || "needs_review")
    );
  }

  function requestCloseProductionEditor() {
    if (hasUnsavedProductionChanges()) {
      const confirmed = window.confirm("You have unsaved production changes. Close anyway?");
      if (!confirmed) return;
    }

    closeProductionEditor();
  }

  function buildProductionEditorDraft(item: PricingLibraryRow): ProductionEditorDraft {
    const assignment = productionAssignments[item.id];
    const profile = productionProfiles[item.id];
    const mode = assignment?.profile_mode || (profile ? "custom" : "none");

    return {
      itemId: item.id,
      mode,
      productionTemplateId: assignment?.production_template_id || "",
      profileName: profile?.profile_name || String(item.service || ""),
      crewSize: String(profile?.crew_size ?? 1),
      productionQuantity: String(profile?.production_quantity ?? 1),
      productionUnit: profile?.production_unit || String(item.unit || "each"),
      estimatedLaborHours: String(profile?.estimated_labor_hours ?? Number(item.labor_hours_per_unit || 0)),
      setupTimeMinutes: String(profile?.setup_time_minutes ?? 0),
      cleanupTimeMinutes: String(profile?.cleanup_time_minutes ?? 0),
      difficulty: String(profile?.difficulty ?? 1),
      wasteFactorPercent: String(profile?.waste_factor_percent ?? 0),
      materialYield: String(profile?.material_yield ?? 1),
      packagingUnit: profile?.packaging_unit || "",
      season: profile?.season || "",
      weatherSensitive: Boolean(profile?.weather_sensitive),
      workEnvironment: profile?.work_environment || "Outdoor",
      notes: profile?.notes || "",
      primaryEquipment: productionTemplateEquipment[assignment?.production_template_id || ""]?.find((entry) => entry.role === "primary")?.equipment_name || "",
      secondaryEquipment: "",
      equipmentQuantity: "1",
      equipmentHours: "0",
      productionReviewStatus: profile?.production_review_status || "needs_review",
    };
  }

  function beginProductionEdit(item: PricingLibraryRow) {
    const nextDraft = buildProductionEditorDraft(item);

    setSelectedProductionItem(item);
    setProductionEditorDraft(nextDraft);
    setProductionEditorOpen(true);
    setProductionEditorMessage("");
  }

  async function saveProductionEditorDraft(options?: { closeAfterSave?: boolean }) {
    if (!productionEditorDraft || productionEditorBusy) return;

    setProductionEditorBusy(true);
    setProductionEditorMessage("");

    try {
      if (productionEditorDraft.mode === "none") {
        const { error: clearError } = await supabase
          .from("pricing_library_production_assignments")
          .upsert({
            pricing_library_item_id: productionEditorDraft.itemId,
            profile_mode: "none",
            production_template_id: null,
            updated_by: null,
            updated_at: new Date().toISOString(),
          }, { onConflict: "pricing_library_item_id" });

        if (clearError) throw clearError;

        setProductionAssignments((current) => {
          const next = { ...current };
          next[productionEditorDraft.itemId] = {
            pricing_library_item_id: productionEditorDraft.itemId,
            profile_mode: "none",
            production_template_id: null,
          };
          return next;
        });
        setProductionEditorMessage("No Production saved.");
        await refreshProductionMetadata();
        if (options?.closeAfterSave) closeProductionEditor();
        return;
      }

      if (productionEditorDraft.mode === "template") {
        if (!productionEditorDraft.productionTemplateId) {
          throw new Error("Select a production template.");
        }

        const { error: templateError } = await supabase.rpc("assign_pricing_item_production_template", {
          p_pricing_library_item_id: productionEditorDraft.itemId,
          p_production_template_id: productionEditorDraft.productionTemplateId,
          p_replace_custom_profile: true,
        });

        if (templateError) throw templateError;

        setProductionAssignments((current) => ({
          ...current,
          [productionEditorDraft.itemId]: {
            pricing_library_item_id: productionEditorDraft.itemId,
            profile_mode: "template",
            production_template_id: productionEditorDraft.productionTemplateId,
          },
        }));
        setProductionProfiles((current) => {
          const next = { ...current };
          delete next[productionEditorDraft.itemId];
          return next;
        });
        setProductionEditorMessage("Template assigned.");
        await refreshProductionMetadata();
        if (options?.closeAfterSave) closeProductionEditor();
        return;
      }

      const { error: profileError } = await supabase.rpc("assign_pricing_item_custom_production_profile", {
        p_pricing_library_item_id: productionEditorDraft.itemId,
        p_template_source_id: productionEditorDraft.productionTemplateId || undefined,
        p_profile_name: productionEditorDraft.profileName,
        p_crew_size: Number(productionEditorDraft.crewSize || 1),
        p_production_quantity: Number(productionEditorDraft.productionQuantity || 1),
        p_production_unit: productionEditorDraft.productionUnit,
        p_estimated_labor_hours: Number(productionEditorDraft.estimatedLaborHours || 0),
        p_setup_time_minutes: Number(productionEditorDraft.setupTimeMinutes || 0),
        p_cleanup_time_minutes: Number(productionEditorDraft.cleanupTimeMinutes || 0),
        p_difficulty: Number(productionEditorDraft.difficulty || 1),
        p_waste_factor_percent: Number(productionEditorDraft.wasteFactorPercent || 0),
        p_material_yield: Number(productionEditorDraft.materialYield || 1),
        p_packaging_unit: productionEditorDraft.packagingUnit,
        p_season: productionEditorDraft.season,
        p_weather_sensitive: productionEditorDraft.weatherSensitive,
        p_work_environment: productionEditorDraft.workEnvironment,
        p_notes: productionEditorDraft.notes,
        p_primary_equipment: productionEditorDraft.primaryEquipment,
        p_secondary_equipment: productionEditorDraft.secondaryEquipment,
        p_equipment_quantity: Number(productionEditorDraft.equipmentQuantity || 1),
        p_equipment_hours: Number(productionEditorDraft.equipmentHours || 0),
        p_production_review_status: productionEditorDraft.productionReviewStatus,
      });

      if (profileError) throw profileError;

      const selectedTemplate = productionEditorDraft.productionTemplateId
        ? productionTemplates.find((entry) => entry.id === productionEditorDraft.productionTemplateId)
        : null;
      const defaultProvenance = getDefaultProductionProvenance(productionProvenanceLookup);
      const nextSourceId = selectedTemplate?.source_id || defaultProvenance.sourceId;
      const nextSourceVersionId = selectedTemplate?.source_version_id || defaultProvenance.sourceVersionId;
      const nextSourceReference = selectedTemplate?.source_reference || null;

      setProductionAssignments((current) => ({
        ...current,
        [productionEditorDraft.itemId]: {
          pricing_library_item_id: productionEditorDraft.itemId,
          profile_mode: "custom",
          production_template_id: productionEditorDraft.productionTemplateId || null,
        },
      }));
      setProductionProfiles((current) => ({
        ...current,
        [productionEditorDraft.itemId]: {
          pricing_library_item_id: productionEditorDraft.itemId,
          template_source_id: productionEditorDraft.productionTemplateId || null,
          profile_name: productionEditorDraft.profileName,
          crew_size: Number(productionEditorDraft.crewSize || 1),
          production_quantity: Number(productionEditorDraft.productionQuantity || 1),
          production_unit: productionEditorDraft.productionUnit,
          estimated_labor_hours: Number(productionEditorDraft.estimatedLaborHours || 0),
          setup_time_minutes: Number(productionEditorDraft.setupTimeMinutes || 0),
          cleanup_time_minutes: Number(productionEditorDraft.cleanupTimeMinutes || 0),
          difficulty: Number(productionEditorDraft.difficulty || 1),
          waste_factor_percent: Number(productionEditorDraft.wasteFactorPercent || 0),
          material_yield: Number(productionEditorDraft.materialYield || 1),
          packaging_unit: productionEditorDraft.packagingUnit || null,
          season: productionEditorDraft.season || null,
          weather_sensitive: productionEditorDraft.weatherSensitive,
          work_environment: productionEditorDraft.workEnvironment,
          notes: productionEditorDraft.notes || null,
          production_review_status: productionEditorDraft.productionReviewStatus,
          production_reviewed_at: productionEditorDraft.productionReviewStatus === "approved" ? new Date().toISOString() : null,
          source_id: nextSourceId,
          source_version_id: nextSourceVersionId,
          source_reference: nextSourceReference,
          updated_at: new Date().toISOString(),
        },
      }));
      setProductionEditorMessage("Custom profile saved.");
      await refreshProductionMetadata();
      if (options?.closeAfterSave) closeProductionEditor();
    } catch (productionError) {
      const message = productionError instanceof Error ? productionError.message : "Unknown production update error.";
      setProductionEditorMessage(message);
    } finally {
      setProductionEditorBusy(false);
    }
  }

  async function saveEditDraft() {
    if (!editDraft || editBusy) return;

    const parsedUnitPrice = Number(editDraft.unit_price);
    const nextService = editDraft.service.trim();
    const nextDescription = editDraft.description.trim() || null;
    const nextSpecification = editDraft.specification.trim() || null;
    const nextUnit = editDraft.unit.trim();
    if (!Number.isFinite(parsedUnitPrice) || parsedUnitPrice < 0) {
      setEditMessage("Unit price must be zero or greater.");
      return;
    }

    setEditBusy(true);
    setEditMessage("");

    const { error: updateError } = await supabase
      .from("estimate_labor_unit_defaults")
      .update({
        service: nextService,
        description: nextDescription,
        specification: nextSpecification,
        unit: nextUnit,
        unit_price: parsedUnitPrice,
        active: editDraft.active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editDraft.id);

    setEditBusy(false);

    if (updateError) {
      setEditMessage(`Could not save record changes. ${updateError.message}`);
      return;
    }

    setItems((current) => current.map((item) => item.id === editDraft.id ? {
      ...item,
      service: nextService,
      description: nextDescription,
      specification: nextSpecification,
      unit: nextUnit,
      unit_price: parsedUnitPrice,
      active: editDraft.active,
      updated_at: new Date().toISOString(),
    } : item));

    setEditMessage("Record updated.");
    setEditDraft(null);
  }

  if (loading) {
    return (
      <main className="space-y-8 p-5 lg:p-8">
        <PageHeader title="Pricing Library" description="Manage reusable pricing items" />
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
          Loading...
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="space-y-8 p-5 lg:p-8">
        <div className="space-y-4">
          <PageHeader title="Pricing Library" description="Manage reusable pricing items across all estimate types" />
        </div>
        <section className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 shadow-sm">
          <h2 className="text-lg font-semibold">Pricing Library unavailable</h2>
          <p className="mt-2 text-sm">{error}</p>
        </section>
      </main>
    );
  }

  return (
    <main className="space-y-2.5 bg-white p-2 lg:p-2.5">
      <div className="flex items-center gap-1.5">
        <h1 className="text-[1.55rem] font-semibold leading-none text-slate-900">Pricing Library</h1>
        <span className="text-sm text-slate-400">☆</span>
      </div>

      <nav aria-label="Division navigation" className="overflow-x-auto border-b border-slate-200">
        <div className="flex min-w-max items-center gap-1">
          {divisionTabs.map((tab) => {
            const active = filterState.estimateTypeFilter === tab.value && !(tab.label === "Equipment" && filterState.estimateTypeFilter === ALL_ITEMS_FILTER);
            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => {
                  setFilterState((current) => ({ ...current, estimateTypeFilter: tab.value }));
                  setEnterpriseFilters((current) => ({ ...current, page: 1 }));
                }}
                className={`rounded-t-sm px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${active ? "border-b-2 border-emerald-700 text-emerald-800" : "text-slate-600 hover:text-slate-900"}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <section className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[18rem] flex-1">
            <input
              type="text"
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value);
                setEnterpriseFilters((current) => ({ ...current, page: 1 }));
              }}
              data-testid="pricing-library-search-input"
              placeholder="Search item, description, code, size, supplier, manufacturer..."
              className="w-full rounded-md border border-slate-500 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-300"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setFilterState({ estimateTypeFilter: ALL_ITEMS_FILTER, statusFilter: "active" });
              setProductionFilter("all");
              setActiveCard(null);
              setSearchInput("");
              setEnterpriseFilters({
                categoryId: "",
                subcategoryId: "",
                itemGroupId: "",
                unassignedOnly: false,
                supplier: "",
                manufacturer: "",
                favoriteFilter: "all",
                sortBy: "item_code",
                sortDir: "asc",
                page: 1,
                pageSize: 25,
              });
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            Clear All Filters
          </button>
          <button
            type="button"
            onClick={openAddGroup}
            className="rounded-md border border-emerald-700 bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
          >
            + New Pricing Item
          </button>
          <button
            type="button"
            data-testid="pricing-library-import-open"
            onClick={() => setImportModalOpen(true)}
            className="rounded-md border border-blue-700 bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
          >
            Import Excel
          </button>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50">
          <div className="flex items-center justify-between px-2 py-1.5">
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-semibold text-slate-800">Filters</p>
              <span className="rounded-full bg-emerald-100/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">{[
                filterState.estimateTypeFilter !== ALL_ITEMS_FILTER,
                filterState.statusFilter !== "all",
                enterpriseFilters.categoryId,
                enterpriseFilters.subcategoryId,
                enterpriseFilters.itemGroupId,
                enterpriseFilters.unassignedOnly,
                enterpriseFilters.supplier,
                enterpriseFilters.manufacturer,
                enterpriseFilters.favoriteFilter !== "all",
                productionFilter !== "all",
              ].filter(Boolean).length}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((current) => !current)}
              className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
            >
              {showAdvancedFilters ? "Hide Advanced Filters" : "Show Advanced Filters"}
            </button>
          </div>

          {showAdvancedFilters ? <div className="grid gap-1.5 border-t border-slate-200 bg-white p-2 md:grid-cols-3 xl:grid-cols-4">
            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Estimate Type</label>
              <select
                aria-label="Estimate Type"
                value={filterState.estimateTypeFilter}
                data-testid="pricing-library-estimate-type-filter"
                onChange={(event) => {
                  setFilterState((current) => ({
                    ...current,
                    estimateTypeFilter: (event.target.value || ALL_ITEMS_FILTER) as EstimateTypeFilter,
                  }));
                  setEnterpriseFilters((current) => ({ ...current, page: 1 }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                {estimateTypeViewOptions.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>{estimateTypeFilterLabel(typeOption)}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Category</label>
              <select
                aria-label="Category"
                value={enterpriseFilters.categoryId}
                onChange={(event) => {
                  const categoryId = event.target.value;
                  setEnterpriseFilters((current) => ({
                    ...current,
                    categoryId,
                    subcategoryId: "",
                    itemGroupId: "",
                    page: 1,
                  }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                <option value="">All Categories</option>
                {categoryFilterOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Subcategory</label>
              <select
                aria-label="Subcategory"
                value={enterpriseFilters.subcategoryId}
                onChange={(event) => {
                  const subcategoryId = event.target.value;
                  setEnterpriseFilters((current) => ({
                    ...current,
                    subcategoryId,
                    itemGroupId: "",
                    page: 1,
                  }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
                disabled={!enterpriseFilters.categoryId}
              >
                <option value="">All Subcategories</option>
                {subcategoryFilterOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Item Group</label>
              <select
                aria-label="Item Group"
                value={enterpriseFilters.itemGroupId}
                onChange={(event) => setEnterpriseFilters((current) => ({ ...current, itemGroupId: event.target.value, page: 1 }))}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
                disabled={!enterpriseFilters.subcategoryId || enterpriseFilters.unassignedOnly}
              >
                <option value="">All Item Groups</option>
                {itemGroupFilterOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Active Status</label>
              <select
                aria-label="Active Status"
                value={activeStatusFilterValue}
                onChange={(event) => {
                  setFilterState((current) => ({
                    ...current,
                    statusFilter: event.target.value as FilterState["statusFilter"],
                  }));
                  setEnterpriseFilters((current) => ({ ...current, page: 1 }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Review Status</label>
              <select
                value={reviewStatusFilterValue}
                data-testid="pricing-library-status-filter"
                onChange={(event) => {
                  const next = event.target.value;
                  setFilterState((current) => ({
                    ...current,
                    statusFilter: next === "needs_review"
                      ? "needs_review"
                      : current.statusFilter === "needs_review"
                        ? "active"
                        : current.statusFilter,
                  }));
                  setEnterpriseFilters((current) => ({ ...current, page: 1 }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                <option value="all">All</option>
                <option value="needs_review">Needs Review</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Favorite</label>
              <select
                aria-label="Favorites"
                value={enterpriseFilters.favoriteFilter}
                onChange={(event) => setEnterpriseFilters((current) => ({
                  ...current,
                  favoriteFilter: event.target.value as "all" | "favorites" | "not_favorites",
                  page: 1,
                }))}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                <option value="all">All</option>
                <option value="favorites">Favorites Only</option>
                <option value="not_favorites">Not Favorites</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Supplier</label>
              <input
                aria-label="Supplier"
                value={enterpriseFilters.supplier}
                onChange={(event) => setEnterpriseFilters((current) => ({ ...current, supplier: event.target.value, page: 1 }))}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
                placeholder="All Suppliers"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Manufacturer</label>
              <input
                aria-label="Manufacturer"
                value={enterpriseFilters.manufacturer}
                onChange={(event) => setEnterpriseFilters((current) => ({ ...current, manufacturer: event.target.value, page: 1 }))}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
                placeholder="All Manufacturers"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[9px] font-semibold uppercase tracking-wide text-slate-600">Production Mode</label>
              <select
                value={productionFilter}
                onChange={(event) => {
                  setProductionFilter(event.target.value as ProductionFilter);
                  setEnterpriseFilters((current) => ({ ...current, page: 1 }));
                }}
                className="h-7 w-full rounded-md border border-slate-300 px-2 py-1 text-[11px]"
              >
                <option value="all">All Modes</option>
                <option value="none">No Production Assigned</option>
                <option value="template">Template Assigned</option>
                <option value="custom">Custom Profile</option>
                <option value="needs_review">Needs Review</option>
              </select>
            </div>

            <label className="flex items-center gap-1.5 self-end pb-1 text-[11px] text-slate-700">
              <input
                type="checkbox"
                aria-label="Show Legacy Unassigned Only"
                checked={enterpriseFilters.unassignedOnly}
                onChange={(event) => setEnterpriseFilters((current) => ({
                  ...current,
                  unassignedOnly: event.target.checked,
                  itemGroupId: event.target.checked ? "" : current.itemGroupId,
                  page: 1,
                }))}
              />
              Unassigned (Legacy)
            </label>
          </div> : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">{estimateTypeFilterLabel(filterState.estimateTypeFilter)}</span>
          {enterpriseFilters.categoryId ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Category</span> : null}
          {enterpriseFilters.subcategoryId ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Subcategory</span> : null}
          {enterpriseFilters.itemGroupId ? <span className="rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Item Group</span> : null}
          {enterpriseFilters.unassignedOnly ? <span className="rounded-full bg-amber-50/70 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700">Legacy Unassigned</span> : null}
          {enterpriseFilters.favoriteFilter !== "all" ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">{enterpriseFilters.favoriteFilter}</span> : null}
          {productionFilter !== "all" ? <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">Production: {productionFilter}</span> : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5">
          <p className="text-[11px] text-slate-700">
            {searchLoading ? "Searching..." : `${visibleRows.length.toLocaleString()} of ${totalSearchCount.toLocaleString()} items found`}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-600">Sort by</span>
            <select
              aria-label="Sort Field"
              value={enterpriseFilters.sortBy}
              onChange={(event) => setEnterpriseFilters((current) => ({
                ...current,
                sortBy: event.target.value as PricingLibraryEnterpriseSortBy,
                page: 1,
              }))}
              className="h-6 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
            >
              <option value="item_code">Item Code</option>
              <option value="service">Item / Service</option>
              <option value="description">Description</option>
              <option value="specification">Size / Specification</option>
              <option value="supplier">Supplier</option>
              <option value="updated_at">Updated</option>
              <option value="usage_count">Usage</option>
            </select>
            <select
              aria-label="Sort Direction"
              value={enterpriseFilters.sortDir}
              onChange={(event) => setEnterpriseFilters((current) => ({
                ...current,
                sortDir: event.target.value as "asc" | "desc",
                page: 1,
              }))}
              className="h-6 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
            >
              <option value="asc">A-Z</option>
              <option value="desc">Z-A</option>
            </select>
            <span className="text-slate-600">Page Size</span>
            <select
              value={enterpriseFilters.pageSize}
              onChange={(event) => setEnterpriseFilters((current) => ({
                ...current,
                pageSize: Number(event.target.value || 25),
                page: 1,
              }))}
              className="h-6 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </div>
        </div>

        {groupActionMessage ? <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-1.5 text-[11px] text-emerald-800">{groupActionMessage}</div> : null}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-[1300px] text-[11px]">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Favorite</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Item Code</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Item / Service</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Description</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Size / Specification</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Unit</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Material Cost</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Labor Cost</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Equipment Cost</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Sell Price</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Supplier</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Group Source</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Status</th>
                <th className="px-2 py-1 text-left text-[10px] font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const assignment = taxonomyAssignmentByItemId.get(row.id);
                const group = assignment ? taxonomyItemGroupById.get(assignment.item_group_id) : null;
                const statusLabel = asPricingStatus(row.pricing_status);
                const laborCost = Number(row.labor_hours_per_unit || 0) * Number(row.labor_rate || 0);
                const mode = getProductionModeForRow(row);

                return (
                  <tr key={row.id} data-testid="product-row" data-product-id={row.id} className="border-t border-slate-200 hover:bg-slate-50">
                    <td className="px-2 py-1 text-center text-slate-500">{row.favorite ? "*" : "-"}</td>
                    <td className="px-2 py-1 text-[10px] text-slate-700">{row.item_code || "-"}</td>
                    <td className="px-2 py-1 text-slate-800">
                      <button type="button" data-testid="open-product" onClick={() => openItemGroupForRow(row)} className="font-semibold text-emerald-700 hover:underline">
                        {row.service || "Untitled"}
                      </button>
                    </td>
                    <td className="px-2 py-1 text-slate-700">{row.description || "-"}</td>
                    <td className="px-2 py-1 text-slate-700">{row.specification || "-"}</td>
                    <td className="px-2 py-1 text-slate-700">{row.unit || "-"}</td>
                    <td className="px-2 py-1 text-slate-700">${Number(row.material_cost_per_unit || 0).toFixed(2)}</td>
                    <td className="px-2 py-1 text-slate-700">${laborCost.toFixed(2)}</td>
                    <td className="px-2 py-1 text-slate-700">${Number(row.equipment_cost_per_unit || 0).toFixed(2)}</td>
                    <td className="px-2 py-1 font-semibold text-emerald-700">${Number(row.unit_price || 0).toFixed(2)}</td>
                    <td className="px-2 py-1 text-slate-700">{row.supplier || "-"}</td>
                    <td className="px-2 py-1">
                      {group ? (
                        <span className="inline-flex rounded-full bg-emerald-50/60 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">Taxonomy</span>
                      ) : (
                        <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-700">Legacy Service</span>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      <span className={`inline-flex rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${statusLabel === "Active" ? "bg-emerald-50/70 text-emerald-700" : statusLabel === "Inactive" ? "bg-slate-100 text-slate-700" : "bg-amber-50/80 text-amber-700"}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td className="px-2 py-1">
                      <details className="relative">
                        <summary className="cursor-pointer list-none rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50">...</summary>
                        <div className="absolute right-0 z-20 mt-1 w-48 rounded-md border border-slate-200 bg-white p-1 shadow-sm">
                          <button type="button" onClick={() => openItemGroupForRow(row)} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Open Item Editor</button>
                          <button type="button" onClick={() => beginProductionEdit(row)} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Production Assignment ({mode})</button>
                          <button type="button" onClick={() => openEditGroupForRow(row)} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Manage Group</button>
                          <button type="button" onClick={() => void activateRow(row)} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Set Active</button>
                          <button type="button" onClick={() => void updateRowStatus(row, "Inactive")} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Set Inactive</button>
                          <button type="button" onClick={() => void updateRowStatus(row, "Needs Review")} className="w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100">Set Needs Review</button>
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-3 py-5 text-center text-[11px] text-slate-600">No pricing library items found.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[10px] text-slate-500">Showing {visibleRows.length} row(s) on this page</div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEnterpriseFilters((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}
              disabled={enterpriseFilters.page <= 1 || searchLoading}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Prev
            </button>
            <span className="text-[11px] text-slate-700">Page {enterpriseFilters.page} of {totalPages}</span>
            <span data-testid="pricing-library-page-indicator" className="sr-only">Page {enterpriseFilters.page} of {totalPages}</span>
            <button
              type="button"
              onClick={() => setEnterpriseFilters((current) => ({ ...current, page: Math.min(totalPages, current.page + 1) }))}
              disabled={enterpriseFilters.page >= totalPages || searchLoading}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>

        {requireUniqueDescSpec ? (
          <p className="text-xs text-slate-500">Duplicate prevention is enabled for Item + Size combinations by estimate type.</p>
        ) : null}
      </section>

      <div className="hidden" aria-hidden="true">
        <span>{productionSummary ? Number(productionSummary.total_templates || 0) : 0}</span>
        <span>{productionSummaryError}</span>
        <span>{needsReviewRows.length}</span>
        <span>{completion.percent}</span>
        <span>{duplicateGroups.length}</span>
        <span>{productionFilteredGroups.length}</span>
        <span>{bulkMessage}</span>
        <button type="button" onClick={() => applySummaryCard("active")}>active</button>
        <button type="button" onClick={() => void bulkUpdateSelected("inactive")}>bulk</button>
        <button type="button" onClick={() => setSelectedReviewRows([])}>rows</button>
        <button type="button" onClick={() => setBulkDraft((current) => current)}>draft</button>
      </div>

      {addGroupOpen ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="add-group-title" className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <h3 id="add-group-title" className="text-lg font-semibold text-slate-900">Add Pricing Library Group</h3>
            <button type="button" onClick={() => setAddGroupOpen(false)} className="rounded border border-slate-300 px-2.5 py-1 text-sm font-semibold hover:bg-slate-50">Close</button>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="space-y-1 md:col-span-2"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Group Name / Item</span><input value={addGroupDraft.name} onChange={(event) => setAddGroupDraft((current) => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type</span><select value={addGroupDraft.estimateType} onChange={(event) => setAddGroupDraft((current) => ({ ...current, estimateType: (event.target.value || ALL_ITEMS_FILTER) as EstimateTypeFilter }))} className="w-full rounded-lg border border-slate-300 px-3 py-2">{estimateTypeViewOptions.map((typeOption) => <option key={typeOption} value={typeOption}>{estimateTypeFilterLabel(typeOption)}</option>)}</select></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category (if used)</span><input value={addGroupDraft.category} onChange={(event) => setAddGroupDraft((current) => ({ ...current, category: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="space-y-1 md:col-span-2"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Group Notes (optional)</span><textarea value={addGroupDraft.notes} onChange={(event) => setAddGroupDraft((current) => ({ ...current, notes: event.target.value }))} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          </div>

          {addGroupMessage ? <p className="mt-3 text-sm text-slate-700">{addGroupMessage}</p> : null}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {addGroupExistingKey ? <button type="button" onClick={() => openExistingGroupByKey(addGroupExistingKey)} className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Open Existing Group</button> : null}
            <button type="button" onClick={() => setAddGroupOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
            <button type="button" disabled={addGroupBusy} onClick={() => void handleAddGroupSubmit()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400">{addGroupBusy ? "Creating..." : "Create Group"}</button>
          </div>
        </div>
      </div> : null}

      {editGroupOpen && editGroupDraft ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="edit-group-title" className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <h3 id="edit-group-title" className="text-lg font-semibold text-slate-900">Edit Pricing Library Group</h3>
            <button type="button" onClick={() => setEditGroupOpen(false)} className="rounded border border-slate-300 px-2.5 py-1 text-sm font-semibold hover:bg-slate-50">Close</button>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current Group</span><input value={editGroupDraft.currentName} disabled className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2" /></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rename Group</span><input value={editGroupDraft.nextName} onChange={(event) => setEditGroupDraft((current) => current ? { ...current, nextName: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimate Type</span><select value={editGroupDraft.estimateType} onChange={(event) => setEditGroupDraft((current) => current ? { ...current, estimateType: (event.target.value || ALL_ITEMS_FILTER) as EstimateTypeFilter } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2">{estimateTypeViewOptions.map((typeOption) => <option key={typeOption} value={typeOption}>{estimateTypeFilterLabel(typeOption)}</option>)}</select></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category (if used)</span><input value={editGroupDraft.category} onChange={(event) => setEditGroupDraft((current) => current ? { ...current, category: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Group Status</span><select value={editGroupDraft.activeMode} onChange={(event) => setEditGroupDraft((current) => current ? { ...current, activeMode: event.target.value as "all_active" | "all_inactive" } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="all_active">Activate Group</option><option value="all_inactive">Deactivate Group</option></select></label>
            <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Move Items to Another Group</span><input value={moveGroupTarget} onChange={(event) => setMoveGroupTarget(event.target.value)} placeholder="Enter destination group name" className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          </div>

          <p className="mt-3 text-sm text-slate-600">Renaming this group updates all member records sharing the normalized Item value and preserves Description, Size, Unit, pricing, supplier, and variation-level fields.</p>
          {editGroupMessage ? <p className="mt-2 text-sm text-slate-700">{editGroupMessage}</p> : null}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {editGroupExistingTargetKey ? <button type="button" onClick={() => openExistingGroupByKey(editGroupExistingTargetKey)} className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Open Existing Group</button> : null}
            <button type="button" disabled={editGroupBusy} onClick={() => void handleMoveItemsToAnotherGroup()} className="rounded-lg border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-60">Move Items to Another Group</button>
            <button type="button" onClick={() => setEditGroupOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
            <button type="button" disabled={editGroupBusy} onClick={() => void handleEditGroupSave()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400">{editGroupBusy ? "Saving..." : "Rename Group"}</button>
          </div>
        </div>
      </div> : null}

      {mergePreviewOpen ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="merge-preview-title" className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <h3 id="merge-preview-title" className="text-lg font-semibold text-slate-900">Group Already Exists</h3>
            <button type="button" onClick={() => setMergePreviewOpen(false)} className="rounded border border-slate-300 px-2.5 py-1 text-sm font-semibold hover:bg-slate-50">Close</button>
          </div>
          <p className="mt-2 text-sm text-slate-700">Merge Into Existing Group requires a duplicate-safe move of all member records. No records are deleted or overwritten automatically.</p>

          {mergeConflicts.length > 0 ? <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <p className="font-semibold">Merge blocked: duplicate variations would be created.</p>
            <p className="mt-1">Conflicts found: {mergeConflicts.length}</p>
          </div> : <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">No duplicate conflicts detected. You can merge safely.</div>}

          {mergeConflicts.length > 0 ? <div className="mt-3 max-h-56 overflow-auto rounded border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-2 py-2 text-left">Estimate Type</th>
                  <th className="px-2 py-2 text-left">Description</th>
                  <th className="px-2 py-2 text-left">Size</th>
                  <th className="px-2 py-2 text-left">Unit</th>
                </tr>
              </thead>
              <tbody>
                {mergeConflicts.slice(0, 20).map((entry) => <tr key={`${entry.sourceRow.id}-${entry.conflictRow.id}`} className="border-t border-slate-200">
                  <td className="px-2 py-1.5">{entry.sourceRow.estimate_type || "-"}</td>
                  <td className="px-2 py-1.5">{entry.sourceRow.description || "-"}</td>
                  <td className="px-2 py-1.5">{entry.sourceRow.specification || "-"}</td>
                  <td className="px-2 py-1.5">{entry.sourceRow.unit || "-"}</td>
                </tr>)}
              </tbody>
            </table>
          </div> : null}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {editGroupExistingTargetKey ? <button type="button" onClick={() => openExistingGroupByKey(editGroupExistingTargetKey)} className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Open Existing Group</button> : null}
            <button type="button" onClick={() => setMergePreviewOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50">Cancel</button>
            <button type="button" disabled={mergeConflicts.length > 0 || editGroupBusy} onClick={() => void handleMergeIntoExistingGroup()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400">Merge Into Existing Group</button>
          </div>
        </div>
      </div> : null}

      {groupModalOpen ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
        <div role="dialog" aria-modal="true" aria-labelledby="item-group-title" className="w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 id="item-group-title" className="text-lg font-semibold text-slate-900">Item Variations: {activeItemGroupLabel}</h3>
                <p className="text-sm text-slate-600">
                  {activeGroupedItem?.source === "taxonomy"
                    ? "Viewing all records assigned to this normalized taxonomy group."
                    : "Viewing all records that share this Item name using legacy service grouping."}
                </p>
                {activeGroupedItem?.taxonomyPath ? <p className="mt-1 text-xs text-slate-500">Taxonomy Path: {activeGroupedItem.taxonomyPath}</p> : null}
              </div>
              <button type="button" onClick={() => { setGroupModalOpen(false); setEditDraft(null); setEditMessage(""); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100">Close</button>
            </div>
          </div>

          <div className="max-h-[70vh] overflow-auto p-5">
            {groupedRows.length === 0 ? <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">No matching records found for this Item.</div> : <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200">
                  <tr className="bg-slate-50">
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Code</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Description</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Size</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Unit</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Unit Price</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Material Cost</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Labor</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Status</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Estimate Type</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Production</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-900">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedRows.map((row) => <tr key={row.id} data-testid="product-variation-row" data-product-id={row.id} className="border-b border-slate-200">
                    <td className="px-3 py-2 text-xs text-slate-600"><div className="flex items-center gap-2"><span>{row.item_code || "-"}</span>{row.item_code ? <button type="button" onClick={() => copyItemCode(row.item_code)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">Copy</button> : null}</div></td>
                    <td className="px-3 py-2 text-slate-700">{row.description || "-"}</td>
                    <td className="px-3 py-2 text-slate-700">{row.specification || "-"}</td>
                    <td className="px-3 py-2 text-slate-700">{row.unit || "-"}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">${Number(row.unit_price || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-slate-700">${Number(row.material_cost_per_unit || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-slate-700">{Number(row.labor_hours_per_unit || 0).toFixed(2)}h @ ${Number(row.labor_rate || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-slate-700">{asPricingStatus(row.pricing_status)}</td>
                    <td className="px-3 py-2 text-slate-700">{isEstimateType(row.estimate_type) ? row.estimate_type : (row.estimate_type || "-")}</td>
                    <td className="px-3 py-2 text-slate-700">{getProductionStatusLabel(row)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => beginEdit(row)} className="rounded border border-emerald-300 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Edit</button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            beginProductionEdit(row);
                          }}
                          className="rounded border border-blue-300 px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-50"
                        >
                          Production
                        </button>
                      </div>
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>}

            {editDraft ? <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-semibold text-slate-900">Edit Record</h4>
                <button type="button" onClick={() => { setEditDraft(null); setEditMessage(""); }} className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100">Cancel</button>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item</span><input value={editDraft.service} onChange={(event) => setEditDraft((current) => current ? { ...current, service: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</span><input value={editDraft.description} onChange={(event) => setEditDraft((current) => current ? { ...current, description: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Size</span><input value={editDraft.specification} onChange={(event) => setEditDraft((current) => current ? { ...current, specification: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Unit</span><input value={editDraft.unit} onChange={(event) => setEditDraft((current) => current ? { ...current, unit: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Unit Price</span><input type="number" min="0" step="0.01" value={editDraft.unit_price} onChange={(event) => setEditDraft((current) => current ? { ...current, unit_price: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-right" /></label>
                <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</span><select value={editDraft.active ? "active" : "inactive"} onChange={(event) => setEditDraft((current) => current ? { ...current, active: event.target.value === "active" } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
              </div>
              {editMessage ? <p className="mt-3 text-sm text-slate-700">{editMessage}</p> : null}
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" disabled={editBusy} onClick={() => { setEditDraft(null); setEditMessage(""); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60">Cancel</button>
                <button type="button" disabled={editBusy} onClick={() => void saveEditDraft()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-400">{editBusy ? "Saving..." : "Save Changes"}</button>
              </div>
            </div> : null}

            {productionEditorOpen && productionEditorDraft ? <>
              <div
                className="fixed inset-0 z-40 bg-slate-950/45"
                onMouseDown={(event) => {
                  event.preventDefault();
                  requestCloseProductionEditor();
                }}
                aria-hidden="true"
              />
              <div
                ref={productionDrawerPanelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="production-drawer-title"
                data-testid="production-drawer"
                className="fixed inset-y-0 right-0 z-50 w-full max-w-[42rem] overflow-y-auto border-l border-slate-200 bg-white shadow-2xl outline-none"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    requestCloseProductionEditor();
                  }
                }}
                tabIndex={-1}
              >
                <div className="flex h-full flex-col">
                  <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Production Drawer</p>
                      <h4 id="production-drawer-title" className="mt-1 text-lg font-semibold text-slate-900">{selectedProductionItem?.service || "Untitled item"}</h4>
                      <p className="mt-1 text-sm text-slate-600">{selectedProductionItem?.item_code || "No item code"} · {selectedProductionItem?.description || "No description"}</p>
                      <p className="mt-1 text-xs text-slate-500">Assignment mode: {productionEditorDraft.mode === "none" ? "No Production" : productionEditorDraft.mode === "template" ? "Production Template" : "Custom Production Profile"}</p>
                    </div>
                    <button
                      ref={productionDrawerCloseRef}
                      type="button"
                      onClick={requestCloseProductionEditor}
                      aria-label="Close production drawer"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100"
                    >
                      X
                    </button>
                  </div>

                  <div className="flex-1 space-y-5 px-5 py-5">
                    <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Item Code</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{selectedProductionItem?.item_code || "-"}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Review</p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{productionEditorDraft.productionReviewStatus}</p>
                      </div>
                      <div className="md:col-span-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current Assignment</p>
                        <p className="mt-1 text-sm text-slate-700">{getProductionStatusLabel(selectedProductionItem || undefined as never)}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button type="button" data-testid="production-mode-none" onClick={() => setProductionEditorDraft((current) => current ? { ...current, mode: "none" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${productionEditorDraft.mode === "none" ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}>No Production</button>
                      <button type="button" data-testid="production-mode-template" onClick={() => setProductionEditorDraft((current) => current ? { ...current, mode: "template" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${productionEditorDraft.mode === "template" ? "bg-blue-700 text-white" : "border border-blue-300 bg-white text-blue-800 hover:bg-blue-50"}`}>Production Template</button>
                      <button type="button" data-testid="production-mode-custom" onClick={() => setProductionEditorDraft((current) => current ? { ...current, mode: "custom" } : current)} className={`rounded-lg px-3 py-2 text-sm font-semibold ${productionEditorDraft.mode === "custom" ? "bg-violet-700 text-white" : "border border-violet-300 bg-white text-violet-800 hover:bg-violet-50"}`}>Custom Production Profile</button>
                    </div>

                    {productionEditorDraft.mode === "none" ? <div data-testid="production-none-message" className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                      This item will not use automatic production calculations.
                    </div> : null}

                    {productionEditorDraft.mode === "template" ? <div className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="space-y-1">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Search Templates</span>
                          <input
                            type="search"
                            value={productionTemplateSearch}
                            onChange={(event) => setProductionTemplateSearch(event.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                            placeholder="Search by template name or category"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
                          <select value={productionTemplateCategoryFilter} onChange={(event) => setProductionTemplateCategoryFilter(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                            <option value="all">All Categories</option>
                            {Array.from(new Set(productionTemplates.map((template) => template.category))).sort().map((category) => <option key={category} value={category}>{category}</option>)}
                          </select>
                        </label>
                      </div>

                      <label className="space-y-1">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Template</span>
                        <select value={productionEditorDraft.productionTemplateId} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, productionTemplateId: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2">
                          <option value="">No template</option>
                          {productionTemplates.filter((template) => {
                            const search = productionTemplateSearch.trim().toLowerCase();
                            const matchesSearch = !search || template.name.toLowerCase().includes(search) || template.category.toLowerCase().includes(search);
                            const matchesCategory = productionTemplateCategoryFilter === "all" || template.category === productionTemplateCategoryFilter;
                            return matchesSearch && matchesCategory;
                          }).map((template) => <option key={template.id} value={template.id}>{template.name} · {template.category}</option>)}
                        </select>
                      </label>

                      {productionEditorDraft.productionTemplateId ? (() => {
                        const template = productionTemplates.find((entry) => entry.id === productionEditorDraft.productionTemplateId);
                        if (!template) return null;
                        const provenance = getTemplateProvenance(template.id);
                        return <div className="rounded-xl border border-blue-200 bg-white p-4 text-sm text-slate-700">
                          <p className="font-semibold text-slate-900">{template.name}</p>
                          <p className="mt-1 text-xs text-slate-500">{template.category} · {template.crew_size} crew · {template.production_quantity} {template.production_unit}</p>
                          <p className="mt-2 text-xs text-slate-600">Setup {template.setup_time_minutes} min · Cleanup {template.cleanup_time_minutes} min · Used by {getProductionTemplateUsageCount(template.id)} items</p>
                          <p className="mt-2 text-xs text-slate-600">Review status: {template.production_review_status}</p>
                          <div className="mt-3 grid gap-2 rounded-lg border border-blue-100 bg-blue-50 p-3 md:grid-cols-2">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</p>
                              <p data-testid="production-source-name" className="mt-1 text-sm font-semibold text-slate-900">{provenance.sourceName}</p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Version</p>
                              <p data-testid="production-source-version" className="mt-1 text-sm font-semibold text-slate-900">{provenance.versionName}</p>
                            </div>
                            {provenance.reference ? <div className="md:col-span-2">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Reference</p>
                              <p data-testid="production-source-reference" className="mt-1 text-sm text-slate-700">{provenance.reference}</p>
                            </div> : null}
                          </div>
                        </div>;
                      })() : null}

                    </div> : null}

                    {productionEditorDraft.mode === "custom" ? <div className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50 p-4">
                      {(() => {
                        const provenance = getCustomProfileProvenance(selectedProductionItem?.id || null);
                        return <div className="grid gap-2 rounded-lg border border-violet-100 bg-white p-3 md:grid-cols-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</p>
                            <p data-testid="production-source-name" className="mt-1 text-sm font-semibold text-slate-900">{provenance.sourceName}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Version</p>
                            <p data-testid="production-source-version" className="mt-1 text-sm font-semibold text-slate-900">{provenance.versionName}</p>
                          </div>
                          {provenance.reference ? <div className="md:col-span-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Reference</p>
                            <p data-testid="production-source-reference" className="mt-1 text-sm text-slate-700">{provenance.reference}</p>
                          </div> : null}
                        </div>;
                      })()}

                      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Profile Name</span><input value={productionEditorDraft.profileName} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, profileName: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Crew Size</span><input type="number" min="0" step="1" value={productionEditorDraft.crewSize} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, crewSize: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Quantity</span><input type="number" min="0" step="0.01" value={productionEditorDraft.productionQuantity} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, productionQuantity: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Production Unit</span><input value={productionEditorDraft.productionUnit} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, productionUnit: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estimated Labor Hours</span><input type="number" min="0" step="0.01" value={productionEditorDraft.estimatedLaborHours} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, estimatedLaborHours: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Setup Minutes</span><input type="number" min="0" step="1" value={productionEditorDraft.setupTimeMinutes} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, setupTimeMinutes: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cleanup Minutes</span><input type="number" min="0" step="1" value={productionEditorDraft.cleanupTimeMinutes} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, cleanupTimeMinutes: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Difficulty</span><input type="number" min="0" step="0.01" value={productionEditorDraft.difficulty} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, difficulty: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Waste Factor %</span><input type="number" min="0" step="0.01" value={productionEditorDraft.wasteFactorPercent} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, wasteFactorPercent: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Material Yield</span><input type="number" min="0" step="0.0001" value={productionEditorDraft.materialYield} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, materialYield: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Packaging Unit</span><input value={productionEditorDraft.packagingUnit} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, packagingUnit: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Season</span><input value={productionEditorDraft.season} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, season: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Work Environment</span><select value={productionEditorDraft.workEnvironment} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, workEnvironment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="Indoor">Indoor</option><option value="Outdoor">Outdoor</option><option value="Both">Both</option></select></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Primary Equipment</span><input value={productionEditorDraft.primaryEquipment} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, primaryEquipment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Secondary Equipment</span><input value={productionEditorDraft.secondaryEquipment} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, secondaryEquipment: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Quantity</span><input type="number" min="0" step="1" value={productionEditorDraft.equipmentQuantity} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, equipmentQuantity: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Equipment Hours</span><input type="number" min="0" step="0.01" value={productionEditorDraft.equipmentHours} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, equipmentHours: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1 md:col-span-3"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</span><textarea value={productionEditorDraft.notes} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, notes: event.target.value } : current)} rows={4} className="w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
                        <label className="space-y-1"><span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Review Status</span><select value={productionEditorDraft.productionReviewStatus} onChange={(event) => setProductionEditorDraft((current) => current ? { ...current, productionReviewStatus: event.target.value } : current)} className="w-full rounded-lg border border-slate-300 px-3 py-2"><option value="needs_review">Needs Review</option><option value="approved">Approved</option><option value="inactive">Inactive</option></select></label>
                      </div>

                      {productionEditorMessage ? <p className="text-sm text-slate-700">{productionEditorMessage}</p> : null}

                    </div> : null}

                    <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                        <button type="button" data-testid="production-save-keep-open" disabled={productionEditorBusy} onClick={() => void saveProductionEditorDraft()} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400">Save &amp; Keep Open</button>
                        <button type="button" data-testid="production-save-close" disabled={productionEditorBusy} onClick={() => void saveProductionEditorDraft({ closeAfterSave: true })} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-500">Save &amp; Close</button>
                      <button type="button" disabled={productionEditorBusy} onClick={requestCloseProductionEditor} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60">Cancel</button>
                    </div>
                  </div>
                </div>
              </div>
            </> : null}
          </div>
        </div>
      </div> : null}

      <PricingLibraryImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
      />
    </main>
  );
}
