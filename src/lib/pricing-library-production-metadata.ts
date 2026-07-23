import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.generated";
import {
  loadProductionProvenanceLookup,
  type ProductionProvenanceLookup,
} from "@/lib/production-provenance";

type ProductionTemplatesRow = Database["public"]["Tables"]["production_templates"]["Row"];
type ProductionAssignmentsRow = Database["public"]["Tables"]["pricing_library_production_assignments"]["Row"];
type ProductionCustomProfilesRow = Database["public"]["Tables"]["pricing_library_custom_production_profiles"]["Row"];
type ProductionTemplateEquipmentRow = Database["public"]["Tables"]["production_template_equipment"]["Row"];

type ProductionAssignmentMode = "none" | "template" | "custom";

export type ProductionSummaryRow = {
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

export type ProductionTemplateSummaryRow = Pick<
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

export type ProductionAssignmentRow = Pick<
  ProductionAssignmentsRow,
  "pricing_library_item_id" | "profile_mode" | "production_template_id"
> & { profile_mode: ProductionAssignmentMode | null };

export type ProductionCustomProfileRow = Pick<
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

export type ProductionTemplateEquipmentSummaryRow = Pick<
  ProductionTemplateEquipmentRow,
  "template_id" | "role" | "equipment_name" | "equipment_hours" | "equipment_quantity"
>;

export type PricingLibraryProductionMetadata = {
  productionSummary: ProductionSummaryRow | null;
  productionSummaryError: string;
  productionTemplates: ProductionTemplateSummaryRow[];
  productionAssignments: Record<string, ProductionAssignmentRow>;
  productionProfiles: Record<string, ProductionCustomProfileRow>;
  productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]>;
  productionProvenanceLookup: ProductionProvenanceLookup;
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

export async function loadPricingLibraryProductionMetadata(
  client: SupabaseClient<Database>,
): Promise<PricingLibraryProductionMetadata> {
  const [summaryResult, templateResult, assignmentResult, profileResult, equipmentResult, usageResult, provenanceLookup] = await Promise.all([
    client.rpc("production_library_dashboard_summary"),
    client
      .from("production_templates")
      .select("id, name, category, crew_size, production_quantity, production_unit, setup_time_minutes, cleanup_time_minutes, status, favorite, active, updated_at, production_review_status, source_id, source_version_id, source_reference")
      .order("favorite", { ascending: false })
      .order("updated_at", { ascending: false }),
    client
      .from("pricing_library_production_assignments")
      .select("pricing_library_item_id, profile_mode, production_template_id"),
    client
      .from("pricing_library_custom_production_profiles")
      .select("pricing_library_item_id, template_source_id, profile_name, crew_size, production_quantity, production_unit, estimated_labor_hours, setup_time_minutes, cleanup_time_minutes, difficulty, waste_factor_percent, material_yield, packaging_unit, season, weather_sensitive, work_environment, notes, production_review_status, production_reviewed_at, updated_at, source_id, source_version_id, source_reference"),
    client
      .from("production_template_equipment")
      .select("template_id, role, equipment_name, equipment_hours, equipment_quantity"),
    client
      .from("production_template_usage_counts")
      .select("template_id, usage_count, last_assigned_at"),
    loadProductionProvenanceLookup(client),
  ]);

  const usageMap = new Map<string, number>();
  if (!usageResult.error) {
    (usageResult.data ?? []).forEach((row) => {
      const typed = row as { template_id: string; usage_count: number | null };
      usageMap.set(typed.template_id, Number(typed.usage_count || 0));
    });
  }

  const productionTemplates = templateResult.error
    ? []
    : ((templateResult.data ?? []) as ProductionTemplateSummaryRow[]).map((template) => ({
      ...template,
      usage_count: usageMap.get(template.id) ?? 0,
    }));

  const productionAssignments: Record<string, ProductionAssignmentRow> = {};
  if (!assignmentResult.error) {
    (assignmentResult.data ?? []).forEach((row) => {
      const typed = row as ProductionAssignmentRow;
      productionAssignments[typed.pricing_library_item_id] = typed;
    });
  }

  const productionProfiles: Record<string, ProductionCustomProfileRow> = {};
  if (!profileResult.error) {
    (profileResult.data ?? []).forEach((row) => {
      const typed = row as ProductionCustomProfileRow;
      productionProfiles[typed.pricing_library_item_id] = typed;
    });
  }

  const productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]> = {};
  if (!equipmentResult.error) {
    (equipmentResult.data ?? []).forEach((row) => {
      const typed = row as ProductionTemplateEquipmentSummaryRow;
      if (!productionTemplateEquipment[typed.template_id]) {
        productionTemplateEquipment[typed.template_id] = [];
      }
      productionTemplateEquipment[typed.template_id].push(typed);
    });
  }

  return {
    productionSummary: summaryResult.error ? null : toProductionSummaryRow(summaryResult.data),
    productionSummaryError: summaryResult.error?.message || "",
    productionTemplates,
    productionAssignments,
    productionProfiles,
    productionTemplateEquipment,
    productionProvenanceLookup: provenanceLookup,
  };
}
