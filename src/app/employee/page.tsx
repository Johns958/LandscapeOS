"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Employee = { id: string; first_name: string | null; last_name: string | null; role: string | null };
type Job = {
  id: string;
  job_name: string | null;
  job_number: string | null;
  status: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  crew: string | null;
  customers: { first_name: string | null; last_name: string | null; company_name: string | null } | null;
  properties: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null;
};
type TimeEntry = {
  id: string;
  job_id: string;
  clock_in: string;
  clock_out: string | null;
  break_start: string | null;
  break_end: string | null;
  total_hours: number;
};
type Dialog = { kind: "note" | "photo"; job: Job } | null;

const statusStyles: Record<string, string> = {
  Scheduled: "bg-blue-100 text-blue-800",
  "In Progress": "bg-amber-100 text-amber-900",
  "On Hold": "bg-slate-200 text-slate-700",
  Completed: "bg-emerald-100 text-emerald-800",
  Cancelled: "bg-red-100 text-red-800",
};

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function employeeName(employee: Employee) {
  return [employee.first_name, employee.last_name].filter(Boolean).join(" ") || "Unnamed employee";
}

function isAssignedTo(job: Job, employee: Employee) {
  const crew = (job.crew || "").toLocaleLowerCase();
  const fullName = employeeName(employee).toLocaleLowerCase();
  return crew.includes(fullName);
}

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function friendlyError(error: { message: string; code?: string; details?: string | null; hint?: string | null }, action: string) {
  if (/fetch failed|network/i.test(error.message)) return `Could not ${action}. Check your connection and try again.`;

  if (process.env.NODE_ENV !== "production") {
    const context = [error.code ? `code ${error.code}` : null, error.details, error.hint].filter(Boolean).join("; ");
    return `Could not ${action}. ${error.message}${context ? ` (${context})` : ""}`;
  }

  return `Could not ${action}. ${error.message}`;
}

