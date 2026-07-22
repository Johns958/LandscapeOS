"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type Employee = { id: string; first_name: string | null; last_name: string | null; role: string | null; active: boolean | null };
type Crew = { id: string; crew_name: string | null; description: string | null; active: boolean | null; foreman_employee_id: string | null; created_at: string; updated_at: string };
type CrewMember = { id: string; crew_id: string; employee_id: string; role: string | null; active: boolean | null };
type Assignment = { id: string; crew_id: string; job_id: string; assigned_date: string | null };

type CrewSummary = Crew & { memberCount: number; assignedJobCount: number; foreman: Employee | null };

function employeeName(employee: Employee | null | undefined) {
  return [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") || "Unnamed employee";
}

function friendlyError(message: string, action: string) {
  if (/fetch failed|network/i.test(message)) return `Could not ${action}. Check your internet connection and try again.`;
  if (/column .* does not exist|schema cache/i.test(message)) return `Could not ${action}. Apply the latest Supabase crew migration and try again.`;
  return `Could not ${action}. ${message}`;
}

export default function CrewsPage() {
  const [crews, setCrews] = useState<Crew[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [crewMembers, setCrewMembers] = useState<CrewMember[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [crewName, setCrewName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("active");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("crews").select("id,crew_name,description,active,foreman_employee_id,created_at,updated_at").order("crew_name"),
      supabase.from("employees").select("id,first_name,last_name,role,active").order("first_name"),
      supabase.from("crew_members").select("id,crew_id,employee_id,role,active").order("created_at"),
      supabase.from("job_crew_assignments").select("id,crew_id,job_id,assigned_date").order("assigned_date"),
    ]).then(([crewResult, employeeResult, memberResult, assignmentResult]) => {
      if (!active) return;
      if (crewResult.error || employeeResult.error || memberResult.error || assignmentResult.error) {
        setMessage(friendlyError(crewResult.error?.message || employeeResult.error?.message || memberResult.error?.message || assignmentResult.error?.message || "unknown error", "load crew management"));
      }
      setCrews((crewResult.data ?? []) as Crew[]);
      setEmployees((employeeResult.data ?? []) as Employee[]);
      setCrewMembers((memberResult.data ?? []) as CrewMember[]);
      setAssignments((assignmentResult.data ?? []) as Assignment[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const crewSummaries = useMemo<CrewSummary[]>(() => crews.map((crew) => {
    const foreman = employees.find((employee) => employee.id === crew.foreman_employee_id) ?? null;
    const memberCount = crewMembers.filter((member) => member.crew_id === crew.id && member.active !== false).length;
    const assignedJobCount = assignments.filter((assignment) => assignment.crew_id === crew.id).length;
    return { ...crew, memberCount, assignedJobCount, foreman };
  }), [crews, employees, crewMembers, assignments]);

  const visibleCrews = useMemo(() => crewSummaries.filter((crew) => {
    if (filter === "active") return crew.active !== false;
    if (filter === "inactive") return crew.active === false;
    return true;
  }), [crewSummaries, filter]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSuccess("");
    const trimmedName = crewName.trim();
    if (!trimmedName) {
      setMessage("Enter a crew name before saving.");
      return;
    }
    setSaving(true);
    const { data, error } = await supabase.from("crews").insert({ crew_name: trimmedName, description: description.trim() || null }).select("id,crew_name,description,active,foreman_employee_id,created_at,updated_at").single();
    if (error) {
      setMessage(friendlyError(error.message, "create the crew"));
      setSaving(false);
      return;
    }
    setCrews((current) => [data as Crew, ...current]);
    setCrewName("");
    setDescription("");
    setShowCreate(false);
    setSuccess(`${trimmedName} is ready for members.`);
    setSaving(false);
  }

  return (
    <main className="space-y-7 p-5 lg:p-8">
      <PageHeader title="Crew Management" description="Organize crews, assign foremen, and keep field teams aligned." actionHref="/crews" actionLabel="+ New crew" />
      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
      {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{success}</div> : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Crew roster</h2>
            <p className="mt-1 text-sm text-slate-600">Create crews, review active teams, and open crew details.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["active", "all", "inactive"] as const).map((option) => (
              <button key={option} type="button" onClick={() => setFilter(option)} className={`rounded-full px-3 py-1.5 text-sm font-semibold capitalize ${filter === option ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}>
                {option === "all" ? "All crews" : option === "active" ? "Active" : "Inactive"}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex-1 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">Create a new crew</p>
              <button type="button" onClick={() => setShowCreate((current) => !current)} className="text-sm font-semibold text-emerald-700">{showCreate ? "Hide" : "Open"}</button>
            </div>
            {showCreate ? (
              <form onSubmit={handleCreate} className="mt-4 space-y-3">
                <label className="block space-y-2">
                  <span className="text-sm font-medium">Crew name</span>
                  <input value={crewName} onChange={(event) => setCrewName(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" placeholder="e.g. Morning Crew" />
                </label>
                <label className="block space-y-2">
                  <span className="text-sm font-medium">Description</span>
                  <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 p-3" placeholder="Notes for the crew" />
                </label>
                <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Save crew"}</button>
              </form>
            ) : null}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-900">Crew tips</p>
            <ul className="mt-2 space-y-1">
              <li>• Pick one foreman for each crew.</li>
              <li>• Add only active employees to active crews.</li>
              <li>• Archive a crew instead of deleting it.</li>
            </ul>
          </div>
        </div>
      </section>

      {loading ? <DataState message="Loading crews..." /> : visibleCrews.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">No crews match this view yet. Create one to get started.</div> : <div className="grid gap-4 xl:grid-cols-2">{visibleCrews.map((crew) => (
        <article key={crew.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-600">{crew.active === false ? "Inactive crew" : "Active crew"}</p>
              <h3 className="mt-2 text-xl font-bold text-slate-950">{crew.crew_name || "Unnamed crew"}</h3>
              <p className="mt-2 text-sm text-slate-600">{crew.description || "No crew description yet."}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${crew.active === false ? "bg-slate-200 text-slate-700" : "bg-emerald-100 text-emerald-800"}`}>{crew.active === false ? "Archived" : "Active"}</span>
          </div>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
            <div><dt className="text-slate-500">Foreman</dt><dd className="mt-1 font-semibold text-slate-900">{crew.foreman ? employeeName(crew.foreman) : "Unassigned"}</dd></div>
            <div><dt className="text-slate-500">Members</dt><dd className="mt-1 font-semibold text-slate-900">{crew.memberCount}</dd></div>
            <div><dt className="text-slate-500">Assigned jobs</dt><dd className="mt-1 font-semibold text-slate-900">{crew.assignedJobCount}</dd></div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href={`/crews/${crew.id}`} className="rounded-lg bg-emerald-600 px-4 py-2.5 font-semibold text-white hover:bg-emerald-700">Open crew details</Link>
            {crew.active === false ? <span className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Archived</span> : <span className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Ready for dispatch</span>}
          </div>
        </article>))}</div>}
    </main>
  );
}
