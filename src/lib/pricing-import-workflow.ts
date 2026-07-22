import { randomUUID } from "node:crypto";
import * as XLSX from "xlsx";
import { createServerSupabaseClient } from "@/lib/supabase-server";
import { estimateTypes } from "@/lib/estimate-types";
import type { Database } from "@/types/database.generated";
import {
  PRICING_IMPORT_MAX_FILE_BYTES,
  PRICING_IMPORT_MAX_ROWS,
  pricingImportAcceptedExtensions,
  pricingImportAcceptedMimeTypes,
  pricingImportFieldLabels,
  type PricingImportColumnMapping,
  type PricingImportField,
  type PricingImportOptions,
} from "@/lib/pricing-import-types";

export type PricingImportIssue = {
  level: "error" | "warning";
  code: string;
  message: string;
};

export type PricingImportAction = "insert" | "update" | "skip";

export type PricingImportRowOutcome = {
  rowNumber: number;
  action: PricingImportAction;
  issues: PricingImportIssue[];
  normalizedKey: string;
  existingId: string | null;
  itemCode: string;
  payload: Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Insert"];
};

export type PricingImportSummary = {
  rowsProcessed: number;
  rowsValidated: number;
  rowsImported: number;
  rowsUpdated: number;
  duplicatesSkipped: number;
  rowsRejected: number;
};

export type PricingImportDryRunResult = {
  importId: string;
  dryRun: boolean;
  detectedColumns: string[];
  sampleRows: Record<string, string>[];
  mapping: PricingImportColumnMapping;
  rowOutcomes: PricingImportRowOutcome[];
  summary: PricingImportSummary;
  errorReportCsv: string;
};

export type PricingImportConfirmResult = {
  importId: string;
  dryRun: false;
  summary: PricingImportSummary;
  rowOutcomes: Array<Omit<PricingImportRowOutcome, "payload">>;
  errorReportCsv: string;
};

type ExistingPricingRow = Pick<
  Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Row"],
  | "id"
  | "item_code"
  | "estimate_type"
  | "service"
  | "description"
  | "specification"
  | "unit"
  | "active"
>;

function normalizeString(value: unknown): string {
  return String(value ?? "").trim();
}

function normalizeToken(value: unknown): string {
  return normalizeString(value).replace(/\s+/g, " ").toLowerCase();
}

function normalizeHeader(value: string): string {
  return normalizeToken(value).replace(/[^a-z0-9]+/g, "_");
}

function toNullableString(value: unknown): string | null {
  const text = normalizeString(value);
  return text ? text : null;
}

function parseBoolean(value: unknown): boolean {
  const normalized = normalizeToken(value);
  return ["true", "1", "yes", "y", "active"].includes(normalized);
}

function parseOptionalNumber(value: unknown): number | null {
  const text = normalizeString(value);
  if (!text) return null;
  const parsed = Number(text.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeEstimateType(value: unknown): string {
  const incoming = normalizeString(value);
  if (!incoming) return "";
  const matched = estimateTypes.find((entry) => normalizeToken(entry) === normalizeToken(incoming));
  return matched ?? incoming;
}

function normalizePricingStatus(value: unknown): string {
  const normalized = normalizeToken(value);
  if (normalized === "active") return "Active";
  if (normalized === "inactive") return "Inactive";
  return "Needs Review";
}

function buildDuplicateKey(input: {
  estimate_type: string;
  service: string;
  description: string | null;
  specification: string | null;
  unit: string;
}): string {
  return [
    normalizeToken(input.estimate_type),
    normalizeToken(input.service),
    normalizeToken(input.description),
    normalizeToken(input.specification),
    normalizeToken(input.unit),
  ].join("||");
}

const fieldAliases: Record<PricingImportField, string[]> = {
  item_code: ["item code", "item_code", "code", "sku"],
  estimate_type: ["estimate type", "estimate_type", "division", "type"],
  service: ["service", "product", "item", "name"],
  description: ["description", "desc"],
  specification: ["specification", "spec", "size"],
  unit: ["unit", "uom"],
  unit_price: ["unit price", "price", "sell price", "sell_price"],
  material_cost_per_unit: ["material cost", "material_cost_per_unit", "cost"],
  labor_hours_per_unit: ["labor hours", "labor_hours_per_unit", "hours"],
  labor_rate: ["labor rate", "labor_rate"],
  equipment_cost_per_unit: ["equipment cost", "equipment_cost_per_unit"],
  supplier: ["supplier", "vendor"],
  manufacturer: ["manufacturer", "brand"],
  active: ["active", "enabled", "is_active"],
  favorite: ["favorite", "favourite", "starred"],
  pricing_status: ["pricing status", "pricing_status", "status"],
};

export function suggestColumnMapping(columns: string[]): PricingImportColumnMapping {
  const mapping: PricingImportColumnMapping = {};
  const normalized = columns.map((column) => ({ raw: column, normalized: normalizeHeader(column) }));

  for (const field of Object.keys(fieldAliases) as PricingImportField[]) {
    const aliases = fieldAliases[field].map((alias) => normalizeHeader(alias));
    const match = normalized.find((entry) => aliases.includes(entry.normalized));
    if (match) mapping[field] = match.raw;
  }

  return mapping;
}

function readWorkbookRows(buffer: Buffer): Record<string, unknown>[] {
  const workbook = XLSX.read(buffer, { type: "buffer", raw: false, cellDates: false });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new Error("Spreadsheet has no sheets.");
  }

  const sheet = workbook.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
}

function detectColumns(rows: Record<string, unknown>[]): string[] {
  const set = new Set<string>();
  for (const row of rows.slice(0, 200)) {
    for (const key of Object.keys(row)) {
      if (normalizeString(key)) set.add(key);
    }
  }
  return Array.from(set);
}

function validateExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return pricingImportAcceptedExtensions.some((extension) => lower.endsWith(extension));
}

