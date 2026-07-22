export type EstimateType =
  | "Residential Landscape"
  | "Commercial Landscape"
  | "Snow Removal"
  | "Mowing"
  | "Irrigation";

export type StoredEstimateType = EstimateType | "Landscape";

export const estimateTypes: EstimateType[] = [
  "Commercial Landscape",
  "Irrigation",
  "Mowing",
  "Residential Landscape",
  "Snow Removal",
];

export const defaultEstimateType: EstimateType = "Residential Landscape";

export const estimateTypeDescriptions: Record<EstimateType, string> = {
  "Residential Landscape": "Installation, hardscape, planting, drainage for residential properties",
  "Commercial Landscape": "Commercial landscape improvements, site packages, and multi-property work",
  "Snow Removal": "Per-push, hourly, seasonal snow services",
  Mowing: "Recurring lawn service programs",
  Irrigation: "Installations, repairs, startup, winterization",
};

export function isEstimateType(value: string | null | undefined): value is EstimateType {
  return estimateTypes.includes(value as EstimateType);
}

export function normalizeEstimateType(value: string | null | undefined): EstimateType {
  if (isEstimateType(value)) return value;
  if (value === "Landscape") return "Residential Landscape";
  return "Residential Landscape";
}

export function displayEstimateType(value: string | null | undefined): string {
  if (!value) return defaultEstimateType;
  if (value === "Landscape") return "Residential Landscape";
  return value;
}

export function isLegacyLandscapeType(value: string | null | undefined): value is "Landscape" {
  return value === "Landscape";
}