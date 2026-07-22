"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

const fields = [{"name": "product_number", "label": "Product number", "type": "text"}, {"name": "product_name", "label": "Product name", "type": "text"}, {"name": "manufacturer", "label": "Manufacturer", "type": "text"}, {"name": "category", "label": "Category", "type": "text"}, {"name": "subcategory", "label": "Subcategory", "type": "text"}, {"name": "unit_of_measure", "label": "Unit of measure", "type": "text"}, {"name": "unit_cost", "label": "Unit cost", "type": "number"}, {"name": "sell_price", "label": "Sell price", "type": "number"}, {"name": "notes", "label": "Notes", "type": "textarea"}];
type ProductInsert = Database["public"]["Tables"]["products"]["Insert"];

function toOptionalText(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
}

function toOptionalNumber(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function NewRecordPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const record: ProductInsert = {
      product_name: String(formData.get("product_name") ?? "").trim(),
      product_number: toOptionalText(formData.get("product_number")),
      manufacturer: toOptionalText(formData.get("manufacturer")),
      category: toOptionalText(formData.get("category")),
      subcategory: toOptionalText(formData.get("subcategory")),
      unit_of_measure: toOptionalText(formData.get("unit_of_measure")),
      unit_cost: toOptionalNumber(formData.get("unit_cost")),
      sell_price: toOptionalNumber(formData.get("sell_price")),
      notes: toOptionalText(formData.get("notes")),
    };
    const { error } = await supabase.from("products").insert(record);
    setSaving(false);
    if (error) { setMessage(error.message); return; }
    router.push("/products");
    router.refresh();
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Add Product" description="Create a new product record." />
      <form onSubmit={handleSubmit} className="max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
        <div className="grid gap-5 md:grid-cols-2">
          {fields.map((field) => (
            <label key={field.name} className={`space-y-2 ${field.type === "textarea" ? "md:col-span-2" : ""}`}>
              <span className="text-sm font-medium text-slate-700">{field.label}</span>
              {field.type === "textarea" ? (
                <textarea name={field.name} rows={5} className="w-full rounded-lg border border-slate-300 p-3" />
              ) : field.type === "select" ? (
                <select name={field.name} className="w-full rounded-lg border border-slate-300 p-3"><option>Draft</option><option>Active</option><option>Scheduled</option><option>Completed</option><option>Inactive</option></select>
              ) : field.type === "checkbox" ? (
                <input name={field.name} type="checkbox" defaultChecked className="h-5 w-5" />
              ) : (
                <input name={field.name} type={field.type} className="w-full rounded-lg border border-slate-300 p-3" />
              )}
            </label>
          ))}
        </div>
        {message ? <p className="rounded-lg bg-red-50 p-3 text-red-700">{message}</p> : null}
        <div className="flex gap-3">
          <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving..." : "Save"}</button>
          <button type="button" onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold">Cancel</button>
        </div>
      </form>
    </main>
  );
}
