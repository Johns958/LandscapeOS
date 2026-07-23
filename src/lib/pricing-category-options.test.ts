import assert from "node:assert/strict";
import test from "node:test";
import type { PricingTaxonomyCategoryRow } from "@/lib/pricing-taxonomy";
import { buildCategoryFilterOptions } from "@/lib/pricing-category-options";

function categoryRow(overrides: Partial<PricingTaxonomyCategoryRow>): PricingTaxonomyCategoryRow {
  return {
    id: "cat-default",
    estimate_type: "Residential Landscape",
    name: "Default",
    normalized_name: "default",
    archived: false,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("joined category query returns each category id once", () => {
  const rows = [
    categoryRow({ id: "cat-1", name: "Hardscape", estimate_type: "Residential Landscape" }),
    categoryRow({ id: "cat-1", name: "Hardscape", estimate_type: "Residential Landscape" }),
    categoryRow({ id: "cat-2", name: "Irrigation", estimate_type: "Irrigation" }),
  ];

  const options = buildCategoryFilterOptions(rows, null);
  assert.equal(options.length, 2);
  assert.deepEqual(options.map((entry) => entry.id).sort(), ["cat-1", "cat-2"]);
});

test("same-name categories in different divisions are distinguishable", () => {
  const rows = [
    categoryRow({ id: "cat-r", name: "Hardscape", normalized_name: "hardscape", estimate_type: "Residential Landscape" }),
    categoryRow({ id: "cat-c", name: "Hardscape", normalized_name: "hardscape", estimate_type: "Commercial Landscape" }),
  ];

  const options = buildCategoryFilterOptions(rows, null);
  assert.equal(options.length, 2);
  assert.equal(options[0].label.includes(" - "), true);
  assert.equal(options[1].label.includes(" - "), true);
  assert.notEqual(options[0].label, options[1].label);
});

test("selecting a division limits category options", () => {
  const rows = [
    categoryRow({ id: "cat-r", name: "Lighting", estimate_type: "Residential Landscape" }),
    categoryRow({ id: "cat-i", name: "Lighting", estimate_type: "Irrigation" }),
    categoryRow({ id: "cat-null", name: "Legacy Uncategorized", estimate_type: null }),
  ];

  const options = buildCategoryFilterOptions(rows, "Irrigation");
  assert.deepEqual(options.map((entry) => entry.id).sort(), ["cat-i", "cat-null"]);
});

test("archived categories remain hidden", () => {
  const rows = [
    categoryRow({ id: "cat-active", name: "Mowing", archived: false }),
    categoryRow({ id: "cat-archived", name: "Mowing", archived: true }),
  ];

  const options = buildCategoryFilterOptions(rows, null);
  assert.deepEqual(options.map((entry) => entry.id), ["cat-active"]);
});

test("company or tenant scope values are preserved from source rows", () => {
  const rows = [
    categoryRow({ id: "cat-1", name: "Equipment", estimate_type: "Residential Landscape" }),
    categoryRow({ id: "cat-2", name: "Equipment", estimate_type: "Commercial Landscape" }),
  ];

  const options = buildCategoryFilterOptions(rows, null);
  const scopePairs = options.map((entry) => `${entry.id}:${entry.estimateType}`).sort();
  assert.deepEqual(scopePairs, ["cat-1:Residential Landscape", "cat-2:Commercial Landscape"]);
});
