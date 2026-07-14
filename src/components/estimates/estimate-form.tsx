"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Option = { id: string; label: string; customer_id?: string };
export type EstimateItem = {
  id?: string;
  category: string;
  description: string;
  quantity: number;
  unit: string;
  material_cost: number;
  labor_hours: number;
  labor_rate: number;
  equipment_cost: number;
  unit_price: number;
};

export type InitialEstimate = {
  id: string;
  customer_id: string | null;
  property_id: string | null;
  estimate_number: string | null;
  project_name: string;
  project_type: string | null;
  status: string;
  overhead_percent: number;
  profit_percent: number;
  tax_percent: number;
  valid_until: string | null;
  notes: string | null;
  items: EstimateItem[];
};

const statuses = ["Draft", "Sent", "Approved", "Declined", "Converted"];
const blankItem = (): EstimateItem => ({ category: "Service", description: "", quantity: 1, unit: "each", material_cost: 0, labor_hours: 0, labor_rate: 0, equipment_cost: 0, unit_price: 0 });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function lineTotal(item: EstimateItem) {
  const directCost = item.material_cost + item.labor_hours * item.labor_rate + item.equipment_cost;
  return (item.unit_price > 0 ? item.unit_price : directCost) * item.quantity;
}

function friendlyError(message: string, action: string) {
  if (/fetch failed|network/i.test(message)) return `Could not ${action}. Check your internet connection and try again.`;
  if (/foreign key/i.test(message)) return `Could not ${action} because a related customer or property is no longer available.`;
  if (/duplicate|unique/i.test(message)) return "That estimate number is already in use. Choose a different number.";
  return `Could not ${action}. ${message}`;
}

