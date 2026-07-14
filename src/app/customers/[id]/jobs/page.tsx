"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CustomerTabs } from "@/components/customer-tabs";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Job = { id: string; job_number: string | null; job_name: string | null; status: string | null; scheduled_start: string | null; scheduled_end: string | null };

export default function CustomerJobsPage() {
  const { id: customerId } = useParams<{ id: string }>();
  const [rows, setRows] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("jobs").select("id,job_number,job_name,status,scheduled_start,scheduled_end").eq("customer_id", customerId).order("created_at", { ascending: false }).then(({ data, error: queryError }) => {
      if (!active) return;
      if (queryError) setError(`Could not load jobs. ${queryError.message}`);
      else setRows(data ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [customerId]);

  return <main className="space-y-7 p-5 lg:p-8">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><Link href={`/customers/${customerId}`} className="text-sm font-semibold text-emerald-700 hover:underline">← Back to customer</Link><h1 className="mt-3 text-4xl font-bold">Jobs</h1><p className="mt-2 text-slate-600">Jobs for this customer.</p></div><Link href={`/customers/${customerId}/jobs/new`} className="rounded-lg bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700">+ New Job</Link></div>
    <CustomerTabs customerId={customerId} />
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">{loading ? <DataState message="Loading jobs..." /> : rows.length === 0 ? <DataState message="No jobs have been added." /> : <div className="overflow-x-auto"><table className="w-full min-w-[700px]"><thead className="bg-slate-100"><tr><th className="p-4 text-left">Job</th><th className="p-4 text-left">Status</th><th className="p-4 text-left">Start</th><th className="p-4 text-left">End</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-200 hover:bg-slate-50"><td className="p-4"><Link href={`/jobs/${row.id}`} className="font-semibold text-emerald-700 hover:underline">{row.job_name || "Unnamed job"}</Link><p className="text-sm text-slate-500">{row.job_number || "—"}</p></td><td className="p-4">{row.status || "Scheduled"}</td><td className="p-4">{row.scheduled_start || "—"}</td><td className="p-4">{row.scheduled_end || "—"}</td></tr>)}</tbody></table></div>}</div>
  </main>;
}
