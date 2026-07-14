"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Item = { id: string; category: string; description: string; quantity: number; unit: string; line_total: number };
type CustomerRelation = { company_name: string | null; first_name: string | null; last_name: string | null };
type PropertyRelation = { property_name: string | null };
type Estimate = { id: string; customer_id: string | null; estimate_number: string | null; project_name: string; project_type: string | null; status: string; subtotal: number; overhead_amount: number; profit_amount: number; tax_amount: number; total_price: number; valid_until: string | null; notes: string | null; customers: CustomerRelation | CustomerRelation[] | null; properties: PropertyRelation | PropertyRelation[] | null };
type ConversionResult = { job_id: string; already_converted: boolean };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const statusStyles: Record<string, string> = { Draft: "bg-slate-100 text-slate-700", Sent: "bg-blue-100 text-blue-700", Approved: "bg-emerald-100 text-emerald-700", Declined: "bg-red-100 text-red-700", Converted: "bg-violet-100 text-violet-700" };

export default function EstimateDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [convertedJobId, setConvertedJobId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [converting, setConverting] = useState(false);
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("estimates").select("*,customers(company_name,first_name,last_name),properties(property_name)").eq("id", id).maybeSingle(),
      supabase.from("estimate_items").select("id,category,description,quantity,unit,line_total").eq("estimate_id", id).order("sort_order"),
      supabase.from("jobs").select("id").eq("source_estimate_id", id).maybeSingle(),
    ]).then(([estimateResult, itemResult, jobResult]) => {
      if (!active) return;
      const queryError = estimateResult.error ?? itemResult.error ?? jobResult.error;
      if (queryError) setMessage(`Could not load this estimate. ${queryError.message}`);
      else if (!estimateResult.data) setMessage("This estimate could not be found. It may have been deleted.");
      else {
        setEstimate(estimateResult.data as unknown as Estimate);
        setItems(itemResult.data ?? []);
        setConvertedJobId(jobResult.data?.id ?? null);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  async function remove() {
    if (!window.confirm("Delete this estimate and all of its line items? This cannot be undone.")) return;
    setDeleting(true);
    setMessage("");
    const { error } = await supabase.from("estimates").delete().eq("id", id);
    if (error) { setMessage(`Could not delete the estimate. ${error.message}`); setDeleting(false); return; }
    router.push("/estimates");
    router.refresh();
  }

  async function convertToJob() {
    if (!estimate || estimate.status !== "Approved") return;
    if (!window.confirm("Convert this approved estimate to a scheduled job? The estimate will be marked Converted.")) return;
    setConverting(true);
    setMessage("");
    setSuccessMessage("");
    const { data, error } = await supabase.rpc("convert_estimate_to_job", { p_estimate_id: estimate.id });
    if (error) {
      const detail = /function .* does not exist|schema cache/i.test(error.message)
        ? "The database migration has not been applied. Run supabase/005_estimate_to_job.sql and try again."
        : error.message;
      setMessage(`Could not convert this estimate. ${detail}`);
      setConverting(false);
      return;
    }
    const result = (Array.isArray(data) ? data[0] : data) as ConversionResult | null;
    if (!result?.job_id) {
      setMessage("The conversion did not return a job. Refresh the page before trying again.");
      setConverting(false);
      return;
    }
    setConvertedJobId(result.job_id);
    setEstimate((current) => current ? { ...current, status: "Converted" } : current);
    setSuccessMessage(result.already_converted ? "This estimate was already converted. The existing job is linked below." : "Estimate converted successfully. The job and its planned items are ready for scheduling.");
    setConverting(false);
    router.refresh();
  }

  if (loading) return <main className="p-5 lg:p-8"><div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-500 shadow-sm">Loading estimate...</div></main>;
  if (message && !estimate) return <main className="space-y-5 p-5 lg:p-8"><div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div><Link href="/estimates" className="inline-block font-semibold text-emerald-700 hover:underline">Back to estimates</Link></main>;
  if (!estimate) return null;

  const customer = Array.isArray(estimate.customers) ? estimate.customers[0] : estimate.customers;
  const property = Array.isArray(estimate.properties) ? estimate.properties[0] : estimate.properties;
  const customerLabel = customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";

  return <main className="space-y-7 p-5 lg:p-8">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><Link href="/estimates" className="text-sm font-semibold text-emerald-700 hover:underline">← Back to estimates</Link><div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-bold sm:text-4xl">{estimate.estimate_number || "Estimate"}</h1><span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusStyles[estimate.status] ?? statusStyles.Draft}`}>{estimate.status}</span></div><p className="mt-2 text-slate-600">{estimate.project_name}</p></div><div className="flex flex-wrap gap-3">{estimate.status === "Approved" ? <button disabled={converting || deleting} onClick={convertToJob} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{converting ? "Converting..." : "Convert to Job"}</button> : null}<Link href={`/estimates/${id}/edit`} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">Edit estimate</Link><button disabled={deleting || converting} onClick={remove} className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{deleting ? "Deleting..." : "Delete"}</button></div></div>
    {successMessage && convertedJobId ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800"><p className="font-semibold">Job ready</p><p className="mt-1 text-sm">{successMessage}</p><Link href={`/jobs/${convertedJobId}`} className="mt-2 inline-block font-semibold underline">Open job details</Link></div> : null}
    {convertedJobId && !successMessage ? <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-violet-800">This estimate is linked to a job.<Link href={`/jobs/${convertedJobId}`} className="ml-2 font-semibold underline">Open job details</Link></div> : null}
    {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
    <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2 lg:grid-cols-4"><div><p className="text-sm text-slate-500">Customer</p><p className="mt-1 font-semibold">{customerLabel}</p></div><div><p className="text-sm text-slate-500">Property</p><p className="mt-1 font-semibold">{property?.property_name || "No property"}</p></div><div><p className="text-sm text-slate-500">Project type</p><p className="mt-1 font-semibold">{estimate.project_type || "Not specified"}</p></div><div><p className="text-sm text-slate-500">Valid until</p><p className="mt-1 font-semibold">{estimate.valid_until ? new Date(`${estimate.valid_until}T00:00:00`).toLocaleDateString() : "No expiration"}</p></div></section>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 px-5 py-4"><h2 className="text-xl font-semibold">Estimate items</h2></div>{items.length === 0 ? <DataState message="No line items are attached to this estimate." /> : <div className="overflow-x-auto"><table className="w-full min-w-[650px]"><thead className="bg-slate-100"><tr><th className="p-4 text-left text-sm font-semibold">Category</th><th className="p-4 text-left text-sm font-semibold">Description</th><th className="p-4 text-right text-sm font-semibold">Qty</th><th className="p-4 text-left text-sm font-semibold">Unit</th><th className="p-4 text-right text-sm font-semibold">Total</th></tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-t border-slate-200"><td className="p-4 text-slate-600">{item.category}</td><td className="p-4 font-medium">{item.description}</td><td className="p-4 text-right">{item.quantity}</td><td className="p-4">{item.unit}</td><td className="p-4 text-right font-semibold">{money.format(Number(item.line_total))}</td></tr>)}</tbody></table></div>}</section>
    <div className="grid gap-6 lg:grid-cols-[1fr_420px]">{estimate.notes ? <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="font-semibold">Notes</h2><p className="mt-3 whitespace-pre-wrap text-slate-700">{estimate.notes}</p></section> : <div />}<section className="rounded-2xl bg-slate-950 p-6 text-white"><h2 className="font-semibold">Pricing summary</h2><dl className="mt-4 space-y-2"><div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(Number(estimate.subtotal))}</dd></div><div className="flex justify-between"><dt>Overhead</dt><dd>{money.format(Number(estimate.overhead_amount))}</dd></div><div className="flex justify-between"><dt>Profit</dt><dd>{money.format(Number(estimate.profit_amount))}</dd></div><div className="flex justify-between"><dt>Tax</dt><dd>{money.format(Number(estimate.tax_amount))}</dd></div><div className="flex justify-between border-t border-slate-700 pt-3 text-xl font-bold"><dt>Total</dt><dd>{money.format(Number(estimate.total_price))}</dd></div></dl></section></div>
  </main>;
}
