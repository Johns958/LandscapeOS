import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildExpandedCatalogDataset,
  type PricingSeed,
} from "./pricing-library-expanded-catalog-data.mts";

type ExistingPricingRow = {
  id: string;
  item_code: string | null;
  estimate_type: string | null;
  service: string | null;
  description: string | null;
  specification: string | null;
  unit: string | null;
  supplier: string | null;
  manufacturer: string | null;
  pricing_status: string | null;
  material_cost_per_unit: number | null;
  labor_hours_per_unit: number | null;
  labor_rate: number | null;
  equipment_cost_per_unit: number | null;
  unit_price: number | null;
};

type ExistingPlantRow = {
  id: string;
  common_name: string | null;
  botanical_name: string | null;
  category: string | null;
  container_size: string | null;
  notes: string | null;
};

type ExistingProductRow = {
  id: string;
  manufacturer: string | null;
  product_name: string | null;
  category: string | null;
  subcategory: string | null;
  unit_of_measure: string | null;
  notes: string | null;
};

type ExistingSupplierRow = {
  id: string;
  supplier_name: string | null;
  category: string | null;
  notes: string | null;
};

type TaxonomyCategoryRow = {
  id: string;
  estimate_type: string | null;
  name: string;
  normalized_name: string;
};

type TaxonomySubcategoryRow = {
  id: string;
  category_id: string;
  name: string;
  normalized_name: string;
};

type TaxonomyItemGroupRow = {
  id: string;
  subcategory_id: string;
  name: string;
  normalized_name: string;
};

type TaxonomyAssignmentRow = {
  pricing_library_item_id: string;
  item_group_id: string;
};

type CreateUpdateSkipCounts = {
  create: number;
  update: number;
  skip: number;
};

type CandidateCreate<T> = {
  key: string;
  payload: T;
};

type CandidateUpdate<T> = {
  id: string;
  key: string;
  payload: T;
};

type RejectedRow = {
  sourceArea: string;
  reason: string;
  manufacturer: string | null;
  productFamily: string | null;
  productName: string | null;
  notes: string;
};

type SampleReviewRow = {
  itemCode: string;
  itemOrProductName: string;
  botanicalNameOrManufacturer: string;
  category: string;
  subcategory: string;
  itemGroup: string;
  specification: string;
  unit: string;
  reviewStatus: string;
  pricingStatus: string;
};

function normalizeText(value: string | null | undefined) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeOptionalText(value: string | null | undefined) {
  const trimmed = String(value || "").trim();
  return trimmed === "" ? null : trimmed;
}

function appendSourceTag(existing: string | null | undefined, sourceTag: string) {
  const current = String(existing || "").trim();
  if (current.toLowerCase().includes(sourceTag.toLowerCase())) {
    return current === "" ? null : current;
  }
  if (current === "") return `Source: ${sourceTag}`;
  return `${current} | Source: ${sourceTag}`;
}

function pricingIdentityKey(
  estimateType: string | null | undefined,
  service: string | null | undefined,
  description: string | null | undefined,
  specification: string | null | undefined,
  unit: string | null | undefined,
) {
  return [
    normalizeText(estimateType),
    normalizeText(service),
    normalizeText(description),
    normalizeText(specification),
    normalizeText(unit),
  ].join("||");
}

function extractPlantBotanicalName(description: string | null | undefined) {
  const raw = String(description || "");
  const match = raw.match(/\(([^)]+)\)/);
  if (!match) return "";
  return String(match[1] || "").replace(/\s*'[^']*'/g, "").trim();
}

function extractProductName(description: string | null | undefined) {
  return String(description || "").split("|")[0]?.trim() || "";
}

function pricingInputDuplicateKey(row: PricingSeed) {
  const botanicalOrProduct = row.origin === "plant"
    ? extractPlantBotanicalName(row.description)
    : extractProductName(row.description);

  return [
    normalizeText(row.estimateType),
    normalizeText(row.service),
    normalizeText(botanicalOrProduct),
    normalizeText(row.manufacturer),
    normalizeText(row.specification),
    normalizeText(row.unit),
    normalizeText(row.taxonomy.category),
    normalizeText(row.taxonomy.subcategory),
  ].join("||");
}

function createSampleReviewRow(row: PricingSeed, existingByIdentity: Map<string, ExistingPricingRow>): SampleReviewRow {
  const identity = pricingIdentityKey(row.estimateType, row.service, row.description, row.specification, row.unit);
  const existing = existingByIdentity.get(identity);

  const displayName = row.origin === "plant"
    ? row.service
    : extractProductName(row.description) || row.service;

  const botanicalOrManufacturer = row.origin === "plant"
    ? (extractPlantBotanicalName(row.description) || "Unknown botanical")
    : (row.manufacturer || "Generic");

  return {
    itemCode: existing?.item_code || "AUTO-ON-IMPORT",
    itemOrProductName: displayName,
    botanicalNameOrManufacturer: botanicalOrManufacturer,
    category: row.taxonomy.category,
    subcategory: row.taxonomy.subcategory,
    itemGroup: row.taxonomy.itemGroup,
    specification: row.specification,
    unit: row.unit,
    reviewStatus: row.needsSpecificationReview ? "Specification Review Needed" : "Ready",
    pricingStatus: existing?.pricing_status || "Needs Review",
  };
}

function plantIdentityKey(
  commonName: string | null | undefined,
  botanicalName: string | null | undefined,
  containerSize: string | null | undefined,
) {
  return [normalizeText(commonName), normalizeText(botanicalName), normalizeText(containerSize)].join("||");
}

function productIdentityKey(
  manufacturer: string | null | undefined,
  productName: string | null | undefined,
  category: string | null | undefined,
  subcategory: string | null | undefined,
  unitOfMeasure: string | null | undefined,
) {
  return [
    normalizeText(manufacturer),
    normalizeText(productName),
    normalizeText(category),
    normalizeText(subcategory),
    normalizeText(unitOfMeasure),
  ].join("||");
}

function supplierIdentityKey(supplierName: string | null | undefined) {
  return normalizeText(supplierName);
}

function taxonomyCategoryKey(estimateType: string | null | undefined, name: string | null | undefined) {
  return `${normalizeText(estimateType)}::${normalizeText(name)}`;
}

