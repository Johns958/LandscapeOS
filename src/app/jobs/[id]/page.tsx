"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Job = {
  id: string; customer_id: string | null; property_id: string | null; source_estimate_id: string | null;
  job_number: string | null; job_name: string | null; status: string | null; project_scope: string | null;
  scheduled_start: string | null; scheduled_end: string | null; crew: string | null; priority: string | null;
  notes: string | null; created_at: string; updated_at: string;
};
type JobItem = {
  id: string; category: string; description: string; quantity: number; unit: string; material_cost: number;
  labor_hours: number; labor_rate: number; equipment_cost: number; unit_price: number; line_total: number;
};
type Customer = { id: string; first_name: string | null; last_name: string | null; company_name: string | null };
type Property = { id: string; property_name: string | null };
type Estimate = { id: string; estimate_number: string | null; project_name: string | null };

const statuses = ["Scheduled", "In Progress", "On Hold", "Completed", "Cancelled"];
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
const statusStyles: Record<string, string> = { Scheduled: "bg-blue-100 text-blue-700", "In Progress": "bg-amber-100 text-amber-800", "On Hold": "bg-slate-200 text-slate-700", Completed: "bg-emerald-100 text-emerald-700", Cancelled: "bg-red-100 text-red-700" };

function friendlyError(message: string, action: string) {
  if (/fetch failed|network/i.test(message)) return `Could not ${action}. Check your internet connection and try again.`;
  if (/column .* does not exist|schema cache/i.test(message)) return `Could not ${action}. Apply the latest Supabase jobs migrations and try again.`;
  return `Could not ${action}. ${message}`;
}

