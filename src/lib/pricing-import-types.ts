export const PRICING_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const PRICING_IMPORT_MAX_ROWS = 5000;

export const pricingImportAcceptedExtensions = [".xlsx", ".xls", ".csv"] as const;

export const pricingImportAcceptedMimeTypes = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/csv",
  "application/octet-stream",
] as const;

export type PricingImportField =
  | "item_code"
  | "estimate_type"
  | "service"
  | "description"
  | "specification"
  | "unit"
  | "unit_price"
  | "material_cost_per_unit"
  | "labor_hours_per_unit"
  | "labor_rate"
  | "equipment_cost_per_unit"
  | "supplier"
  | "manufacturer"
  | "active"
  | "favorite"
  | "pricing_status";

export const pricingImportFieldLabels: Record<PricingImportField, string> = {
  item_code: "Item Code",
  estimate_type: "Estimate Type",
  service: "Service",
  description: "Description",
  specification: "Specification",
  unit: "Unit",
  unit_price: "Unit Price",
  material_cost_per_unit: "Material Cost",
  labor_hours_per_unit: "Labor Hours",
  labor_rate: "Labor Rate",
  equipment_cost_per_unit: "Equipment Cost",
  supplier: "Supplier",
  manufacturer: "Manufacturer",
  active: "Active",
  favorite: "Favorite",
  pricing_status: "Pricing Status",
};

export type PricingImportColumnMapping = Partial<Record<PricingImportField, string>>;

export type PricingImportOptions = {
  duplicateStrategy: "skip" | "update";
  exactMatchStrategy: "skip" | "update";
};