export function validateImportFileMeta(fileName: string, mimeType: string, sizeBytes: number): string[] {
  const errors: string[] = [];
  if (!validateExtension(fileName)) {
    errors.push("Unsupported file extension. Allowed: .xlsx, .xls, .csv.");
  }
  if (!pricingImportAcceptedMimeTypes.includes(mimeType as (typeof pricingImportAcceptedMimeTypes)[number])) {
    errors.push("Unsupported MIME type for spreadsheet import.");
  }
  if (sizeBytes > PRICING_IMPORT_MAX_FILE_BYTES) {
    errors.push(`File exceeds ${Math.floor(PRICING_IMPORT_MAX_FILE_BYTES / (1024 * 1024))}MB limit.`);
  }
  return errors;
}

function toCsvCell(value: string): string {
  if (value.includes(",") || value.includes("\n") || value.includes("\"")) {
    return `"${value.replace(/\"/g, '""')}"`;
  }
  return value;
}

function buildErrorReportCsv(rowOutcomes: PricingImportRowOutcome[]): string {
  const lines = ["row,action,level,code,message,item_code"];
  for (const row of rowOutcomes) {
    for (const issue of row.issues) {
      lines.push([
        String(row.rowNumber),
        row.action,
        issue.level,
        issue.code,
        toCsvCell(issue.message),
        toCsvCell(row.itemCode),
      ].join(","));
    }
  }
  return lines.join("\n");
}

function buildInsertPayload(
  mapped: Record<PricingImportField, unknown>,
  index: number,
): Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Insert"] {
  const estimateType = normalizeEstimateType(mapped.estimate_type);
  const service = normalizeString(mapped.service);
  const description = toNullableString(mapped.description);
  const specification = toNullableString(mapped.specification);
  const unit = normalizeString(mapped.unit) || "each";

  const materialCost = parseOptionalNumber(mapped.material_cost_per_unit) ?? 0;
  const laborHours = parseOptionalNumber(mapped.labor_hours_per_unit) ?? 0;
  const laborRate = parseOptionalNumber(mapped.labor_rate) ?? 0;
  const equipmentCost = parseOptionalNumber(mapped.equipment_cost_per_unit) ?? 0;

  const explicitUnitPrice = parseOptionalNumber(mapped.unit_price);
  const unitPrice = explicitUnitPrice ?? materialCost + laborHours * laborRate + equipmentCost;

  const itemCode = normalizeString(mapped.item_code) || `IMP-${Date.now()}-${index + 1}`;

  return {
    item_code: itemCode,
    estimate_type: estimateType,
    service,
    description,
    specification,
    unit,
    unit_price: unitPrice,
    material_cost_per_unit: materialCost,
    labor_hours_per_unit: laborHours,
    labor_rate: laborRate,
    equipment_cost_per_unit: equipmentCost,
    supplier: toNullableString(mapped.supplier),
    manufacturer: toNullableString(mapped.manufacturer),
    active: parseBoolean(mapped.active) || true,
    is_active: parseBoolean(mapped.active) || true,
    favorite: parseBoolean(mapped.favorite),
    pricing_status: normalizePricingStatus(mapped.pricing_status),
    pricing_reviewed_at: null,
    usage_count: 0,
  };
}

