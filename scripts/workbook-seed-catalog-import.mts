import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import xlsx from "xlsx";
import { Client as PgClient } from "pg";
import type { Database } from "../src/types/database.generated";

type DecisionFile = {
  metadata: {
    workbook_path: string;
    workbook_fingerprint_sha256: string;
    generated_at: string;
    source_tag: string;
    approved_summary: Record<string, unknown>;
  };
  decisions: ImportDecision[];
};

type ImportDecision = {
  worksheet: string;
  row_number: number;
  source_id: string;
  normalized_key: string;
  match_id: string | null;
  matching_source_row: { worksheet: string; row_number: number; source_id: string } | null;
  classification: string;
  final_action: string;
  reason: string;
  canonical_name: string;
  preserved_alias: string | null;
  safe_to_import: boolean;
  manual_review_required: boolean;
};

type DryRunReport = {
  metadata?: {
    workbook_path: string;
    workbook_fingerprint_sha256: string;
    generated_at: string;
    source_tag: string;
  };
  summary: {
    workbook_rows_by_sheet: Record<string, number>;
    accepted_rows_by_sheet: Record<string, number>;
    rejected_rows_by_sheet: Record<string, number>;
    duplicate_rows_total: number;
    exact_duplicates: number;
    legitimate_variants: number;
    conflicting_duplicates: number;
    database_matches: number;
    possible_false_positives: number;
    records_needing_pricing_review: number;
    records_needing_specification_review: number;
    records_needing_production_review: number;
    records_safe_to_insert: number;
    safe_new_records: number;
    records_to_use_existing: number;
    legitimate_variants_to_insert: number;
    aliases_to_preserve: number;
    records_to_rename: number;
    records_to_reject: number;
    records_requiring_manual_review: number;
    unresolved_conflicts: number;
  };
};

type WorkbookRow = Record<string, string>;
type AuditRow = {
  worksheet: string;
  row_number: number;
  source_id: string;
  database_table: string | null;
  database_record_id: string | null;
  action: string;
  normalized_key: string;
  reason: string;
};

type WorksheetPlan =
  | { kind: "skip"; reason: string }
  | { kind: "review_only"; reason: string }
  | { kind: "plants"; table: "plants" }
  | { kind: "plant_variants"; table: "plants" }
  | { kind: "suppliers"; table: "suppliers" }
  | { kind: "products"; table: "products"; categoryOverride?: string }
  | { kind: "pricing"; table: "estimate_labor_unit_defaults" };

type AuditReport = {
  metadata: {
    workbook_path: string;
    workbook_fingerprint_sha256: string;
    decision_file: string;
    decision_file_fingerprint_sha256: string;
    company_id: string;
    validate_only: boolean;
    start_timestamp: string;
    finish_timestamp: string;
  };
  transaction_status: "validation_only" | "committed" | "rolled_back";
  counts: {
    attempted: number;
    inserted: number;
    matched_existing: number;
    skipped: number;
    failed: number;
    rolled_back: number;
    unexpected_duplicates: number;
    protected_values_not_overwritten: number;
    inserted_by_worksheet: Record<string, number>;
    matched_by_worksheet: Record<string, number>;
  };
  validation: {
    approved_summary: DryRunReport["summary"];
    planned_summary: {
      safe_new_records: number;
      use_existing_records: number;
      legitimate_variants_to_insert: number;
      rejected_rows: number;
      review_only_rows: number;
    };
    checks: Array<{ name: string; passed: boolean; details: string }>;
  };
  rows: AuditRow[];
  warnings: string[];
  errors: string[];
};

const workbookPath = "C:/Users/johns/OneDrive/Desktop/LandscapeOS_Complete_Seed_Catalog_v1 (1).xlsx";
const defaultReportPath = "reports/workbook-seed-catalog-dryrun-report.json";
const defaultDecisionPath = "reports/workbook-seed-catalog-import-decisions.json";
const defaultAuditPath = "reports/workbook-seed-catalog-import-audit.json";
const defaultSummaryPath = "reports/workbook-seed-catalog-import-summary.txt";
const sourceTag = "LandscapeOS_Complete_Seed_Catalog_v1";
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const importableWorksheetOrder = ["Plants", "Plant_Variants", "Bulk_Materials", "Hardscape", "Irrigation", "Lighting", "Labor_Activities", "Suppliers", "Pricing_Library_Import"];
const reviewOnlyWorksheets = new Set(["Equipment", "Taxonomy"]);

function resolveProjectPath(filePath: string) {
  return resolve(projectRoot, filePath);
}

function worksheetPlan(worksheet: string): WorksheetPlan {
  if (worksheet === "Plants") return { kind: "plants", table: "plants" };
  if (worksheet === "Plant_Variants") return { kind: "plant_variants", table: "plants" };
  if (worksheet === "Suppliers") return { kind: "suppliers", table: "suppliers" };
  if (worksheet === "Bulk_Materials") return { kind: "products", table: "products", categoryOverride: "Bulk Materials" };
  if (worksheet === "Hardscape") return { kind: "products", table: "products", categoryOverride: "Hardscape" };
  if (worksheet === "Irrigation") return { kind: "products", table: "products", categoryOverride: "Irrigation" };
  if (worksheet === "Lighting") return { kind: "products", table: "products", categoryOverride: "Landscape Lighting" };
  if (worksheet === "Labor_Activities" || worksheet === "Pricing_Library_Import") {
    return { kind: "pricing", table: "estimate_labor_unit_defaults" };
  }
  if (reviewOnlyWorksheets.has(worksheet)) {
    return { kind: "review_only", reason: worksheet === "Equipment" ? "Review-only equipment row; not imported." : "Review-only taxonomy row; not auto-renamed." };
  }
  return { kind: "skip", reason: `Worksheet ${worksheet} is not part of the controlled import set.` };
}

function isImportableWorksheet(worksheet: string) {
  return worksheetPlan(worksheet).kind !== "skip";
}

function isSafeApprovedRow(worksheet: string, rowNumber: number, decisionMap: Map<string, ImportDecision>) {
  const decision = decisionMap.get(`${worksheet}#${rowNumber}`);
  return !decision || decision.final_action === "KEEP_AS_VARIANT";
}

