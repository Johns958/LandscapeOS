"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";

const fields = [{"name": "common_name", "label": "Common name", "type": "text"}, {"name": "botanical_name", "label": "Botanical name", "type": "text"}, {"name": "category", "label": "Category", "type": "text"}, {"name": "container_size", "label": "Container size", "type": "text"}, {"name": "unit_cost", "label": "Unit cost", "type": "number"}, {"name": "sell_price", "label": "Sell price", "type": "number"}, {"name": "notes", "label": "Notes", "type": "textarea"}];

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
    const response = await fetch("/api/plants/sync-create", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        commonName: String(formData.get("common_name") ?? "").trim(),
        botanicalName: toOptionalText(formData.get("botanical_name")),
        category: toOptionalText(formData.get("category")),
        containerSize: toOptionalText(formData.get("container_size")),
        unitCost: toOptionalNumber(formData.get("unit_cost")),
        sellPrice: toOptionalNumber(formData.get("sell_price")),
        notes: toOptionalText(formData.get("notes")),
      }),
    });

    const payload = await response.json();
    setSaving(false);
    if (!response.ok) {
      setMessage(payload?.error ?? "Failed to save plant.");
      return;
    }
    router.push("/plants");
    router.refresh();
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Add Plant" description="Create a new plant record." />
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
