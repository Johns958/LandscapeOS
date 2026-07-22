import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import xlsx from "xlsx";

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const sourceTag = "LandscapeOS_Complete_Seed_Catalog_v1";

type SheetRow = Record<string, string>;

type ExistingRow = {
  id: string;
  item_code?: string | null;
  common_name?: string | null;
  botanical_name?: string | null;
  product_name?: string | null;
  manufacturer?: string | null;
  supplier_name?: string | null;
  estimate_type?: string | null;
  service?: string | null;
  description?: string | null;
  specification?: string | null;
  unit?: string | null;
  unit_of_measure?: string | null;
  category?: string | null;
  subcategory?: string | null;
  item_group?: string | null;
  pricing_status?: string | null;
  active?: boolean | null;
  material_cost_per_unit?: number | null;
  labor_hours_per_unit?: number | null;
  labor_rate?: number | null;
  equipment_cost_per_unit?: number | null;
  unit_price?: number | null;
};

type ValidationIssue = {
  sheet: string;
  rowNumber: number;
  key: string;
  reason: string;
  severity: "warning" | "error";
  details: string;
};

type Candidate = {
  sheet: string;
  rowNumber: number;
  targetTable: string;
  key: string;
  payload: Record<string, unknown>;
  normalized: Record<string, string>;
  reviewStatus: string;
  pricingStatus: string;
};

type SampleRecord = {
  itemCode: string;
  itemName: string;
  botanicalNameOrManufacturer: string;
  category: string;
  subcategory: string;
  itemGroup: string;
  specification: string;
  unit: string;
  reviewStatus: string;
  pricingStatus: string;
};

type WorkbookRecord = {
  sheet: string;
  rowNumber: number;
  sourceId: string;
  targetTable: string;
  key: string;
  itemName: string;
  botanicalOrManufacturer: string;
  category: string;
  subcategory: string;
  itemGroup: string;
  specification: string;
  unit: string;
  normalized: Record<string, string>;
  payload: Record<string, unknown>;
  reviewStatus: string;
  pricingStatus: string;
  rawRow: SheetRow;
};

type MatchReference = {
  kind: "workbook" | "database";
  sheet: string;
  rowNumber?: number;
  sourceId?: string;
  id?: string;
  itemCode?: string | null;
  itemName: string;
  botanicalOrManufacturer: string;
  category: string;
  subcategory: string;
  specification: string;
  unit: string;
};

type DuplicateClassification =
  | "Exact duplicate"
  | "Legitimate size variant"
  | "Legitimate cultivar variant"
  | "Conflicting duplicate"
  | "Possible false positive"
  | "Existing database match";

type DuplicateReportEntry = {
  worksheet: string;
  rowNumber: number;
  sourceId: string;
  itemName: string;
  botanicalOrManufacturer: string;
  category: string;
  subcategory: string;
  specification: string;
  unit: string;
  normalizedComparisonKey: string;
  matchingRecord: MatchReference;
  duplicateReason: string;
  recommendedAction: string;
  classification: DuplicateClassification;
  safeToInsert: boolean;
};

type FinalAction =
  | "KEEP_SOURCE_RECORD"
  | "USE_MATCHING_RECORD"
  | "KEEP_AS_VARIANT"
  | "RENAME_AND_KEEP"
  | "REJECT_SOURCE_RECORD"
  | "MANUAL_REVIEW_REQUIRED";

type FinalClassification =
  | "legitimate cultivar variant"
  | "legitimate size variant"
  | "legitimate unit variant"
  | "legitimate manufacturer variant"
  | "legitimate category variant"
  | "duplicate alias only"
  | "actual duplicate"
  | "unresolved conflict";

type ImportDecision = {
  worksheet: string;
  row_number: number;
  source_id: string;
  normalized_key: string;
  match_id: string | null;
  matching_source_row: { worksheet: string; row_number: number; source_id: string } | null;
  classification: FinalClassification;
  final_action: FinalAction;
  reason: string;
  canonical_name: string;
  preserved_alias: string | null;
  safe_to_import: boolean;
  manual_review_required: boolean;
};

type PlantReconciliationEntry = {
  sourceRecord: DuplicateReportEntry;
  matchingRecord: MatchReference;
  reconciliationType: string;
};

type EquipmentIssue = {
  rowNumber: number;
  sourceId: string;
  equipmentName: string;
  equipmentClass: string;
  size: string;
  unit: string;
  ownershipRate: number | null;
  operatingRate: number | null;
  billingRate: number | null;
  normalizedKey: string;
  issueTypes: string[];
  recommendedAction: string;
};

type TaxonomyIssue = {
  rowNumber: number;
  sourceId: string;
  taxonomyType: string;
  category: string;
  subcategory: string;
  itemGroup: string;
  normalizedKey: string;
  issueTypes: string[];
  suggestedMappings: string[];
  recommendedAction: string;
};

type TaxonomyAssignmentRow = {
  pricing_library_item_id: string;
  item_group_id: string;
};

function normalizeText(value: string | null | undefined) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeDisplayText(value: string | null | undefined) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function normalizeSize(value: string | null | undefined) {
  return normalizeDisplayText(value).replace(/[–—]/g, "-").toLowerCase();
}

function normalizeUnit(value: string | null | undefined) {
  return normalizeDisplayText(value).toLowerCase();
}

function normalizeOptional(value: string | null | undefined) {
  const trimmed = normalizeDisplayText(value);
  return trimmed === "" ? null : trimmed;
}

function rowSignature(row: SheetRow) {
  return Object.keys(row)
    .sort()
    .map((key) => `${normalizeText(key)}=${normalizeText(row[key])}`)
    .join("||");
}

function firstRowValue(row: SheetRow, ...keys: string[]) {
  for (const key of keys) {
    const value = normalizeDisplayText(row[key]);
    if (value) return value;
  }
  return "";
}

function buildKey(row: SheetRow, ...parts: Array<string | null | undefined>) {
  const key = rowKey(parts);
  return key.replace(/^(\|\|)+|(?:\|\|)+$/g, "") || rowSignature(row);
}

function sourceIdForRow(row: SheetRow, fallbackPrefix: string, rowNumber: number) {
  return (
    firstRowValue(
      row,
      "source_id",
      "sourceId",
      "id",
      "item_code",
      "code",
      "sku",
      "equipment_id",
      "pricing_item_key",
      "plant_id",
      "row_id",
    ) || `${fallbackPrefix}-${rowNumber}`
  );
}

function hasSizeSignal(value: string) {
  return /\b\d+(?:\.\d+)?\s*(?:in|inch|inches|ft|feet|cm|mm|m|yd|yard|yards|gal|gallon|gallons|lb|lbs|oz|ton|tons|yd3|cu\s?yd|cf|cubic)/i.test(value);
}

function hasCultivarSignal(value: string) {
  return /'[^']+'|\bcv\.?\b|\bvar\.?\b|\btrade(?:mark)?\b|\bseries\b/i.test(value);
}

function compareFields(left: Record<string, string>, right: Record<string, string>, keys: string[]) {
  return keys.every((key) => normalizeText(left[key]) === normalizeText(right[key]));
}

function displaySourceRecord(record: WorkbookRecord): MatchReference {
  return {
    kind: "workbook",
    sheet: record.sheet,
    rowNumber: record.rowNumber,
    sourceId: record.sourceId,
    itemName: record.itemName,
    botanicalOrManufacturer: record.botanicalOrManufacturer,
    category: record.category,
    subcategory: record.subcategory,
    specification: record.specification,
    unit: record.unit,
  };
}

function displayDatabaseRecord(row: ExistingRow, sheet: string, itemName: string, botanicalOrManufacturer: string, category: string, subcategory: string, specification: string, unit: string): MatchReference {
  return {
    kind: "database",
    sheet,
    id: row.id,
    itemCode: row.item_code || null,
    itemName,
    botanicalOrManufacturer,
    category,
    subcategory,
    specification,
    unit,
  };
}