async function naturalKeyExistsWithClient(client: SupabaseClient<Database>, table: string, row: WorkbookRow) {
  if (table === "plants") {
    const botanicalName = firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name") || [firstRowValue(row, "botanical_genus"), firstRowValue(row, "botanical_species")].filter(Boolean).join(" ");
    const category = firstRowValue(row, "plant_group", "item_group", "subcategory", "category") || null;
    const sizeSpecification = firstRowValue(row, "container_size", "specification", "size", "size_specification", "dimension", "grade", "type", "model") || null;
    let query = client
      .from("plants")
      .select("id")
      .eq("common_name", firstRowValue(row, "common_name", "item_name", "name"));
    query = botanicalName ? query.eq("botanical_name", botanicalName) : query.is("botanical_name", null);
    query = category ? query.eq("category", category) : query.is("category", null);
    query = sizeSpecification ? query.eq("container_size", sizeSpecification) : query.is("container_size", null);
    const { data, error } = await query.limit(1);
    if (error) throw error;
    return data.length > 0 ? data[0].id : null;
  }
  if (table === "suppliers") {
    const { data, error } = await client.from("suppliers").select("id").eq("supplier_name", firstRowValue(row, "supplier_name", "name", "vendor_name")).limit(1);
    if (error) throw error;
    return data.length > 0 ? data[0].id : null;
  }
  if (table === "products") {
    const manufacturer = firstRowValue(row, "manufacturer", "supplier_name", "brand", "vendor");
    const productName = firstRowValue(row, "product_name", "equipment_name", "item_name", "material_name", "name", "display_name", "title");
    const category = firstRowValue(row, "category", "class", "type");
    const subcategory = firstRowValue(row, "subcategory", "subcategory_name", "group_name", "family");
    const unit = firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit");
    let query = client
      .from("products")
      .select("id")
      .eq("product_name", productName);
    query = manufacturer ? query.eq("manufacturer", manufacturer) : query.is("manufacturer", null);
    query = category ? query.eq("category", category) : query.is("category", null);
    query = subcategory ? query.eq("subcategory", subcategory) : query.is("subcategory", null);
    query = unit ? query.eq("unit_of_measure", unit) : query.is("unit_of_measure", null);
    const { data, error } = await query.limit(1);
    if (error) throw error;
    return data.length > 0 ? data[0].id : null;
  }
  const estimateType = firstRowValue(row, "category", "estimate_type", "taxonomy_type") || "Residential Landscape";
  const service = normalizeText(firstRowValue(row, "item_name", "service", "name", "product_name", "activity_name"));
  const description = normalizeText(firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "description"));
  const specification = normalizeText(firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model"));
  const unit = normalizeText(firstRowValue(row, "unit", "unit_of_measure", "uom"));
  const { data, error } = await client
    .from("estimate_labor_unit_defaults")
    .select("id")
    .eq("estimate_type", estimateType)
    .eq("normalized_service", service)
    .eq("normalized_description", description)
    .eq("normalized_specification", specification)
    .eq("normalized_unit", unit)
    .limit(1);
  if (error) throw error;
  return data.length > 0 ? data[0].id : null;
}

function selectSampleRows(workbook: ReturnType<typeof readWorkbookRows>, decisionMap: Map<string, ImportDecision>, sampleSize: number) {
  const selected = new Map<string, { worksheet: string; rowNumber: number }>();
  const selectFirst = (worksheet: string, count: number) => {
    const rows = workbook.rowsBySheet[worksheet] || [];
    let taken = 0;
    for (let index = 0; index < rows.length && taken < count; index += 1) {
      const rowNumber = index + 2;
      if (!isSafeApprovedRow(worksheet, rowNumber, decisionMap)) continue;
      const key = `${worksheet}#${rowNumber}`;
      if (selected.has(key)) continue;
      selected.set(key, { worksheet, rowNumber });
      taken += 1;
    }
    return taken;
  };

  const plantRows = selectFirst("Plants", 3);
  const variantRows = selectFirst("Plant_Variants", 3);
  const productRows = selectFirst("Bulk_Materials", 2) + selectFirst("Hardscape", 2);
  const irrigationRows = selectFirst("Irrigation", 2);
  const lightingRows = selectFirst("Lighting", 2);
  const laborRows = selectFirst("Labor_Activities", 2);
  const supplierRows = selectFirst("Suppliers", 2);
  const pricingLibraryRows = selectFirst("Pricing_Library_Import", 3);

  const filled = plantRows + variantRows + productRows + irrigationRows + lightingRows + laborRows + supplierRows + pricingLibraryRows;
  if (filled > sampleSize) {
    for (const key of Array.from(selected.keys()).slice(sampleSize)) {
      selected.delete(key);
    }
  }

  return selected;
}

function parseArgs(argv: string[]) {
  const flags = new Map<string, string | boolean>();
  for (const arg of argv) {
    if (!arg.startsWith("--")) continue;
    const separatorIndex = arg.indexOf("=");
    if (separatorIndex === -1) {
      flags.set(arg.slice(2), true);
    } else {
      flags.set(arg.slice(2, separatorIndex), arg.slice(separatorIndex + 1));
    }
  }
  return flags;
}

function parseWorksheetFilter(value: string | boolean | undefined) {
  if (typeof value !== "string") return null;
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return entries.length > 0 ? new Set(entries) : null;
}

function normalizeText(value: string | null | undefined) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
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

function rowKey(parts: Array<string | null | undefined>) {
  return parts.map((part) => normalizeText(part)).join("||");
}

function firstRowValue(row: WorkbookRow, ...keys: string[]) {
  for (const key of keys) {
    const value = normalizeDisplayText(row[key]);
    if (value) return value;
  }
  return "";
}

