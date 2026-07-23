import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProductionEditorDraft,
  hasUnsavedProductionChanges,
  type PricingItemForProductionDrawer,
} from "./production-editor-state";

const baseItem: PricingItemForProductionDrawer = {
  id: "item-1",
  item_code: "PL-1",
  service: "Mulch",
  description: "Black mulch",
  unit: "each",
  labor_hours_per_unit: 1.5,
};

test("buildProductionEditorDraft defaults to none mode when no assignment/profile", () => {
  const draft = buildProductionEditorDraft(baseItem, {}, {}, {});

  assert.equal(draft.mode, "none");
  assert.equal(draft.itemId, "item-1");
  assert.equal(draft.profileName, "Mulch");
  assert.equal(draft.estimatedLaborHours, "1.5");
  assert.equal(draft.productionUnit, "each");
});

test("buildProductionEditorDraft prefers custom profile mode when profile exists", () => {
  const draft = buildProductionEditorDraft(
    baseItem,
    {
      "item-1": {
        pricing_library_item_id: "item-1",
        profile_mode: "template",
        production_template_id: "template-1",
      },
    },
    {
      "item-1": {
        pricing_library_item_id: "item-1",
        template_source_id: "template-1",
        profile_name: "Custom A",
        crew_size: 3,
        production_quantity: 2,
        production_unit: "sqft",
        estimated_labor_hours: 2.25,
        setup_time_minutes: 10,
        cleanup_time_minutes: 5,
        difficulty: 1.25,
        waste_factor_percent: 4,
        material_yield: 0.9,
        packaging_unit: "bag",
        season: "Spring",
        weather_sensitive: true,
        work_environment: "Outdoor",
        notes: "Note",
        production_review_status: "approved",
        production_reviewed_at: null,
        source_id: null,
        source_version_id: null,
        source_reference: null,
        updated_at: new Date().toISOString(),
      },
    },
    {
      "template-1": [
        {
          template_id: "template-1",
          role: "primary",
          equipment_name: "Blower",
          equipment_hours: 1,
          equipment_quantity: 1,
        },
      ],
    },
  );

  assert.equal(draft.mode, "custom");
  assert.equal(draft.productionTemplateId, "template-1");
  assert.equal(draft.profileName, "Custom A");
  assert.equal(draft.primaryEquipment, "Blower");
  assert.equal(draft.productionReviewStatus, "approved");
});

test("hasUnsavedProductionChanges returns false for untouched draft", () => {
  const assignments = {
    "item-1": {
      pricing_library_item_id: "item-1",
      profile_mode: "none" as const,
      production_template_id: null,
    },
  };

  const draft = buildProductionEditorDraft(baseItem, assignments, {}, {});
  const dirty = hasUnsavedProductionChanges(baseItem, draft, assignments, {}, {});

  assert.equal(dirty, false);
});

test("hasUnsavedProductionChanges returns true when draft is changed", () => {
  const assignments = {
    "item-1": {
      pricing_library_item_id: "item-1",
      profile_mode: "none" as const,
      production_template_id: null,
    },
  };

  const draft = buildProductionEditorDraft(baseItem, assignments, {}, {});
  const changed = { ...draft, notes: "Updated" };
  const dirty = hasUnsavedProductionChanges(baseItem, changed, assignments, {}, {});

  assert.equal(dirty, true);
});
