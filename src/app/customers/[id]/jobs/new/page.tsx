"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type PropertyOption = { id: string; property_name: string };

export default function NewCustomerJobPage() {
  const { id: customerId } = useParams<{ id: string }>();
  const router = useRouter();
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!customerId) return;
    supabase
      .from("properties")
      .select("id,property_name")
      .eq("customer_id", customerId)
      .order("property_name")
      .then(({ data }) =>
        setProperties((data ?? []).map((row) => ({ id: row.id, property_name: row.property_name ?? "" }))),
      );
  }, [customerId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const record = {
      customer_id: customerId,
      property_id: String(form.get("property_id") || "") || null,
      job_number: String(form.get("job_number") || "") || null,
      job_name: String(form.get("job_name") || "") || null,
      status: String(form.get("status") || "Scheduled"),
      scheduled_start: String(form.get("scheduled_start") || "") || null,
      scheduled_end: String(form.get("scheduled_end") || "") || null,
      notes: String(form.get("notes") || "") || null,
    };
    const { error } = await supabase.from("jobs").insert(record);
    setSaving(false);
    if (error) return setMessage(error.message);
    router.push(`/customers/${customerId}/jobs`);
    router.refresh();
  }

  return (
    <main className="p-5 lg:p-8"><div className="mx-auto max-w-3xl"><h1 className="text-3xl font-bold">New Job</h1><p className="mt-2 text-slate-600">Create a job linked to this customer.</p>
      <form onSubmit={handleSubmit} className="mt-8 space-y-6 rounded-2xl bg-white p-6 shadow-sm lg:p-8"><div className="grid gap-5 md:grid-cols-2">
        <label className="space-y-2"><span className="text-sm font-medium">Job number</span><input name="job_number" className="w-full rounded-lg border border-slate-300 p-3" /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Property</span><select name="property_id" className="w-full rounded-lg border border-slate-300 p-3"><option value="">No property selected</option>{properties.map((p) => <option key={p.id} value={p.id}>{p.property_name}</option>)}</select></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Job name</span><input name="job_name" required className="w-full rounded-lg border border-slate-300 p-3" /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Status</span><select name="status" className="w-full rounded-lg border border-slate-300 p-3"><option>Scheduled</option><option>In Progress</option><option>Completed</option><option>On Hold</option><option>Cancelled</option></select></label>
        <div />
        <label className="space-y-2"><span className="text-sm font-medium">Scheduled start</span><input name="scheduled_start" type="date" className="w-full rounded-lg border border-slate-300 p-3" /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Scheduled end</span><input name="scheduled_end" type="date" className="w-full rounded-lg border border-slate-300 p-3" /></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Notes</span><textarea name="notes" rows={5} className="w-full rounded-lg border border-slate-300 p-3" /></label>
      </div>{message ? <p className="rounded-lg bg-red-50 p-3 text-red-700">{message}</p> : null}<div className="flex gap-3"><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Save Job"}</button><button type="button" onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold">Cancel</button></div></form>
    </div></main>
  );
}