function sourceIdForRow(row: WorkbookRow, fallbackPrefix: string, rowNumber: number) {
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

function parseNumber(value: string | null | undefined) {
  const parsed = Number(String(value || "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBoolean(value: string | null | undefined) {
  const normalized = normalizeText(value);
  return normalized === "true" || normalized === "yes" || normalized === "1";
}

function describeError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const parts = [record.message, record.details, record.hint, record.code].filter((part) => typeof part === "string" && part.trim().length > 0) as string[];
    if (parts.length > 0) return parts.join(" | ");
    return JSON.stringify(record);
  }
  return String(error);
}

function loadEnvFile(fileName: string) {
  const filePath = resolveProjectPath(fileName);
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

function fingerprintFile(filePath: string) {
  const buffer = readFileSync(filePath);
  return createHash("sha256").update(buffer).digest("hex");
}

function readWorkbookRows(filePath: string) {
  const workbook = xlsx.readFile(filePath);
  const rowsBySheet = Object.fromEntries(
    workbook.SheetNames.map((sheetName) => [
      sheetName,
      xlsx.utils.sheet_to_json<WorkbookRow>(workbook.Sheets[sheetName], { defval: "", raw: false }),
    ]),
  ) as Record<string, WorkbookRow[]>;
  return { sheetNames: workbook.SheetNames, rowsBySheet };
}

function readJsonFile<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

function normalizeDecisionFile(raw: unknown): DecisionFile {
  if (Array.isArray(raw)) {
    return {
      metadata: {
        workbook_path: workbookPath,
        workbook_fingerprint_sha256: "",
        generated_at: "",
        source_tag: sourceTag,
        approved_summary: {},
      },
      decisions: raw as ImportDecision[],
    };
  }
  const objectValue = raw as Partial<DecisionFile> & { decisions?: ImportDecision[] };
  return {
    metadata: objectValue.metadata || {
      workbook_path: workbookPath,
      workbook_fingerprint_sha256: "",
      generated_at: "",
      source_tag: sourceTag,
      approved_summary: {},
    },
    decisions: objectValue.decisions || [],
  };
}

function planPlantMasterInsert(row: WorkbookRow) {
  const botanicalName = firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name") || [firstRowValue(row, "botanical_genus"), firstRowValue(row, "botanical_species")].filter(Boolean).join(" ");
  return {
    common_name: firstRowValue(row, "common_name", "item_name", "name"),
    botanical_name: botanicalName || null,
    category: firstRowValue(row, "plant_group", "category") || null,
    container_size: null,
    notes: [
      `Source ID: ${sourceIdForRow(row, "Plants", 0)}`,
      `Cultivar: ${firstRowValue(row, "cultivar")}`,
      `Plant type: ${firstRowValue(row, "plant_type")}`,
      `Evergreen/Deciduous: ${firstRowValue(row, "evergreen_deciduous")}`,
      `Native status: ${firstRowValue(row, "native_status")}`,
      `USDA zone: ${firstRowValue(row, "usda_zone")}`,
      `Sun exposure: ${firstRowValue(row, "sun_exposure")}`,
      `Source: ${firstRowValue(row, "source")}`,
      `Import source: ${sourceTag}`,
    ].filter(Boolean).join(" | "),
    unit_cost: 0,
    sell_price: 0,
  };
}

function planPlantVariantInsert(row: WorkbookRow) {
  const category = firstRowValue(row, "item_group", "subcategory", "category") || null;
  const specification = firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model") || null;
  return {
    common_name: firstRowValue(row, "common_name", "item_name", "name"),
    botanical_name: firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name", "botanical_or_manufacturer") || null,
    category,
    container_size: specification,
    notes: [
      `Source ID: ${sourceIdForRow(row, "Plant_Variants", 0)}`,
      `Source type: ${firstRowValue(row, "source_type")}`,
      `Worksheet category: ${firstRowValue(row, "category")}`,
      `Worksheet subcategory: ${firstRowValue(row, "subcategory")}`,
      `Worksheet item group: ${firstRowValue(row, "item_group")}`,
      `Unit: ${firstRowValue(row, "unit")}`,
      `Import source: ${sourceTag}`,
    ].filter(Boolean).join(" | "),
    unit_cost: 0,
    sell_price: 0,
  };
}

function planProductInsert(row: WorkbookRow, categoryOverride?: string) {
  const category = categoryOverride || firstRowValue(row, "category", "class", "type");
  return {
    manufacturer: firstRowValue(row, "manufacturer", "supplier_name", "brand", "vendor") || null,
    product_name: firstRowValue(row, "product_name", "equipment_name", "item_name", "material_name", "name", "display_name", "title"),
    category: category || null,
    subcategory: firstRowValue(row, "subcategory", "subcategory_name", "group_name", "family") || null,
    unit_of_measure: firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit") || null,
    notes: [
      `Alias: ${firstRowValue(row, "alias", "alternate_name", "short_name")}`,
      `Item group: ${firstRowValue(row, "item_group", "item_group_name", "group", "category_group")}`,
      `Specification: ${firstRowValue(row, "specification", "spec", "size", "dimension", "grade", "model", "type")}`,
      `Source: ${firstRowValue(row, "source", "source_system")}`,
      `Import source: ${sourceTag}`,
    ].filter(Boolean).join(" | "),
    product_number: null,
    unit_cost: 0,
    sell_price: 0,
  };
}

function planSupplierInsert(row: WorkbookRow) {
  return {
    supplier_name: firstRowValue(row, "supplier_name", "name", "vendor_name"),
    category: firstRowValue(row, "supplier_type", "category", "type") || null,
    contact_name: firstRowValue(row, "contact_name", "contact") || null,
    phone: firstRowValue(row, "phone", "phone_number") || null,
    email: firstRowValue(row, "email", "contact_email") || null,
    website: firstRowValue(row, "website") || null,
    notes: `Import source: ${sourceTag}`,
  };
}

function planPricingInsert(row: WorkbookRow, sheetName: string) {
  const itemName = firstRowValue(row, "item_name", "service", "name", "product_name", "activity_name");
  const manufacturer = firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "description") || null;
  const rawEstimateType = firstRowValue(row, "estimate_type", "category", "taxonomy_type");
  const category = rawEstimateType === "Landscape" || rawEstimateType === "" || rawEstimateType === "plants"
    ? "Residential Landscape"
    : rawEstimateType;
  const subcategory = firstRowValue(row, "subcategory", "group_name") || null;
  const itemGroup = firstRowValue(row, "item_group", "item_group_name", "group_name") || null;
  const specification = firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model") || null;
  const unit = firstRowValue(row, "unit", "unit_of_measure", "uom") || null;
  return {
    estimate_type: category,
    service: itemName,
    description: manufacturer,
    specification,
    unit,
    manufacturer: manufacturer || "",
    supplier: firstRowValue(row, "supplier_name", "supplier") || "",
    material_cost_per_unit: parseNumber(firstRowValue(row, "material_cost", "material_cost_per_unit", "cost")) ?? 0,
    labor_hours_per_unit: parseNumber(firstRowValue(row, "labor_cost", "labor_hours_per_unit", "labor_hours", "hours", "production_hours")) ?? 0,
    labor_rate: parseNumber(firstRowValue(row, "labor_rate")) ?? 0,
    equipment_cost_per_unit: parseNumber(firstRowValue(row, "equipment_cost", "equipment_cost_per_unit")) ?? 0,
    unit_price: parseNumber(firstRowValue(row, "selling_price", "unit_price", "price")) ?? 0,
    active: parseBoolean(firstRowValue(row, "active", "is_active", "enabled")),
    favorite: false,
    usage_count: 0,
    last_used_at: null,
    pricing_status: firstRowValue(row, "pricing_status") || "Needs Review",
    pricing_reviewed_at: null,
    crew_size: 1,
    equipment_required: false,
    equipment_hours_per_unit: 0,
    equipment_type_id: null,
    production_rate: 0,
    production_unit_id: null,
    seasonal_factor_id: null,
    difficulty_factor_id: null,
  };
}

function dbKeyForRow(worksheet: string, row: WorkbookRow) {
  if (worksheet === "Plants") {
    const botanicalName = firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name") || [firstRowValue(row, "botanical_genus"), firstRowValue(row, "botanical_species")].filter(Boolean).join(" ");
    return rowKey([firstRowValue(row, "common_name", "item_name", "name"), botanicalName, firstRowValue(row, "plant_group", "category")]);
  }
  if (worksheet === "Suppliers") {
    return rowKey([firstRowValue(row, "supplier_name", "name", "vendor_name")]);
  }
  if (worksheet === "Plant_Variants") {
    return rowKey([
      firstRowValue(row, "common_name", "item_name", "name"),
      firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name", "botanical_or_manufacturer"),
      firstRowValue(row, "item_group", "subcategory", "category"),
      firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model"),
      firstRowValue(row, "unit", "unit_of_measure", "uom"),
    ]);
  }
  if (worksheet === "Labor_Activities" || worksheet === "Pricing_Library_Import") {
    return rowKey([
      firstRowValue(row, "category", "estimate_type", "taxonomy_type"),
      firstRowValue(row, "item_name", "service", "name", "product_name", "activity_name"),
      firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "description"),
      firstRowValue(row, "subcategory", "group_name"),
      firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model"),
      firstRowValue(row, "unit", "unit_of_measure", "uom"),
    ]);
  }
  return rowKey([
    firstRowValue(row, "manufacturer", "supplier_name", "brand", "vendor"),
    firstRowValue(row, "product_name", "equipment_name", "item_name", "material_name", "name", "display_name", "title"),
    firstRowValue(row, "category", "class", "type"),
    firstRowValue(row, "subcategory", "subcategory_name", "group_name", "family"),
    firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit"),
  ]);
}

