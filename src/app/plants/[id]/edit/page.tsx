"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

const fields = [{"name": "common_name", "label": "Common name", "type": "text"}, {"name": "botanical_name", "label": "Botanical name", "type": "text"}, {"name": "category", "label": "Category", "type": "text"}, {"name": "container_size", "label": "Container size", "type": "text"}, {"name": "unit_cost", "label": "Unit cost", "type": "number"}, {"name": "sell_price", "label": "Sell price", "type": "number"}, {"name": "notes", "label": "Notes", "type": "textarea"}];
type PlantUpdate = Database["public"]["Tables"]["plants"]["Update"];

function toOptionalText(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

function toOptionalNumber(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function EditPlantPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({
    common_name: "",
    botanical_name: "",
    category: "",
    container_size: "",
    unit_cost: "",
    sell_price: "",
    notes: "",
  });

  useEffect(() => {
    if (!id) return;

    supabase
      .from("plants")
      .select("common_name,botanical_name,category,container_size,unit_cost,sell_price,notes")
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setMessage(error.message);
        if (data) {
          setForm({
            common_name: data.common_name ?? "",
            botanical_name: data.botanical_name ?? "",
            category: data.category ?? "",
            container_size: data.container_size ?? "",
            unit_cost: data.unit_cost?.toString() ?? "",
            sell_price: data.sell_price?.toString() ?? "",
            notes: data.notes ?? "",
          });
        }
        setLoading(false);
      });
  }, [id]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    const update: PlantUpdate = {
      common_name: form.common_name.trim(),
      botanical_name: toOptionalText(form.botanical_name),
      category: toOptionalText(form.category),
      container_size: toOptionalText(form.container_size),
      unit_cost: toOptionalNumber(form.unit_cost),
      sell_price: toOptionalNumber(form.sell_price),
      notes: toOptionalText(form.notes),
    };

    const response = await fetch("/api/plants/sync-edit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plantId: id,
        commonName: update.common_name,
        botanicalName: update.botanical_name,
        category: update.category,
        containerSize: update.container_size,
        unitCost: update.unit_cost,
        sellPrice: update.sell_price,
        notes: update.notes,
      }),
    });

    const result = await response.json();
    setSaving(false);

    if (!response.ok) {
      setMessage(result.error || "Failed to save plant.");
      return;
    }

    router.push("/plants");
    router.refresh();
  }

  if (loading) {
    return <main className="p-8">Loading plant...</main>;
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Edit Plant" description="Update the plant record and sync the linked pricing item." actionHref="/plants" actionLabel="Back to Plants" />
      <form onSubmit={handleSubmit} className="max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
        <div className="grid gap-5 md:grid-cols-2">
          {fields.map((field) => (
            <label key={field.name} className={`space-y-2 ${field.type === "textarea" ? "md:col-span-2" : ""}`}>
              <span className="text-sm font-medium text-slate-700">{field.label}</span>
              {field.type === "textarea" ? (
                <textarea
                  name={field.name}
                  rows={5}
                  value={form[field.name as keyof typeof form]}
                  onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 p-3"
                />
              ) : (
                <input
                  name={field.name}
                  type={field.type}
                  value={form[field.name as keyof typeof form]}
                  onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                  className="w-full rounded-lg border border-slate-300 p-3"
                />
              )}
            </label>
          ))}
        </div>
        {message ? <p className="rounded-lg bg-red-50 p-3 text-red-700">{message}</p> : null}
        <div className="flex gap-3">
          <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving..." : "Save Changes"}</button>
          <button type="button" onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold">Cancel</button>
        </div>
      </form>
    </main>
  );
}