export function EstimateForm({ initial, defaultCustomerId = "" }: { initial?: InitialEstimate; defaultCustomerId?: string }) {
  const router = useRouter();
  const [customers, setCustomers] = useState<Option[]>([]);
  const [properties, setProperties] = useState<Option[]>([]);
  const [customerId, setCustomerId] = useState(initial?.customer_id ?? defaultCustomerId);
  const [propertyId, setPropertyId] = useState(initial?.property_id ?? "");
  const [items, setItems] = useState<EstimateItem[]>(initial?.items?.length ? initial.items : [blankItem()]);
  const [overheadPercent, setOverheadPercent] = useState(Number(initial?.overhead_percent ?? 10));
  const [profitPercent, setProfitPercent] = useState(Number(initial?.profit_percent ?? 20));
  const [taxPercent, setTaxPercent] = useState(Number(initial?.tax_percent ?? 0));
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name"),
      supabase.from("properties").select("id,property_name,customer_id").order("property_name"),
    ]).then(([customerResult, propertyResult]) => {
      if (!active) return;
      const loadError = customerResult.error ?? propertyResult.error;
      if (loadError) setMessage(friendlyError(loadError.message, "load customers and properties"));
      setCustomers((customerResult.data ?? []).map((row) => ({ id: row.id, label: row.company_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || "Unnamed customer" })));
      setProperties((propertyResult.data ?? []).map((row) => ({ id: row.id, label: row.property_name || "Unnamed property", customer_id: row.customer_id })));
      setLoadingOptions(false);
    });
    return () => { active = false; };
  }, []);

  const availableProperties = properties.filter((property) => !customerId || property.customer_id === customerId);
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + lineTotal(item), 0), [items]);
  const overheadAmount = subtotal * overheadPercent / 100;
  const profitAmount = (subtotal + overheadAmount) * profitPercent / 100;
  const taxAmount = (subtotal + overheadAmount + profitAmount) * taxPercent / 100;
  const total = subtotal + overheadAmount + profitAmount + taxAmount;

  function updateItem(index: number, field: keyof EstimateItem, value: string) {
    const textFields: (keyof EstimateItem)[] = ["description", "category", "unit"];
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: textFields.includes(field) ? value : Number(value) } : item));
  }

  function validate(projectName: string) {
    if (!customerId) return "Select a customer before saving the estimate.";
    if (!projectName.trim()) return "Enter a project name.";
    if (propertyId && !availableProperties.some((property) => property.id === propertyId)) return "Select a property that belongs to the selected customer.";
    if (items.length === 0) return "Add at least one estimate item.";
    if (items.some((item) => !item.description.trim())) return "Add a description to every estimate item, or remove the blank item.";
    if (items.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) return "Every estimate item must have a quantity greater than zero.";
    if (items.some((item) => [item.material_cost, item.labor_hours, item.labor_rate, item.equipment_cost, item.unit_price].some((value) => !Number.isFinite(value) || value < 0))) return "Costs, hours, rates, and prices cannot be negative.";
    if ([overheadPercent, profitPercent, taxPercent].some((value) => !Number.isFinite(value) || value < 0 || value > 100)) return "Overhead, profit, and tax percentages must be between 0 and 100.";
    return "";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const form = new FormData(event.currentTarget);
    const projectName = String(form.get("project_name") || "").trim();
    const validationMessage = validate(projectName);
    if (validationMessage) { setMessage(validationMessage); return; }
    setSaving(true);

    const estimateRecord = {
      customer_id: customerId,
      property_id: propertyId || null,
      estimate_number: String(form.get("estimate_number") || "").trim() || null,
      project_name: projectName,
      project_type: String(form.get("project_type") || "").trim() || null,
      status: String(form.get("status") || "Draft"),
      subtotal, overhead_percent: overheadPercent, profit_percent: profitPercent, tax_percent: taxPercent,
      overhead_amount: overheadAmount, profit_amount: profitAmount, tax_amount: taxAmount, total_price: total,
      valid_until: String(form.get("valid_until") || "") || null,
      notes: String(form.get("notes") || "").trim() || null,
    };
    const itemRows = items.map((item, index) => ({
      category: item.category.trim() || "Service", description: item.description.trim(), quantity: item.quantity,
      unit: item.unit.trim() || "each", material_cost: item.material_cost, labor_hours: item.labor_hours,
      labor_rate: item.labor_rate, equipment_cost: item.equipment_cost, unit_price: item.unit_price,
      line_total: lineTotal(item), sort_order: index,
    }));

    let estimateId = initial?.id;
    let createdEstimate = false;
    if (estimateId) {
      const { error } = await supabase.from("estimates").update(estimateRecord).eq("id", estimateId);
      if (error) { setSaving(false); setMessage(friendlyError(error.message, "update the estimate")); return; }
    } else {
      const { data, error } = await supabase.from("estimates").insert(estimateRecord).select("id").single();
      if (error || !data) { setSaving(false); setMessage(friendlyError(error?.message || "No estimate was returned.", "create the estimate")); return; }
      estimateId = data.id;
      createdEstimate = true;
    }

    const { data: insertedItems, error: insertError } = await supabase.from("estimate_items").insert(itemRows.map((item) => ({ ...item, estimate_id: estimateId }))).select("id");
    if (insertError) {
      if (createdEstimate) await supabase.from("estimates").delete().eq("id", estimateId);
      setSaving(false);
      setMessage(friendlyError(insertError.message, "save the estimate items"));
      return;
    }

    const oldItemIds = initial?.items.map((item) => item.id).filter((id): id is string => Boolean(id)) ?? [];
    if (oldItemIds.length) {
      const { error: deleteError } = await supabase.from("estimate_items").delete().in("id", oldItemIds);
      if (deleteError) {
        const newItemIds = (insertedItems ?? []).map((item) => item.id);
        if (newItemIds.length) await supabase.from("estimate_items").delete().in("id", newItemIds);
        setSaving(false);
        setMessage(friendlyError(deleteError.message, "replace the previous estimate items"));
        return;
      }
    }

    router.push(`/estimates/${estimateId}`);
    router.refresh();
  }

  const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";
  return (
    <form onSubmit={handleSubmit} className="space-y-7" noValidate>
      <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:p-6">
        <div className="md:col-span-2"><h2 className="text-xl font-semibold">Estimate details</h2><p className="mt-1 text-sm text-slate-500">Fields marked with * are required.</p></div>
        <label className="space-y-2"><span className="text-sm font-medium">Customer *</span><select aria-required="true" value={customerId} disabled={loadingOptions || saving} onChange={(event) => { setCustomerId(event.target.value); setPropertyId(""); }} className={fieldClass}><option value="">{loadingOptions ? "Loading customers..." : "Select customer"}</option>{customers.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Property</span><select value={propertyId} disabled={loadingOptions || saving || !customerId} onChange={(event) => setPropertyId(event.target.value)} className={fieldClass}><option value="">{customerId ? "No property selected" : "Select a customer first"}</option>{availableProperties.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Estimate number</span><input name="estimate_number" defaultValue={initial?.estimate_number ?? ""} placeholder="Optional" className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Status</span><select name="status" defaultValue={initial?.status ?? "Draft"} className={fieldClass}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Project name *</span><input name="project_name" aria-required="true" defaultValue={initial?.project_name ?? ""} maxLength={160} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Project type</span><input name="project_type" defaultValue={initial?.project_type ?? ""} maxLength={100} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Valid until</span><input name="valid_until" type="date" defaultValue={initial?.valid_until ?? ""} className={fieldClass} /></label>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-xl font-semibold">Estimate items</h2><p className="mt-1 text-sm text-slate-500">Enter cost details or a selling price. Selling price overrides calculated direct cost.</p></div><button type="button" onClick={() => setItems((current) => [...current, blankItem()])} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50">+ Add item</button></div>
        <div className="mt-5 space-y-4">{items.map((item, index) => <div key={item.id ?? index} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Item {index + 1}</p><button type="button" aria-label={`Remove item ${index + 1}`} onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="text-sm font-semibold text-red-700 hover:underline">Remove</button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Category</span><input value={item.category} onChange={(e) => updateItem(index, "category", e.target.value)} className={fieldClass} /></label>
            <label className="space-y-1 sm:col-span-2"><span className="text-xs font-medium text-slate-600">Description *</span><input value={item.description} onChange={(e) => updateItem(index, "description", e.target.value)} maxLength={300} className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Quantity *</span><input value={item.quantity} onChange={(e) => updateItem(index, "quantity", e.target.value)} type="number" step="0.01" min="0.01" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Unit</span><input value={item.unit} onChange={(e) => updateItem(index, "unit", e.target.value)} className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Material cost</span><input value={item.material_cost} onChange={(e) => updateItem(index, "material_cost", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor hours</span><input value={item.labor_hours} onChange={(e) => updateItem(index, "labor_hours", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Labor rate</span><input value={item.labor_rate} onChange={(e) => updateItem(index, "labor_rate", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Equipment cost</span><input value={item.equipment_cost} onChange={(e) => updateItem(index, "equipment_cost", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
            <label className="space-y-1"><span className="text-xs font-medium text-slate-600">Selling price per unit</span><input value={item.unit_price} onChange={(e) => updateItem(index, "unit_price", e.target.value)} type="number" step="0.01" min="0" className={fieldClass} /></label>
            <div className="flex items-end justify-between rounded-lg bg-white px-3 py-2.5 lg:col-span-2"><span className="text-sm text-slate-500">Line total</span><strong>{money.format(lineTotal(item))}</strong></div>
          </div>
        </div>)}</div>
      </section>

      <section className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[["Overhead %", overheadPercent, setOverheadPercent], ["Profit %", profitPercent, setProfitPercent], ["Tax %", taxPercent, setTaxPercent]] .map(([label, value, setter]) => <label key={String(label)} className="space-y-2"><span className="text-sm font-medium">{String(label)}</span><input value={Number(value)} onChange={(e) => (setter as (value: number) => void)(Number(e.target.value))} type="number" min="0" max="100" step="0.1" className={fieldClass} /></label>)}
          <label className="space-y-2 sm:col-span-3"><span className="text-sm font-medium">Notes</span><textarea name="notes" rows={5} defaultValue={initial?.notes ?? ""} maxLength={2000} className={fieldClass} /></label>
        </div>
        <div className="rounded-xl bg-slate-950 p-5 text-white"><h3 className="font-semibold">Estimate summary</h3><dl className="mt-4 space-y-2 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(subtotal)}</dd></div><div className="flex justify-between"><dt>Overhead</dt><dd>{money.format(overheadAmount)}</dd></div><div className="flex justify-between"><dt>Profit</dt><dd>{money.format(profitAmount)}</dd></div><div className="flex justify-between"><dt>Tax</dt><dd>{money.format(taxAmount)}</dd></div><div className="mt-3 flex justify-between border-t border-slate-700 pt-3 text-lg font-bold"><dt>Total</dt><dd>{money.format(total)}</dd></div></dl></div>
      </section>

      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><p className="font-semibold">Please check the estimate</p><p className="mt-1 text-sm">{message}</p></div> : null}
      <div className="flex flex-col-reverse gap-3 sm:flex-row"><button type="button" disabled={saving} onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold hover:bg-slate-50 disabled:opacity-50">Cancel</button><button disabled={saving || loadingOptions} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving estimate..." : initial ? "Save changes" : "Create estimate"}</button></div>
    </form>
  );
}
