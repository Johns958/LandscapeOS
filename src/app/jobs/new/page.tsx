"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

const fields = [{"name": "customer_id", "label": "Customer ID", "type": "text"}, {"name": "job_number", "label": "Job number", "type": "text"}, {"name": "job_name", "label": "Job name", "type": "text"}, {"name": "status", "label": "Status", "type": "select"}, {"name": "scheduled_start", "label": "Scheduled start", "type": "date"}, {"name": "scheduled_end", "label": "Scheduled end", "type": "date"}, {"name": "notes", "label": "Notes", "type": "textarea"}];

export default function NewRecordPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const record: Record<string, string | number | boolean | null> = {};
    for (const field of fields) {
      if (field.type === "checkbox") record[field.name] = formData.get(field.name) === "on";
      else if (field.type === "number") record[field.name] = formData.get(field.name) ? Number(formData.get(field.name)) : 0;
      else record[field.name] = String(formData.get(field.name) ?? "") || null;
    }
    const { error } = await supabase.from("jobs").insert(record);
    setSaving(false);
    if (error) { setMessage(error.message); return; }
    router.push("/jobs");
    router.refresh();
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Add Job" description="Create a new job record." />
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
