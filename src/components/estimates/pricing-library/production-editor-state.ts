import type {
  ProductionAssignmentRow,
  ProductionCustomProfileRow,
  ProductionTemplateEquipmentSummaryRow,
  ProductionTemplateSummaryRow,
} from "@/lib/pricing-library-production-metadata";

export type PricingItemForProductionDrawer = {
  id: string;
  item_code: string;
  service: string;
  description: string | null;
  unit: string;
  labor_hours_per_unit: number;
};

export type ProductionAssignmentMode = "none" | "template" | "custom";

export type ProductionEditorDraft = {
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

function normalizeAssignmentMode(mode: string | null | undefined): ProductionAssignmentMode {
  if (mode === "template") return "template";
  if (mode === "custom" || mode === "custom_profile") return "custom";
  return "none";
}

function getEffectiveMode(
  assignment: ProductionAssignmentRow | undefined,
  profile: ProductionCustomProfileRow | undefined,
): ProductionAssignmentMode {
  if (profile) return "custom";
  return normalizeAssignmentMode(assignment?.profile_mode);
}

export function buildProductionEditorDraft(
  item: PricingItemForProductionDrawer,
  productionAssignments: Record<string, ProductionAssignmentRow>,
  productionProfiles: Record<string, ProductionCustomProfileRow>,
  productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]>,
): ProductionEditorDraft {
  const assignment = productionAssignments[item.id];
  const profile = productionProfiles[item.id];
  const mode = getEffectiveMode(assignment, profile);

  return {
    itemId: item.id,
    mode,
    productionTemplateId: profile?.template_source_id || assignment?.production_template_id || "",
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

export function hasUnsavedProductionChanges(
  item: PricingItemForProductionDrawer,
  draft: ProductionEditorDraft,
  productionAssignments: Record<string, ProductionAssignmentRow>,
  productionProfiles: Record<string, ProductionCustomProfileRow>,
  productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]>,
): boolean {
  const baseline = buildProductionEditorDraft(item, productionAssignments, productionProfiles, productionTemplateEquipment);

  return (
    draft.mode !== baseline.mode ||
    draft.productionTemplateId !== baseline.productionTemplateId ||
    draft.profileName !== baseline.profileName ||
    draft.crewSize !== baseline.crewSize ||
    draft.productionQuantity !== baseline.productionQuantity ||
    draft.productionUnit !== baseline.productionUnit ||
    draft.estimatedLaborHours !== baseline.estimatedLaborHours ||
    draft.setupTimeMinutes !== baseline.setupTimeMinutes ||
    draft.cleanupTimeMinutes !== baseline.cleanupTimeMinutes ||
    draft.difficulty !== baseline.difficulty ||
    draft.wasteFactorPercent !== baseline.wasteFactorPercent ||
    draft.materialYield !== baseline.materialYield ||
    draft.packagingUnit !== baseline.packagingUnit ||
    draft.season !== baseline.season ||
    draft.weatherSensitive !== baseline.weatherSensitive ||
    draft.workEnvironment !== baseline.workEnvironment ||
    draft.notes !== baseline.notes ||
    draft.primaryEquipment !== baseline.primaryEquipment ||
    draft.secondaryEquipment !== baseline.secondaryEquipment ||
    draft.equipmentQuantity !== baseline.equipmentQuantity ||
    draft.equipmentHours !== baseline.equipmentHours ||
    draft.productionReviewStatus !== baseline.productionReviewStatus
  );
}

export function getProductionStatusLabel(
  item: PricingItemForProductionDrawer,
  productionAssignments: Record<string, ProductionAssignmentRow>,
  productionProfiles: Record<string, ProductionCustomProfileRow>,
  productionTemplates: ProductionTemplateSummaryRow[],
): string {
  const assignment = productionAssignments[item.id] || null;
  const profile = productionProfiles[item.id] || null;
  const mode = getEffectiveMode(assignment || undefined, profile || undefined);
  if (mode === "template") {
    const template = assignment?.production_template_id
      ? productionTemplates.find((entry) => entry.id === assignment.production_template_id)
      : null;
    const review = template?.production_review_status === "needs_review" ? "Needs Review" : "Ready";
    return template ? `Template: ${template.name} (${review})` : "Template assigned";
  }

  if (mode === "custom") {
    const review = profile?.production_review_status === "needs_review" ? "Needs Review" : "Ready";
    return profile?.profile_name ? `Custom: ${profile.profile_name} (${review})` : `Custom profile (${review})`;
  }

  return "No Production Assigned";
}
