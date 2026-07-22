import { supabase } from "@/lib/supabase";
import { displayEstimateType, type StoredEstimateType } from "@/lib/estimate-types";

export type PrintableEstimateCustomer = {
  id: string | null;
  company_name: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
};

export type PrintableEstimateProperty = {
  id: string | null;
  property_name: string | null;
  service_address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  billing_address: string | null;
};

export type PrintableEstimateEmployee = {
  id: string | null;
  first_name: string | null;
  last_name: string | null;
};

export type PrintableEstimateSection = {
  id: string;
  section_name: string;
  sort_order: number;
};

export type PrintableEstimateLineItem = {
  id: string;
  estimate_id: string;
  category: string | null;
  service: string | null;
  description: string | null;
  specification: string | null;
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  line_revenue: number | null;
  customer_unit_price_visible: boolean | null;
  service_snapshot: string | null;
  specification_snapshot: string | null;
  sort_order: number;
  created_at: string | null;
};

export type PrintableEstimate = {
  id: string;
  customer_id: string | null;
  property_id: string | null;
  estimate_number: string | null;
  estimate_name: string | null;
  project_name: string | null;
  project_type: string | null;
  estimate_type: StoredEstimateType | null;
  estimate_date: string | null;
  valid_until: string | null;
  status: string;
  subtotal: number | null;
  total_price: number | null;
  overhead_amount: number | null;
  profit_amount: number | null;
  discount_amount: number | null;
  tax_amount: number | null;
  notes: string | null;
  customer_notes: string | null;
  terms_and_conditions: string | null;
  customers: PrintableEstimateCustomer | PrintableEstimateCustomer[] | null;
  properties: PrintableEstimateProperty | PrintableEstimateProperty[] | null;
  employees: PrintableEstimateEmployee | PrintableEstimateEmployee[] | null;
};

export type PrintableEstimateDocument = {
  estimate: PrintableEstimate;
  sections: PrintableEstimateSection[];
  items: PrintableEstimateLineItem[];
};

function normalizeSingleRelation<T>(relation: T | T[] | null): T | null {
  if (!relation) return null;
  return Array.isArray(relation) ? relation[0] || null : relation;
}

export function getPrintableEstimateTitle(estimate: PrintableEstimate) {
  return (estimate.estimate_name || estimate.project_name || "Untitled Estimate").trim();
}

export function getPrintableEstimateTypeLabel(estimateType: StoredEstimateType | null) {
  return displayEstimateType(estimateType || null);
}

export function getPrintableEstimateCustomerName(customer: PrintableEstimateCustomer | null) {
  if (!customer) return "No customer";
  return customer.company_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || "No customer";
}

export function getPrintableEstimatePropertyName(property: PrintableEstimateProperty | null) {
  return property?.property_name || "No property";
}

export async function loadPrintableEstimateDocument(estimateId: string) {
  const [estimateResult, sectionsResult, itemsResult] = await Promise.all([
    supabase
      .from("estimates")
      .select("id,customer_id,property_id,estimate_number,estimate_name,project_name,project_type,estimate_type,estimate_date,valid_until,status,subtotal,total_price,overhead_amount,profit_amount,discount_amount,tax_amount,notes,customer_notes,terms_and_conditions,customers(id,company_name,first_name,last_name,phone,email,address,city,state,zip_code),properties(id,property_name,service_address,city,state,zip_code,billing_address),employees!estimates_estimator_employee_id_fkey(id,first_name,last_name)")
      .eq("id", estimateId)
      .maybeSingle(),
    supabase.from("estimate_sections").select("id,section_name,sort_order").eq("estimate_id", estimateId).order("sort_order"),
    supabase.from("estimate_items").select("id,estimate_id,category,description,quantity,unit,unit_price,line_total,sort_order,created_at").eq("estimate_id", estimateId).order("sort_order"),
  ]);

  const queryError = estimateResult.error ?? sectionsResult.error ?? itemsResult.error;
  if (queryError) {
    return { data: null, error: queryError };
  }

  if (!estimateResult.data) {
    return { data: null, error: null };
  }

  const rawEstimate = estimateResult.data as unknown as PrintableEstimate;
  const estimate: PrintableEstimate = {
    ...rawEstimate,
    project_type: rawEstimate.project_type || null,
    estimate_type: rawEstimate.estimate_type || null,
    notes: rawEstimate.notes || null,
    overhead_amount: rawEstimate.overhead_amount === null || rawEstimate.overhead_amount === undefined ? null : Number(rawEstimate.overhead_amount),
    profit_amount: rawEstimate.profit_amount === null || rawEstimate.profit_amount === undefined ? null : Number(rawEstimate.profit_amount),
    tax_amount: rawEstimate.tax_amount === null || rawEstimate.tax_amount === undefined ? null : Number(rawEstimate.tax_amount),
    discount_amount: rawEstimate.discount_amount === null || rawEstimate.discount_amount === undefined ? null : Number(rawEstimate.discount_amount),
    customers: normalizeSingleRelation(rawEstimate.customers),
    properties: normalizeSingleRelation(rawEstimate.properties),
    employees: normalizeSingleRelation(rawEstimate.employees),
  };

  const sections = ((sectionsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    section_name: String(row.section_name || "Section"),
    sort_order: Number(row.sort_order || 0),
  }));

  const items = ((itemsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    estimate_id: String(row.estimate_id || estimateId),
    category: row.category ? String(row.category) : null,
    service: row.category ? String(row.category) : null,
    description: row.description ? String(row.description) : null,
    specification: row.unit ? String(row.unit) : null,
    quantity: row.quantity === null || row.quantity === undefined ? null : Number(row.quantity),
    unit: row.unit ? String(row.unit) : null,
    unit_price: row.unit_price === null || row.unit_price === undefined ? null : Number(row.unit_price),
    line_revenue: row.line_total === null || row.line_total === undefined
      ? Number(row.quantity || 0) * Number(row.unit_price || 0)
      : Number(row.line_total),
    customer_unit_price_visible: true,
    service_snapshot: row.category ? String(row.category) : null,
    specification_snapshot: row.unit ? String(row.unit) : null,
    sort_order: Number(row.sort_order || 0),
    created_at: row.created_at ? String(row.created_at) : null,
  }));

  return {
    data: {
      estimate,
      sections,
      items,
    } as PrintableEstimateDocument,
    error: null,
  };
}
