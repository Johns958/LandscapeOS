import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { getDefaultProductionProvenance, toProductionProvenanceDisplay, type ProductionProvenanceLookup } from "@/lib/production-provenance";
import {
  type ProductionAssignmentRow,
  type ProductionCustomProfileRow,
  type ProductionTemplateEquipmentSummaryRow,
  type ProductionTemplateSummaryRow,
} from "@/lib/pricing-library-production-metadata";
import { supabase } from "@/lib/supabase";
import {
  buildProductionEditorDraft,
  getProductionStatusLabel,
  hasUnsavedProductionChanges,
  type PricingItemForProductionDrawer,
  type ProductionEditorDraft,
} from "./production-editor-state";

type UseProductionEditorParams = {
  item: PricingItemForProductionDrawer | null;
  productionTemplates: ProductionTemplateSummaryRow[];
  productionAssignments: Record<string, ProductionAssignmentRow>;
  productionProfiles: Record<string, ProductionCustomProfileRow>;
  productionTemplateEquipment: Record<string, ProductionTemplateEquipmentSummaryRow[]>;
  productionProvenanceLookup: ProductionProvenanceLookup;
  refreshProductionMetadata: () => Promise<void>;
};

export function useProductionEditor({
  item,
  productionTemplates,
  productionAssignments,
  productionProfiles,
  productionTemplateEquipment,
  productionProvenanceLookup,
  refreshProductionMetadata,
}: UseProductionEditorParams) {
  const lastSavedByItemRef = useRef<Record<string, Pick<ProductionEditorDraft, "mode" | "productionTemplateId">>>({});
  const [draft, setDraftState] = useState<ProductionEditorDraft | null>(null);
  const draftRef = useRef<ProductionEditorDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState("all");

  const setDraft = useCallback((next: SetStateAction<ProductionEditorDraft | null>) => {
    setDraftState((current) => {
      const resolved = typeof next === "function"
        ? (next as (value: ProductionEditorDraft | null) => ProductionEditorDraft | null)(current)
        : next;
      draftRef.current = resolved;
      return resolved;
    });
  }, []);

  useEffect(() => {
    if (!item) {
      setDraft(null);
      return;
    }

    const nextDraft = buildProductionEditorDraft(item, productionAssignments, productionProfiles, productionTemplateEquipment);
    const lastSaved = lastSavedByItemRef.current[item.id];
    const mergedDraft = lastSaved
      ? { ...nextDraft, mode: lastSaved.mode, productionTemplateId: lastSaved.productionTemplateId || nextDraft.productionTemplateId }
      : nextDraft;

    setDraft(mergedDraft);
  }, [item, productionAssignments, productionProfiles, productionTemplateEquipment, setDraft]);

  const currentStatusLabel = useMemo(() => {
    if (!item) return "No Production Assigned";
    return getProductionStatusLabel(item, productionAssignments, productionProfiles, productionTemplates);
  }, [item, productionAssignments, productionProfiles, productionTemplates]);

  const hasUnsavedChanges = useMemo(() => {
    if (!item || !draft) return false;
    return hasUnsavedProductionChanges(item, draft, productionAssignments, productionProfiles, productionTemplateEquipment);
  }, [item, draft, productionAssignments, productionProfiles, productionTemplateEquipment]);

  function getTemplateUsageCount(templateId: string) {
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

  function getCustomProfileProvenance() {
    const defaults = getDefaultProductionProvenance(productionProvenanceLookup);
    if (!item) {
      return {
        sourceName: defaults.sourceName,
        versionName: defaults.versionName,
        reference: null as string | null,
      };
    }

    const profile = productionProfiles[item.id];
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

  async function saveDraft(options?: { closeAfterSave?: boolean; onClose?: () => void }) {
    const currentDraft = draftRef.current;
    if (!currentDraft || busy || !item) return;

    setBusy(true);
    setMessage("");

    try {
      if (currentDraft.mode === "none") {
        const { error: clearError } = await supabase
          .from("pricing_library_production_assignments")
          .upsert({
            pricing_library_item_id: currentDraft.itemId,
            profile_mode: "none",
            production_template_id: null,
            updated_by: null,
            updated_at: new Date().toISOString(),
          }, { onConflict: "pricing_library_item_id" });

        if (clearError) throw clearError;

        lastSavedByItemRef.current[currentDraft.itemId] = {
          mode: "none",
          productionTemplateId: "",
        };

        setMessage("No Production saved.");
        await refreshProductionMetadata();
        if (options?.closeAfterSave) {
          options.onClose?.();
        }
        return;
      }

      if (currentDraft.mode === "template") {
        if (!currentDraft.productionTemplateId) {
          throw new Error("Select a production template.");
        }

        const { error: templateError } = await supabase.rpc("assign_pricing_item_production_template", {
          p_pricing_library_item_id: currentDraft.itemId,
          p_production_template_id: currentDraft.productionTemplateId,
          p_replace_custom_profile: true,
        });

        if (templateError) throw templateError;

        lastSavedByItemRef.current[currentDraft.itemId] = {
          mode: "template",
          productionTemplateId: currentDraft.productionTemplateId,
        };

        setMessage("Template assigned.");
        await refreshProductionMetadata();
        if (options?.closeAfterSave) {
          options.onClose?.();
        }
        return;
      }

      const { error: profileError } = await supabase.rpc("assign_pricing_item_custom_production_profile", {
        p_pricing_library_item_id: currentDraft.itemId,
        p_template_source_id: currentDraft.productionTemplateId || undefined,
        p_profile_name: currentDraft.profileName,
        p_crew_size: Number(currentDraft.crewSize || 1),
        p_production_quantity: Number(currentDraft.productionQuantity || 1),
        p_production_unit: currentDraft.productionUnit,
        p_estimated_labor_hours: Number(currentDraft.estimatedLaborHours || 0),
        p_setup_time_minutes: Number(currentDraft.setupTimeMinutes || 0),
        p_cleanup_time_minutes: Number(currentDraft.cleanupTimeMinutes || 0),
        p_difficulty: Number(currentDraft.difficulty || 1),
        p_waste_factor_percent: Number(currentDraft.wasteFactorPercent || 0),
        p_material_yield: Number(currentDraft.materialYield || 1),
        p_packaging_unit: currentDraft.packagingUnit,
        p_season: currentDraft.season,
        p_weather_sensitive: currentDraft.weatherSensitive,
        p_work_environment: currentDraft.workEnvironment,
        p_notes: currentDraft.notes,
        p_primary_equipment: currentDraft.primaryEquipment,
        p_secondary_equipment: currentDraft.secondaryEquipment,
        p_equipment_quantity: Number(currentDraft.equipmentQuantity || 1),
        p_equipment_hours: Number(currentDraft.equipmentHours || 0),
        p_production_review_status: currentDraft.productionReviewStatus,
      });

      if (profileError) throw profileError;

      lastSavedByItemRef.current[currentDraft.itemId] = {
        mode: "custom",
        productionTemplateId: currentDraft.productionTemplateId,
      };

      setMessage("Custom profile saved.");
      await refreshProductionMetadata();
      if (options?.closeAfterSave) {
        options.onClose?.();
      }
    } catch (productionError) {
      const nextMessage = productionError instanceof Error ? productionError.message : "Unknown production update error.";
      setMessage(nextMessage);
    } finally {
      setBusy(false);
    }
  }

  return {
    draft,
    setDraft,
    busy,
    message,
    setMessage,
    templateSearch,
    setTemplateSearch,
    templateCategoryFilter,
    setTemplateCategoryFilter,
    hasUnsavedChanges,
    currentStatusLabel,
    getTemplateUsageCount,
    getTemplateProvenance,
    getCustomProfileProvenance,
    saveDraft,
  };
}