function validateMappedRow(
  payload: Database["public"]["Tables"]["estimate_labor_unit_defaults"]["Insert"],
): PricingImportIssue[] {
  const issues: PricingImportIssue[] = [];

  if (!payload.estimate_type) {
    issues.push({ level: "error", code: "MISSING_ESTIMATE_TYPE", message: "Estimate Type is required." });
  }

  if (!payload.service) {
    issues.push({ level: "error", code: "MISSING_SERVICE", message: "Service is required." });
  }

  if (!payload.unit) {
    issues.push({ level: "error", code: "MISSING_UNIT", message: "Unit is required." });
  }

  const allowedEstimateType = estimateTypes.some((entry) => normalizeToken(entry) === normalizeToken(payload.estimate_type));
  if (!allowedEstimateType) {
    issues.push({
      level: "warning",
      code: "ESTIMATE_TYPE_NON_STANDARD",
      message: `Estimate Type \"${payload.estimate_type}\" is not one of the standard estimate types.`,
    });
  }

  return issues;
}

function summarize(outcomes: PricingImportRowOutcome[]): PricingImportSummary {
  return {
    rowsProcessed: outcomes.length,
    rowsValidated: outcomes.filter((row) => !row.issues.some((issue) => issue.level === "error")).length,
    rowsImported: outcomes.filter((row) => row.action === "insert" && !row.issues.some((issue) => issue.level === "error")).length,
    rowsUpdated: outcomes.filter((row) => row.action === "update" && !row.issues.some((issue) => issue.level === "error")).length,
    duplicatesSkipped: outcomes.filter((row) => row.action === "skip").length,
    rowsRejected: outcomes.filter((row) => row.issues.some((issue) => issue.level === "error")).length,
  };
}

function parseOptions(value: Partial<PricingImportOptions> | undefined): PricingImportOptions {
  return {
    duplicateStrategy: value?.duplicateStrategy === "update" ? "update" : "skip",
    exactMatchStrategy: value?.exactMatchStrategy === "update" ? "update" : "skip",
  };
}

function mapRowByColumns(
  row: Record<string, unknown>,
  mapping: PricingImportColumnMapping,
): Record<PricingImportField, unknown> {
  const out = {} as Record<PricingImportField, unknown>;
  for (const field of Object.keys(pricingImportFieldLabels) as PricingImportField[]) {
    const column = mapping[field];
    out[field] = column ? row[column] : "";
  }
  return out;
}

