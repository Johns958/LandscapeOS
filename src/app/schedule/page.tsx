"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type ViewMode = "day" | "week" | "month";
type Job = {
  id: string; customer_id: string | null; property_id: string | null; job_name: string | null;
  status: string | null; scheduled_start: string | null; scheduled_end: string | null;
  crew: string | null; priority: string | null;
};
type Crew = { id: string; crew_name: string | null; active: boolean | null };
type Customer = { id: string; first_name: string | null; last_name: string | null; company_name: string | null };
type Property = { id: string; property_name: string | null };
type ScheduleForm = { scheduled_start: string; scheduled_end: string; crew: string; priority: string; status: string };

const statuses = ["Scheduled", "In Progress", "On Hold", "Completed", "Cancelled"];
const priorities = ["Low", "Normal", "High", "Urgent"];
const statusStyles: Record<string, string> = {
  Scheduled: "border-blue-200 bg-blue-50 text-blue-900",
  "In Progress": "border-amber-200 bg-amber-50 text-amber-900",
  "On Hold": "border-slate-300 bg-slate-100 text-slate-800",
  Completed: "border-emerald-200 bg-emerald-50 text-emerald-900",
  Cancelled: "border-red-200 bg-red-50 text-red-900",
};

function parseDate(value: string) { return new Date(`${value}T00:00:00`); }
function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function addDays(date: Date, amount: number) { const next = new Date(date); next.setDate(next.getDate() + amount); return next; }
function startOfWeek(date: Date) { return addDays(date, -date.getDay()); }
function jobOccursOn(job: Job, day: Date) {
  if (!job.scheduled_start) return false;
  const key = dateKey(day);
  return job.scheduled_start <= key && (job.scheduled_end || job.scheduled_start) >= key;
}
function friendlyError(message: string, action: string) {
  if (/fetch failed|network/i.test(message)) return `Could not ${action}. Check your internet connection and try again.`;
  if (/column .* does not exist|schema cache/i.test(message)) return `Could not ${action}. Apply supabase/007_scheduling.sql and try again.`;
  return `Could not ${action}. ${message}`;
}

function ScheduleCard({ job, compact = false, customerLabel, propertyLabel, crewLabel, onEdit }: { job: Job; compact?: boolean; customerLabel: string; propertyLabel: string; crewLabel: string; onEdit: (job: Job) => void }) {
  const status = job.status || "Scheduled";
  return <article className={`rounded-lg border p-3 shadow-sm ${statusStyles[status] ?? statusStyles.Scheduled}`}>
    <div className="flex items-start justify-between gap-2"><Link href={`/jobs/${job.id}`} className="font-semibold hover:underline">{job.job_name || "Unnamed job"}</Link><button type="button" onClick={() => onEdit(job)} className="shrink-0 text-xs font-semibold underline">Edit</button></div>
    {!compact ? <div className="mt-2 space-y-1 text-xs"><p>{customerLabel}</p><p>{propertyLabel}</p><p><span className="font-semibold">Crew:</span> {crewLabel || "Unassigned"}</p><p><span className="font-semibold">Status:</span> {status}</p><p><span className="font-semibold">Dates:</span> {job.scheduled_start}{job.scheduled_end && job.scheduled_end !== job.scheduled_start ? ` – ${job.scheduled_end}` : ""}</p></div> : <p className="mt-1 truncate text-xs">{crewLabel || "Unassigned"} · {status}</p>}
  </article>;
}