export default function EmployeeDashboardPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [openEntries, setOpenEntries] = useState<Record<string, TimeEntry>>({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState("");
  const [caption, setCaption] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);

  const today = useMemo(() => dateKey(new Date()), []);
  const selectedEmployee = employees.find((employee) => employee.id === employeeId) ?? null;
  const assignedJobs = useMemo(
    () => selectedEmployee ? jobs.filter((job) => isAssignedTo(job, selectedEmployee)) : [],
    [jobs, selectedEmployee],
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("employees").select("id,first_name,last_name,role").eq("active", true).order("first_name"),
      supabase
        .from("jobs")
        .select("id,job_name,job_number,status,scheduled_start,scheduled_end,crew,customers(first_name,last_name,company_name),properties(property_name,service_address,city,state,zip_code)")
        .lte("scheduled_start", today)
        .order("scheduled_start"),
    ]).then(([employeeResult, jobResult]) => {
      if (!active) return;
      const queryError = employeeResult.error ?? jobResult.error;
      if (queryError) setMessage(friendlyError(queryError, "load the employee dashboard"));
      const activeEmployees = (employeeResult.data ?? []) as Employee[];
      const todaysJobs = ((jobResult.data ?? []) as unknown as Job[]).filter(
        (job) => job.scheduled_start === today || Boolean(job.scheduled_end && job.scheduled_end >= today),
      );
      setEmployees(activeEmployees);
      setJobs(todaysJobs);
      const savedEmployee = window.localStorage.getItem("landscapeos-employee-id");
      const initialEmployee = activeEmployees.some((employee) => employee.id === savedEmployee) ? savedEmployee : activeEmployees[0]?.id;
      setEmployeeId(initialEmployee || "");
      setLoading(false);
    });
    return () => { active = false; };
  }, [today]);

  useEffect(() => {
    let active = true;
    const jobIds = assignedJobs.map((job) => job.id);
    if (!employeeId || jobIds.length === 0) {
      return () => { active = false; };
    }
    supabase
      .from("employee_time_entries")
      .select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours")
      .eq("employee_id", employeeId)
      .in("job_id", jobIds)
      .is("clock_out", null)
      .order("clock_in", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage(friendlyError(error, "load current time entries"));
        const byJob = ((data ?? []) as TimeEntry[]).reduce<Record<string, TimeEntry>>((entries, entry) => {
          if (!entries[entry.job_id]) entries[entry.job_id] = entry;
          return entries;
        }, {});
        setOpenEntries(byJob);
      });
    return () => { active = false; };
  }, [assignedJobs, employeeId]);

  function selectEmployee(id: string) {
    setEmployeeId(id);
    setOpenEntries({});
    window.localStorage.setItem("landscapeos-employee-id", id);
    setMessage("");
    setSuccess("");
  }

  async function runTimeAction(job: Job, action: "clock-in" | "clock-out" | "break-start" | "break-end") {
    if (!employeeId) return;
    const actionKey = `${job.id}:${action}`;
    const currentEntry = openEntries[job.id];
    setBusyAction(actionKey);
    setMessage("");
    setSuccess("");

    if (action === "clock-in") {
      const { data, error } = await supabase.from("employee_time_entries").insert({ employee_id: employeeId, job_id: job.id }).select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours").single();
      if (error) setMessage(friendlyError(error, "clock in"));
      else {
        setOpenEntries((entries) => ({ ...entries, [job.id]: data as TimeEntry }));
        setSuccess(`Clocked in to ${job.job_name || "job"}.`);
      }
    } else if (currentEntry) {
      const field = action === "clock-out" ? "clock_out" : action === "break-start" ? "break_start" : "break_end";
      const { data, error } = await supabase.from("employee_time_entries").update({ [field]: new Date().toISOString() }).eq("id", currentEntry.id).select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours").single();
      if (error) setMessage(friendlyError(error, action.replace("-", " ")));
      else if (action === "clock-out") {
        setOpenEntries((entries) => {
          const next = { ...entries };
          delete next[job.id];
          return next;
        });
        setSuccess(`Clocked out of ${job.job_name || "job"}. Total: ${Number(data.total_hours).toFixed(2)} hours.`);
      } else {
        setOpenEntries((entries) => ({ ...entries, [job.id]: data as TimeEntry }));
        setSuccess(action === "break-start" ? "Break started." : "Break ended.");
      }
    }
    setBusyAction("");
  }

  async function markComplete(job: Job) {
    setBusyAction(`${job.id}:complete`);
    setMessage("");
    setSuccess("");
    const { error } = await supabase.from("jobs").update({ status: "Completed" }).eq("id", job.id);
    if (error) setMessage(friendlyError(error, "mark the job complete"));
    else {
      setJobs((current) => current.map((row) => row.id === job.id ? { ...row, status: "Completed" } : row));
      setSuccess(`${job.job_name || "Job"} marked complete.`);
    }
    setBusyAction("");
  }

  function closeDialog() {
    setDialog(null);
    setNote("");
    setCaption("");
    setPhoto(null);
  }

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || dialog.kind !== "note" || !employeeId || !note.trim()) return;
    setBusyAction("dialog");
    setMessage("");
    const { error } = await supabase.from("job_notes").insert({ employee_id: employeeId, job_id: dialog.job.id, note: note.trim() });
    if (error) setMessage(friendlyError(error, "add the note"));
    else {
      setSuccess(`Note added to ${dialog.job.job_name || "job"}.`);
      closeDialog();
    }
    setBusyAction("");
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || dialog.kind !== "photo" || !employeeId || !photo) return;
    if (photo.size > 10 * 1024 * 1024) {
      setMessage("Could not upload the photo. Choose an image smaller than 10 MB.");
      return;
    }
    setBusyAction("dialog");
    setMessage("");
    const safeName = photo.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${employeeId}/${dialog.job.id}/${Date.now()}-${safeName}`;
    const uploadResult = await supabase.storage.from("job-photos").upload(path, photo, { contentType: photo.type, upsert: false });
    if (uploadResult.error) {
      setMessage(friendlyError(uploadResult.error, "upload the photo"));
      setBusyAction("");
      return;
    }
    const { data: urlData } = supabase.storage.from("job-photos").getPublicUrl(path);
    const { error } = await supabase.from("job_photos").insert({ employee_id: employeeId, job_id: dialog.job.id, photo_url: urlData.publicUrl, caption: caption.trim() || null });
    if (error) {
      await supabase.storage.from("job-photos").remove([path]);
      setMessage(friendlyError(error, "save the photo"));
    } else {
      setSuccess(`Photo uploaded to ${dialog.job.job_name || "job"}.`);
      closeDialog();
    }
    setBusyAction("");
  }

  return (
    <main className="mx-auto min-h-[calc(100vh-53px)] max-w-3xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-sm sm:p-6">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-400">Employee dashboard</p>
        <h1 className="mt-2 text-3xl font-bold">Today&apos;s jobs</h1>
        <p className="mt-2 text-slate-300">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
        <label className="mt-5 block space-y-2">
          <span className="text-sm font-medium text-slate-200">Working as</span>
          <select value={employeeId} onChange={(event) => selectEmployee(event.target.value)} disabled={loading || employees.length === 0} className="w-full rounded-xl border border-slate-600 bg-white px-4 py-3 text-base font-semibold text-slate-950 disabled:opacity-60">
            {employees.length === 0 ? <option value="">No active employees</option> : employees.map((employee) => <option key={employee.id} value={employee.id}>{employeeName(employee)}{employee.role ? ` — ${employee.role}` : ""}</option>)}
          </select>
        </label>
      </section>

      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{message}</div> : null}
      {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{success}</div> : null}

      {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-sm">Loading today&apos;s assignments...</div> : employees.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">No active employees</h2><p className="mt-2 text-sm text-slate-600">Add or activate an employee in the office dashboard to use mobile time tracking.</p></div> : assignedJobs.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">No assigned jobs today</h2><p className="mt-2 text-sm text-slate-600">This employee&apos;s full name is not listed in the crew field for any of today&apos;s scheduled jobs.</p></div> : (
        <div className="space-y-4">
          {assignedJobs.map((job) => {
            const customer = job.customers?.company_name || [job.customers?.first_name, job.customers?.last_name].filter(Boolean).join(" ") || "No customer";
            const address = [job.properties?.service_address, job.properties?.city, job.properties?.state, job.properties?.zip_code].filter(Boolean).join(", ") || "No address";
            const status = job.status || "Scheduled";
            const entry = openEntries[job.id];
            const onBreak = Boolean(entry?.break_start && !entry.break_end);
            const disabled = busyAction.startsWith(`${job.id}:`);
            return <article key={job.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 p-5">
                <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{job.job_number || "Scheduled job"}</p><h2 className="mt-1 text-xl font-bold text-slate-950">{job.job_name || "Unnamed job"}</h2></div><span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusStyles[status] ?? statusStyles.Scheduled}`}>{status}</span></div>
                {entry ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{onBreak ? "On break" : `Clocked in at ${formatTime(entry.clock_in)}`}</p> : null}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-5 text-sm">
                <div><dt className="text-slate-500">Customer</dt><dd className="mt-1 font-semibold text-slate-900">{customer}</dd></div>
                <div><dt className="text-slate-500">Property</dt><dd className="mt-1 font-semibold text-slate-900">{job.properties?.property_name || "No property"}</dd></div>
                <div className="col-span-2"><dt className="text-slate-500">Address</dt><dd className="mt-1 font-semibold text-slate-900">{address}</dd></div>
                <div className="col-span-2"><dt className="text-slate-500">Crew</dt><dd className="mt-1 font-semibold text-slate-900">{job.crew || "Unassigned"}</dd></div>
                <div><dt className="text-slate-500">Scheduled start</dt><dd className="mt-1 font-semibold text-slate-900">{formatDate(job.scheduled_start)}</dd></div>
                <div><dt className="text-slate-500">Scheduled finish</dt><dd className="mt-1 font-semibold text-slate-900">{formatDate(job.scheduled_end || job.scheduled_start)}</dd></div>
              </dl>
              <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-slate-50 p-4">
                <button type="button" disabled={disabled || Boolean(entry)} onClick={() => runTimeAction(job, "clock-in")} className="min-h-12 rounded-xl bg-emerald-600 px-3 py-3 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">Clock In</button>
                <button type="button" disabled={disabled || !entry || onBreak} onClick={() => runTimeAction(job, "clock-out")} className="min-h-12 rounded-xl bg-slate-950 px-3 py-3 font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Clock Out</button>
                <button type="button" disabled={disabled || !entry || Boolean(entry.break_start)} onClick={() => runTimeAction(job, "break-start")} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Start Break</button>
                <button type="button" disabled={disabled || !onBreak} onClick={() => runTimeAction(job, "break-end")} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">End Break</button>
                <button type="button" onClick={() => setDialog({ kind: "note", job })} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800">Add Notes</button>
                <button type="button" onClick={() => setDialog({ kind: "photo", job })} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800">Upload Photos</button>
                <button type="button" disabled={disabled || status === "Completed"} onClick={() => markComplete(job)} className="col-span-2 min-h-12 rounded-xl bg-emerald-100 px-3 py-3 font-bold text-emerald-900 hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50">{status === "Completed" ? "Job Completed" : "Mark Job Complete"}</button>
              </div>
            </article>;
          })}
        </div>
      )}

      {dialog ? <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-5"><div role="dialog" aria-modal="true" aria-labelledby="employee-dialog-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><h2 id="employee-dialog-title" className="text-xl font-bold">{dialog.kind === "note" ? "Add job note" : "Upload job photo"}</h2><p className="mt-1 text-sm text-slate-600">{dialog.job.job_name || "Unnamed job"}</p></div><button type="button" onClick={closeDialog} aria-label="Close" className="rounded-lg px-2 text-2xl text-slate-500">×</button></div>
        {dialog.kind === "note" ? <form onSubmit={addNote} className="mt-5 space-y-4"><label className="block space-y-2"><span className="text-sm font-medium">Note</span><textarea value={note} onChange={(event) => setNote(event.target.value)} required rows={5} autoFocus className="w-full rounded-xl border border-slate-300 p-3" placeholder="Work completed, site conditions, or follow-up details" /></label><button disabled={busyAction === "dialog" || !note.trim()} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white disabled:opacity-50">{busyAction === "dialog" ? "Saving..." : "Save Note"}</button></form> : <form onSubmit={uploadPhoto} className="mt-5 space-y-4"><label className="block space-y-2"><span className="text-sm font-medium">Photo</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture="environment" required onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm" /></label><label className="block space-y-2"><span className="text-sm font-medium">Caption</span><input value={caption} onChange={(event) => setCaption(event.target.value)} className="w-full rounded-xl border border-slate-300 p-3" placeholder="Optional photo description" /></label><button disabled={busyAction === "dialog" || !photo} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white disabled:opacity-50">{busyAction === "dialog" ? "Uploading..." : "Upload Photo"}</button></form>}
      </div></div> : null}
    </main>
  );
}