export async function runPricingImportDryRun(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileBuffer: Buffer;
  mapping?: PricingImportColumnMapping;
  options?: Partial<PricingImportOptions>;
}): Promise<PricingImportDryRunResult> {
  const fileErrors = validateImportFileMeta(input.fileName, input.mimeType, input.sizeBytes);
  if (fileErrors.length) {
    throw new Error(fileErrors.join(" "));
  }

  const rows = readWorkbookRows(input.fileBuffer);
  if (!rows.length) {
    throw new Error("Spreadsheet contains no rows.");
  }

  if (rows.length > PRICING_IMPORT_MAX_ROWS) {
    throw new Error(`Spreadsheet exceeds ${PRICING_IMPORT_MAX_ROWS} row limit.`);
  }

  const detectedColumns = detectColumns(rows);
  const mapping = { ...suggestColumnMapping(detectedColumns), ...(input.mapping || {}) };
  const options = parseOptions(input.options);

  const supabase = createServerSupabaseClient();
  const { data: existingRows, error: existingError } = await supabase
    .from("estimate_labor_unit_defaults")
    .select("id,item_code,estimate_type,service,description,specification,unit,active")
    .eq("active", true);

  if (existingError) {
    throw new Error(`Failed loading existing pricing library rows: ${existingError.message}`);
  }

  const byCode = new Map<string, ExistingPricingRow>();
  const byKey = new Map<string, ExistingPricingRow[]>();

  for (const row of (existingRows || []) as ExistingPricingRow[]) {
    byCode.set(normalizeToken(row.item_code), row);
    const key = buildDuplicateKey({
      estimate_type: row.estimate_type,
      service: row.service,
      description: row.description,
      specification: row.specification,
      unit: row.unit,
    });
    const list = byKey.get(key) || [];
    list.push(row);
    byKey.set(key, list);
  }

  const seenUploadKeys = new Set<string>();
  const rowOutcomes: PricingImportRowOutcome[] = [];

  rows.forEach((row, index) => {
    const mapped = mapRowByColumns(row, mapping);
    const payload = buildInsertPayload(mapped, index);
    const issues = validateMappedRow(payload);

    const normalizedKey = buildDuplicateKey({
      estimate_type: payload.estimate_type,
      service: payload.service,
      description: payload.description ?? null,
      specification: payload.specification ?? null,
      unit: payload.unit,
    });

    const codeMatch = byCode.get(normalizeToken(payload.item_code));
    const keyMatches = byKey.get(normalizedKey) || [];

    let action: PricingImportAction = "insert";
    let existingId: string | null = null;

    if (seenUploadKeys.has(normalizedKey)) {
      issues.push({
        level: "warning",
        code: "DUPLICATE_IN_FILE",
        message: "Duplicate row detected in uploaded file; only one row should be imported.",
      });
    }

    if (codeMatch) {
      existingId = codeMatch.id;
      if (options.exactMatchStrategy === "update") {
        action = "update";
        issues.push({ level: "warning", code: "EXACT_MATCH_UPDATE", message: "Exact item code match will update existing row." });
      } else {
        action = "skip";
        issues.push({ level: "warning", code: "EXACT_MATCH_SKIP", message: "Exact item code match will be skipped." });
      }
    } else if (keyMatches.length > 0) {
      existingId = keyMatches[0].id;
      if (options.duplicateStrategy === "update") {
        action = "update";
        issues.push({ level: "warning", code: "DUPLICATE_UPDATE", message: "Normalized duplicate will update existing row." });
      } else {
        action = "skip";
        issues.push({ level: "warning", code: "DUPLICATE_SKIP", message: "Normalized duplicate will be skipped." });
      }
    }

    seenUploadKeys.add(normalizedKey);

    rowOutcomes.push({
      rowNumber: index + 2,
      action,
      issues,
      normalizedKey,
      existingId,
      itemCode: payload.item_code,
      payload,
    });
  });

  const summary = summarize(rowOutcomes);

  return {
    importId: randomUUID(),
    dryRun: true,
    detectedColumns,
    sampleRows: rows.slice(0, 8).map((entry) =>
      Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, normalizeString(value)])),
    ),
    mapping,
    rowOutcomes,
    summary,
    errorReportCsv: buildErrorReportCsv(rowOutcomes.filter((row) => row.issues.length > 0)),
  };
}

export async function runPricingImportConfirm(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fileBuffer: Buffer;
  mapping?: PricingImportColumnMapping;
  options?: Partial<PricingImportOptions>;
}): Promise<PricingImportConfirmResult> {
  const dryRun = await runPricingImportDryRun(input);
  const supabase = createServerSupabaseClient();

  const outcomes: PricingImportRowOutcome[] = [];

  for (const row of dryRun.rowOutcomes) {
    if (row.issues.some((issue) => issue.level === "error") || row.action === "skip") {
      outcomes.push(row);
      continue;
    }

    const nextIssues = [...row.issues];

    if (row.action === "update" && row.existingId) {
      const { error } = await supabase
        .from("estimate_labor_unit_defaults")
        .update({
          ...row.payload,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.existingId);

      if (error) {
        nextIssues.push({ level: "error", code: "UPDATE_FAILED", message: error.message });
      }
    }

    if (row.action === "insert") {
      const { error } = await supabase
        .from("estimate_labor_unit_defaults")
        .insert({
          ...row.payload,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

      if (error) {
        nextIssues.push({ level: "error", code: "INSERT_FAILED", message: error.message });
      }
    }

    outcomes.push({
      ...row,
      issues: nextIssues,
    });
  }

  const summary = summarize(outcomes);

  return {
    importId: dryRun.importId,
    dryRun: false,
    summary,
    rowOutcomes: outcomes.map((row) => ({
      rowNumber: row.rowNumber,
      action: row.action,
      issues: row.issues,
      normalizedKey: row.normalizedKey,
      existingId: row.existingId,
      itemCode: row.itemCode,
    })),
    errorReportCsv: buildErrorReportCsv(outcomes.filter((row) => row.issues.length > 0)),
  };
}