export default function JobDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [items, setItems] = useState<JobItem[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [property, setProperty] = useState<Property | null>(null);
  const [sourceEstimate, setSourceEstimate] = useState<Estimate | null>(null);
  const [selectedStatus, setSelectedStatus] = useState("Scheduled");
  const [loading, setLoading] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("jobs").select("id,customer_id,property_id,source_estimate_id,job_number,job_name,status,project_scope,scheduled_start,scheduled_end,crew,priority,notes,created_at,updated_at").eq("id", id).maybeSingle(),
      supabase.from("job_items").select("id,category,description,quantity,unit,material_cost,labor_hours,labor_rate,equipment_cost,unit_price,line_total").eq("job_id", id).order("sort_order"),
    ]).then(async ([jobResult, itemResult]) => {
      if (!active) return;
      const queryError = jobResult.error ?? itemResult.error;
      if (queryError) { setMessage(friendlyError(queryError.message, "load this job")); setLoading(false); return; }
      if (!jobResult.data) { setMessage("This job could not be found. It may have been deleted."); setLoading(false); return; }

      const loadedJob = jobResult.data as Job;
      const [customerResult, propertyResult, estimateResult] = await Promise.all([
        loadedJob.customer_id ? supabase.from("customers").select("id,first_name,last_name,company_name").eq("id", loadedJob.customer_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        loadedJob.property_id ? supabase.from("properties").select("id,property_name").eq("id", loadedJob.property_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        loadedJob.source_estimate_id ? supabase.from("estimates").select("id,estimate_number,project_name").eq("id", loadedJob.source_estimate_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      ]);
      if (!active) return;
      const relatedError = customerResult.error ?? propertyResult.error ?? estimateResult.error;
      if (relatedError) setMessage(friendlyError(relatedError.message, "load related job information"));
      setJob(loadedJob);
      setItems((itemResult.data ?? []) as JobItem[]);
      setCustomer(customerResult.data as Customer | null);
      setProperty(propertyResult.data as Property | null);
      setSourceEstimate(estimateResult.data as Estimate | null);
      setSelectedStatus(loadedJob.status || "Scheduled");
      setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  async function updateStatus() {
    if (!job || selectedStatus === job.status) return;
    setSavingStatus(true);
    setMessage("");
    setSuccessMessage("");
    const { data, error } = await supabase.from("jobs").update({ status: selectedStatus }).eq("id", job.id).select("status,updated_at").single();
    if (error) { setMessage(friendlyError(error.message, "update the job status")); setSavingStatus(false); return; }
    setJob((current) => current ? { ...current, status: data.status, updated_at: data.updated_at } : current);
    setSuccessMessage(`Job status updated to ${data.status}.`);
    setSavingStatus(false);
  }

  async function createInvoice() {
    setCreatingInvoice(true);
    setMessage("");
    const { data, error } = await supabase.rpc("create_invoice_from_job", { p_job_id: id });
    if (error) {
      setMessage(`Could not create the invoice. ${error.message} Apply supabase/009_invoicing.sql if needed.`);
      setCreatingInvoice(false);
      return;
    }
    const result = (Array.isArray(data) ? data[0] : data) as { invoice_id: string } | null;
    if (result?.invoice_id) router.push(`/invoices/${result.invoice_id}`);
    else { setMessage("The invoice was created but no invoice ID was returned."); setCreatingInvoice(false); }
  }

  if (loading) return <main className="p-5 lg:p-8"><div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-500 shadow-sm">Loading job...</div></main>;
  if (!job) return <main className="space-y-5 p-5 lg:p-8"><div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div><Link href="/jobs" className="inline-block font-semibold text-emerald-700 hover:underline">Back to jobs</Link></main>;

  const customerName = customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";
  const sourceEstimateName = sourceEstimate?.estimate_number || sourceEstimate?.project_name || "Source estimate";

  return <main className="space-y-7 p-5 lg:p-8">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><Link href="/jobs" className="text-sm font-semibold text-emerald-700 hover:underline">← Back to jobs</Link><div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold sm:text-4xl">{job.job_name || "Unnamed job"}</h1><span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusStyles[job.status || "Scheduled"] ?? statusStyles.Scheduled}`}>{job.status || "Scheduled"}</span></div><p className="mt-2 text-slate-600">{job.job_number || "No job number"}</p></div><div className="flex flex-wrap gap-3">{job.status === "Completed" ? <button onClick={() => void createInvoice()} disabled={creatingInvoice} className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{creatingInvoice ? "Creating..." : "Create Invoice"}</button> : null}<Link href={`/jobs/${job.id}/edit`} className="rounded-lg bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700">Edit Job</Link></div></div>
    {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
    {successMessage ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{successMessage}</div> : null}

    <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
      <div><p className="text-sm text-slate-500">Customer</p>{customer ? <Link href={`/customers/${customer.id}`} className="mt-1 inline-block font-semibold text-emerald-700 hover:underline">{customerName}</Link> : <p className="mt-1 font-semibold">{customerName}</p>}</div>
      <div><p className="text-sm text-slate-500">Property</p>{property ? <Link href={`/properties/${property.id}`} className="mt-1 inline-block font-semibold text-emerald-700 hover:underline">{property.property_name || "Unnamed property"}</Link> : <p className="mt-1 font-semibold">No property</p>}</div>
      <div><p className="text-sm text-slate-500">Source estimate</p>{sourceEstimate ? <Link href={`/estimates/${sourceEstimate.id}`} className="mt-1 inline-block font-semibold text-emerald-700 hover:underline">{sourceEstimateName}</Link> : <p className="mt-1 font-semibold">Manually created</p>}</div>
      <div><p className="text-sm text-slate-500">Created</p><p className="mt-1 font-semibold">{dateTime.format(new Date(job.created_at))}</p></div>
      <div><p className="text-sm text-slate-500">Updated</p><p className="mt-1 font-semibold">{dateTime.format(new Date(job.updated_at))}</p></div>
      <div><p className="text-sm text-slate-500">Scheduled dates</p><p className="mt-1 font-semibold">{job.scheduled_start || "Not scheduled"}{job.scheduled_end ? ` – ${job.scheduled_end}` : ""}</p></div>
      <div><p className="text-sm text-slate-500">Crew</p><p className="mt-1 font-semibold">{job.crew || "Unassigned"}</p></div>
      <div><p className="text-sm text-slate-500">Priority</p><p className="mt-1 font-semibold">{job.priority || "Normal"}</p></div>
    </section>

    <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-[1fr_auto] md:items-end"><label className="space-y-2"><span className="text-sm font-medium">Job status</span><select value={selectedStatus} onChange={(event) => setSelectedStatus(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-3 md:w-72">{statuses.map((status) => <option key={status}>{status}</option>)}</select></label><button type="button" disabled={savingStatus || selectedStatus === job.status} onClick={updateStatus} className="rounded-lg bg-slate-950 px-5 py-3 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">{savingStatus ? "Updating..." : "Update status"}</button></section>

    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-semibold">Project scope</h2><p className="mt-4 whitespace-pre-wrap text-slate-700">{job.project_scope || "No project scope has been added."}</p>{job.notes ? <><h3 className="mt-6 border-t border-slate-200 pt-5 font-semibold">Internal notes</h3><p className="mt-3 whitespace-pre-wrap text-slate-700">{job.notes}</p></> : null}</section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 px-5 py-4"><h2 className="text-xl font-semibold">Job items</h2><p className="mt-1 text-sm text-slate-500">Planned quantities and costs copied from the approved estimate.</p></div>{items.length === 0 ? <DataState message="No job items have been added." /> : <div className="overflow-x-auto"><table className="w-full min-w-[1100px]"><thead className="bg-slate-100"><tr>{["Category", "Description", "Qty", "Unit", "Labor", "Material", "Equipment", "Sell price", "Line total"].map((heading) => <th key={heading} className={`px-4 py-3 text-sm font-semibold ${["Qty", "Labor", "Material", "Equipment", "Sell price", "Line total"].includes(heading) ? "text-right" : "text-left"}`}>{heading}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-t border-slate-200"><td className="px-4 py-4 text-slate-600">{item.category}</td><td className="px-4 py-4 font-medium">{item.description}</td><td className="px-4 py-4 text-right">{item.quantity}</td><td className="px-4 py-4">{item.unit}</td><td className="px-4 py-4 text-right"><span className="block">{item.labor_hours} hrs</span><span className="text-xs text-slate-500">@ {money.format(Number(item.labor_rate))}</span></td><td className="px-4 py-4 text-right">{money.format(Number(item.material_cost))}</td><td className="px-4 py-4 text-right">{money.format(Number(item.equipment_cost))}</td><td className="px-4 py-4 text-right">{money.format(Number(item.unit_price))}</td><td className="px-4 py-4 text-right font-semibold">{money.format(Number(item.line_total))}</td></tr>)}</tbody></table></div>}</section>
  </main>;
}
