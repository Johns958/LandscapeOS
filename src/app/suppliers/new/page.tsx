"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

const fields = [{"name": "supplier_name", "label": "Supplier name", "type": "text"}, {"name": "category", "label": "Category", "type": "text"}, {"name": "contact_name", "label": "Contact name", "type": "text"}, {"name": "phone", "label": "Phone", "type": "text"}, {"name": "email", "label": "Email", "type": "email"}, {"name": "website", "label": "Website", "type": "text"}, {"name": "account_number", "label": "Account number", "type": "text"}, {"name": "notes", "label": "Notes", "type": "textarea"}];
type SupplierInsert = Database["public"]["Tables"]["suppliers"]["Insert"];

function toOptionalText(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text ? text : null;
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
    const record: SupplierInsert = {
      supplier_name: String(formData.get("supplier_name") ?? "").trim(),
      contact_name: toOptionalText(formData.get("contact_name")),
      email: toOptionalText(formData.get("email")),
      phone: toOptionalText(formData.get("phone")),
      website: toOptionalText(formData.get("website")),
      account_number: toOptionalText(formData.get("account_number")),
      category: toOptionalText(formData.get("category")),
      notes: toOptionalText(formData.get("notes")),
    };
    const { error } = await supabase.from("suppliers").insert(record);
    setSaving(false);
    if (error) { setMessage(error.message); return; }
    router.push("/suppliers");
    router.refresh();
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Add Supplier" description="Create a new supplier record." />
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
