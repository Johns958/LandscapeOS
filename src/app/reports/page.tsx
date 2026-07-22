"use client";

import { useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type BillingReport = { id: string; report_type: string; report_status: string; report_name: string; route_id: string | null; report_month: string | null; billing_window_start: string | null; billing_window_end: string | null; notes: string | null };
type BillingLine = { id: string; report_id: string; service_date: string | null; service_status: string | null; pricing_method: string | null; quantity: number | null; unit_rate: number | null; billable_amount: number | null; is_exception: boolean | null; review_status: string | null; manual_adjustment_amount: number | null; manual_adjustment_reason: string | null; invoice_id: string | null; route_name: string | null; event_name: string | null; round_name: string | null; notes: string | null };
type SnowSiteVisit = {
  id: string;
  route_id: string;
  job_id: string;
  visit_number: number;
  completed_at: string;
  notes: string | null;
  routes?: { route_name: string | null }[] | { route_name: string | null } | null;
  jobs?: { job_name: string | null; job_number: string | null }[] | { job_name: string | null; job_number: string | null } | null;
};

type LineDraft = { amount: string; reason: string };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function ReportsPage() {
  const [reports, setReports] = useState<BillingReport[]>([]);
  const [lines, setLines] = useState<BillingLine[]>([]);
  const [snowSiteVisits, setSnowSiteVisits] = useState<SnowSiteVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("billing_reports").select("id,report_type,report_status,report_name,route_id,report_month,billing_window_start,billing_window_end,notes").order("created_at", { ascending: false }),
      supabase.from("billing_report_lines").select("id,report_id,service_date,service_status,pricing_method,quantity,unit_rate,billable_amount,is_exception,review_status,manual_adjustment_amount,manual_adjustment_reason,invoice_id,route_name,event_name,round_name,notes").order("created_at", { ascending: false }),
      supabase.from("snow_site_visits").select("id,route_id,job_id,visit_number,completed_at,notes,routes(route_name),jobs(job_name,job_number)").order("completed_at", { ascending: false }),
    ]).then(([reportResult, lineResult, snowVisitResult]) => {
      if (!active) return;
      if (reportResult.error || lineResult.error || snowVisitResult.error) {
        setMessage(`Could not load billing reports. ${(reportResult.error ?? lineResult.error ?? snowVisitResult.error)?.message}`);
      }
      setReports((reportResult.data ?? []) as BillingReport[]);
      setLines((lineResult.data ?? []) as BillingLine[]);
      setSnowSiteVisits((snowVisitResult.data ?? []) as SnowSiteVisit[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const groupedLines = useMemo(() => {
    return reports.map((report) => ({
      report,
      lines: lines.filter((line) => line.report_id === report.id),
    }));
  }, [lines, reports]);

  const snowVisitSummary = useMemo(() => {
    const grouped = new Map<string, { key: string; routeName: string; siteLabel: string; visits: number }>();
    for (const visit of snowSiteVisits) {
      const route = Array.isArray(visit.routes) ? visit.routes[0] : visit.routes;
      const job = Array.isArray(visit.jobs) ? visit.jobs[0] : visit.jobs;
      const key = `${visit.route_id}:${visit.job_id}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          key,
          routeName: route?.route_name || "Route",
          siteLabel: job?.job_name || job?.job_number || visit.job_id,
          visits: 0,
        });
      }
      grouped.get(key)!.visits += 1;
    }
    return Array.from(grouped.values()).sort((left, right) => right.visits - left.visits);
  }, [snowSiteVisits]);

  async function approveLine(lineId: string) {
    const { error } = await supabase.from("billing_report_lines").update({ review_status: "Approved", approved_at: new Date().toISOString() }).eq("id", lineId);
    if (error) {
      setMessage(`Could not approve the line. ${error.message}`);
      return;
    }
    setLines((current) => current.map((line) => (line.id === lineId ? { ...line, review_status: "Approved" } : line)));
    setSuccess("Line approved.");
    setMessage("");
  }

  async function approveReport(reportId: string) {
    const { error } = await supabase.from("billing_reports").update({ report_status: "Approved for Billing", approved_at: new Date().toISOString() }).eq("id", reportId);
    if (error) {
      setMessage(`Could not approve the report. ${error.message}`);
      return;
    }
    setReports((current) => current.map((report) => (report.id === reportId ? { ...report, report_status: "Approved for Billing" } : report)));
    setSuccess("Report approved for billing.");
    setMessage("");
  }

  async function addAdjustment(lineId: string) {
    const draft = drafts[lineId];
    const amount = Number(draft?.amount || 0);
    const reason = (draft?.reason || "").trim();
    if (!reason) {
      setMessage("A manual adjustment reason is required.");
      return;
    }
    const { error } = await supabase.from("billing_report_adjustments").insert({ billing_report_line_id: lineId, adjustment_amount: amount, reason });
    if (error) {
      setMessage(`Could not add the adjustment. ${error.message}`);
      return;
    }
    setLines((current) => current.map((line) => (line.id === lineId ? { ...line, manual_adjustment_amount: amount, manual_adjustment_reason: reason } : line)));
    setDrafts((current) => ({ ...current, [lineId]: { amount: "", reason: "" } }));
    setSuccess("Manual adjustment saved.");
    setMessage("");
  }

  async function generateInvoices(reportId: string) {
    const { data, error } = await supabase.rpc("create_invoices_from_billing_report", { p_report_id: reportId });
    if (error) {
      setMessage(`Could not generate invoices. ${error.message}`);
      return;
    }
    const created = Array.isArray(data) ? data.length : 0;
    setSuccess(created > 0 ? `Generated ${created} invoice${created === 1 ? "" : "s"}.` : "No approved, uninvoiced lines were available.");
    setMessage("");
  }

  return (
    <main className="space-y-6 p-5 lg:p-8">
      <PageHeader title="Reports" description="Review draft billing reports, approve lines, and prepare invoicing from approved services only." />
      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
      {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{success}</div> : null}
      {loading ? <DataState message="Loading billing reports..." /> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">Snow Site Visit History</h2>
        {snowSiteVisits.length === 0 ? <p className="mt-3 text-sm text-slate-500">No completed snow site visits recorded yet.</p> : (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {snowVisitSummary.map((entry) => (
                <div key={entry.key} className="rounded-xl border border-slate-200 p-3 text-sm">
                  <p className="font-semibold text-slate-900">{entry.siteLabel}</p>
                  <p className="text-slate-600">{entry.routeName}</p>
                  <p className="mt-1 font-medium text-emerald-700">{entry.visits} visit{entry.visits === 1 ? "" : "s"}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-slate-100 text-left">
                  <tr>
                    {['Completed at','Event','Site','Visit #','Notes'].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {snowSiteVisits.map((visit) => {
                    const job = Array.isArray(visit.jobs) ? visit.jobs[0] : visit.jobs;
                    return (
                      <tr key={visit.id} className="border-t border-slate-200">
                        <td className="px-4 py-3">{new Date(visit.completed_at).toLocaleString()}</td>
                        <td className="px-4 py-3">{Array.isArray(visit.routes) ? visit.routes[0]?.route_name || "Route" : visit.routes?.route_name || "Route"}</td>
                        <td className="px-4 py-3">{job?.job_name || job?.job_number || visit.job_id}</td>
                        <td className="px-4 py-3">Visit {visit.visit_number}</td>
                        <td className="px-4 py-3">{visit.notes || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-6">
        {groupedLines.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">No billing reports yet.</div> : groupedLines.map(({ report, lines: reportLines }) => (
          <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-xl font-bold">{report.report_name}</h2>
                <p className="text-sm text-slate-500">{report.report_type} · {report.report_status}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void approveReport(report.id)} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">Approve report</button>
                <button type="button" onClick={() => void generateInvoices(report.id)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold">Generate invoices</button>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm">
                <thead className="bg-slate-100 text-left">
                  <tr>
                    {['Line','Service date','Status','Pricing method','Qty','Rate','Amount','Review','Actions'].map((heading) => <th key={heading} className="px-4 py-3 font-semibold">{heading}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {reportLines.length === 0 ? <tr><td className="px-4 py-4 text-slate-500" colSpan={9}>No report lines found.</td></tr> : reportLines.map((line) => {
                    const lineDraft = drafts[line.id] ?? { amount: "", reason: "" };
                    return (
                      <tr key={line.id} className="border-t border-slate-200 align-top">
                        <td className="px-4 py-4 font-medium">{line.route_name || line.event_name || line.round_name || line.id}</td>
                        <td className="px-4 py-4">{line.service_date ? new Date(`${line.service_date}T00:00:00`).toLocaleDateString() : "—"}</td>
                        <td className="px-4 py-4">{line.service_status || "—"}{line.is_exception ? <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">Exception</span> : null}</td>
                        <td className="px-4 py-4">{line.pricing_method || "—"}</td>
                        <td className="px-4 py-4">{Number(line.quantity ?? 0).toFixed(2)}</td>
                        <td className="px-4 py-4">{money.format(Number(line.unit_rate ?? 0))}</td>
                        <td className="px-4 py-4 font-semibold">{money.format(Number(line.billable_amount ?? 0) + Number(line.manual_adjustment_amount ?? 0))}</td>
                        <td className="px-4 py-4">{line.review_status || "Pending"}</td>
                        <td className="px-4 py-4">
                          <div className="space-y-3">
                            <button type="button" onClick={() => void approveLine(line.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Approve line</button>
                            <div className="grid gap-2 rounded-lg border border-slate-200 p-3">
                              <input value={lineDraft.amount} onChange={(event) => setDrafts((current) => ({ ...current, [line.id]: { amount: event.target.value, reason: current[line.id]?.reason || "" } }))} type="number" step="0.01" className="rounded-lg border border-slate-300 px-3 py-2" placeholder="Adjustment amount" />
                              <input value={lineDraft.reason} onChange={(event) => setDrafts((current) => ({ ...current, [line.id]: { amount: current[line.id]?.amount || "", reason: event.target.value } }))} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="Adjustment reason" />
                              <button type="button" onClick={() => void addAdjustment(line.id)} className="rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white">Add adjustment</button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}