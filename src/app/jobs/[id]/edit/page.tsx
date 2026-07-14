"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type JobForm = { customer_id: string; property_id: string; job_number: string; job_name: string; status: string; scheduled_start: string; scheduled_end: string; crew: string; priority: string; project_scope: string; notes: string };
type Customer = { id: string; first_name: string | null; last_name: string | null; company_name: string | null };
type Property = { id: string; customer_id: string | null; property_name: string | null };
const emptyForm: JobForm = { customer_id: "", property_id: "", job_number: "", job_name: "", status: "Scheduled", scheduled_start: "", scheduled_end: "", crew: "", priority: "Normal", project_scope: "", notes: "" };
const statuses = ["Scheduled", "In Progress", "On Hold", "Completed", "Cancelled"];
const priorities = ["Low", "Normal", "High", "Urgent"];

export default function EditJobPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [form, setForm] = useState<JobForm>(emptyForm);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("jobs").select("customer_id,property_id,job_number,job_name,status,scheduled_start,scheduled_end,crew,priority,project_scope,notes").eq("id", id).maybeSingle(),
      supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name"),
      supabase.from("properties").select("id,customer_id,property_name").order("property_name"),
    ]).then(([jobResult, customerResult, propertyResult]) => {
      if (!active) return;
      const queryError = jobResult.error ?? customerResult.error ?? propertyResult.error;
      if (queryError) { setMessage(`Could not load this job. ${queryError.message}`); setLoadFailed(true); }
      else if (!jobResult.data) { setMessage("This job could not be found. It may have been deleted."); setLoadFailed(true); }
      else setForm({
        customer_id: jobResult.data.customer_id ?? "", property_id: jobResult.data.property_id ?? "",
        job_number: jobResult.data.job_number ?? "", job_name: jobResult.data.job_name ?? "",
        status: jobResult.data.status ?? "Scheduled", scheduled_start: jobResult.data.scheduled_start ?? "",
        scheduled_end: jobResult.data.scheduled_end ?? "", crew: jobResult.data.crew ?? "", priority: jobResult.data.priority ?? "Normal",
        project_scope: jobResult.data.project_scope ?? "", notes: jobResult.data.notes ?? "",
      });
      setCustomers(customerResult.data ?? []);
      setProperties(propertyResult.data ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  function setField(field: keyof JobForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!form.customer_id) { setMessage("Select a customer before saving the job."); return; }
    if (!form.job_name.trim()) { setMessage("Enter a job name."); return; }
    if (form.property_id && !properties.some((property) => property.id === form.property_id && property.customer_id === form.customer_id)) { setMessage("Select a property that belongs to the selected customer."); return; }
    if (form.scheduled_start && form.scheduled_end && form.scheduled_end < form.scheduled_start) { setMessage("Scheduled end cannot be before scheduled start."); return; }
    setSaving(true);
    const record = {
      customer_id: form.customer_id, property_id: form.property_id || null, job_number: form.job_number.trim() || null,
      job_name: form.job_name.trim(), status: form.status, scheduled_start: form.scheduled_start || null,
      scheduled_end: form.scheduled_end || null, crew: form.crew.trim() || null, priority: form.priority,
      project_scope: form.project_scope.trim() || null, notes: form.notes.trim() || null,
    };
    const { error } = await supabase.from("jobs").update(record).eq("id", id);
    if (error) { setMessage(`Could not update this job. ${error.message}`); setSaving(false); return; }
    router.push(`/jobs/${id}`);
    router.refresh();
  }

  if (loading) return <main className="p-5 lg:p-8"><div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-500 shadow-sm">Loading job...</div></main>;
  if (loadFailed) return <main className="space-y-5 p-5 lg:p-8"><div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div><Link href="/jobs" className="font-semibold text-emerald-700 hover:underline">Back to jobs</Link></main>;

  const availableProperties = properties.filter((property) => property.customer_id === form.customer_id);
  const fieldClass = "w-full rounded-lg border border-slate-300 bg-white p-3 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";
  return <main className="space-y-8 p-5 lg:p-8">
    <PageHeader title="Edit Job" description="Update job details, scope, dates, and status." />
    <form onSubmit={save} noValidate className="max-w-4xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8">
      <div className="grid gap-5 md:grid-cols-2">
        <label className="space-y-2"><span className="text-sm font-medium">Customer *</span><select value={form.customer_id} onChange={(event) => { setField("customer_id", event.target.value); setField("property_id", ""); }} className={fieldClass}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.company_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || "Unnamed customer"}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Property</span><select value={form.property_id} disabled={!form.customer_id} onChange={(event) => setField("property_id", event.target.value)} className={fieldClass}><option value="">No property selected</option>{availableProperties.map((property) => <option key={property.id} value={property.id}>{property.property_name || "Unnamed property"}</option>)}</select></label>
        <label className="space-y-2"><span className="text-sm font-medium">Job number</span><input value={form.job_number} onChange={(event) => setField("job_number", event.target.value)} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Status</span><select value={form.status} onChange={(event) => setField("status", event.target.value)} className={fieldClass}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Job name *</span><input value={form.job_name} maxLength={160} onChange={(event) => setField("job_name", event.target.value)} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Scheduled start</span><input type="date" value={form.scheduled_start} onChange={(event) => setField("scheduled_start", event.target.value)} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Scheduled end</span><input type="date" value={form.scheduled_end} onChange={(event) => setField("scheduled_end", event.target.value)} className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Crew</span><input value={form.crew} onChange={(event) => setField("crew", event.target.value)} placeholder="Crew name" className={fieldClass} /></label>
        <label className="space-y-2"><span className="text-sm font-medium">Priority</span><select value={form.priority} onChange={(event) => setField("priority", event.target.value)} className={fieldClass}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Project scope</span><textarea rows={7} value={form.project_scope} onChange={(event) => setField("project_scope", event.target.value)} className={fieldClass} /></label>
        <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Internal notes</span><textarea rows={5} value={form.notes} onChange={(event) => setField("notes", event.target.value)} className={fieldClass} /></label>
      </div>
      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
      <div className="flex flex-col-reverse gap-3 sm:flex-row"><button type="button" disabled={saving} onClick={() => router.push(`/jobs/${id}`)} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold hover:bg-slate-50">Cancel</button><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving..." : "Save changes"}</button></div>
    </form>
  </main>;
}