function loadDecisionMap(decisions: ImportDecision[]) {
  const map = new Map<string, ImportDecision>();
  for (const decision of decisions) {
    map.set(`${decision.worksheet}#${decision.row_number}`, decision);
    map.set(`${decision.worksheet}#${decision.source_id}`, decision);
  }
  return map;
}

function loadReportAndDecisions(reportPath: string, decisionFilePath: string, workbookFingerprint: string) {
  const report = readJsonFile<DryRunReport>(resolveProjectPath(reportPath));
  const decisionFile = normalizeDecisionFile(readJsonFile<unknown>(resolveProjectPath(decisionFilePath)));

  if (report.metadata?.workbook_fingerprint_sha256 && report.metadata.workbook_fingerprint_sha256 !== workbookFingerprint) {
    throw new Error("Workbook fingerprint does not match the approved dry-run report.");
  }
  if (decisionFile.metadata.workbook_fingerprint_sha256 && decisionFile.metadata.workbook_fingerprint_sha256 !== workbookFingerprint) {
    throw new Error("Workbook fingerprint does not match the approved decision file.");
  }
  if (report.metadata?.workbook_path && normalizeText(report.metadata.workbook_path) !== normalizeText(workbookPath)) {
    throw new Error("Approved dry-run report points at a different workbook.");
  }
  if (decisionFile.metadata.workbook_path && normalizeText(decisionFile.metadata.workbook_path) !== normalizeText(workbookPath)) {
    throw new Error("Decision file points at a different workbook.");
  }

  return { report, decisionFile };
}

function writeAuditFiles(auditPath: string, summaryPath: string, audit: AuditReport) {
  const reportDir = resolveProjectPath("reports");
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(resolveProjectPath(auditPath), `${JSON.stringify(audit, null, 2)}\n`, "utf8");
  writeFileSync(
    resolveProjectPath(summaryPath),
    [
      "Workbook import summary",
      `Transaction status: ${audit.transaction_status}`,
      `Attempted: ${audit.counts.attempted}`,
      `Inserted: ${audit.counts.inserted}`,
      `Matched existing: ${audit.counts.matched_existing}`,
      `Skipped: ${audit.counts.skipped}`,
      `Failed: ${audit.counts.failed}`,
      `Rolled back: ${audit.counts.rolled_back}`,
      `Unexpected duplicates: ${audit.counts.unexpected_duplicates}`,
      `Protected values not overwritten: ${audit.counts.protected_values_not_overwritten}`,
      `Inserted by worksheet: ${JSON.stringify(audit.counts.inserted_by_worksheet)}`,
      `Matched by worksheet: ${JSON.stringify(audit.counts.matched_by_worksheet)}`,
      `Audit JSON: ${auditPath}`,
    ].join("\n"),
    "utf8",
  );
}