export default function SchedulePage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [crews, setCrews] = useState<Crew[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [view, setView] = useState<ViewMode>("week");
  const [anchorDate, setAnchorDate] = useState(() => dateKey(new Date()));
  const [search, setSearch] = useState("");
  const [crewFilter, setCrewFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [customerFilter, setCustomerFilter] = useState("All");
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [scheduleForm, setScheduleForm] = useState<ScheduleForm>({ scheduled_start: "", scheduled_end: "", crew: "", priority: "Normal", status: "Scheduled" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("jobs").select("id,customer_id,property_id,job_name,status,scheduled_start,scheduled_end,crew,priority").order("scheduled_start"),
      supabase.from("crews").select("id,crew_name,active").order("crew_name"),
      supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name"),
      supabase.from("properties").select("id,property_name"),
    ]).then(([jobResult, crewResult, customerResult, propertyResult]) => {
      if (!active) return;
      const queryError = jobResult.error ?? crewResult.error ?? customerResult.error ?? propertyResult.error;
      if (queryError) setMessage(friendlyError(queryError.message, "load the schedule"));
      else {
        setJobs(jobResult.data ?? []);
        setCrews((crewResult.data ?? []) as Crew[]);
        setCustomers(customerResult.data ?? []);
        setProperties(propertyResult.data ?? []);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const customerMap = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers]);
  const propertyMap = useMemo(() => new Map(properties.map((property) => [property.id, property])), [properties]);
  const customerName = (customerId: string | null) => {
    const customer = customerId ? customerMap.get(customerId) : null;
    return customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";
  };
  const propertyName = (propertyId: string | null) => propertyId ? propertyMap.get(propertyId)?.property_name || "Unnamed property" : "No property";

  const crewOptions = useMemo(() => Array.from(new Set([
    ...(crews.filter((crew) => crew.active !== false).map((crew) => crew.crew_name?.trim()).filter((name): name is string => Boolean(name))),
    ...jobs.map((job) => job.crew?.trim()).filter((crew): crew is string => Boolean(crew)),
  ])).sort(), [crews, jobs]);
  const filteredJobs = useMemo(() => jobs.filter((job) => {
    const query = search.trim().toLowerCase();
    const customer = job.customer_id ? customerMap.get(job.customer_id) : null;
    const customerLabel = customer?.company_name || [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") || "No customer";
    const propertyLabel = job.property_id ? propertyMap.get(job.property_id)?.property_name || "Unnamed property" : "No property";
    const crewLabel = job.crew?.trim() || "";
    const matchesSearch = !query || [job.job_name, customerLabel, propertyLabel, crewLabel].some((value) => value?.toLowerCase().includes(query));
    return matchesSearch
      && (crewFilter === "All" || crewLabel.toLowerCase() === crewFilter.toLowerCase())
      && (statusFilter === "All" || (job.status || "Scheduled") === statusFilter)
      && (customerFilter === "All" || job.customer_id === customerFilter);
  }), [jobs, search, crewFilter, statusFilter, customerFilter, customerMap, propertyMap]);

  const anchor = useMemo(() => parseDate(anchorDate), [anchorDate]);
  const days = useMemo(() => {
    if (view === "day") return [anchor];
    if (view === "week") { const start = startOfWeek(anchor); return Array.from({ length: 7 }, (_, index) => addDays(start, index)); }
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const gridStart = startOfWeek(monthStart);
    return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  }, [view, anchor]);

  function moveDate(direction: number) {
    const next = parseDate(anchorDate);
    if (view === "day") next.setDate(next.getDate() + direction);
    else if (view === "week") next.setDate(next.getDate() + 7 * direction);
    else next.setMonth(next.getMonth() + direction, 1);
    setAnchorDate(dateKey(next));
  }

  function openEditor(job: Job) {
    setEditingJob(job);
    setScheduleForm({ scheduled_start: job.scheduled_start || anchorDate, scheduled_end: job.scheduled_end || job.scheduled_start || anchorDate, crew: job.crew || "", priority: job.priority || "Normal", status: job.status || "Scheduled" });
    setMessage("");
    setSuccessMessage("");
  }

  async function saveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingJob) return;
    setMessage("");
    if (!scheduleForm.scheduled_start) { setMessage("Choose a scheduled start date."); return; }
    if (scheduleForm.scheduled_end && scheduleForm.scheduled_end < scheduleForm.scheduled_start) { setMessage("Scheduled finish cannot be before scheduled start."); return; }
    setSaving(true);
    const update = { scheduled_start: scheduleForm.scheduled_start, scheduled_end: scheduleForm.scheduled_end || scheduleForm.scheduled_start, crew: scheduleForm.crew.trim() || null, priority: scheduleForm.priority, status: scheduleForm.status };
    const { data, error } = await supabase.from("jobs").update(update).eq("id", editingJob.id).select("scheduled_start,scheduled_end,crew,priority,status").single();
    if (error) { setMessage(friendlyError(error.message, "update this schedule item")); setSaving(false); return; }
    const selectedCrew = crews.find((crew) => crew.crew_name?.trim().toLowerCase() === scheduleForm.crew.trim().toLowerCase());
    if (scheduleForm.crew.trim()) {
      if (selectedCrew?.id) {
        await supabase.from("job_crew_assignments").upsert({ job_id: editingJob.id, crew_id: selectedCrew.id }, { onConflict: "job_id" });
      }
    } else {
      await supabase.from("job_crew_assignments").delete().eq("job_id", editingJob.id);
    }
    setJobs((current) => current.map((job) => job.id === editingJob.id ? { ...job, ...data } : job));
    setEditingJob(null);
    setSuccessMessage(`${editingJob.job_name || "Job"} was rescheduled successfully.`);
    setSaving(false);
  }

  const viewTitle = view === "day"
    ? anchor.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
    : view === "week"
      ? `${days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${days[6].toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
      : anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return <main className="space-y-7 p-5 lg:p-8">
    <PageHeader title="Schedule" description="Plan scheduled jobs by day, week, month, crew, and status." />
    {message && !editingJob ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
    {successMessage ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{successMessage}</div> : null}

    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:p-5">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search jobs, customers, properties" aria-label="Search schedule" className="rounded-lg border border-slate-300 px-3 py-2.5 xl:col-span-2" />
        <select value={crewFilter} onChange={(event) => setCrewFilter(event.target.value)} aria-label="Filter by crew" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option>All</option>{crewOptions.map((crew) => <option key={crew}>{crew}</option>)}</select>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by status" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option>All</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select>
        <select value={customerFilter} onChange={(event) => setCustomerFilter(event.target.value)} aria-label="Filter by customer" className="rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="All">All customers</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customerName(customer.id)}</option>)}</select>
      </div>
      <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">{(["day", "week", "month"] as ViewMode[]).map((mode) => <button key={mode} type="button" onClick={() => setView(mode)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize ${view === mode ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{mode} view</button>)}</div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => moveDate(-1)} aria-label="Previous date range" className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">←</button><input type="date" value={anchorDate} onChange={(event) => setAnchorDate(event.target.value)} aria-label="Schedule date" className="rounded-lg border border-slate-300 px-3 py-2" /><button type="button" onClick={() => setAnchorDate(dateKey(new Date()))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Today</button><button type="button" onClick={() => moveDate(1)} aria-label="Next date range" className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">→</button></div>
      </div>
    </section>

    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">{viewTitle}</h2><p className="text-sm text-slate-500">{filteredJobs.filter((job) => job.scheduled_start).length} scheduled · {filteredJobs.filter((job) => !job.scheduled_start).length} unscheduled</p></div>
    {loading ? <DataState message="Loading schedule..." /> : view === "month" ? <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="grid min-w-[980px] grid-cols-7">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div key={day} className="border-b border-r border-slate-200 bg-slate-100 p-3 text-center text-sm font-semibold">{day}</div>)}{days.map((day) => { const dayJobs = filteredJobs.filter((job) => jobOccursOn(job, day)); const inMonth = day.getMonth() === anchor.getMonth(); return <div key={dateKey(day)} className={`min-h-36 border-b border-r border-slate-200 p-2 ${inMonth ? "bg-white" : "bg-slate-50 text-slate-400"}`}><p className={`mb-2 text-sm font-semibold ${dateKey(day) === dateKey(new Date()) ? "text-emerald-700" : ""}`}>{day.getDate()}</p><div className="space-y-2">{dayJobs.slice(0, 3).map((job) => <ScheduleCard key={job.id} job={job} compact customerLabel={customerName(job.customer_id)} propertyLabel={propertyName(job.property_id)} crewLabel={crews.find((crew) => crew.crew_name?.trim() === job.crew?.trim())?.crew_name || job.crew || "Unassigned"} onEdit={openEditor} />)}{dayJobs.length > 3 ? <p className="text-xs font-semibold text-slate-500">+{dayJobs.length - 3} more</p> : null}</div></div>; })}</div></div> : <div className={`grid gap-4 ${view === "week" ? "lg:grid-cols-7" : "grid-cols-1"}`}>{days.map((day) => { const dayJobs = filteredJobs.filter((job) => jobOccursOn(job, day)); return <section key={dateKey(day)} className="min-h-44 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="border-b border-slate-200 pb-3"><p className="text-sm font-semibold text-slate-500">{day.toLocaleDateString(undefined, { weekday: "long" })}</p><p className="text-lg font-bold">{day.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p></div><div className="mt-3 space-y-3">{dayJobs.length ? dayJobs.map((job) => <ScheduleCard key={job.id} job={job} customerLabel={customerName(job.customer_id)} propertyLabel={propertyName(job.property_id)} crewLabel={crews.find((crew) => crew.crew_name?.trim() === job.crew?.trim())?.crew_name || job.crew || "Unassigned"} onEdit={openEditor} />) : <p className="py-6 text-center text-sm text-slate-400">No scheduled jobs</p>}</div></section>; })}</div>}

    {editingJob ? <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-5"><div role="dialog" aria-modal="true" aria-labelledby="schedule-dialog-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl"><div className="flex items-start justify-between gap-4"><div><h2 id="schedule-dialog-title" className="text-2xl font-bold">Edit schedule</h2><p className="mt-1 text-slate-600">{editingJob.job_name || "Unnamed job"}</p></div><button type="button" onClick={() => setEditingJob(null)} aria-label="Close schedule editor" className="text-2xl text-slate-500">×</button></div><form onSubmit={saveSchedule} className="mt-6 space-y-5"><div className="grid gap-4 sm:grid-cols-2"><label className="space-y-2"><span className="text-sm font-medium">Scheduled start *</span><input type="date" value={scheduleForm.scheduled_start} onChange={(event) => setScheduleForm((current) => ({ ...current, scheduled_start: event.target.value }))} className="w-full rounded-lg border border-slate-300 p-3" /></label><label className="space-y-2"><span className="text-sm font-medium">Scheduled finish</span><input type="date" value={scheduleForm.scheduled_end} onChange={(event) => setScheduleForm((current) => ({ ...current, scheduled_end: event.target.value }))} className="w-full rounded-lg border border-slate-300 p-3" /></label><label className="space-y-2"><span className="text-sm font-medium">Crew</span><select value={scheduleForm.crew} onChange={(event) => setScheduleForm((current) => ({ ...current, crew: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white p-3"><option value="">Unassigned</option>{crewOptions.map((crew) => <option key={crew} value={crew}>{crew}</option>)}</select></label><label className="space-y-2"><span className="text-sm font-medium">Priority</span><select value={scheduleForm.priority} onChange={(event) => setScheduleForm((current) => ({ ...current, priority: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white p-3">{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label><label className="space-y-2 sm:col-span-2"><span className="text-sm font-medium">Status</span><select value={scheduleForm.status} onChange={(event) => setScheduleForm((current) => ({ ...current, status: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white p-3">{statuses.map((status) => <option key={status}>{status}</option>)}</select></label></div>{message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}<div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" disabled={saving} onClick={() => setEditingJob(null)} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold">Cancel</button><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Saving..." : "Save schedule"}</button></div></form></div></div> : null}
  </main>;
}