function classifyWorkbookDuplicate(current: WorkbookRecord, first: WorkbookRecord): DuplicateClassification {
  const currentNormalized = current.normalized;
  const firstNormalized = first.normalized;
  const sameNormalized = compareFields(currentNormalized, firstNormalized, Object.keys(currentNormalized));

  if (sameNormalized) {
    return "Exact duplicate";
  }

  const currentSpec = current.specification;
  const firstSpec = first.specification;
  const currentName = current.itemName;
  const firstName = first.itemName;
  const currentBotanical = current.botanicalOrManufacturer;
  const firstBotanical = first.botanicalOrManufacturer;

  if (hasSizeSignal(currentSpec) || hasSizeSignal(firstSpec)) {
    return "Legitimate size variant";
  }

  if (hasCultivarSignal(currentBotanical) || hasCultivarSignal(firstBotanical) || hasCultivarSignal(currentName) || hasCultivarSignal(firstName)) {
    return "Legitimate cultivar variant";
  }

  const sameIdentity = normalizeText(currentName) === normalizeText(firstName) || normalizeText(currentBotanical) === normalizeText(firstBotanical);
  if (sameIdentity && compareFields(currentNormalized, firstNormalized, ["category", "subcategory", "unit"])) {
    return "Possible false positive";
  }

  return "Conflicting duplicate";
}

function classifyEquipmentIssue(row: SheetRow, rowNumber: number, sourceId: string) {
  const equipmentName = firstRowValue(row, "equipment_name", "name", "product_name", "item_name", "label", "description");
  const equipmentClass = firstRowValue(row, "equipment_class", "class", "category", "type");
  const size = firstRowValue(row, "size", "size_name", "dimension", "model", "capacity");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom");
  const ownershipRate = asNumber(firstRowValue(row, "ownership_rate", "ownership_cost", "cost_of_ownership", "owner_cost"));
  const operatingRate = asNumber(firstRowValue(row, "operating_rate", "operating_cost", "operating_hourly_cost", "run_cost"));
  const billingRate = asNumber(firstRowValue(row, "billing_rate", "bill_rate", "rate", "billing_price"));
  const normalizedKey = buildKey(row, equipmentClass, equipmentName, size, unit);
  const issueTypes: string[] = [];

  if (!equipmentName) issueTypes.push("blank equipment name");
  if (!unit || /^(n\/?a|na|none|invalid)$/i.test(unit)) issueTypes.push("blank or invalid unit");
  if (ownershipRate !== null && ownershipRate === 0) issueTypes.push("zero ownership rate");
  if (operatingRate !== null && operatingRate === 0) issueTypes.push("zero operating rate");
  if (billingRate !== null && billingRate === 0) issueTypes.push("zero billing rate");
  if (size && /\bsize\b/i.test(size) && !hasSizeSignal(size)) issueTypes.push("inconsistent size naming");
  const recommendedAction = issueTypes.length
    ? "Review cost, unit, and size normalization before any manual catalog work."
    : "No action required.";

  return {
    rowNumber,
    sourceId,
    equipmentName,
    equipmentClass,
    size,
    unit,
    ownershipRate,
    operatingRate,
    billingRate,
    normalizedKey,
    issueTypes,
    recommendedAction,
  };
}

function classifyTaxonomyIssue(row: SheetRow, rowNumber: number, sourceId: string) {
  const taxonomyType = firstRowValue(row, "taxonomy_type", "type", "level");
  const category = firstRowValue(row, "category", "category_name", "parent_category");
  const subcategory = firstRowValue(row, "subcategory", "subcategory_name");
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group_name");
  const normalizedKey = buildKey(row, taxonomyType, category, subcategory, itemGroup);
  const issueTypes: string[] = [];

  if (!taxonomyType || !category) issueTypes.push("orphaned taxonomy row");
  if (category && /[A-Z]/.test(category.slice(1)) && category !== category.toLowerCase()) issueTypes.push("inconsistent capitalization");
  if (normalizeText(category).replace(/s$/, "") === normalizeText(subcategory).replace(/s$/, "") && category && subcategory) issueTypes.push("singular/plural duplicate pattern");
  if (taxonomyType && category && subcategory && normalizeText(category) === normalizeText(subcategory)) issueTypes.push("duplicate normalized taxonomy key");

  const suggestedMappings: string[] = [];
  if (taxonomyType && category && subcategory) {
    suggestedMappings.push(`${taxonomyType} -> ${category} / ${subcategory}`);
  } else if (taxonomyType && category) {
    suggestedMappings.push(`${taxonomyType} -> ${category}`);
  }
  const recommendedAction = issueTypes.length
    ? "Review suggested mappings separately and apply taxonomy updates manually only."
    : "No action required.";

  return {
    rowNumber,
    sourceId,
    taxonomyType,
    category,
    subcategory,
    itemGroup,
    normalizedKey,
    issueTypes,
    suggestedMappings,
    recommendedAction,
  };
}