async function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));
  const validateOnly = args.has("validate-only");
  const confirmLiveImport = args.has("confirm-live-import");
  const allowRestLive = args.has("allow-rest-live");
  const worksheetFilter = parseWorksheetFilter(args.get("worksheets"));
  const rowStart = typeof args.get("row-start") === "string" ? Math.max(2, Number.parseInt(String(args.get("row-start")), 10) || 2) : null;
  const rowEnd = typeof args.get("row-end") === "string" ? Math.max(2, Number.parseInt(String(args.get("row-end")), 10) || 2) : null;
  const companyId = typeof args.get("company-id") === "string" ? String(args.get("company-id")) : "";
  const sampleSize = typeof args.get("sample-size") === "string" ? Math.max(0, Math.min(25, Number.parseInt(String(args.get("sample-size")), 10) || 0)) : 0;
  const decisionFilePath = typeof args.get("decision-file") === "string" ? String(args.get("decision-file")) : defaultDecisionPath;
  const reportPath = typeof args.get("report-file") === "string" ? String(args.get("report-file")) : defaultReportPath;
  const auditPath = typeof args.get("audit-file") === "string" ? String(args.get("audit-file")) : defaultAuditPath;
  const summaryPath = typeof args.get("summary-file") === "string" ? String(args.get("summary-file")) : defaultSummaryPath;
  const resolvedReportPath = resolveProjectPath(reportPath);
  const resolvedAuditPath = resolveProjectPath(auditPath);
  const resolvedSummaryPath = resolveProjectPath(summaryPath);
  const resolvedDecisionPath = resolveProjectPath(decisionFilePath);

  const startTimestamp = new Date().toISOString();
  const workbookFingerprint = fingerprintFile(workbookPath);
  const workbook = readWorkbookRows(workbookPath);
  const report = readJsonFile<DryRunReport>(resolvedReportPath);
  const decisionFile = loadReportAndDecisions(reportPath, decisionFilePath, workbookFingerprint).decisionFile;
  const decisions = decisionFile.decisions;
  const decisionMap = loadDecisionMap(decisions);
  const sampleSelection = sampleSize > 0 ? selectSampleRows(workbook, decisionMap, sampleSize) : null;
  const liveSampleMode = !validateOnly && sampleSize > 0;
  let sampleSelectionKeys = liveSampleMode && sampleSelection ? new Set(sampleSelection.keys()) : null;

  const requiredSheets = Object.keys(report.summary.workbook_rows_by_sheet);
  const selectedWorksheets = worksheetFilter ? requiredSheets.filter((sheet) => worksheetFilter.has(sheet)) : requiredSheets;
  const missingSheets = requiredSheets.filter((sheet) => !workbook.sheetNames.includes(sheet));
  if (missingSheets.length > 0) {
    throw new Error(`Workbook is missing required worksheets: ${missingSheets.join(", ")}`);
  }

  if (worksheetFilter && selectedWorksheets.length === 0) {
    throw new Error("--worksheets did not match any workbook sheets from the approved dry-run report.");
  }

  if (!companyId.trim()) {
    throw new Error("--company-id is required.");
  }
  if (!confirmLiveImport) {
    throw new Error("--confirm-live-import is required.");
  }
  if (normalizeText(decisionFilePath) === "") {
    throw new Error("--decision-file is required.");
  }

  if (sampleSize > 0 && sampleSelection && sampleSelection.size === 0) {
    throw new Error("--sample-size was provided, but no safe approved rows were selected.");
  }

  const sampleBackupPath = sampleSize > 0 ? `reports/workbook-seed-catalog-sample-backup-${startTimestamp.replace(/[:.]/g, "-")}.json` : "";

  if (sampleSelectionKeys && liveSampleMode) {
    const sampleBackupRows = Array.from(sampleSelectionKeys).map((key) => {
      const [worksheet, rowNumberText] = key.split("#");
      const rowNumber = Number.parseInt(rowNumberText, 10);
      const row = workbook.rowsBySheet[worksheet][rowNumber - 2];
      const plan = worksheetPlan(worksheet);
      return {
        worksheet,
        row_number: rowNumber,
        source_id: sourceIdForRow(row, worksheet, rowNumber),
        target_table: plan.kind === "plants" ? "plants" : plan.kind === "suppliers" ? "suppliers" : plan.kind === "products" ? "products" : "estimate_labor_unit_defaults",
        normalized_key: dbKeyForRow(worksheet, row),
        final_action: decisionMap.get(`${worksheet}#${rowNumber}`)?.final_action || decisionMap.get(`${worksheet}#${sourceIdForRow(row, worksheet, rowNumber)}`)?.final_action || "SAFE_NEW_RECORD",
      };
    });
    mkdirSync(resolveProjectPath("reports"), { recursive: true });
    writeFileSync(
      resolveProjectPath(sampleBackupPath),
      `${JSON.stringify({
        metadata: {
          workbook_path: workbookPath,
          workbook_fingerprint_sha256: workbookFingerprint,
          decision_file: decisionFilePath,
          company_id: companyId,
          sample_size: sampleSize,
          selected_rows: sampleBackupRows.length,
          created_at: startTimestamp,
        },
        selected_rows: sampleBackupRows,
      }, null, 2)}\n`,
      "utf8",
    );
  }

  const approvedSummary = report.summary;
  const validationChecks: AuditReport["validation"]["checks"] = [];
  const assertCheck = (name: string, passed: boolean, details: string) => validationChecks.push({ name, passed, details });

  assertCheck("approved unresolved conflicts", approvedSummary.unresolved_conflicts === 0, `Expected 0 unresolved conflicts, found ${approvedSummary.unresolved_conflicts}.`);
  assertCheck("approved manual-review rows", approvedSummary.records_requiring_manual_review === 0, `Expected 0 manual-review rows, found ${approvedSummary.records_requiring_manual_review}.`);
  assertCheck("approved safe rows", approvedSummary.safe_new_records === 5996, `Expected 5,996 safe new rows, found ${approvedSummary.safe_new_records}.`);
  assertCheck("approved use-existing rows", approvedSummary.records_to_use_existing === 92, `Expected 92 use-existing rows, found ${approvedSummary.records_to_use_existing}.`);
  assertCheck("approved legitimate variants", approvedSummary.legitimate_variants_to_insert === 5, `Expected 5 legitimate variants, found ${approvedSummary.legitimate_variants_to_insert}.`);
  assertCheck("decision count matches duplicate total", decisions.length === approvedSummary.duplicate_rows_total, `Decision rows ${decisions.length} should match duplicate total ${approvedSummary.duplicate_rows_total}.`);
  assertCheck("worksheet counts match approved report", requiredSheets.every((sheet) => workbook.rowsBySheet[sheet].length === approvedSummary.workbook_rows_by_sheet[sheet]), "Workbook row counts match approved report.");

  const validationErrors = validationChecks.filter((check) => !check.passed).map((check) => check.details);
  if (validationErrors.length > 0) {
    const audit: AuditReport = {
      metadata: {
        workbook_path: workbookPath,
        workbook_fingerprint_sha256: workbookFingerprint,
        decision_file: decisionFilePath,
        decision_file_fingerprint_sha256: fingerprintFile(resolvedDecisionPath),
        company_id: companyId,
        validate_only: validateOnly,
        start_timestamp: startTimestamp,
        finish_timestamp: new Date().toISOString(),
      },
      transaction_status: "validation_only",
      counts: {
        attempted: 0,
        inserted: 0,
        matched_existing: 0,
        skipped: 0,
        failed: validationErrors.length,
        rolled_back: 0,
        unexpected_duplicates: 0,
        protected_values_not_overwritten: 0,
        inserted_by_worksheet: {},
        matched_by_worksheet: {},
      },
      validation: {
        approved_summary: approvedSummary,
        planned_summary: {
          safe_new_records: approvedSummary.safe_new_records,
          use_existing_records: approvedSummary.records_to_use_existing,
          legitimate_variants_to_insert: approvedSummary.legitimate_variants_to_insert,
          rejected_rows: approvedSummary.conflicting_duplicates + approvedSummary.database_matches + approvedSummary.possible_false_positives,
          review_only_rows: approvedSummary.rejected_rows_by_sheet.Equipment + approvedSummary.rejected_rows_by_sheet.Taxonomy,
        },
        checks: validationChecks,
      },
      rows: [],
      warnings: [],
      errors: validationErrors,
    };
    writeAuditFiles(resolvedAuditPath, resolvedSummaryPath, audit);
    throw new Error(validationErrors.join("\n"));
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Database connection unavailable: missing Supabase URL or service role key.");
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const connectionProbe = await supabase.from("plants").select("id").limit(1);
  if (connectionProbe.error) {
    throw new Error(`Database connection unavailable: ${connectionProbe.error.message}`);
  }

  const liveDsn = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.POSTGRES_URL || "";
  const canUseTransaction = !validateOnly && liveDsn.trim() !== "";
  const useRestWrites = !validateOnly && !canUseTransaction && (sampleSize > 0 || allowRestLive);
  let pgClient: PgClient | null = null;

  if (canUseTransaction) {
    pgClient = new PgClient({
      connectionString: liveDsn,
      ssl: liveDsn.includes("supabase.co") ? { rejectUnauthorized: false } : undefined,
    });
    await pgClient.connect();
    await pgClient.query("begin");
  }

  const allRows: AuditRow[] = [];
  const insertedByWorksheet: Record<string, number> = {};
  const matchedByWorksheet: Record<string, number> = {};
  const warnings: string[] = [];
  const errors: string[] = [];
  let attemptedRows = 0;
  let inserted = 0;
  let matchedExisting = 0;
  let skipped = 0;
  let unexpectedDuplicates = 0;
  let protectedValuesNotOverwritten = 0;
  let rolledBack = 0;
  const createdRowIds: Array<{ table: string; id: string }> = [];
  const startedInsertTables = new Set<string>();

  const countInsert = (worksheet: string) => {
    inserted += 1;
    insertedByWorksheet[worksheet] = (insertedByWorksheet[worksheet] || 0) + 1;
  };
  const countMatch = (worksheet: string) => {
    matchedExisting += 1;
    matchedByWorksheet[worksheet] = (matchedByWorksheet[worksheet] || 0) + 1;
  };

  if (liveSampleMode && sampleSelection && sampleSelectionKeys) {
    const resolvedSelection = new Map<string, { worksheet: string; rowNumber: number }>();
    for (const [key, selection] of sampleSelection.entries()) {
      resolvedSelection.set(key, selection);
      if (resolvedSelection.size >= sampleSize) break;
    }

    if (resolvedSelection.size < sampleSize) {
      for (const worksheet of importableWorksheetOrder) {
        const rows = workbook.rowsBySheet[worksheet] || [];
        for (let index = 0; index < rows.length && resolvedSelection.size < sampleSize; index += 1) {
          const rowNumber = index + 2;
          if (!isSafeApprovedRow(worksheet, rowNumber, decisionMap)) continue;
          const key = `${worksheet}#${rowNumber}`;
          if (resolvedSelection.has(key)) continue;
          resolvedSelection.set(key, { worksheet, rowNumber });
        }
      }
    }

    sampleSelectionKeys = new Set(resolvedSelection.keys());
    const sampleBackupRows = Array.from(resolvedSelection.entries()).map(([key, selection]) => {
      const row = workbook.rowsBySheet[selection.worksheet][selection.rowNumber - 2];
      const plan = worksheetPlan(selection.worksheet);
      return {
        worksheet: selection.worksheet,
        row_number: selection.rowNumber,
        source_id: sourceIdForRow(row, selection.worksheet, selection.rowNumber),
        target_table: plan.kind === "plants" ? "plants" : plan.kind === "suppliers" ? "suppliers" : plan.kind === "products" ? "products" : "estimate_labor_unit_defaults",
        normalized_key: dbKeyForRow(selection.worksheet, row),
        final_action: decisionMap.get(`${selection.worksheet}#${selection.rowNumber}`)?.final_action || decisionMap.get(`${selection.worksheet}#${sourceIdForRow(row, selection.worksheet, selection.rowNumber)}`)?.final_action || "SAFE_NEW_RECORD",
      };
    });
    writeFileSync(
      resolveProjectPath(sampleBackupPath),
      `${JSON.stringify({
        metadata: {
          workbook_path: workbookPath,
          workbook_fingerprint_sha256: workbookFingerprint,
          decision_file: decisionFilePath,
          company_id: companyId,
          sample_size: sampleSize,
          selected_rows: sampleBackupRows.length,
          created_at: new Date().toISOString(),
        },
        selected_rows: sampleBackupRows,
      }, null, 2)}\n`,
      "utf8",
    );
    if (sampleBackupRows.length < sampleSize) {
      warnings.push(`Sample mode requested ${sampleSize} rows, but only ${sampleBackupRows.length} safe non-existing rows were available after database filtering.`);
    }
    if (!sampleBackupRows.some((row) => row.worksheet === "Equipment")) {
      warnings.push("No safe-approved Equipment rows exist in the workbook, so the controlled sample omits Equipment.");
    }
  }

  if (liveSampleMode && sampleSelection) {
    warnings.push(`Sample mode selected ${sampleSelection.size} approved rows from the workbook; no Equipment rows were eligible because the approved workbook classifies all Equipment rows as review-only.`);
  }

  const currentDecisionByRow = (worksheet: string, rowNumber: number, sourceId: string) => decisionMap.get(`${worksheet}#${rowNumber}`) || decisionMap.get(`${worksheet}#${sourceId}`);

  const buildLiveInsert = (worksheet: string, row: WorkbookRow) => {
    if (worksheet === "Plants") {
      return { table: "plants", payload: planPlantMasterInsert(row) };
    }
    if (worksheet === "Plant_Variants") {
      return { table: "plants", payload: planPlantVariantInsert(row) };
    }
    if (worksheet === "Suppliers") {
      return { table: "suppliers", payload: planSupplierInsert(row) };
    }
    if (worksheet === "Bulk_Materials") {
      return { table: "products", payload: planProductInsert(row, "Bulk Materials") };
    }
    if (worksheet === "Hardscape") {
      return { table: "products", payload: planProductInsert(row, "Hardscape") };
    }
    if (worksheet === "Irrigation") {
      return { table: "products", payload: planProductInsert(row, "Irrigation") };
    }
    if (worksheet === "Lighting") {
      return { table: "products", payload: planProductInsert(row, "Landscape Lighting") };
    }
    if (worksheet === "Labor_Activities" || worksheet === "Pricing_Library_Import") {
      return { table: "estimate_labor_unit_defaults", payload: planPricingInsert(row, worksheet) };
    }
    return null;
  };

  const insertLiveRow = async (table: string, payload: Record<string, unknown>) => {
    if (!pgClient) throw new Error("Live transaction client is unavailable.");
    const columns = Object.keys(payload);
    const values = columns.map((column) => payload[column]);
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
    const sql = `insert into public.${table} (${columns.join(", ")}) values (${placeholders}) returning id`;
    const result = await pgClient.query(sql, values);
    return String(result.rows[0]?.id || "");
  };

  const insertLiveRowRest = async (table: string, payload: Record<string, unknown>) => {
    const result = await supabase.from(table).insert(payload).select("id").single();
    if (result.error) throw new Error(describeError(result.error));
    return String(result.data?.id || "");
  };

  const deleteLiveRowRest = async (table: string, id: string) => {
    const result = await supabase.from(table).delete().eq("id", id);
    if (result.error) throw new Error(describeError(result.error));
  };

  const naturalKeyExists = async (table: string, row: WorkbookRow) => {
    if (table === "plants") {
      const botanicalName = firstRowValue(row, "botanical_display_name", "botanical_name", "scientific_name", "latin_name") || [firstRowValue(row, "botanical_genus"), firstRowValue(row, "botanical_species")].filter(Boolean).join(" ");
      const category = firstRowValue(row, "plant_group", "item_group", "subcategory", "category") || null;
      const sizeSpecification = firstRowValue(row, "container_size", "specification", "size", "size_specification", "dimension", "grade", "type", "model") || null;
      let query = supabase
        .from("plants")
        .select("id")
        .eq("common_name", firstRowValue(row, "common_name", "item_name", "name"));
      query = botanicalName ? query.eq("botanical_name", botanicalName) : query.is("botanical_name", null);
      query = category ? query.eq("category", category) : query.is("category", null);
      query = sizeSpecification ? query.eq("container_size", sizeSpecification) : query.is("container_size", null);
      const { data, error } = await query.limit(1);
      if (error) throw error;
      return data.length > 0 ? data[0].id : null;
    }
    if (table === "suppliers") {
      const { data, error } = await supabase.from("suppliers").select("id").eq("supplier_name", firstRowValue(row, "supplier_name", "name", "vendor_name")).limit(1);
      if (error) throw error;
      return data.length > 0 ? data[0].id : null;
    }
    if (table === "products") {
      const manufacturer = firstRowValue(row, "manufacturer", "supplier_name", "brand", "vendor");
      const productName = firstRowValue(row, "product_name", "equipment_name", "item_name", "material_name", "name", "display_name", "title");
      const category = firstRowValue(row, "category", "class", "type");
      const subcategory = firstRowValue(row, "subcategory", "subcategory_name", "group_name", "family");
      const unit = firstRowValue(row, "unit", "unit_of_measure", "uom", "measure_unit");
      const { data, error } = await supabase.from("products").select("id").eq("manufacturer", manufacturer || null).eq("product_name", productName).eq("category", category || null).eq("subcategory", subcategory || null).eq("unit_of_measure", unit || null).limit(1);
      if (error) throw error;
      return data.length > 0 ? data[0].id : null;
    }
    const estimateType = firstRowValue(row, "category", "estimate_type", "taxonomy_type") || "Residential Landscape";
    const service = normalizeText(firstRowValue(row, "item_name", "service", "name", "product_name", "activity_name"));
    const description = normalizeText(firstRowValue(row, "botanical_or_manufacturer", "manufacturer", "supplier_name", "description"));
    const specification = normalizeText(firstRowValue(row, "specification", "size", "dimension", "grade", "type", "model"));
    const unit = normalizeText(firstRowValue(row, "unit", "unit_of_measure", "uom"));
    const { data, error } = await supabase
      .from("estimate_labor_unit_defaults")
      .select("id")
      .eq("estimate_type", estimateType)
      .eq("normalized_service", service)
      .eq("normalized_description", description)
      .eq("normalized_specification", specification)
      .eq("normalized_unit", unit)
      .limit(1);
    if (error) throw error;
    return data.length > 0 ? data[0].id : null;
  };

  const processRow = async (worksheet: string, row: WorkbookRow, rowNumber: number) => {
    const sourceId = sourceIdForRow(row, worksheet, rowNumber);
    const decision = currentDecisionByRow(worksheet, rowNumber, sourceId);
    const normalizedKey = dbKeyForRow(worksheet, row);
    const plan = worksheetPlan(worksheet);

    if (sampleSelectionKeys && !sampleSelectionKeys.has(`${worksheet}#${rowNumber}`)) {
      return;
    }

    if (plan.kind === "skip") {
      skipped += 1;
      allRows.push({
        worksheet,
        row_number: rowNumber,
        source_id: sourceId,
        database_table: null,
        database_record_id: null,
        action: "SKIPPED_UNSUPPORTED_WORKSHEET",
        normalized_key: normalizedKey,
        reason: plan.reason,
      });
      return;
    }

    attemptedRows += 1;

    if (plan.kind === "review_only") {
      skipped += 1;
      allRows.push({
        worksheet,
        row_number: rowNumber,
        source_id: sourceId,
        database_table: null,
        database_record_id: null,
        action: "SKIPPED_REVIEW_ONLY",
        normalized_key: normalizedKey,
        reason: plan.reason,
      });
      return;
    }

    if (decision?.final_action === "USE_MATCHING_RECORD") {
      if (validateOnly) {
        skipped += 1;
        allRows.push({
          worksheet,
          row_number: rowNumber,
          source_id: sourceId,
          database_table: worksheet === "Plants" ? "plants" : worksheet === "Suppliers" ? "suppliers" : "estimate_labor_unit_defaults",
          database_record_id: null,
          action: "PLANNED_MATCH_EXISTING",
          normalized_key: normalizedKey,
          reason: decision.reason,
        });
        return;
      }

      const databaseTable = plan.kind === "plants" || plan.kind === "plant_variants"
        ? "plants"
        : plan.kind === "suppliers"
          ? "suppliers"
          : "estimate_labor_unit_defaults";
      const databaseRecordId = await naturalKeyExists(databaseTable, row);
      if (databaseRecordId) {
        countMatch(worksheet);
        allRows.push({
          worksheet,
          row_number: rowNumber,
          source_id: sourceId,
          database_table: databaseTable,
          database_record_id: databaseRecordId,
          action: "MATCH_EXISTING",
          normalized_key: normalizedKey,
          reason: decision.reason,
        });
      } else {
        skipped += 1;
        unexpectedDuplicates += 1;
        allRows.push({
          worksheet,
          row_number: rowNumber,
          source_id: sourceId,
          database_table: databaseTable,
          database_record_id: null,
          action: "SKIPPED_UNEXPECTED_DUPLICATE",
          normalized_key: normalizedKey,
          reason: "Approved decision said to use existing, but no matching record existed at validation time.",
        });
      }
      return;
    }

    const databaseTable = plan.kind === "plants" || plan.kind === "plant_variants"
      ? "plants"
      : plan.kind === "suppliers"
        ? "suppliers"
        : "estimate_labor_unit_defaults";

    if (validateOnly) {
      skipped += 1;
      allRows.push({
        worksheet,
        row_number: rowNumber,
        source_id: sourceId,
        database_table: databaseTable,
        database_record_id: null,
        action: decision?.final_action === "KEEP_AS_VARIANT" ? "PLANNED_VARIANT_INSERT" : "PLANNED_INSERT",
        normalized_key: normalizedKey,
        reason: decision?.reason || "Safe new record from approved dry run.",
      });
      return;
    }

    const existingId = await naturalKeyExists(databaseTable, row);
    if (existingId) {
      countMatch(worksheet);
      skipped += 1;
      protectedValuesNotOverwritten += 1;
      allRows.push({
        worksheet,
        row_number: rowNumber,
        source_id: sourceId,
        database_table: databaseTable,
        database_record_id: existingId,
        action: "SKIPPED_EXISTING",
        normalized_key: normalizedKey,
        reason: "A matching record already exists in LandscapeOS.",
      });
      return;
    }

    const liveInsert = buildLiveInsert(worksheet, row);
    if (!liveInsert) {
      skipped += 1;
      allRows.push({
        worksheet,
        row_number: rowNumber,
        source_id: sourceId,
        database_table: null,
        database_record_id: null,
        action: "SKIPPED_UNSUPPORTED",
        normalized_key: normalizedKey,
        reason: "This worksheet is review-only in the current schema.",
      });
      return;
    }

    const insertedId = canUseTransaction ? await insertLiveRow(liveInsert.table, liveInsert.payload) : await insertLiveRowRest(liveInsert.table, liveInsert.payload);
    if (useRestWrites) {
      createdRowIds.push({ table: liveInsert.table, id: insertedId });
    }
    countInsert(worksheet);
    allRows.push({
      worksheet,
      row_number: rowNumber,
      source_id: sourceId,
      database_table: liveInsert.table,
      database_record_id: insertedId,
      action: decision?.final_action === "KEEP_AS_VARIANT" ? "INSERT_VARIANT" : "INSERT_NEW",
      normalized_key: normalizedKey,
      reason: decision?.reason || "Inserted as a new record from the approved workbook.",
    });
  };

  let transactionStatus: AuditReport["transaction_status"] = validateOnly ? "validation_only" : "committed";

  try {
    for (const [worksheet, rows] of Object.entries(workbook.rowsBySheet)) {
      if (worksheetFilter && !worksheetFilter.has(worksheet)) continue;
      for (let index = 0; index < rows.length; index += 1) {
        const rowNumber = index + 2;
        if (rowStart !== null && rowNumber < rowStart) continue;
        if (rowEnd !== null && rowNumber > rowEnd) continue;
        await processRow(worksheet, rows[index], rowNumber);
      }
    }

    if (!validateOnly && canUseTransaction) {
      await pgClient!.query("commit");
    }
  } catch (error) {
    transactionStatus = "rolled_back";
    errors.push(error instanceof Error ? error.message : String(error));
    if (useRestWrites) {
      for (let index = createdRowIds.length - 1; index >= 0; index -= 1) {
        const createdRow = createdRowIds[index];
        await deleteLiveRowRest(createdRow.table, createdRow.id).catch(() => undefined);
      }
      rolledBack = 1;
    }
    if (pgClient && canUseTransaction) {
      rolledBack = 1;
      await pgClient.query("rollback");
    }
    throw new Error(describeError(error));
  } finally {
    if (pgClient) {
      await pgClient.end().catch(() => undefined);
    }
  }

  const finishTimestamp = new Date().toISOString();
  const audit: AuditReport = {
    metadata: {
      workbook_path: workbookPath,
      workbook_fingerprint_sha256: workbookFingerprint,
      decision_file: decisionFilePath,
      decision_file_fingerprint_sha256: fingerprintFile(resolvedDecisionPath),
      company_id: companyId,
      validate_only: validateOnly,
      start_timestamp: startTimestamp,
      finish_timestamp: finishTimestamp,
    },
    transaction_status: transactionStatus,
    counts: {
      attempted: attemptedRows,
      inserted: validateOnly ? 0 : inserted,
      matched_existing: validateOnly ? 0 : matchedExisting,
      skipped,
      failed: errors.length,
      rolled_back: rolledBack,
      unexpected_duplicates: unexpectedDuplicates,
      protected_values_not_overwritten: protectedValuesNotOverwritten,
      inserted_by_worksheet: validateOnly ? {} : insertedByWorksheet,
      matched_by_worksheet: validateOnly ? {} : matchedByWorksheet,
    },
    validation: {
      approved_summary: approvedSummary,
      planned_summary: {
        safe_new_records: approvedSummary.safe_new_records,
        use_existing_records: approvedSummary.records_to_use_existing,
        legitimate_variants_to_insert: approvedSummary.legitimate_variants_to_insert,
        rejected_rows: approvedSummary.conflicting_duplicates + approvedSummary.database_matches + approvedSummary.possible_false_positives,
        review_only_rows: approvedSummary.rejected_rows_by_sheet.Equipment + approvedSummary.rejected_rows_by_sheet.Taxonomy,
      },
      checks: validationChecks,
    },
    rows: allRows,
    warnings,
    errors,
  };

  writeAuditFiles(resolvedAuditPath, resolvedSummaryPath, audit);

  if (!validateOnly && !canUseTransaction && !useRestWrites) {
    throw new Error("Live import is guarded but no transaction DSN was provided. Run with --validate-only or provide DATABASE_URL before live execution.");
  }

  console.log(JSON.stringify({ auditPath, summaryPath, transaction_status: audit.transaction_status, counts: audit.counts }, null, 2));
}

