import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeFilterHierarchy } from "@/lib/pricing-filter-hierarchy";

test("invalid category clears category and child selections", () => {
  const result = sanitizeFilterHierarchy(
    { categoryId: "cat-a", subcategoryId: "sub-a", itemGroupId: "grp-a" },
    new Set(["cat-b"]),
    new Set(["sub-a"]),
    new Set(["grp-a"]),
  );

  assert.deepEqual(result, { categoryId: "", subcategoryId: "", itemGroupId: "" });
});

test("invalid subcategory clears subcategory and item group only", () => {
  const result = sanitizeFilterHierarchy(
    { categoryId: "cat-a", subcategoryId: "sub-a", itemGroupId: "grp-a" },
    new Set(["cat-a"]),
    new Set(["sub-b"]),
    new Set(["grp-a"]),
  );

  assert.deepEqual(result, { categoryId: "cat-a", subcategoryId: "", itemGroupId: "" });
});

test("invalid item group clears item group only", () => {
  const result = sanitizeFilterHierarchy(
    { categoryId: "cat-a", subcategoryId: "sub-a", itemGroupId: "grp-a" },
    new Set(["cat-a"]),
    new Set(["sub-a"]),
    new Set(["grp-b"]),
  );

  assert.deepEqual(result, { categoryId: "cat-a", subcategoryId: "sub-a", itemGroupId: "" });
});

test("valid hierarchy remains unchanged", () => {
  const current = { categoryId: "cat-a", subcategoryId: "sub-a", itemGroupId: "grp-a" };
  const result = sanitizeFilterHierarchy(
    current,
    new Set(["cat-a"]),
    new Set(["sub-a"]),
    new Set(["grp-a"]),
  );

  assert.deepEqual(result, current);
});
