"use client";

import { useEffect, useMemo, useState } from "react";
import { DataState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type RouteStop = {
  id: string;
  service_date: string | null;
  status: string | null;
  completion_state: string | null;
  notes: string | null;
  is_carried_over: boolean | null;
  jobs?: { job_name: string | null; job_number: string | null; customers: { company_name: string | null; first_name: string | null; last_name: string | null } | null; properties: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null }[] | { job_name: string | null; job_number: string | null; customers: { company_name: string | null; first_name: string | null; last_name: string | null } | null; properties: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null } | null;
  route_occurrences?: { occurrence_label: string | null; occurrence_date: string | null; routes: { route_name: string | null; route_type: string | null } | null }[] | { occurrence_label: string | null; occurrence_date: string | null; routes: { route_name: string | null; route_type: string | null } | null } | null;
};

type SnowStop = {
  id: string;
  service_date: string | null;
  status: string | null;
  completion_state: string | null;
  notes: string | null;
  jobs?: { job_name: string | null; job_number: string | null; customers: { company_name: string | null; first_name: string | null; last_name: string | null } | null; properties: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null }[] | { job_name: string | null; job_number: string | null; customers: { company_name: string | null; first_name: string | null; last_name: string | null } | null; properties: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null } | null;
  snow_event_rounds?: { round_name: string | null; round_number: number | null; snow_events: { event_name: string | null; event_date: string | null; status: string | null; routes: { route_name: string | null; route_type: string | null } | null } | null }[] | { round_name: string | null; round_number: number | null; snow_events: { event_name: string | null; event_date: string | null; status: string | null; routes: { route_name: string | null; route_type: string | null } | null } | null } | null;
};

function customerLabel(customer: { company_name: string | null; first_name: string | null; last_name: string | null } | null | undefined) {
  if (!customer) return "Unknown customer";
  return customer.company_name || [customer.first_name, customer.last_name].filter(Boolean).join(" ") || "Unknown customer";
}

function firstItem<T>(value: T | T[] | null | undefined) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function propertyLabel(property: { property_name: string | null; service_address: string | null; city: string | null; state: string | null; zip_code: string | null } | null | undefined) {
  if (!property) return "Unknown property";
  return property.property_name || property.service_address || "Unknown property";
}

export default function MissedServicesPage() {
  const [maintenanceStops, setMaintenanceStops] = useState<RouteStop[]>([]);
  const [snowStops, setSnowStops] = useState<SnowStop[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("route_occurrence_stops").select("id,service_date,status,completion_state,notes,is_carried_over,jobs(job_name,job_number,customers(company_name,first_name,last_name),properties(property_name,service_address,city,state,zip_code)),route_occurrences(occurrence_label,occurrence_date,routes(route_name,route_type))").neq("completion_state", "Completed").order("service_date", { ascending: false }),
      supabase.from("snow_event_round_stops").select("id,service_date,status,completion_state,notes,jobs(job_name,job_number,customers(company_name,first_name,last_name),properties(property_name,service_address,city,state,zip_code)),snow_event_rounds(round_name,round_number,snow_events(event_name,event_date,status,routes(route_name,route_type)))").neq("completion_state", "Completed").order("service_date", { ascending: false }),
    ]).then(([maintenanceResult, snowResult]) => {
      if (!active) return;
      if (maintenanceResult.error || snowResult.error) {
        setMessage(`Could not load missed services. ${(maintenanceResult.error ?? snowResult.error)?.message}`);
      }
      setMaintenanceStops((maintenanceResult.data ?? []) as unknown as RouteStop[]);
      setSnowStops((snowResult.data ?? []) as unknown as SnowStop[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const missedServices = useMemo(() => maintenanceStops.filter((stop) => stop.status === "Postponed" || stop.is_carried_over || stop.completion_state === "Cancelled"), [maintenanceStops]);
  const incompleteServices = useMemo(() => maintenanceStops.filter((stop) => stop.completion_state !== "Completed"), [maintenanceStops]);
  const snowExceptions = useMemo(() => snowStops.filter((stop) => stop.completion_state !== "Completed"), [snowStops]);

  return (
    <main className="space-y-6 p-5 lg:p-8">
      <PageHeader title="Missed Services" description="Track missed work, incomplete service, and snow exceptions without opening a broader operations dashboard." />
      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}

      {loading ? <DataState message="Loading missed services..." /> : null}

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">Missed Services</h2>
          <div className="mt-4 space-y-3">
            {missedServices.length === 0 ? <p className="text-sm text-slate-500">No missed services found.</p> : missedServices.map((stop) => {
              const job = firstItem(stop.jobs);
              return <div key={stop.id} className="rounded-xl border border-slate-200 p-3 text-sm"><p className="font-semibold text-slate-950">{customerLabel(job?.customers)} · {propertyLabel(job?.properties)}</p><p className="text-slate-600">{job?.job_name || job?.job_number || "Service site"}</p><p className="mt-1 text-slate-500">{stop.is_carried_over ? "Route carried over because it was not completed" : stop.status || stop.completion_state || "Needs review"}</p></div>;
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">Incomplete Services</h2>
          <div className="mt-4 space-y-3">
            {incompleteServices.length === 0 ? <p className="text-sm text-slate-500">No incomplete services found.</p> : incompleteServices.map((stop) => {
              const job = firstItem(stop.jobs);
              return <div key={stop.id} className="rounded-xl border border-slate-200 p-3 text-sm"><p className="font-semibold text-slate-950">{customerLabel(job?.customers)} · {propertyLabel(job?.properties)}</p><p className="text-slate-600">{job?.job_name || job?.job_number || "Service site"}</p><p className="mt-1 text-slate-500">{stop.completion_state === "Not Started" ? "No site clock-in recorded" : stop.completion_state === "In Progress" ? "Site started but not completed" : "Service cannot be confirmed as complete"}</p></div>;
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold">Snow Exceptions</h2>
          <div className="mt-4 space-y-3">
            {snowExceptions.length === 0 ? <p className="text-sm text-slate-500">No snow exceptions found.</p> : snowExceptions.map((stop) => {
              const job = firstItem(stop.jobs);
              return <div key={stop.id} className="rounded-xl border border-slate-200 p-3 text-sm"><p className="font-semibold text-slate-950">{customerLabel(job?.customers)} · {propertyLabel(job?.properties)}</p><p className="text-slate-600">{job?.job_name || job?.job_number || "Snow site"}</p><p className="mt-1 text-slate-500">A property assigned to an active Snow route has no recorded service.</p></div>;
            })}
          </div>
        </div>
      </section>
    </main>
  );
}