main().catch((error) => {
  const auditPath = defaultAuditPath;
  const summaryPath = defaultSummaryPath;
  const failureAudit: AuditReport = {
    metadata: {
      workbook_path: workbookPath,
      workbook_fingerprint_sha256: existsSync(workbookPath) ? fingerprintFile(workbookPath) : "",
      decision_file: defaultDecisionPath,
      decision_file_fingerprint_sha256: existsSync(resolveProjectPath(defaultDecisionPath)) ? fingerprintFile(resolveProjectPath(defaultDecisionPath)) : "",
      company_id: "",
      validate_only: true,
      start_timestamp: new Date().toISOString(),
      finish_timestamp: new Date().toISOString(),
    },
    transaction_status: "rolled_back",
    counts: {
      attempted: 0,
      inserted: 0,
      matched_existing: 0,
      skipped: 0,
      failed: 1,
      rolled_back: 1,
      unexpected_duplicates: 0,
      protected_values_not_overwritten: 0,
      inserted_by_worksheet: {},
      matched_by_worksheet: {},
    },
    validation: {
      approved_summary: {
        workbook_rows_by_sheet: {},
        accepted_rows_by_sheet: {},
        rejected_rows_by_sheet: {},
        duplicate_rows_total: 0,
        exact_duplicates: 0,
        legitimate_variants: 0,
        conflicting_duplicates: 0,
        database_matches: 0,
        possible_false_positives: 0,
        records_needing_pricing_review: 0,
        records_needing_specification_review: 0,
        records_needing_production_review: 0,
        records_safe_to_insert: 0,
        safe_new_records: 0,
        records_to_use_existing: 0,
        legitimate_variants_to_insert: 0,
        aliases_to_preserve: 0,
        records_to_rename: 0,
        records_to_reject: 0,
        records_requiring_manual_review: 0,
        unresolved_conflicts: 0,
      },
      planned_summary: {
        safe_new_records: 0,
        use_existing_records: 0,
        legitimate_variants_to_insert: 0,
        rejected_rows: 0,
        review_only_rows: 0,
      },
      checks: [],
    },
    rows: [],
    warnings: [],
    errors: [error instanceof Error ? error.message : String(error)],
  };
  writeAuditFiles(auditPath, summaryPath, failureAudit);
  console.error(`Workbook import failed: ${describeError(error)}`);
  process.exitCode = 1;
});