function workbookRecordFromCandidate(candidate: Candidate, row: SheetRow, sourceId: string): WorkbookRecord {
  const itemName =
    candidate.sheet === "Plants"
      ? firstRowValue(row, "common_name", "item_name", "name")
      : firstRowValue(row, "item_name", "product_name", "equipment_name", "activity_name", "name", "service", "description");
  const botanicalOrManufacturer =
    candidate.sheet === "Plants"
      ? firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name")
      : candidate.sheet === "Suppliers"
        ? firstRowValue(row, "supplier_name", "name", "vendor_name")
        : firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "brand", "vendor", "description");
  const category = firstRowValue(row, "category", "plant_group", "taxonomy_type", "service_category", "equipment_class", "class", "type", "estimate_type");
  const subcategory = firstRowValue(row, "subcategory", "taxonomy_subcategory", "size", "size_name", "group_name", "subcategory_name", "task_group");
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group_name", "model", "series");
  const specification = firstRowValue(row, "specification", "size", "dimension", "grade", "model", "type", "container_size");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit");

  return {
    sheet: candidate.sheet,
    rowNumber: candidate.rowNumber,
    sourceId,
    targetTable: candidate.targetTable,
    key: candidate.key,
    itemName,
    botanicalOrManufacturer,
    category,
    subcategory,
    itemGroup,
    specification,
    unit,
    normalized: candidate.normalized,
    payload: candidate.payload,
    reviewStatus: candidate.reviewStatus,
    pricingStatus: candidate.pricingStatus,
    rawRow: row,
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

function readWorkbook() {
  const workbook = xlsx.readFile(workbookPath);
  return Object.fromEntries(
    workbook.SheetNames.map((sheetName) => {
      const rows = xlsx.utils.sheet_to_json<SheetRow>(workbook.Sheets[sheetName], { defval: "", raw: false });
      return [sheetName, rows];
    }),
  ) as Record<string, SheetRow[]>;
}

function fingerprintFile(filePath: string) {
  const buffer = readFileSync(filePath);
  return createHash("sha256").update(buffer).digest("hex");
}

function firstNonEmpty(...values: Array<string | null | undefined>) {
  for (const value of values) {
    const trimmed = normalizeDisplayText(value);
    if (trimmed) return trimmed;
  }
  return "";
}

function rowKey(parts: Array<string | null | undefined>) {
  return parts.map((part) => normalizeText(part)).join("||");
}

function parseBoolean(value: string | null | undefined) {
  const normalized = normalizeText(value);
  return normalized === "true" || normalized === "yes" || normalized === "1";
}

function asNumber(value: string | null | undefined) {
  const parsed = Number(String(value || "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function buildPlantMasterCandidate(row: SheetRow, rowNumber: number): Candidate {
  const botanicalName = firstNonEmpty(
    firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name"),
    [firstRowValue(row, "botanical_genus"), firstRowValue(row, "botanical_species")].filter(Boolean).join(" "),
  );
  const key = buildKey(row, row.common_name, botanicalName);
  return {
    sheet: "Plants",
    rowNumber,
    targetTable: "public.plants",
    key,
    payload: {
      common_name: row.common_name,
      botanical_name: botanicalName,
      category: row.plant_group,
      container_size: null,
      notes: [
        `Plant type: ${row.plant_type || ""}`,
        `Evergreen/Deciduous: ${row.evergreen_deciduous || ""}`,
        `Native status: ${row.native_status || ""}`,
        `USDA zone: ${row.usda_zone || ""}`,
        `Sun exposure: ${row.sun_exposure || ""}`,
        `Moisture preference: ${row.moisture_preference || ""}`,
        `Mature height ft: ${row.mature_height_ft || ""}`,
        `Mature spread ft: ${row.mature_spread_ft || ""}`,
        `Growth rate: ${row.growth_rate || ""}`,
        `Landscape uses: ${row.landscape_uses || ""}`,
        `Source: ${row.source || ""}`,
        `Review status: ${row.review_status || ""}`,
        `Source tag: ${sourceTag}`,
      ].join(" | "),
      unit_cost: 0,
      sell_price: 0,
    },
    normalized: {
      common_name: normalizeText(row.common_name),
      botanical_name: normalizeText(botanicalName),
      category: normalizeText(row.plant_group),
    },
    reviewStatus: row.review_status || "Needs Botanical Review",
    pricingStatus: "Not Applicable",
  };
}

function buildPlantVariantCandidate(row: SheetRow, rowNumber: number): Candidate {
  const itemName = firstRowValue(row, "item_name", "variant_name", "name", "product_name", "service", "description");
  const botanicalOrManufacturer = firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "botanical_name", "supplier_name", "brand");
  const category = firstRowValue(row, "category", "taxonomy_category", "estimate_type");
  const subcategory = firstRowValue(row, "subcategory", "taxonomy_subcategory", "group_name");
  const itemGroup = firstRowValue(row, "item_group", "taxonomy_item_group", "item_group_name");
  const specification = firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model");
  const unit = firstRowValue(row, "unit", "uom", "unit_of_measure", "measure_unit");
  const key = buildKey(row, itemName, botanicalOrManufacturer, category, subcategory, itemGroup, specification, unit);
  return {
    sheet: "Plant_Variants",
    rowNumber,
    targetTable: "public.estimate_labor_unit_defaults",
    key,
    payload: {
      estimate_type: "Residential Landscape",
      service: itemName,
      description: botanicalOrManufacturer,
      specification,
      unit,
      material_cost_per_unit: asNumber(firstRowValue(row, "material_cost", "material_cost_per_unit", "cost")) ?? 0,
      labor_hours_per_unit: asNumber(firstRowValue(row, "labor_cost", "labor_hours_per_unit", "labor_hours")) ?? 0,
      labor_rate: 0,
      equipment_cost_per_unit: asNumber(firstRowValue(row, "equipment_cost", "equipment_cost_per_unit")) ?? 0,
      unit_price: asNumber(firstRowValue(row, "selling_price", "unit_price", "price")) ?? 0,
      active: parseBoolean(firstRowValue(row, "active", "is_active", "enabled")),
      favorite: false,
      usage_count: 0,
      last_used_at: null,
      pricing_status: row.pricing_status || "Needs Review",
      pricing_reviewed_at: null,
    },
    normalized: {
      name: normalizeText(itemName),
      botanical_name: normalizeText(botanicalOrManufacturer),
      manufacturer: normalizeText(botanicalOrManufacturer),
      specification: normalizeSize(specification),
      unit: normalizeUnit(unit),
      category: normalizeText(category),
      subcategory: normalizeText(subcategory),
    },
    reviewStatus: row.review_status || "Needs Pricing Review",
    pricingStatus: row.pricing_status || "Needs Review",
  };
}

function buildProductCandidate(sheet: string, row: SheetRow, rowNumber: number, categoryOverride?: string): Candidate {
  const productName = firstRowValue(row, "product_name", "equipment_name", "item_name", "material_name", "name", "display_name", "title");
  const manufacturer = firstRowValue(row, "manufacturer", "supplier_name", "brand", "vendor");
  const category = categoryOverride || firstRowValue(row, "category", "class", "type");
  const subcategory = firstRowValue(row, "subcategory", "subcategory_name", "group_name", "family");
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group", "category_group");
  const specification = firstRowValue(row, "specification", "spec", "size", "dimension", "grade", "model", "type");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit");
  const key = buildKey(row, manufacturer, productName, category, subcategory, itemGroup, specification, unit);
  return {
    sheet,
    rowNumber,
    targetTable: "public.products",
    key,
    payload: {
      manufacturer: normalizeOptional(manufacturer),
      product_name: productName,
      category,
      subcategory,
      unit_of_measure: unit,
      notes: [
        `Alias: ${firstRowValue(row, "alias", "alternate_name", "short_name")}`,
        `Item group: ${itemGroup}`,
        `Specification: ${specification}`,
        `Color family: ${firstRowValue(row, "color_family", "color")}`,
        `Typical use: ${firstRowValue(row, "typical_use", "use", "application")}`,
        `Description: ${firstRowValue(row, "description", "notes")}`,
        `Source: ${firstRowValue(row, "source", "source_system")}`,
        `Pricing status: ${firstRowValue(row, "pricing_status", "review_status")}`,
        `Specification status: ${firstRowValue(row, "specification_status", "spec_status")}`,
        `Source tag: ${sourceTag}`,
      ].join(" | "),
      product_number: null,
      unit_cost: 0,
      sell_price: 0,
    },
    normalized: {
      manufacturer: normalizeText(row.manufacturer),
      product_name: normalizeText(productName),
      category: normalizeText(category),
      subcategory: normalizeText(subcategory),
      specification: normalizeSize(specification),
      unit: normalizeUnit(unit),
    },
    reviewStatus: row.review_status || "Needs Review",
    pricingStatus: row.pricing_status || "Needs Review",
  };
}

function buildSupplierCandidate(row: SheetRow, rowNumber: number): Candidate {
  const supplierName = firstRowValue(row, "supplier_name", "name", "vendor_name");
  const key = buildKey(row, supplierName);
  return {
    sheet: "Suppliers",
    rowNumber,
    targetTable: "public.suppliers",
    key,
    payload: {
      supplier_name: supplierName,
      category: firstRowValue(row, "supplier_type", "category", "type"),
      contact_name: normalizeOptional(firstRowValue(row, "contact_name", "contact")),
      phone: normalizeOptional(firstRowValue(row, "phone", "phone_number")),
      email: normalizeOptional(firstRowValue(row, "email", "contact_email")),
      notes: `Source tag: ${sourceTag}`,
    },
    normalized: {
      supplier_name: normalizeText(supplierName),
    },
    reviewStatus: "Ready",
    pricingStatus: row.pricing_status || "Needs Setup",
  };
}

function buildTaxonomyCandidate(row: SheetRow, rowNumber: number): Candidate {
  const taxonomyType = firstRowValue(row, "taxonomy_type", "type", "level");
  const category = firstRowValue(row, "category", "category_name", "parent_category");
  const subcategory = firstRowValue(row, "subcategory", "subcategory_name");
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group_name");
  const key = buildKey(row, taxonomyType, category, subcategory, itemGroup);
  return {
    sheet: "Taxonomy",
    rowNumber,
    targetTable: "public.pricing_taxonomy_*",
    key,
    payload: {
      taxonomy_type: taxonomyType,
      category,
      subcategory,
      item_group: itemGroup,
    },
    normalized: {
      taxonomy_type: normalizeText(taxonomyType),
      category: normalizeText(category),
      subcategory: normalizeText(subcategory),
      item_group: normalizeText(itemGroup),
      normalized_key: normalizeText(firstRowValue(row, "normalized_key", "key")),
    },
    reviewStatus: row.review_status || "Ready",
    pricingStatus: "Not Applicable",
  };
}

function buildLaborCandidate(row: SheetRow, rowNumber: number): Candidate {
  const activityName = firstRowValue(row, "activity_name", "name", "service", "description", "task_name");
  const serviceCategory = firstRowValue(row, "service_category", "category", "estimate_type");
  const subcategory = firstRowValue(row, "subcategory", "group_name", "task_group");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom");
  const key = buildKey(row, activityName, serviceCategory, subcategory, unit);
  return {
    sheet: "Labor_Activities",
    rowNumber,
    targetTable: "public.estimate_labor_unit_defaults",
    key,
    payload: {
      estimate_type: "Residential Landscape",
      service: serviceCategory,
      description: activityName,
      specification: subcategory,
      unit,
      material_cost_per_unit: 0,
      labor_hours_per_unit: asNumber(firstRowValue(row, "labor_hours_per_unit", "hours", "production_hours")) ?? 0,
      labor_rate: 0,
      equipment_cost_per_unit: 0,
      unit_price: 0,
      active: parseBoolean(firstRowValue(row, "active", "is_active", "enabled")),
      favorite: false,
      usage_count: 0,
      last_used_at: null,
      pricing_status: row.pricing_status || "Needs Review",
      pricing_reviewed_at: null,
    },
    normalized: {
      name: normalizeText(activityName),
      category: normalizeText(serviceCategory),
      subcategory: normalizeText(subcategory),
      specification: normalizeSize(subcategory),
      unit: normalizeUnit(unit),
    },
    reviewStatus: row.review_status || "Needs Production Review",
    pricingStatus: row.pricing_status || "Needs Review",
  };
}

function buildPricingImportCandidate(row: SheetRow, rowNumber: number): Candidate {
  const pricingItemKey = firstRowValue(row, "pricing_item_key", "item_key", "key", "id");
  const itemName = firstRowValue(row, "item_name", "service", "name", "product_name");
  const botanicalOrManufacturer = firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "description");
  const category = firstRowValue(row, "category", "estimate_type", "taxonomy_type");
  const subcategory = firstRowValue(row, "subcategory", "group_name");
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group_name");
  const specification = firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom");
  const key = buildKey(row, pricingItemKey, itemName, botanicalOrManufacturer, category, subcategory, itemGroup, specification, unit);
  return {
    sheet: "Pricing_Library_Import",
    rowNumber,
    targetTable: "public.estimate_labor_unit_defaults",
    key,
    payload: {
      estimate_type: category,
      service: itemName,
      description: botanicalOrManufacturer,
      specification,
      unit,
      material_cost_per_unit: asNumber(firstRowValue(row, "material_cost", "material_cost_per_unit", "cost")) ?? 0,
      labor_hours_per_unit: asNumber(firstRowValue(row, "labor_cost", "labor_hours_per_unit", "labor_hours")) ?? 0,
      labor_rate: 0,
      equipment_cost_per_unit: asNumber(firstRowValue(row, "equipment_cost", "equipment_cost_per_unit")) ?? 0,
      unit_price: asNumber(firstRowValue(row, "selling_price", "unit_price", "price")) ?? 0,
      active: parseBoolean(firstRowValue(row, "active", "is_active", "enabled")),
      favorite: false,
      usage_count: 0,
      last_used_at: null,
      pricing_status: row.pricing_status || "Needs Review",
      pricing_reviewed_at: null,
    },
    normalized: {
      item_name: normalizeText(itemName),
      botanical_or_manufacturer: normalizeText(botanicalOrManufacturer),
      category: normalizeText(category),
      subcategory: normalizeText(subcategory),
      item_group: normalizeText(itemGroup),
      specification: normalizeSize(specification),
      unit: normalizeUnit(unit),
      pricing_item_key: normalizeText(pricingItemKey),
    },
    reviewStatus: row.review_status || "Needs Pricing Review",
    pricingStatus: row.pricing_status || "Needs Review",
  };
}

function buildEquipmentCandidate(row: SheetRow, rowNumber: number): Candidate {
  const equipmentName = firstRowValue(row, "equipment_name", "name", "product_name", "item_name", "label", "description");
  const equipmentClass = firstRowValue(row, "equipment_class", "class", "category", "type");
  const size = firstRowValue(row, "size", "size_name", "dimension", "model", "capacity");
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom");
  const key = buildKey(row, equipmentClass, equipmentName, size, unit);

  return {
    sheet: "Equipment",
    rowNumber,
    targetTable: "equipment.review",
    key,
    payload: {
      equipment_name: equipmentName,
      equipment_class: equipmentClass,
      size,
      unit,
      ownership_rate: asNumber(firstRowValue(row, "ownership_rate", "ownership_cost", "cost_of_ownership", "owner_cost")),
      operating_rate: asNumber(firstRowValue(row, "operating_rate", "operating_cost", "operating_hourly_cost", "run_cost")),
      billing_rate: asNumber(firstRowValue(row, "billing_rate", "bill_rate", "rate", "billing_price")),
      notes: firstRowValue(row, "notes", "description"),
    },
    normalized: {
      equipment_name: normalizeText(equipmentName),
      equipment_class: normalizeText(equipmentClass),
      size: normalizeSize(size),
      unit: normalizeUnit(unit),
    },
    reviewStatus: "Needs Cost Review",
    pricingStatus: "Needs Cost Review",
  };
}

function validateRequiredFields(sheet: string, row: SheetRow, rowNumber: number) {
  const issues: ValidationIssue[] = [];
  const push = (reason: string, fields: string[]) => {
    issues.push({
      sheet,
      rowNumber,
      key: row[Object.keys(row)[0]] || `${sheet}-${rowNumber}`,
      reason,
      severity: "error",
      details: `Missing required fields: ${fields.join(", ")}`,
    });
  };

  if (sheet === "Plants") {
    const missing = ["common_name", "botanical_display_name", "plant_group"].filter((field) => !normalizeText(row[field]));
    if (missing.length) push("missing-required-fields", missing);
  }
  if (sheet === "Plant_Variants" || sheet === "Pricing_Library_Import") {
    const missing = ["item_name", "specification", "unit"].filter((field) => !normalizeText(row[field]));
    if (missing.length) push("missing-required-fields", missing);
  }
  if (sheet === "Bulk_Materials" || sheet === "Hardscape" || sheet === "Irrigation" || sheet === "Lighting" || sheet === "Equipment") {
    const missing = ["product_name", "unit"].filter((field) => !normalizeText(row[field]));
    if (missing.length) push("missing-required-fields", missing);
  }
  if (sheet === "Suppliers") {
    if (!normalizeText(row.supplier_name)) push("missing-required-fields", ["supplier_name"]);
  }
  if (sheet === "Labor_Activities") {
    const missing = ["activity_name", "service_category", "unit"].filter((field) => !normalizeText(row[field]));
    if (missing.length) push("missing-required-fields", missing);
  }
  if (sheet === "Taxonomy") {
    const missing = ["taxonomy_type", "category"].filter((field) => !normalizeText(row[field]));
    if (missing.length) push("missing-required-fields", missing);
  }

  return issues;
}

function compareAgainstExisting(candidates: Candidate[], existingRows: ExistingRow[], matchFn: (candidate: Candidate, row: ExistingRow) => boolean) {
  const matches = new Map<string, ExistingRow>();
  const conflicts: Array<{ key: string; existingId: string; sheet: string; rowNumber: number }> = [];
  candidates.forEach((candidate) => {
    const existing = existingRows.find((row) => matchFn(candidate, row));
    if (existing) {
      matches.set(candidate.key, existing);
      conflicts.push({ key: candidate.key, existingId: existing.id, sheet: candidate.sheet, rowNumber: candidate.rowNumber });
    }
  });
  return { matches, conflicts };
}

function sampleCandidate(candidate: Candidate, existingItemCode: string | null | undefined = null): SampleRecord {
  const payload = candidate.payload;
  return {
    itemCode: existingItemCode || "AUTO-ON-IMPORT",
    itemName: String(payload.common_name || payload.product_name || payload.description || payload.service || payload.activity_name || payload.item_name || payload.supplier_name || "").trim(),
    botanicalNameOrManufacturer: String(payload.botanical_name || payload.manufacturer || payload.description || payload.service || payload.supplier_name || "").trim(),
    category: String(payload.category || payload.estimate_type || payload.service_category || payload.taxonomy_type || "").trim(),
    subcategory: String(payload.subcategory || payload.item_group || "").trim(),
    itemGroup: String(payload.item_group || payload.service || payload.activity_name || "").trim(),
    specification: String(payload.container_size || payload.specification || "").trim(),
    unit: String(payload.unit_of_measure || payload.unit || "").trim(),
    reviewStatus: candidate.reviewStatus,
    pricingStatus: candidate.pricingStatus,
  };
}

async function main() {
  loadLocalEnv();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
  const runtimeKey = serviceRoleKey || publishableKey;

  if (!supabaseUrl || !runtimeKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or Supabase key in environment.");
  }

  const workbook = readWorkbook();
  const workbookFingerprint = fingerprintFile(workbookPath);
  const generatedAt = new Date().toISOString();
  const supabase = createClient(supabaseUrl, runtimeKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const existingQueries = await Promise.all([
    supabase.from("plants").select("id, common_name, botanical_name, category"),
    supabase.from("products").select("id, manufacturer, product_name, category, subcategory, unit_of_measure"),
    supabase.from("suppliers").select("id, supplier_name, category"),
    supabase.from("estimate_labor_unit_defaults").select("id, item_code, estimate_type, service, description, specification, unit, manufacturer, supplier, pricing_status, material_cost_per_unit, labor_hours_per_unit, labor_rate, equipment_cost_per_unit, unit_price, active"),
    supabase.from("pricing_taxonomy_categories").select("id, estimate_type, name, normalized_name, archived"),
    supabase.from("pricing_taxonomy_subcategories").select("id, category_id, name, normalized_name, archived"),
    supabase.from("pricing_taxonomy_item_groups").select("id, subcategory_id, name, normalized_name, archived"),
    supabase.from("pricing_taxonomy_item_group_assignments").select("pricing_library_item_id, item_group_id"),
  ]);

  const [plantsResult, productsResult, suppliersResult, pricingResult, taxonomyCategoriesResult, taxonomySubcategoriesResult, taxonomyGroupsResult, taxonomyAssignmentsResult] = existingQueries;
  if (plantsResult.error) throw new Error(plantsResult.error.message);
  if (productsResult.error) throw new Error(productsResult.error.message);
  if (suppliersResult.error) throw new Error(suppliersResult.error.message);
  if (pricingResult.error) throw new Error(pricingResult.error.message);
  if (taxonomyCategoriesResult.error) throw new Error(taxonomyCategoriesResult.error.message);
  if (taxonomySubcategoriesResult.error) throw new Error(taxonomySubcategoriesResult.error.message);
  if (taxonomyGroupsResult.error) throw new Error(taxonomyGroupsResult.error.message);
  if (taxonomyAssignmentsResult.error) throw new Error(taxonomyAssignmentsResult.error.message);

  const existingPlants = plantsResult.data as ExistingRow[];
  const existingProducts = productsResult.data as ExistingRow[];
  const existingSuppliers = suppliersResult.data as ExistingRow[];
  const existingPricing = pricingResult.data as ExistingRow[];
  const taxonomyCategories = taxonomyCategoriesResult.data as ExistingRow[];
  const taxonomySubcategories = taxonomySubcategoriesResult.data as ExistingRow[];
  const taxonomyGroups = taxonomyGroupsResult.data as ExistingRow[];
  const taxonomyAssignments = taxonomyAssignmentsResult.data as TaxonomyAssignmentRow[];
  const sheets = {
    Plants: workbook.Plants || [],
    Plant_Variants: workbook.Plant_Variants || [],
    Bulk_Materials: workbook.Bulk_Materials || [],
    Hardscape: workbook.Hardscape || [],
    Irrigation: workbook.Irrigation || [],
    Lighting: workbook.Lighting || [],
    Equipment: workbook.Equipment || [],
    Labor_Activities: workbook.Labor_Activities || [],
    Suppliers: workbook.Suppliers || [],
    Taxonomy: workbook.Taxonomy || [],
    Pricing_Library_Import: workbook.Pricing_Library_Import || [],
  };

  const validationIssues: ValidationIssue[] = [];
  const warnings: string[] = [];
  const recordGroups = new Map<string, WorkbookRecord[]>();
  const allRecords: WorkbookRecord[] = [];
  const equipmentIssues: EquipmentIssue[] = [];
  const taxonomyIssues: TaxonomyIssue[] = [];

  const existingPlantMap = new Map(existingPlants.map((row) => [rowKey([row.common_name, row.botanical_name]), row]));
  const existingProductMap = new Map(existingProducts.map((row) => [rowKey([row.manufacturer, row.product_name, row.category, row.subcategory, row.unit_of_measure]), row]));
  const existingSupplierMap = new Map(existingSuppliers.map((row) => [rowKey([row.supplier_name]), row]));
  const existingPricingMap = new Map(existingPricing.map((row) => [rowKey([row.estimate_type, row.service, row.description, row.specification, row.unit]), row]));

  const addRecord = (record: WorkbookRecord) => {
    const groupKey = `${record.sheet}::${record.key}`;
    const current = recordGroups.get(groupKey) || [];
    current.push(record);
    recordGroups.set(groupKey, current);
    allRecords.push(record);
  };

  const importableSheetConfigs: Array<{
    sheet: keyof typeof sheets;
    build: (row: SheetRow, rowNumber: number) => Candidate;
  }> = [
    { sheet: "Plants", build: buildPlantMasterCandidate },
    { sheet: "Plant_Variants", build: buildPlantVariantCandidate },
    { sheet: "Bulk_Materials", build: (row, rowNumber) => buildProductCandidate("Bulk_Materials", row, rowNumber, "Bulk Materials") },
    { sheet: "Hardscape", build: (row, rowNumber) => buildProductCandidate("Hardscape", row, rowNumber, "Hardscape") },
    { sheet: "Irrigation", build: (row, rowNumber) => buildProductCandidate("Irrigation", row, rowNumber, "Irrigation") },
    { sheet: "Lighting", build: (row, rowNumber) => buildProductCandidate("Lighting", row, rowNumber, "Landscape Lighting") },
    { sheet: "Suppliers", build: buildSupplierCandidate },
    { sheet: "Labor_Activities", build: buildLaborCandidate },
    { sheet: "Pricing_Library_Import", build: buildPricingImportCandidate },
  ];

  for (const { sheet, build } of importableSheetConfigs) {
    const rows = sheets[sheet];
    rows.forEach((row, index) => {
      const rowNumber = index + 2;
      validationIssues.push(...validateRequiredFields(sheet, row, rowNumber));
      const candidate = build(row, rowNumber);
      const sourceId = sourceIdForRow(row, sheet, rowNumber);
      addRecord(workbookRecordFromCandidate(candidate, row, sourceId));
    });
  }

  sheets.Equipment.forEach((row, index) => {
    const rowNumber = index + 2;
    validationIssues.push(...validateRequiredFields("Equipment", row, rowNumber));
    const candidate = buildEquipmentCandidate(row, rowNumber);
    const sourceId = sourceIdForRow(row, "Equipment", rowNumber);
    addRecord(workbookRecordFromCandidate(candidate, row, sourceId));
    const issue = classifyEquipmentIssue(row, rowNumber, sourceId);
    if (issue.ownershipRate === 0 || issue.operatingRate === 0 || issue.billingRate === 0) {
      warnings.push(`Equipment row ${rowNumber} is zero-cost and was classified as Needs Cost Review.`);
    }
    equipmentIssues.push(issue);
  });

  sheets.Taxonomy.forEach((row, index) => {
    const rowNumber = index + 2;
    validationIssues.push(...validateRequiredFields("Taxonomy", row, rowNumber));
    const candidate = buildTaxonomyCandidate(row, rowNumber);
    const sourceId = sourceIdForRow(row, "Taxonomy", rowNumber);
    addRecord(workbookRecordFromCandidate(candidate, row, sourceId));
    taxonomyIssues.push(classifyTaxonomyIssue(row, rowNumber, sourceId));
  });

  const resolveExistingMatch = (record: WorkbookRecord): ExistingRow | undefined => {
    if (record.sheet === "Plants") return existingPlantMap.get(record.key);
    if (record.sheet === "Suppliers") return existingSupplierMap.get(record.key);
    if (record.sheet === "Plant_Variants" || record.sheet === "Labor_Activities" || record.sheet === "Pricing_Library_Import") {
      return existingPricingMap.get(record.key);
    }
    if (record.sheet === "Bulk_Materials" || record.sheet === "Hardscape" || record.sheet === "Irrigation" || record.sheet === "Lighting") {
      return existingProductMap.get(record.key);
    }
    return undefined;
  };

  const duplicateEntries: DuplicateReportEntry[] = [];
  const exactDuplicates: DuplicateReportEntry[] = [];
  const legitimateVariants: DuplicateReportEntry[] = [];
  const conflictingDuplicates: DuplicateReportEntry[] = [];
  const possibleFalsePositives: DuplicateReportEntry[] = [];
  const existingDatabaseMatches: DuplicateReportEntry[] = [];
  const plantCountReconciliation: PlantReconciliationEntry[] = [];
  const rejectedRows: Array<Record<string, unknown>> = [];
  const acceptedRowsBySheet: Record<string, number> = Object.fromEntries(Object.keys(sheets).map((sheet) => [sheet, 0]));
  const rejectedRowsBySheet: Record<string, number> = Object.fromEntries(Object.keys(sheets).map((sheet) => [sheet, 0]));
  const safeRecords: WorkbookRecord[] = [];

  const makeMatchReference = (record: WorkbookRecord, matchedExisting?: ExistingRow): MatchReference => {
    if (matchedExisting) {
      return displayDatabaseRecord(
        matchedExisting,
        record.sheet,
        record.itemName,
        record.botanicalOrManufacturer,
        record.category,
        record.subcategory,
        record.specification,
        record.unit,
      );
    }
    return displaySourceRecord(record);
  };

  const makeDuplicateEntry = (
    current: WorkbookRecord,
    matching: MatchReference,
    classification: DuplicateClassification,
    duplicateReason: string,
    recommendedAction: string,
  ): DuplicateReportEntry => ({
    worksheet: current.sheet,
    rowNumber: current.rowNumber,
    sourceId: current.sourceId,
    itemName: current.itemName,
    botanicalOrManufacturer: current.botanicalOrManufacturer,
    category: current.category,
    subcategory: current.subcategory,
    specification: current.specification,
    unit: current.unit,
    normalizedComparisonKey: current.key,
    matchingRecord: matching,
    duplicateReason,
    recommendedAction,
    classification,
    safeToInsert: false,
  });

  const shouldMarkAsProductionReview = (record: WorkbookRecord) => record.sheet === "Labor_Activities" || /production review/i.test(record.reviewStatus);

  for (const [groupKey, groupRecords] of recordGroups.entries()) {
    const first = groupRecords[0];
    const existingMatch = resolveExistingMatch(first);
    const isImportable = first.sheet !== "Equipment" && first.sheet !== "Taxonomy";

    if (groupRecords.length === 1) {
      if (existingMatch) {
        const existingEntry = makeDuplicateEntry(
          first,
          makeMatchReference(first, existingMatch),
          "Existing database match",
          "Normalized key matches an existing database row.",
          "Skip import and preserve the existing LandscapeOS record.",
        );
        existingDatabaseMatches.push(existingEntry);
        rejectedRows.push(existingEntry);
        rejectedRowsBySheet[first.sheet] += 1;
      } else if (isImportable) {
        safeRecords.push(first);
        acceptedRowsBySheet[first.sheet] += 1;
      } else {
        const issueSummary = first.sheet === "Equipment"
          ? equipmentIssues.find((issue) => issue.rowNumber === first.rowNumber)
          : taxonomyIssues.find((issue) => issue.rowNumber === first.rowNumber);
        const rejectedEntry = {
          worksheet: first.sheet,
          rowNumber: first.rowNumber,
          sourceId: first.sourceId,
          itemName: first.itemName,
          botanicalOrManufacturer: first.botanicalOrManufacturer,
          category: first.category,
          subcategory: first.subcategory,
          specification: first.specification,
          unit: first.unit,
          normalizedComparisonKey: first.key,
          reason: first.sheet === "Equipment" ? "Equipment rows are review-only and not auto-imported." : "Taxonomy rows require manual mapping and are not auto-renamed.",
          issueTypes: issueSummary && "issueTypes" in issueSummary ? issueSummary.issueTypes : [],
          recommendedAction: first.sheet === "Equipment" ? "Review cost, unit, and size normalization before any manual catalog work." : "Review suggested mappings separately and apply taxonomy updates manually only.",
        };
        rejectedRows.push(rejectedEntry);
        rejectedRowsBySheet[first.sheet] += 1;
      }
      continue;
    }

    if (existingMatch) {
      const existingEntry = makeDuplicateEntry(
        first,
        makeMatchReference(first, existingMatch),
        "Existing database match",
        "The base workbook record matches an existing LandscapeOS record; later workbook rows are treated as database-aligned duplicates.",
        "Preserve the existing database row and skip these workbook duplicates.",
      );
      existingDatabaseMatches.push(existingEntry);
      rejectedRows.push(existingEntry);
      rejectedRowsBySheet[first.sheet] += 1;
    } else if (isImportable) {
      safeRecords.push(first);
      acceptedRowsBySheet[first.sheet] += 1;
    }

    for (let index = 1; index < groupRecords.length; index += 1) {
      const current = groupRecords[index];
      const currentExistingMatch = resolveExistingMatch(current);
      const classification = currentExistingMatch
        ? "Existing database match"
        : classifyWorkbookDuplicate(current, first);
      const matchingRecord = currentExistingMatch
        ? makeMatchReference(current, currentExistingMatch)
        : makeMatchReference(first);
      const duplicateReason = currentExistingMatch
        ? "Workbook row normalizes to a record already present in the database."
        : classification === "Exact duplicate"
          ? "Workbook row has the same normalized identity and field values as the matched workbook row."
          : classification === "Legitimate size variant"
            ? "Same identity with a different size or unit, which should be preserved as a separate variant."
            : classification === "Legitimate cultivar variant"
              ? "Same plant identity with a cultivar-level distinction, which should not be collapsed."
              : classification === "Conflicting duplicate"
                ? "Rows share the same normalized key but disagree on core catalog fields."
                : "Normalization produces a collision, but the row looks close enough to require manual review.";
      const recommendedAction = classification === "Exact duplicate"
        ? "Keep the first workbook row and skip this row."
        : classification === "Legitimate size variant"
          ? "Keep both rows as separate size variants; do not merge automatically."
          : classification === "Legitimate cultivar variant"
            ? "Keep both rows as separate cultivar variants; do not merge automatically."
            : classification === "Conflicting duplicate"
              ? "Review both rows manually and resolve the conflicting fields before import."
              : classification === "Existing database match"
                ? "Skip import and preserve the existing LandscapeOS record."
                : "Skip import and preserve the existing LandscapeOS record.";
      const entry = makeDuplicateEntry(current, matchingRecord, classification, duplicateReason, recommendedAction);
      duplicateEntries.push(entry);
      if (classification === "Exact duplicate") exactDuplicates.push(entry);
      else if (classification === "Legitimate size variant" || classification === "Legitimate cultivar variant") legitimateVariants.push(entry);
      else if (classification === "Conflicting duplicate") conflictingDuplicates.push(entry);
      else if (classification === "Possible false positive") possibleFalsePositives.push(entry);
      else existingDatabaseMatches.push(entry);

      rejectedRows.push(entry);
      rejectedRowsBySheet[current.sheet] += 1;

      if (current.sheet === "Plants" && plantCountReconciliation.length < 5) {
        plantCountReconciliation.push({
          sourceRecord: entry,
          matchingRecord,
          reconciliationType: classification,
        });
      }
    }
  }

  const classifiedDuplicateIds = new Set(duplicateEntries.map((entry) => `${entry.worksheet}#${entry.rowNumber}`));
  const groupRecordsBy = (records: WorkbookRecord[], keyFn: (record: WorkbookRecord) => string) => {
    const groups = new Map<string, WorkbookRecord[]>();
    records.forEach((record) => {
      const key = keyFn(record);
      const current = groups.get(key) || [];
      current.push(record);
      groups.set(key, current);
    });
    return groups;
  };

  const extraDuplicateGroups = [
    groupRecordsBy(
      allRecords.filter((record) => record.sheet === "Equipment"),
      (record) => normalizeText(record.itemName),
    ),
    groupRecordsBy(
      allRecords.filter((record) => record.sheet === "Taxonomy"),
      (record) => record.key,
    ),
  ];

  for (const groups of extraDuplicateGroups) {
    for (const groupRecords of groups.values()) {
      if (groupRecords.length < 2) continue;
      const first = groupRecords[0];
      for (let index = 1; index < groupRecords.length; index += 1) {
        const current = groupRecords[index];
        const currentId = `${current.sheet}#${current.rowNumber}`;
        if (classifiedDuplicateIds.has(currentId)) continue;
        const classification = classifyWorkbookDuplicate(current, first);
        const duplicateReason = classification === "Exact duplicate"
          ? "Rows normalize to the same equipment or taxonomy identity."
          : classification === "Legitimate size variant"
            ? "Rows represent a legitimate size-based variation that should not be collapsed."
            : classification === "Legitimate cultivar variant"
              ? "Rows represent a legitimate cultivar or named-series variation that should not be collapsed."
              : classification === "Conflicting duplicate"
                ? "Rows share the same normalized grouping but disagree on core fields."
                : "Normalization produces a review-worthy collision.";
        const matchingRecord = makeMatchReference(first);
        const recommendedAction = classification === "Exact duplicate"
          ? "Keep the first row and skip this one."
          : classification === "Legitimate size variant"
            ? "Keep both rows as separate size variants."
            : classification === "Legitimate cultivar variant"
              ? "Keep both rows as separate cultivar variants."
              : classification === "Conflicting duplicate"
                ? "Review both rows manually before import or taxonomy mapping."
                : "Review manually because the normalized key collides.";
        const entry = makeDuplicateEntry(current, matchingRecord, classification, duplicateReason, recommendedAction);
        duplicateEntries.push(entry);
        classifiedDuplicateIds.add(currentId);
        if (classification === "Exact duplicate") exactDuplicates.push(entry);
        else if (classification === "Legitimate size variant" || classification === "Legitimate cultivar variant") legitimateVariants.push(entry);
        else if (classification === "Conflicting duplicate") conflictingDuplicates.push(entry);
        else if (classification === "Possible false positive") possibleFalsePositives.push(entry);
        else existingDatabaseMatches.push(entry);

        rejectedRows.push(entry);
        rejectedRowsBySheet[current.sheet] += 1;
      }
    }
  }

  const workbookRowsBySheet = Object.fromEntries(Object.entries(sheets).map(([sheetName, rows]) => [sheetName, rows.length]));
  const existingItemCodesAreUnique = new Set(existingPricing.map((row) => normalizeText(row.item_code))).size === existingPricing.length;
  const taxonomyDuplicateKeys = taxonomyIssues.filter((issue) => issue.issueTypes.includes("duplicate normalized taxonomy key"));
  const taxonomyConflictKeys = taxonomyIssues.filter((issue) => issue.issueTypes.some((issueType) => issueType.includes("orphaned") || issueType.includes("duplicate") || issueType.includes("singular/plural") || issueType.includes("capitalization")));
  const equipmentZeroCostRows = equipmentIssues.filter((issue) => issue.issueTypes.some((issueType) => issueType.startsWith("zero ")) || issue.issueTypes.includes("blank or invalid unit"));
  const equipmentDuplicateCombos = equipmentIssues.filter((issue, index, list) => list.findIndex((other) => other.normalizedKey === issue.normalizedKey) !== index);
  const recordsNeedingPricingReview = allRecords.filter((record) => /needs review|needs cost review/i.test(record.pricingStatus)).length;
  const recordsNeedingSpecificationReview = allRecords.filter((record) => /specification|botanical|production review/i.test(record.reviewStatus)).length;
  const recordsNeedingProductionReview = allRecords.filter((record) => shouldMarkAsProductionReview(record)).length;
  const recordsSafeToInsert = safeRecords.length;
  const importDecisions = duplicateEntries.map((entry) => finalizeDuplicateDecision(entry));
  const importDecisionCounts = importDecisions.reduce(
    (counts, decision) => {
      if (decision.final_action === "USE_MATCHING_RECORD") counts.records_to_use_existing += 1;
      if (decision.final_action === "KEEP_AS_VARIANT") counts.legitimate_variants_to_insert += 1;
      if (decision.final_action === "RENAME_AND_KEEP") counts.records_to_rename += 1;
      if (decision.final_action === "REJECT_SOURCE_RECORD") counts.records_to_reject += 1;
      if (decision.final_action === "MANUAL_REVIEW_REQUIRED") counts.records_requiring_manual_review += 1;
      if (decision.manual_review_required) counts.unresolved_conflicts += 1;
      if (decision.preserved_alias) counts.aliases_to_preserve += 1;
      return counts;
    },
    {
      records_to_use_existing: 0,
      legitimate_variants_to_insert: 0,
      aliases_to_preserve: 0,
      records_to_rename: 0,
      records_to_reject: 0,
      records_requiring_manual_review: 0,
      unresolved_conflicts: 0,
    },
  );

  const summary = {
    workbook_rows_by_sheet: workbookRowsBySheet,
    accepted_rows_by_sheet: acceptedRowsBySheet,
    rejected_rows_by_sheet: rejectedRowsBySheet,
    duplicate_rows_total: exactDuplicates.length + legitimateVariants.length + conflictingDuplicates.length + possibleFalsePositives.length + existingDatabaseMatches.length,
    exact_duplicates: exactDuplicates.length,
    legitimate_variants: legitimateVariants.length,
    conflicting_duplicates: conflictingDuplicates.length,
    database_matches: existingDatabaseMatches.length,
    possible_false_positives: possibleFalsePositives.length,
    records_needing_pricing_review: recordsNeedingPricingReview,
    records_needing_specification_review: recordsNeedingSpecificationReview,
    records_needing_production_review: recordsNeedingProductionReview,
    records_safe_to_insert: recordsSafeToInsert,
    safe_new_records: recordsSafeToInsert,
    records_to_use_existing: importDecisionCounts.records_to_use_existing,
    legitimate_variants_to_insert: importDecisionCounts.legitimate_variants_to_insert,
    aliases_to_preserve: importDecisionCounts.aliases_to_preserve,
    records_to_rename: importDecisionCounts.records_to_rename,
    records_to_reject: importDecisionCounts.records_to_reject,
    records_requiring_manual_review: importDecisionCounts.records_requiring_manual_review,
    unresolved_conflicts: importDecisionCounts.unresolved_conflicts,
  };

  const report = {
    metadata: {
      workbook_path: workbookPath,
      workbook_fingerprint_sha256: workbookFingerprint,
      generated_at: generatedAt,
      source_tag: sourceTag,
    },
    summary,
    plant_count_reconciliation: {
      workbook_plant_master_rows: workbookRowsBySheet.Plants,
      accepted_plant_master_rows: acceptedRowsBySheet.Plants,
      difference: workbookRowsBySheet.Plants - acceptedRowsBySheet.Plants,
      records: plantCountReconciliation,
    },
    exact_duplicates: exactDuplicates,
    legitimate_variants: legitimateVariants,
    conflicting_duplicates: conflictingDuplicates,
    possible_false_positives: possibleFalsePositives,
    existing_database_matches: existingDatabaseMatches,
    equipment_review: {
      rows: equipmentIssues,
      duplicate_class_size_combinations: equipmentDuplicateCombos,
      zero_or_invalid_units: equipmentIssues.filter((issue) => issue.issueTypes.includes("blank or invalid unit")),
      zero_cost_rows: equipmentZeroCostRows,
      duplicate_normalized_equipment_names: Object.values(
        equipmentIssues.reduce<Record<string, EquipmentIssue[]>>((groups, issue) => {
          const key = normalizeText(issue.equipmentName);
          if (!groups[key]) groups[key] = [];
          groups[key].push(issue);
          return groups;
        }, {}),
      ).filter((group) => group.length > 1),
      recommended_actions: [
        "Keep zero costs as Needs Cost Review.",
        "Do not invent ownership, operating, or billing rates.",
        "Review size and unit naming before any manual equipment import work.",
      ],
    },
    taxonomy_review: {
      rows: taxonomyIssues,
      duplicate_normalized_taxonomy_keys: taxonomyDuplicateKeys,
      conflicting_category_subcategory_combinations: taxonomyConflictKeys,
      orphaned_categories: taxonomyIssues.filter((issue) => issue.issueTypes.includes("orphaned taxonomy row")),
      inconsistent_capitalization: taxonomyIssues.filter((issue) => issue.issueTypes.includes("inconsistent capitalization")),
      singular_plural_duplicates: taxonomyIssues.filter((issue) => issue.issueTypes.includes("singular/plural duplicate pattern")),
      near_duplicate_names: taxonomyIssues.filter((issue) => issue.issueTypes.some((issueType) => issueType.includes("duplicate"))),
      suggested_mappings: taxonomyIssues.flatMap((issue) => issue.suggestedMappings.map((mapping) => ({ rowNumber: issue.rowNumber, sourceId: issue.sourceId, mapping }))),
      recommended_actions: [
        "Do not rename existing taxonomy automatically.",
        "Review suggested mappings manually before any catalog update.",
      ],
    },
    rejected_rows: rejectedRows,
    import_decisions: importDecisions,
    warnings: [
      ...warnings,
      "Dry run only. No Supabase writes were performed.",
      "Equipment rows remain review-only because no master equipment table is being created.",
      "Taxonomy rows are reported as suggested mappings only and were not auto-renamed.",
    ],
    recommended_import_actions: [
      {
        action: "Insert safe workbook rows only",
        scope: "Plants, product sheets, suppliers, labor activities, and pricing rows that are not duplicates or existing database matches.",
      },
      {
        action: "Review duplicate rows manually",
        scope: "Use the duplicate lists to preserve legitimate size and cultivar variants while skipping exact duplicates.",
      },
      {
        action: "Resolve equipment cost review items",
        scope: "Validate unit naming and cost fields before any equipment catalog work.",
      },
      {
        action: "Apply taxonomy suggestions manually",
        scope: "Use the suggested mappings as a guide only; do not rename existing taxonomy automatically.",
      },
    ],
  };

  const reportDir = resolve(process.cwd(), "reports");
  mkdirSync(reportDir, { recursive: true });
  const reportPath = resolve(reportDir, "workbook-seed-catalog-dryrun-report.json");
  const decisionsPath = resolve(reportDir, "workbook-seed-catalog-import-decisions.json");
  const summaryPath = resolve(reportDir, "workbook-seed-catalog-dryrun-summary.txt");
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(
    decisionsPath,
    `${JSON.stringify(
      {
        metadata: {
          workbook_path: workbookPath,
          workbook_fingerprint_sha256: workbookFingerprint,
          generated_at: generatedAt,
          source_tag: sourceTag,
          approved_summary: summary,
        },
        decisions: importDecisions,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  writeFileSync(
    summaryPath,
    [
      "Workbook dry run summary",
      `Workbook rows by sheet: ${JSON.stringify(workbookRowsBySheet)}`,
      `Accepted rows by sheet: ${JSON.stringify(acceptedRowsBySheet)}`,
      `Rejected rows by sheet: ${JSON.stringify(rejectedRowsBySheet)}`,
      `Exact duplicates: ${exactDuplicates.length}`,
      `Legitimate variants: ${legitimateVariants.length}`,
      `Conflicting duplicates: ${conflictingDuplicates.length}`,
      `Existing database matches: ${existingDatabaseMatches.length}`,
      `Safe new records: ${recordsSafeToInsert}`,
      `Records to use existing: ${importDecisionCounts.records_to_use_existing}`,
      `Legitimate variants to insert: ${importDecisionCounts.legitimate_variants_to_insert}`,
      `Aliases to preserve: ${importDecisionCounts.aliases_to_preserve}`,
      `Records to rename: ${importDecisionCounts.records_to_rename}`,
      `Records to reject: ${importDecisionCounts.records_to_reject}`,
      `Records requiring manual review: ${importDecisionCounts.records_requiring_manual_review}`,
      `Unresolved conflicts: ${importDecisionCounts.unresolved_conflicts}`,
      `Records needing pricing review: ${recordsNeedingPricingReview}`,
      `Records needing specification review: ${recordsNeedingSpecificationReview}`,
      `Records needing production review: ${recordsNeedingProductionReview}`,
      `Records safe to insert: ${recordsSafeToInsert}`,
      `Import decisions: ${decisionsPath}`,
      `JSON report: ${reportPath}`,
      `Summary report: ${summaryPath}`,
    ].join("\n"),
    "utf8",
  );

  console.log(JSON.stringify({ reportPath, summaryPath, decisionsPath, summary }, null, 2));
}

function sampleRecordFromPlant(candidate: Candidate): SampleRecord {
  return sampleRecordFromCandidate(candidate);
}

function sampleRecordFromProduct(candidate: Candidate): SampleRecord {
  return sampleRecordFromCandidate(candidate);
}

function sampleRecordFromPricing(candidate: Candidate): SampleRecord {
  return sampleRecordFromCandidate(candidate);
}

function sampleRecordFromCandidate(candidate: Candidate): SampleRecord {
  const payload = candidate.payload;
  return {
    itemCode: String(payload.item_code || payload.pricing_item_key || "AUTO-ON-IMPORT"),
    itemName: String(payload.common_name || payload.product_name || payload.service || payload.description || payload.service || payload.item_name || "").trim(),
    botanicalNameOrManufacturer: String(payload.botanical_name || payload.manufacturer || payload.description || payload.botanical_or_manufacturer || "").trim(),
    category: String(payload.category || payload.estimate_type || payload.service_category || "").trim(),
    subcategory: String(payload.subcategory || payload.item_group || "").trim(),
    itemGroup: String(payload.item_group || payload.service || "").trim(),
    specification: String(payload.container_size || payload.specification || "").trim(),
    unit: String(payload.unit_of_measure || payload.unit || "").trim(),
    reviewStatus: candidate.reviewStatus,
    pricingStatus: candidate.pricingStatus,
  };
}

function finalizeDuplicateDecision(entry: DuplicateReportEntry): ImportDecision {
  const matchingWorkbookRow = entry.matchingRecord.kind === "workbook" && entry.matchingRecord.rowNumber !== undefined && entry.matchingRecord.sourceId
    ? { worksheet: entry.matchingRecord.sheet, row_number: entry.matchingRecord.rowNumber, source_id: entry.matchingRecord.sourceId }
    : null;
  const matchId = entry.matchingRecord.kind === "database" ? entry.matchingRecord.id || null : null;

  if (entry.classification === "Conflicting duplicate") {
    return {
      worksheet: entry.worksheet,
      row_number: entry.rowNumber,
      source_id: entry.sourceId,
      normalized_key: entry.normalizedComparisonKey,
      match_id: matchId,
      matching_source_row: matchingWorkbookRow,
      classification: entry.worksheet === "Plants" ? "legitimate category variant" : "unresolved conflict",
      final_action: entry.worksheet === "Plants" ? "KEEP_AS_VARIANT" : "MANUAL_REVIEW_REQUIRED",
      reason: entry.worksheet === "Plants"
        ? "Same botanical identity, but the workbook assigns a different plant group/category. Keep both records as category variants and preserve the category-specific display name."
        : "The normalized key collides, but the row differs on core fields and cannot be auto-resolved.",
      canonical_name: entry.itemName,
      preserved_alias: entry.matchingRecord.kind === "workbook" && entry.matchingRecord.itemName && entry.matchingRecord.itemName !== entry.itemName ? entry.matchingRecord.itemName : null,
      safe_to_import: entry.worksheet === "Plants",
      manual_review_required: entry.worksheet !== "Plants",
    };
  }

  if (entry.classification === "Legitimate cultivar variant") {
    return {
      worksheet: entry.worksheet,
      row_number: entry.rowNumber,
      source_id: entry.sourceId,
      normalized_key: entry.normalizedComparisonKey,
      match_id: matchId,
      matching_source_row: matchingWorkbookRow,
      classification: "legitimate cultivar variant",
      final_action: "KEEP_AS_VARIANT",
      reason: "The rows differ by cultivar identity and should both be preserved.",
      canonical_name: entry.itemName,
      preserved_alias: entry.matchingRecord.kind === "workbook" && entry.matchingRecord.itemName && entry.matchingRecord.itemName !== entry.itemName ? entry.matchingRecord.itemName : null,
      safe_to_import: true,
      manual_review_required: false,
    };
  }

  if (entry.classification === "Legitimate size variant") {
    return {
      worksheet: entry.worksheet,
      row_number: entry.rowNumber,
      source_id: entry.sourceId,
      normalized_key: entry.normalizedComparisonKey,
      match_id: matchId,
      matching_source_row: matchingWorkbookRow,
      classification: "legitimate size variant",
      final_action: "KEEP_AS_VARIANT",
      reason: "The rows represent a valid size variation and should both remain in the catalog.",
      canonical_name: entry.itemName,
      preserved_alias: entry.matchingRecord.kind === "workbook" && entry.matchingRecord.itemName && entry.matchingRecord.itemName !== entry.itemName ? entry.matchingRecord.itemName : null,
      safe_to_import: true,
      manual_review_required: false,
    };
  }

  if (entry.classification === "Existing database match" || entry.classification === "Exact duplicate") {
    return {
      worksheet: entry.worksheet,
      row_number: entry.rowNumber,
      source_id: entry.sourceId,
      normalized_key: entry.normalizedComparisonKey,
      match_id: matchId,
      matching_source_row: matchingWorkbookRow,
      classification: "actual duplicate",
      final_action: "USE_MATCHING_RECORD",
      reason: entry.classification === "Existing database match"
        ? "The workbook row matches an existing LandscapeOS record."
        : "The workbook row is a duplicate of an earlier workbook row.",
      canonical_name: entry.matchingRecord.itemName,
      preserved_alias: entry.itemName !== entry.matchingRecord.itemName ? entry.itemName : null,
      safe_to_import: false,
      manual_review_required: false,
    };
  }

  if (entry.classification === "Possible false positive") {
    return {
      worksheet: entry.worksheet,
      row_number: entry.rowNumber,
      source_id: entry.sourceId,
      normalized_key: entry.normalizedComparisonKey,
      match_id: matchId,
      matching_source_row: matchingWorkbookRow,
      classification: "actual duplicate",
      final_action: "USE_MATCHING_RECORD",
      reason: "The taxonomy row repeats a previously seen normalized key and does not introduce a distinct item.",
      canonical_name: entry.matchingRecord.kind === "workbook" ? `${entry.matchingRecord.category} / ${entry.matchingRecord.subcategory}`.trim() : entry.matchingRecord.itemName,
      preserved_alias: null,
      safe_to_import: false,
      manual_review_required: false,
    };
  }

  return {
    worksheet: entry.worksheet,
    row_number: entry.rowNumber,
    source_id: entry.sourceId,
    normalized_key: entry.normalizedComparisonKey,
    match_id: matchId,
    matching_source_row: matchingWorkbookRow,
    classification: "unresolved conflict",
    final_action: "MANUAL_REVIEW_REQUIRED",
    reason: entry.duplicateReason,
    canonical_name: entry.itemName,
    preserved_alias: null,
    safe_to_import: false,
    manual_review_required: true,
  };
}

main().catch((error) => {
  console.error(`Workbook dry-run failed: ${error.message}`);
  process.exitCode = 1;
});