function taxonomySubcategoryKey(categoryId: string, name: string | null | undefined) {
  return `${categoryId}::${normalizeText(name)}`;
}

function taxonomyItemGroupKey(subcategoryId: string, name: string | null | undefined) {
  return `${subcategoryId}::${normalizeText(name)}`;
}

function toCountSummary(createCount: number, updateCount: number, skipCount: number): CreateUpdateSkipCounts {
  return {
    create: createCount,
    update: updateCount,
    skip: skipCount,
  };
}

function loadEnvFile(fileName: string) {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return;

  const content = readFileSync(filePath, "utf8");
  content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .forEach((line) => {
      const separatorIndex = line.indexOf("=");
      const key = line.slice(0, separatorIndex).trim();
      let value = line.slice(separatorIndex + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    });
}

function loadLocalEnv() {
  loadEnvFile(".env");
  loadEnvFile(".env.local");
}

function isAllZeroPricing(row: ExistingPricingRow) {
  return Number(row.material_cost_per_unit || 0) === 0
    && Number(row.labor_hours_per_unit || 0) === 0
    && Number(row.labor_rate || 0) === 0
    && Number(row.equipment_cost_per_unit || 0) === 0
    && Number(row.unit_price || 0) === 0;
}

async function insertInBatches<T extends Record<string, unknown>>(
  tableName: "suppliers" | "plants" | "products" | "estimate_labor_unit_defaults",
  rows: T[],
  batchSize: number,
  insertFn: (slice: T[]) => Promise<{ error: { message: string } | null; insertedCount: number }>,
) {
  let inserted = 0;
  for (let index = 0; index < rows.length; index += batchSize) {
    const slice = rows.slice(index, index + batchSize);
    const result = await insertFn(slice);
    if (result.error) {
      throw new Error(`Insert failed for ${tableName} batch ${Math.floor(index / batchSize) + 1}: ${result.error.message}`);
    }
    inserted += result.insertedCount;
  }
  return inserted;
}

async function runCatalogImport(options: { apply: boolean }) {
  const shouldApply = options.apply;
  const dataset = buildExpandedCatalogDataset();

  loadLocalEnv();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
  const runtimeKey = serviceRoleKey || publishableKey;

  if (!supabaseUrl) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL.");
  }

  if (!runtimeKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  }

  if (shouldApply && !serviceRoleKey) {
    throw new Error("Apply mode requires SUPABASE_SERVICE_ROLE_KEY.");
  }

  const supabase = createClient(supabaseUrl, runtimeKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const [
    existingPricingResult,
    existingPlantsResult,
    existingProductsResult,
    existingSuppliersResult,
    taxonomyCategoryResult,
    taxonomySubcategoryResult,
    taxonomyItemGroupResult,
    taxonomyAssignmentsResult,
  ] = await Promise.all([
    supabase
      .from("estimate_labor_unit_defaults")
      .select("id, item_code, estimate_type, service, description, specification, unit, supplier, manufacturer, pricing_status, material_cost_per_unit, labor_hours_per_unit, labor_rate, equipment_cost_per_unit, unit_price"),
    supabase
      .from("plants")
      .select("id, common_name, botanical_name, category, container_size, notes"),
    supabase
      .from("products")
      .select("id, manufacturer, product_name, category, subcategory, unit_of_measure, notes"),
    supabase
      .from("suppliers")
      .select("id, supplier_name, category, notes"),
    supabase
      .from("pricing_taxonomy_categories")
      .select("id, estimate_type, name, normalized_name")
      .eq("archived", false),
    supabase
      .from("pricing_taxonomy_subcategories")
      .select("id, category_id, name, normalized_name")
      .eq("archived", false),
    supabase
      .from("pricing_taxonomy_item_groups")
      .select("id, subcategory_id, name, normalized_name")
      .eq("archived", false),
    supabase
      .from("pricing_taxonomy_item_group_assignments")
      .select("pricing_library_item_id, item_group_id"),
  ]);

  if (existingPricingResult.error) throw new Error(`Could not load Pricing Library rows: ${existingPricingResult.error.message}`);
  if (existingPlantsResult.error) throw new Error(`Could not load plants: ${existingPlantsResult.error.message}`);
  if (existingProductsResult.error) throw new Error(`Could not load products: ${existingProductsResult.error.message}`);
  if (existingSuppliersResult.error) throw new Error(`Could not load suppliers: ${existingSuppliersResult.error.message}`);
  if (taxonomyCategoryResult.error) throw new Error(`Could not load taxonomy categories: ${taxonomyCategoryResult.error.message}`);
  if (taxonomySubcategoryResult.error) throw new Error(`Could not load taxonomy subcategories: ${taxonomySubcategoryResult.error.message}`);
  if (taxonomyItemGroupResult.error) throw new Error(`Could not load taxonomy item groups: ${taxonomyItemGroupResult.error.message}`);
  if (taxonomyAssignmentsResult.error) throw new Error(`Could not load taxonomy assignments: ${taxonomyAssignmentsResult.error.message}`);

  const existingPricingRows = (existingPricingResult.data || []) as ExistingPricingRow[];
  const existingPlantRows = (existingPlantsResult.data || []) as ExistingPlantRow[];
  const existingProductRows = (existingProductsResult.data || []) as ExistingProductRow[];
  const existingSupplierRows = (existingSuppliersResult.data || []) as ExistingSupplierRow[];
  const taxonomyCategories = (taxonomyCategoryResult.data || []) as TaxonomyCategoryRow[];
  const taxonomySubcategories = (taxonomySubcategoryResult.data || []) as TaxonomySubcategoryRow[];
  const taxonomyItemGroups = (taxonomyItemGroupResult.data || []) as TaxonomyItemGroupRow[];
  const taxonomyAssignments = (taxonomyAssignmentsResult.data || []) as TaxonomyAssignmentRow[];

  const existingPricingByKey = new Map<string, ExistingPricingRow>();
  existingPricingRows.forEach((row) => {
    const key = pricingIdentityKey(row.estimate_type, row.service, row.description, row.specification, row.unit);
    if (!existingPricingByKey.has(key)) existingPricingByKey.set(key, row);
  });

  const existingPlantsByKey = new Map<string, ExistingPlantRow>();
  existingPlantRows.forEach((row) => {
    const key = plantIdentityKey(row.common_name, row.botanical_name, row.container_size);
    if (!existingPlantsByKey.has(key)) existingPlantsByKey.set(key, row);
  });

  const existingProductsByKey = new Map<string, ExistingProductRow>();
  existingProductRows.forEach((row) => {
    const key = productIdentityKey(row.manufacturer, row.product_name, row.category, row.subcategory, row.unit_of_measure);
    if (!existingProductsByKey.has(key)) existingProductsByKey.set(key, row);
  });

  const existingSuppliersByKey = new Map<string, ExistingSupplierRow>();
  existingSupplierRows.forEach((row) => {
    const key = supplierIdentityKey(row.supplier_name);
    if (!existingSuppliersByKey.has(key)) existingSuppliersByKey.set(key, row);
  });

  const taxonomyCategoriesByKey = new Map<string, TaxonomyCategoryRow>();
  taxonomyCategories.forEach((row) => {
    const key = taxonomyCategoryKey(row.estimate_type, row.name);
    taxonomyCategoriesByKey.set(key, row);
  });

  const taxonomySubcategoriesByKey = new Map<string, TaxonomySubcategoryRow>();
  taxonomySubcategories.forEach((row) => {
    const key = taxonomySubcategoryKey(row.category_id, row.name);
    taxonomySubcategoriesByKey.set(key, row);
  });

  const taxonomyItemGroupsByKey = new Map<string, TaxonomyItemGroupRow>();
  taxonomyItemGroups.forEach((row) => {
    const key = taxonomyItemGroupKey(row.subcategory_id, row.name);
    taxonomyItemGroupsByKey.set(key, row);
  });

  const existingAssignmentsByPricingItemId = new Map<string, TaxonomyAssignmentRow>();
  taxonomyAssignments.forEach((row) => {
    existingAssignmentsByPricingItemId.set(row.pricing_library_item_id, row);
  });

  const supplierCreateCandidates: CandidateCreate<Record<string, unknown>>[] = [];
  const supplierUpdateCandidates: CandidateUpdate<Record<string, unknown>>[] = [];
  const seenSupplierKeys = new Set<string>();

  dataset.suppliers.forEach((supplier) => {
    const key = supplierIdentityKey(supplier.supplierName);
    if (!key || seenSupplierKeys.has(key)) return;
    seenSupplierKeys.add(key);

    const existing = existingSuppliersByKey.get(key);
    const sourceNotes = appendSourceTag(existing?.notes, supplier.sourceTag);
    if (!existing) {
      supplierCreateCandidates.push({
        key,
        payload: {
          supplier_name: supplier.supplierName,
          category: supplier.category,
          notes: sourceNotes,
        },
      });
      return;
    }

    const shouldUpdateCategory = !normalizeText(existing.category) && normalizeText(supplier.category);
    const shouldUpdateNotes = String(existing.notes || "") !== String(sourceNotes || "");

    if (shouldUpdateCategory || shouldUpdateNotes) {
      supplierUpdateCandidates.push({
        id: existing.id,
        key,
        payload: {
          category: shouldUpdateCategory ? supplier.category : existing.category,
          notes: sourceNotes,
        },
      });
    }
  });

  const plantCreateCandidates: CandidateCreate<Record<string, unknown>>[] = [];
  const plantUpdateCandidates: CandidateUpdate<Record<string, unknown>>[] = [];
  const seenPlantKeys = new Set<string>();

  dataset.plantMasters.forEach((plant) => {
    plant.defaultSizes.forEach((size) => {
      const normalizedSize = normalizeOptionalText(size);
      const key = plantIdentityKey(plant.commonName, plant.botanicalName, normalizedSize);
      if (!key || seenPlantKeys.has(key)) return;
      seenPlantKeys.add(key);

      const existing = existingPlantsByKey.get(key);
      const notes = appendSourceTag(
        [
          `Classification: ${plant.classification}`,
          `Plant Group: ${plant.plantGroup}`,
          `Cultivar: ${plant.cultivar || "None"}`,
          `Native/Pollinator: ${plant.nativeOrPollinator ? "Yes" : "No"}`,
        ].join(" | "),
        dataset.sourceTag,
      );

      if (!existing) {
        plantCreateCandidates.push({
          key,
          payload: {
            common_name: plant.commonName,
            botanical_name: plant.botanicalName,
            category: plant.plantGroup,
            container_size: normalizedSize,
            notes,
            unit_cost: 0,
            sell_price: 0,
          },
        });
        return;
      }

      const shouldUpdateCategory = !normalizeText(existing.category) && normalizeText(plant.plantGroup);
      const shouldUpdateContainer = !normalizeText(existing.container_size) && normalizeText(normalizedSize);
      const shouldUpdateNotes = String(existing.notes || "") !== String(notes || "");

      if (shouldUpdateCategory || shouldUpdateContainer || shouldUpdateNotes) {
        plantUpdateCandidates.push({
          id: existing.id,
          key,
          payload: {
            category: shouldUpdateCategory ? plant.plantGroup : existing.category,
            container_size: shouldUpdateContainer ? normalizedSize : existing.container_size,
            notes,
          },
        });
      }
    });
  });

  const productCreateCandidates: CandidateCreate<Record<string, unknown>>[] = [];
  const productUpdateCandidates: CandidateUpdate<Record<string, unknown>>[] = [];
  const seenProductKeys = new Set<string>();

  dataset.products.forEach((product) => {
    const key = productIdentityKey(
      product.manufacturer,
      product.productName,
      product.category,
      product.subcategory,
      product.unitOfMeasure,
    );

    if (!key || seenProductKeys.has(key)) return;
    seenProductKeys.add(key);

    const existing = existingProductsByKey.get(key);
    const notes = appendSourceTag(
      [
        `Family: ${product.productFamily}`,
        `Use: ${product.typicalUse}`,
        product.sizeOrThickness ? `Nominal: ${product.sizeOrThickness}` : "Nominal: Specification Needed",
      ].join(" | "),
      product.sourceTag,
    );

    if (!existing) {
      productCreateCandidates.push({
        key,
        payload: {
          manufacturer: normalizeOptionalText(product.manufacturer),
          product_name: product.productName,
          category: product.category,
          subcategory: product.subcategory,
          unit_of_measure: product.unitOfMeasure,
          unit_cost: 0,
          sell_price: 0,
          notes,
          product_number: null,
        },
      });
      return;
    }

    const shouldUpdateNotes = String(existing.notes || "") !== String(notes || "");
    if (shouldUpdateNotes) {
      productUpdateCandidates.push({
        id: existing.id,
        key,
        payload: { notes },
      });
    }
  });

  const pricingCreateCandidates: CandidateCreate<Record<string, unknown>>[] = [];
  const pricingUpdateCandidates: CandidateUpdate<Record<string, unknown>>[] = [];
  const pricingDuplicatesInInput: Array<{
    key: string;
    estimateType: string;
    service: string;
    description: string;
    manufacturer: string;
    specification: string;
    unit: string;
    category: string;
    subcategory: string;
  }> = [];
  const pricingDuplicatesExisting: Array<{ key: string; existingId: string; estimateType: string; service: string; description: string; specification: string; unit: string }> = [];

  const seenPricingInputKeys = new Set<string>();

  dataset.pricingRows.forEach((row) => {
    const key = pricingInputDuplicateKey(row);

    if (seenPricingInputKeys.has(key)) {
      pricingDuplicatesInInput.push({
        key,
        estimateType: row.estimateType,
        service: row.service,
        description: row.description,
        manufacturer: row.manufacturer,
        specification: row.specification,
        unit: row.unit,
        category: row.taxonomy.category,
        subcategory: row.taxonomy.subcategory,
      });
      return;
    }

    seenPricingInputKeys.add(key);

    const existingIdentityKey = pricingIdentityKey(row.estimateType, row.service, row.description, row.specification, row.unit);
    const existing = existingPricingByKey.get(existingIdentityKey);
    if (!existing) {
      pricingCreateCandidates.push({
        key,
        payload: {
          estimate_type: row.estimateType,
          service: row.service,
          description: normalizeOptionalText(row.description),
          specification: normalizeOptionalText(row.specification),
          unit: row.unit,
          supplier: row.supplier || "Unassigned",
          manufacturer: row.manufacturer || "Generic",
          material_cost_per_unit: 0,
          labor_hours_per_unit: 0,
          labor_rate: 0,
          equipment_cost_per_unit: 0,
          unit_price: 0,
          active: true,
          favorite: false,
          usage_count: 0,
          last_used_at: null,
          pricing_status: "Needs Review",
          pricing_reviewed_at: null,
        },
      });
      return;
    }

    pricingDuplicatesExisting.push({
      key: existingIdentityKey,
      existingId: existing.id,
      estimateType: row.estimateType,
      service: row.service,
      description: row.description,
      specification: row.specification,
      unit: row.unit,
    });

    const isNeedsReview = normalizeText(existing.pricing_status) === normalizeText("Needs Review");
    const supplierNeedsFill = normalizeText(existing.supplier) === normalizeText("Unassigned") && normalizeText(row.supplier) !== normalizeText("Unassigned");
    const manufacturerNeedsFill = (normalizeText(existing.manufacturer) === normalizeText("Generic") || !normalizeText(existing.manufacturer))
      && normalizeText(row.manufacturer)
      && normalizeText(row.manufacturer) !== normalizeText("Generic");

    if (isNeedsReview && isAllZeroPricing(existing) && (supplierNeedsFill || manufacturerNeedsFill)) {
      pricingUpdateCandidates.push({
        id: existing.id,
        key,
        payload: {
          supplier: supplierNeedsFill ? row.supplier : existing.supplier,
          manufacturer: manufacturerNeedsFill ? row.manufacturer : existing.manufacturer,
        },
      });
    }
  });

  const updateById = new Map<string, CandidateUpdate<Record<string, unknown>>>();
  pricingUpdateCandidates.forEach((candidate) => {
    updateById.set(candidate.id, candidate);
  });
  const dedupedPricingUpdateCandidates = Array.from(updateById.values());

  const taxonomyCategoryCreates: CandidateCreate<Record<string, unknown>>[] = [];
  const taxonomySubcategoryCreates: CandidateCreate<Record<string, unknown>>[] = [];
  const taxonomyItemGroupCreates: CandidateCreate<Record<string, unknown>>[] = [];

  const desiredTaxonomyRows = dataset.pricingRows.map((row) => ({
    estimateType: row.estimateType,
    category: row.taxonomy.category,
    subcategory: row.taxonomy.subcategory,
    itemGroup: row.taxonomy.itemGroup,
  }));

  const seenTaxonomyCategoryKeys = new Set<string>();
  const seenTaxonomySubcategoryKeys = new Set<string>();
  const seenTaxonomyItemGroupKeys = new Set<string>();

  desiredTaxonomyRows.forEach((row) => {
    const categoryKey = taxonomyCategoryKey(row.estimateType, row.category);
    if (!taxonomyCategoriesByKey.has(categoryKey) && !seenTaxonomyCategoryKeys.has(categoryKey)) {
      seenTaxonomyCategoryKeys.add(categoryKey);
      taxonomyCategoryCreates.push({
        key: categoryKey,
        payload: {
          estimate_type: row.estimateType,
          name: row.category,
          normalized_name: normalizeText(row.category),
          archived: false,
        },
      });
    }
  });

  const virtualCategoriesByKey = new Map<string, { id: string }>();
  taxonomyCategoriesByKey.forEach((value, key) => {
    virtualCategoriesByKey.set(key, { id: value.id });
  });
  taxonomyCategoryCreates.forEach((entry, index) => {
    virtualCategoriesByKey.set(entry.key, { id: `virtual-category-${index + 1}` });
  });

  desiredTaxonomyRows.forEach((row) => {
    const categoryKey = taxonomyCategoryKey(row.estimateType, row.category);
    const category = virtualCategoriesByKey.get(categoryKey);
    if (!category) return;

    const subcategoryKey = taxonomySubcategoryKey(category.id, row.subcategory);
    if (!taxonomySubcategoriesByKey.has(subcategoryKey) && !seenTaxonomySubcategoryKeys.has(subcategoryKey)) {
      seenTaxonomySubcategoryKeys.add(subcategoryKey);
      taxonomySubcategoryCreates.push({
        key: subcategoryKey,
        payload: {
          category_id: category.id,
          name: row.subcategory,
          normalized_name: normalizeText(row.subcategory),
          archived: false,
        },
      });
    }
  });

  const virtualSubcategoriesByKey = new Map<string, { id: string }>();
  taxonomySubcategoriesByKey.forEach((value, key) => {
    virtualSubcategoriesByKey.set(key, { id: value.id });
  });
  taxonomySubcategoryCreates.forEach((entry, index) => {
    virtualSubcategoriesByKey.set(entry.key, { id: `virtual-subcategory-${index + 1}` });
  });

  desiredTaxonomyRows.forEach((row) => {
    const categoryKey = taxonomyCategoryKey(row.estimateType, row.category);
    const category = virtualCategoriesByKey.get(categoryKey);
    if (!category) return;

    const subcategoryKey = taxonomySubcategoryKey(category.id, row.subcategory);
    const subcategory = virtualSubcategoriesByKey.get(subcategoryKey);
    if (!subcategory) return;

    const itemGroupKey = taxonomyItemGroupKey(subcategory.id, row.itemGroup);
    if (!taxonomyItemGroupsByKey.has(itemGroupKey) && !seenTaxonomyItemGroupKeys.has(itemGroupKey)) {
      seenTaxonomyItemGroupKeys.add(itemGroupKey);
      taxonomyItemGroupCreates.push({
        key: itemGroupKey,
        payload: {
          subcategory_id: subcategory.id,
          name: row.itemGroup,
          normalized_name: normalizeText(row.itemGroup),
          archived: false,
        },
      });
    }
  });

  let suppliersCreated = 0;
  let suppliersUpdated = 0;
  let plantsCreated = 0;
  let plantsUpdated = 0;
  let productsCreated = 0;
  let productsUpdated = 0;
  let pricingCreated = 0;
  let pricingUpdated = 0;
  let taxonomyCategoriesCreated = 0;
  let taxonomySubcategoriesCreated = 0;
  let taxonomyItemGroupsCreated = 0;
  let taxonomyAssignmentsCreated = 0;

  const pricingIdByKey = new Map<string, string>();
  existingPricingRows.forEach((row) => {
    pricingIdByKey.set(pricingIdentityKey(row.estimate_type, row.service, row.description, row.specification, row.unit), row.id);
  });

  if (shouldApply) {
    if (supplierCreateCandidates.length > 0) {
      suppliersCreated = await insertInBatches(
        "suppliers",
        supplierCreateCandidates.map((candidate) => candidate.payload),
        100,
        async (slice) => {
          const { error, data } = await supabase.from("suppliers").insert(slice).select("id");
          return { error, insertedCount: (data || []).length };
        },
      );
    }

    for (const candidate of supplierUpdateCandidates) {
      const { error, data } = await supabase
        .from("suppliers")
        .update(candidate.payload)
        .eq("id", candidate.id)
        .select("id");
      if (error) throw new Error(`Could not update supplier ${candidate.id}: ${error.message}`);
      if ((data || []).length > 0) suppliersUpdated += 1;
    }

    if (plantCreateCandidates.length > 0) {
      plantsCreated = await insertInBatches(
        "plants",
        plantCreateCandidates.map((candidate) => candidate.payload),
        100,
        async (slice) => {
          const { error, data } = await supabase.from("plants").insert(slice).select("id");
          return { error, insertedCount: (data || []).length };
        },
      );
    }

    for (const candidate of plantUpdateCandidates) {
      const { error, data } = await supabase
        .from("plants")
        .update(candidate.payload)
        .eq("id", candidate.id)
        .select("id");
      if (error) throw new Error(`Could not update plant ${candidate.id}: ${error.message}`);
      if ((data || []).length > 0) plantsUpdated += 1;
    }

    if (productCreateCandidates.length > 0) {
      productsCreated = await insertInBatches(
        "products",
        productCreateCandidates.map((candidate) => candidate.payload),
        100,
        async (slice) => {
          const { error, data } = await supabase.from("products").insert(slice).select("id");
          return { error, insertedCount: (data || []).length };
        },
      );
    }

    for (const candidate of productUpdateCandidates) {
      const { error, data } = await supabase
        .from("products")
        .update(candidate.payload)
        .eq("id", candidate.id)
        .select("id");
      if (error) throw new Error(`Could not update product ${candidate.id}: ${error.message}`);
      if ((data || []).length > 0) productsUpdated += 1;
    }

    if (pricingCreateCandidates.length > 0) {
      pricingCreated = await insertInBatches(
        "estimate_labor_unit_defaults",
        pricingCreateCandidates.map((candidate) => candidate.payload),
        100,
        async (slice) => {
          const { error, data } = await supabase
            .from("estimate_labor_unit_defaults")
            .insert(slice)
            .select("id, estimate_type, service, description, specification, unit");

          if (data) {
            data.forEach((row) => {
              const key = pricingIdentityKey(
                row.estimate_type as string,
                row.service as string,
                row.description as string | null,
                row.specification as string | null,
                row.unit as string,
              );
              pricingIdByKey.set(key, row.id as string);
            });
          }

          return { error, insertedCount: (data || []).length };
        },
      );
    }

    for (const candidate of dedupedPricingUpdateCandidates) {
      const { error, data } = await supabase
        .from("estimate_labor_unit_defaults")
        .update(candidate.payload)
        .eq("id", candidate.id)
        .select("id");
      if (error) throw new Error(`Could not update pricing row ${candidate.id}: ${error.message}`);
      if ((data || []).length > 0) pricingUpdated += 1;
    }

    const categoryIdByKey = new Map<string, string>();
    taxonomyCategoriesByKey.forEach((value, key) => categoryIdByKey.set(key, value.id));

    for (const candidate of taxonomyCategoryCreates) {
      const payload = {
        estimate_type: candidate.payload.estimate_type,
        name: candidate.payload.name,
        normalized_name: candidate.payload.normalized_name,
        archived: false,
      };

      const { data: inserted, error } = await supabase
        .from("pricing_taxonomy_categories")
        .insert(payload)
        .select("id, estimate_type, name")
        .maybeSingle();

      if (error) {
        const { data: existing, error: refetchError } = await supabase
          .from("pricing_taxonomy_categories")
          .select("id, estimate_type, name")
          .eq("estimate_type", String(payload.estimate_type))
          .eq("normalized_name", String(payload.normalized_name))
          .maybeSingle();
        if (refetchError || !existing) throw new Error(`Could not create taxonomy category ${payload.name}: ${error.message}`);
        categoryIdByKey.set(candidate.key, existing.id as string);
      } else if (inserted) {
        taxonomyCategoriesCreated += 1;
        categoryIdByKey.set(candidate.key, inserted.id as string);
      }
    }

    const subcategoryIdByKey = new Map<string, string>();
    taxonomySubcategoriesByKey.forEach((value, key) => subcategoryIdByKey.set(key, value.id));

    for (const desired of desiredTaxonomyRows) {
      const categoryKey = taxonomyCategoryKey(desired.estimateType, desired.category);
      const categoryId = categoryIdByKey.get(categoryKey);
      if (!categoryId) continue;

      const key = taxonomySubcategoryKey(categoryId, desired.subcategory);
      if (subcategoryIdByKey.has(key)) continue;

      const payload = {
        category_id: categoryId,
        name: desired.subcategory,
        normalized_name: normalizeText(desired.subcategory),
        archived: false,
      };

      const { data: inserted, error } = await supabase
        .from("pricing_taxonomy_subcategories")
        .insert(payload)
        .select("id, category_id, name")
        .maybeSingle();

      if (error) {
        const { data: existing, error: refetchError } = await supabase
          .from("pricing_taxonomy_subcategories")
          .select("id, category_id, name")
          .eq("category_id", categoryId)
          .eq("normalized_name", normalizeText(desired.subcategory))
          .maybeSingle();
        if (refetchError || !existing) throw new Error(`Could not create taxonomy subcategory ${desired.subcategory}: ${error.message}`);
        subcategoryIdByKey.set(key, existing.id as string);
      } else if (inserted) {
        taxonomySubcategoriesCreated += 1;
        subcategoryIdByKey.set(key, inserted.id as string);
      }
    }

    const itemGroupIdByKey = new Map<string, string>();
    taxonomyItemGroupsByKey.forEach((value, key) => itemGroupIdByKey.set(key, value.id));

    for (const desired of desiredTaxonomyRows) {
      const categoryId = categoryIdByKey.get(taxonomyCategoryKey(desired.estimateType, desired.category));
      if (!categoryId) continue;
      const subcategoryId = subcategoryIdByKey.get(taxonomySubcategoryKey(categoryId, desired.subcategory));
      if (!subcategoryId) continue;

      const key = taxonomyItemGroupKey(subcategoryId, desired.itemGroup);
      if (itemGroupIdByKey.has(key)) continue;

      const payload = {
        subcategory_id: subcategoryId,
        name: desired.itemGroup,
        normalized_name: normalizeText(desired.itemGroup),
        archived: false,
      };

      const { data: inserted, error } = await supabase
        .from("pricing_taxonomy_item_groups")
        .insert(payload)
        .select("id, subcategory_id, name")
        .maybeSingle();

      if (error) {
        const { data: existing, error: refetchError } = await supabase
          .from("pricing_taxonomy_item_groups")
          .select("id, subcategory_id, name")
          .eq("subcategory_id", subcategoryId)
          .eq("normalized_name", normalizeText(desired.itemGroup))
          .maybeSingle();
        if (refetchError || !existing) throw new Error(`Could not create taxonomy item group ${desired.itemGroup}: ${error.message}`);
        itemGroupIdByKey.set(key, existing.id as string);
      } else if (inserted) {
        taxonomyItemGroupsCreated += 1;
        itemGroupIdByKey.set(key, inserted.id as string);
      }
    }

    for (const row of dataset.pricingRows) {
      const identity = pricingIdentityKey(row.estimateType, row.service, row.description, row.specification, row.unit);
      const pricingId = pricingIdByKey.get(identity);
      if (!pricingId) continue;
      if (existingAssignmentsByPricingItemId.has(pricingId)) continue;

      const categoryId = categoryIdByKey.get(taxonomyCategoryKey(row.estimateType, row.taxonomy.category));
      if (!categoryId) continue;
      const subcategoryId = subcategoryIdByKey.get(taxonomySubcategoryKey(categoryId, row.taxonomy.subcategory));
      if (!subcategoryId) continue;
      const itemGroupId = itemGroupIdByKey.get(taxonomyItemGroupKey(subcategoryId, row.taxonomy.itemGroup));
      if (!itemGroupId) continue;

      const { error, data } = await supabase
        .from("pricing_taxonomy_item_group_assignments")
        .insert({ pricing_library_item_id: pricingId, item_group_id: itemGroupId })
        .select("pricing_library_item_id")
        .maybeSingle();

      if (error) {
        const { data: existing, error: refetchError } = await supabase
          .from("pricing_taxonomy_item_group_assignments")
          .select("pricing_library_item_id")
          .eq("pricing_library_item_id", pricingId)
          .maybeSingle();
        if (refetchError || !existing) throw new Error(`Could not assign taxonomy for pricing row ${pricingId}: ${error.message}`);
      } else if (data) {
        taxonomyAssignmentsCreated += 1;
        existingAssignmentsByPricingItemId.set(pricingId, { pricing_library_item_id: pricingId, item_group_id: itemGroupId });
      }
    }
  }

  const categoryWouldCreate = taxonomyCategoryCreates.length;
  const subcategoryWouldCreate = taxonomySubcategoryCreates.length;
  const itemGroupWouldCreate = taxonomyItemGroupCreates.length;

  const anticipatedAssignments = dataset.pricingRows.filter((row) => {
    const key = pricingIdentityKey(row.estimateType, row.service, row.description, row.specification, row.unit);
    const pricingId = pricingIdByKey.get(key);
    if (!pricingId) return true;
    return !existingAssignmentsByPricingItemId.has(pricingId);
  }).length;

  const recordsNeedingPricing = pricingCreateCandidates.length + dedupedPricingUpdateCandidates.length;
  const recordsNeedingSpecificationReview = dataset.pricingRows.filter((row) => row.needsSpecificationReview).length;

  const itemCodeUsage = new Map<string, number>();
  existingPricingRows.forEach((row) => {
    const code = normalizeText(row.item_code);
    if (!code) return;
    itemCodeUsage.set(code, (itemCodeUsage.get(code) || 0) + 1);
  });

  const duplicateItemCodes = Array.from(itemCodeUsage.entries())
    .filter(([, count]) => count > 1)
    .map(([itemCode, count]) => ({ itemCode, count }));

  const finalCategoryIdByKey = new Map<string, string>();
  taxonomyCategoriesByKey.forEach((value, key) => finalCategoryIdByKey.set(key, value.id));
  taxonomyCategoryCreates.forEach((entry, index) => {
    if (!finalCategoryIdByKey.has(entry.key)) {
      finalCategoryIdByKey.set(entry.key, `dryrun-category-${index + 1}`);
    }
  });

  const finalSubcategoryIdByKey = new Map<string, string>();
  taxonomySubcategoriesByKey.forEach((value, key) => finalSubcategoryIdByKey.set(key, value.id));
  desiredTaxonomyRows.forEach((row, index) => {
    const categoryId = finalCategoryIdByKey.get(taxonomyCategoryKey(row.estimateType, row.category));
    if (!categoryId) return;
    const key = taxonomySubcategoryKey(categoryId, row.subcategory);
    if (!finalSubcategoryIdByKey.has(key)) {
      finalSubcategoryIdByKey.set(key, `dryrun-subcategory-${index + 1}`);
    }
  });

  const finalItemGroupIdByKey = new Map<string, string>();
  taxonomyItemGroupsByKey.forEach((value, key) => finalItemGroupIdByKey.set(key, value.id));
  desiredTaxonomyRows.forEach((row, index) => {
    const categoryId = finalCategoryIdByKey.get(taxonomyCategoryKey(row.estimateType, row.category));
    if (!categoryId) return;
    const subcategoryId = finalSubcategoryIdByKey.get(taxonomySubcategoryKey(categoryId, row.subcategory));
    if (!subcategoryId) return;
    const key = taxonomyItemGroupKey(subcategoryId, row.itemGroup);
    if (!finalItemGroupIdByKey.has(key)) {
      finalItemGroupIdByKey.set(key, `dryrun-itemgroup-${index + 1}`);
    }
  });

  const unresolvedTaxonomyRows = dataset.pricingRows
    .filter((row) => {
      const categoryId = finalCategoryIdByKey.get(taxonomyCategoryKey(row.estimateType, row.taxonomy.category));
      if (!categoryId) return true;
      const subcategoryId = finalSubcategoryIdByKey.get(taxonomySubcategoryKey(categoryId, row.taxonomy.subcategory));
      if (!subcategoryId) return true;
      const itemGroupId = finalItemGroupIdByKey.get(taxonomyItemGroupKey(subcategoryId, row.taxonomy.itemGroup));
      return !itemGroupId;
    })
    .slice(0, 20)
    .map((row) => ({
      estimateType: row.estimateType,
      service: row.service,
      category: row.taxonomy.category,
      subcategory: row.taxonomy.subcategory,
      itemGroup: row.taxonomy.itemGroup,
      specification: row.specification,
      unit: row.unit,
    }));

  const residentialRows = dataset.pricingRows.filter((row) => row.estimateType === "Residential Landscape");

  const plantTreeSamples = residentialRows
    .filter((row) => row.origin === "plant" && normalizeText(row.taxonomy.subcategory) === "trees")
    .slice(0, 10)
    .map((row) => createSampleReviewRow(row, existingPricingByKey));

  const plantShrubSamples = residentialRows
    .filter((row) => row.origin === "plant" && normalizeText(row.taxonomy.subcategory) === "shrubs")
    .slice(0, 10)
    .map((row) => createSampleReviewRow(row, existingPricingByKey));

  const plantPerennialGroundcoverSamples = residentialRows
    .filter((row) => row.origin === "plant" && ["perennials", "groundcovers"].includes(normalizeText(row.taxonomy.subcategory)))
    .slice(0, 10)
    .map((row) => createSampleReviewRow(row, existingPricingByKey));

  const plantGrassNativeSamples = residentialRows
    .filter((row) => row.origin === "plant" && (
      normalizeText(row.taxonomy.subcategory) === "ornamental grasses"
      || (
        normalizeText(row.description).includes("native/pollinator")
        && ["perennials", "groundcovers", "ornamental grasses"].includes(normalizeText(row.taxonomy.subcategory))
      )
    ))
    .slice(0, 10)
    .map((row) => createSampleReviewRow(row, existingPricingByKey));

  const hardscapeRows = residentialRows.filter((row) => row.origin === "hardscape");
  const hardscapeSamples: SampleReviewRow[] = [];
  const manufacturers = Array.from(new Set(hardscapeRows.map((row) => normalizeOptionalText(row.manufacturer)).filter((value): value is string => Boolean(value))));
  manufacturers.forEach((manufacturer) => {
    const picks = hardscapeRows
      .filter((row) => normalizeText(row.manufacturer) === normalizeText(manufacturer))
      .slice(0, 2)
      .map((row) => createSampleReviewRow(row, existingPricingByKey));
    hardscapeSamples.push(...picks);
  });

  const decorativeSamples = residentialRows
    .filter((row) => row.origin === "decorative-material")
    .slice(0, 15)
    .map((row) => createSampleReviewRow(row, existingPricingByKey));

  const report = {
    mode: shouldApply ? "apply" : "dry-run",
    timestamp: new Date().toISOString(),
    sourceTag: dataset.sourceTag,
    reusePlan: {
      plants: "Use plants for plant identity and botanical master records (common_name, botanical_name, category, container_size, notes).",
      products: "Use products for hardscape and decorative material catalog records with manufacturer/category/subcategory/unit and source-tagged notes.",
      suppliers: "Use suppliers as reusable vendor lookup records; do not enforce cost assumptions.",
      pricingLibrary: "Use estimate_labor_unit_defaults as estimate-ready rows with zero costs and pricing_status='Needs Review', preserving existing item codes and duplicate prevention.",
      taxonomy: "Use pricing_taxonomy tables and item_group assignments for category/subcategory/item-group filtering without replacing legacy service grouping.",
      schemaChanges: "No schema migrations required for this phase.",
    },
    schema: {
      fieldsAdded: [],
      migrationsApplied: [],
    },
    reusedTables: [
      "public.plants",
      "public.products",
      "public.suppliers",
      "public.estimate_labor_unit_defaults",
      "public.pricing_taxonomy_categories",
      "public.pricing_taxonomy_subcategories",
      "public.pricing_taxonomy_item_groups",
      "public.pricing_taxonomy_item_group_assignments",
    ],
    catalogCounts: {
      plantMasterCount: dataset.plantMasters.length,
      plantPricingVariantCount: dataset.pricingRows.filter((row) => row.origin === "plant").length,
      hardscapeManufacturerCount: new Set(dataset.products.filter((row) => row.manufacturer).map((row) => normalizeText(row.manufacturer))).size,
      hardscapeProductCount: dataset.products.filter((row) => row.category === "Hardscape").length,
      decorativeStoneCount: dataset.products.filter((row) => row.category === "Bulk Materials").length,
      recordsNeedingPricing,
      recordsNeedingSpecificationReview,
    },
    operations: {
      suppliers: shouldApply
        ? toCountSummary(suppliersCreated, suppliersUpdated, dataset.suppliers.length - suppliersCreated - suppliersUpdated)
        : toCountSummary(supplierCreateCandidates.length, supplierUpdateCandidates.length, dataset.suppliers.length - supplierCreateCandidates.length - supplierUpdateCandidates.length),
      plants: shouldApply
        ? toCountSummary(plantsCreated, plantsUpdated, dataset.plantMasters.length - plantsCreated - plantsUpdated)
        : toCountSummary(plantCreateCandidates.length, plantUpdateCandidates.length, dataset.plantMasters.length - plantCreateCandidates.length - plantUpdateCandidates.length),
      products: shouldApply
        ? toCountSummary(productsCreated, productsUpdated, dataset.products.length - productsCreated - productsUpdated)
        : toCountSummary(productCreateCandidates.length, productUpdateCandidates.length, dataset.products.length - productCreateCandidates.length - productUpdateCandidates.length),
      pricingLibraryRows: shouldApply
        ? toCountSummary(pricingCreated, pricingUpdated, dataset.pricingRows.length - pricingCreated - pricingUpdated)
        : toCountSummary(pricingCreateCandidates.length, dedupedPricingUpdateCandidates.length, dataset.pricingRows.length - pricingCreateCandidates.length - dedupedPricingUpdateCandidates.length),
      taxonomy: shouldApply
        ? {
            categories: toCountSummary(taxonomyCategoriesCreated, 0, Math.max(0, categoryWouldCreate - taxonomyCategoriesCreated)),
            subcategories: toCountSummary(taxonomySubcategoriesCreated, 0, Math.max(0, subcategoryWouldCreate - taxonomySubcategoriesCreated)),
            itemGroups: toCountSummary(taxonomyItemGroupsCreated, 0, Math.max(0, itemGroupWouldCreate - taxonomyItemGroupsCreated)),
            assignments: toCountSummary(taxonomyAssignmentsCreated, 0, Math.max(0, anticipatedAssignments - taxonomyAssignmentsCreated)),
          }
        : {
            categories: toCountSummary(categoryWouldCreate, 0, 0),
            subcategories: toCountSummary(subcategoryWouldCreate, 0, 0),
            itemGroups: toCountSummary(itemGroupWouldCreate, 0, 0),
            assignments: toCountSummary(anticipatedAssignments, 0, 0),
          },
    },
    safeguards: {
      noDelete: true,
      noOverwriteReviewedPricing: true,
      pricingUpdatesRestrictedToNeedsReviewAndZeroCostRows: true,
      safeRerunDuplicateChecks: true,
    },
    validations: {
      noDuplicateRowsInProposedInput: pricingDuplicatesInInput.length === 0,
      noUnexpectedExistingRecordConflicts: pricingDuplicatesExisting.length === 0,
      noReviewedPricingOverwriteCandidates: dedupedPricingUpdateCandidates.length === 0,
      itemCodesUniqueInExistingLibrary: duplicateItemCodes.length === 0,
      taxonomyAssignmentsResolvable: unresolvedTaxonomyRows.length === 0,
      details: {
        duplicateItemCodeCount: duplicateItemCodes.length,
        unresolvedTaxonomyCount: unresolvedTaxonomyRows.length,
      },
    },
    duplicates: {
      skippedExistingCount: pricingDuplicatesExisting.length,
      duplicateInInputCount: pricingDuplicatesInInput.length,
      sampleSkippedExisting: pricingDuplicatesExisting.slice(0, 40),
      sampleDuplicateInInput: pricingDuplicatesInInput.slice(0, 20),
    },
    integritySamples: {
      duplicateItemCodes: duplicateItemCodes.slice(0, 20),
      unresolvedTaxonomyRows,
    },
    sampleReviewReport: {
      plants: {
        trees: plantTreeSamples,
        shrubs: plantShrubSamples,
        perennialsOrGroundcovers: plantPerennialGroundcoverSamples,
        ornamentalGrassesOrNative: plantGrassNativeSamples,
      },
      hardscapeByManufacturer: hardscapeSamples,
      decorativeStoneAndBulk: decorativeSamples,
    },
    rejectedRecords: {
      count: (dataset.rejectedRows as RejectedRow[]).length,
      rows: dataset.rejectedRows,
    },
    applyCommands: [
      "npm run catalog:apply",
      "node ./node_modules/tsx/dist/cli.mjs scripts/pricing-library-starter-catalog-import.mts --apply",
    ],
    testCommands: [
      "npm run catalog:dryrun",
      "node ./node_modules/tsx/dist/cli.mjs scripts/pricing-library-starter-catalog-dryrun.mts",
      "npm run typecheck",
      "npm run lint",
    ],
  };

  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCatalogImport({ apply: process.argv.includes("--apply") }).catch((error) => {
    console.error(`Starter catalog import failed: ${error.message}`);
    process.exitCode = 1;
  });
}

export { runCatalogImport };
