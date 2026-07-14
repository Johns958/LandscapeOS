"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Job = { id: string; job_number: string | null; job_name: string | null; status: string | null; scheduled_start: string | null };

export default function JobsPage() {
  const [rows, setRows] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("jobs").select("id,job_number,job_name,status,scheduled_start").order("created_at", { ascending: false }).then(({ data, error: queryError }) => {
      if (!active) return;
      if (queryError) setError(`Could not load jobs. ${queryError.message}`);
      else setRows(data ?? []);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return <main className="space-y-8 p-5 lg:p-8">
    <PageHeader title="Jobs" description="Schedule projects and monitor work in progress." actionHref="/jobs/new" actionLabel="+ Add Job" />
    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {loading ? <DataState message="Loading jobs..." /> : rows.length === 0 ? <DataState message="No jobs have been added yet." /> : <div className="overflow-x-auto"><table className="w-full min-w-[700px]"><thead className="bg-slate-100"><tr><th className="px-5 py-4 text-left text-sm font-semibold">Job #</th><th className="px-5 py-4 text-left text-sm font-semibold">Job</th><th className="px-5 py-4 text-left text-sm font-semibold">Status</th><th className="px-5 py-4 text-left text-sm font-semibold">Start</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id} className="border-t border-slate-200 hover:bg-slate-50"><td className="px-5 py-4 text-slate-600">{row.job_number || "—"}</td><td className="px-5 py-4"><Link href={`/jobs/${row.id}`} className="font-semibold text-emerald-700 hover:underline">{row.job_name || "Unnamed job"}</Link></td><td className="px-5 py-4 text-slate-700">{row.status || "Scheduled"}</td><td className="px-5 py-4 text-slate-700">{row.scheduled_start || "—"}</td></tr>)}</tbody></table></div>}
    </div>
  </main>;
}
