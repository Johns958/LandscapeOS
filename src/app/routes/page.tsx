"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataState } from "@/components/data-state";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type RouteRecord = {
  id: string;
  route_name: string | null;
  description: string | null;
  active: boolean | null;
  route_type: string | null;
  created_at: string | null;
};
type RouteTemplateLite = { route_id: string; recurrence_enabled: boolean | null; selected_weekdays: string[] | null };
type RouteDayLite = { id: string; route_id: string };
type RouteDayEmployeeLite = { route_day_id: string; employee_id: string };
type RouteDayJobLite = {
  route_day_id: string;
  job_id: string;
  jobs?:
    | { property_id: string | null; properties?: { property_name: string | null; service_address: string | null } | { property_name: string | null; service_address: string | null }[] | null }
    | { property_id: string | null; properties?: { property_name: string | null; service_address: string | null } | { property_name: string | null; service_address: string | null }[] | null }[]
    | null;
};
type RouteOccurrenceLite = { id: string; route_id: string; occurrence_date: string | null; created_at: string | null; status: string | null; route_type: string | null };
type RouteOccurrenceEmployeeLite = { occurrence_id: string; employee_id: string };
type RouteOccurrenceStopLite = { occurrence_id: string; job_id: string };

type SyncStatus =
  | "READY"
  | "SITE_MISSING_PROPERTY_INFO"
  | "NO_EMPLOYEES"
  | "NO_SITES"
  | "NO_TODAY_OCCURRENCE"
  | "OCCURRENCE_EMPLOYEES_MISSING"
  | "OCCURRENCE_SITES_MISSING";

type RouteHealth = {
  recurringDays: string;
  employeeCount: number;
  siteCount: number;
  todayOccurrenceId: string | null;
  occurrenceEmployeeCount: number;
  occurrenceSiteCount: number;
  syncStatus: SyncStatus;
  warnings: string[];
};

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const ROUTE_TYPE_OPTIONS = [
  { value: "Standard", label: "Landscape" },
  { value: "Snow", label: "Snow" },
] as const;

type RouteTypeValue = (typeof ROUTE_TYPE_OPTIONS)[number]["value"];

function routeTypeLabel(routeType: string | null) {
  if (routeType === "Standard") return "Landscape";
  if (routeType === "Snow") return "Snow";
  return "Landscape";
}

function todayKey() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function firstItem<T>(value: T | T[] | null | undefined) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function isRouteJobValid(row: RouteDayJobLite) {
  const job = firstItem(row.jobs);
  if (!job?.property_id) return false;
  const property = firstItem(job.properties);
  if (!property?.property_name) return false;
  if (!property?.service_address) return false;
  return true;
}

export default function RoutesPage() {
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [healthByRoute, setHealthByRoute] = useState<Record<string, RouteHealth>>({});
  const [routeView, setRouteView] = useState<"Landscape" | "Snow">("Landscape");
  const [loading, setLoading] = useState(true);
  const [routeName, setRouteName] = useState("");
  const [description, setDescription] = useState("");
  const [routeType, setRouteType] = useState<RouteTypeValue>("Standard");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const routesScrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const [showRoutesBottomScrollSlider, setShowRoutesBottomScrollSlider] = useState(false);
  const [routesBottomScrollValue, setRoutesBottomScrollValue] = useState(0);
  const [routesBottomScrollMax, setRoutesBottomScrollMax] = useState(0);
  const [routesBottomSliderLayout, setRoutesBottomSliderLayout] = useState({ left: 16, width: 0 });

  const loadRoutes = useCallback(async () => {
    const today = todayKey();
    const [
      routeResult,
      templateResult,
      dayResult,
      dayEmployeeResult,
      dayJobResult,
      occurrenceResult,
      occurrenceEmployeeResult,
      occurrenceStopResult,
    ] = await Promise.all([
      supabase.from("routes").select("id,route_name,description,active,route_type,created_at").order("route_name"),
      supabase.from("route_templates").select("route_id,recurrence_enabled,selected_weekdays"),
      supabase.from("route_days").select("id,route_id"),
      supabase.from("route_day_employees").select("route_day_id,employee_id"),
      supabase.from("route_day_jobs").select("route_day_id,job_id,jobs(property_id,properties(property_name,service_address))"),
      supabase.from("route_occurrences").select("id,route_id,occurrence_date,created_at,status,route_type").eq("occurrence_date", today),
      supabase.from("route_occurrence_employees").select("occurrence_id,employee_id"),
      supabase.from("route_occurrence_stops").select("occurrence_id,job_id"),
    ]);

    const error = routeResult.error
      ?? templateResult.error
      ?? dayResult.error
      ?? dayEmployeeResult.error
      ?? dayJobResult.error
      ?? occurrenceResult.error
      ?? occurrenceEmployeeResult.error
      ?? occurrenceStopResult.error;

    if (error) {
      setMessage(`Could not load routes. ${error.message}`);
      setLoading(false);
      return;
    }

    const routeRows = (routeResult.data ?? []) as RouteRecord[];
    const templateRows = (templateResult.data ?? []) as RouteTemplateLite[];
    const dayRows = (dayResult.data ?? []) as RouteDayLite[];
    const dayEmployeeRows = (dayEmployeeResult.data ?? []) as RouteDayEmployeeLite[];
    const dayJobRows = (dayJobResult.data ?? []) as RouteDayJobLite[];
    const occurrenceRows = ((occurrenceResult.data ?? []) as RouteOccurrenceLite[])
      .filter((occurrence) => occurrence.status !== "Cancelled");
    const occurrenceEmployeeRows = (occurrenceEmployeeResult.data ?? []) as RouteOccurrenceEmployeeLite[];
    const occurrenceStopRows = (occurrenceStopResult.data ?? []) as RouteOccurrenceStopLite[];

    const dayIdsByRoute = new Map<string, string[]>();
    for (const row of dayRows) {
      const current = dayIdsByRoute.get(row.route_id) ?? [];
      current.push(row.id);
      dayIdsByRoute.set(row.route_id, current);
    }

    const health: Record<string, RouteHealth> = {};
    for (const route of routeRows) {
      const routeDayIds = dayIdsByRoute.get(route.id) ?? [];
      const routeEmployeeIds = new Set(
        dayEmployeeRows
          .filter((row) => routeDayIds.includes(row.route_day_id))
          .map((row) => row.employee_id),
      );
      const routeJobIds = new Set(
        dayJobRows
          .filter((row) => routeDayIds.includes(row.route_day_id))
          .map((row) => row.job_id),
      );
      const routeJobRows = dayJobRows.filter((row) => routeDayIds.includes(row.route_day_id));
      const missingPropertySiteCount = routeJobRows.filter((row) => !isRouteJobValid(row)).length;
      const template = templateRows.find((row) => row.route_id === route.id) ?? null;
      const recurringDays = template?.recurrence_enabled
        ? (template.selected_weekdays?.join(", ") || "Not set")
        : "Not recurring";

      const todayOccurrences = occurrenceRows
        .filter((row) => row.route_id === route.id)
        .sort((left, right) => (right.created_at || "").localeCompare(left.created_at || ""));
      const todayOccurrenceId = todayOccurrences[0]?.id ?? null;

      const occurrenceEmployeeCount = todayOccurrenceId
        ? new Set(occurrenceEmployeeRows.filter((row) => row.occurrence_id === todayOccurrenceId).map((row) => row.employee_id)).size
        : 0;
      const occurrenceSiteCount = todayOccurrenceId
        ? new Set(occurrenceStopRows.filter((row) => row.occurrence_id === todayOccurrenceId).map((row) => row.job_id)).size
        : 0;

      let syncStatus: SyncStatus = "READY";
      if (missingPropertySiteCount > 0) syncStatus = "SITE_MISSING_PROPERTY_INFO";
      else if (routeEmployeeIds.size === 0) syncStatus = "NO_EMPLOYEES";
      else if (routeJobIds.size === 0) syncStatus = "NO_SITES";
      else if (!todayOccurrenceId) syncStatus = "NO_TODAY_OCCURRENCE";
      else if (occurrenceEmployeeCount === 0) syncStatus = "OCCURRENCE_EMPLOYEES_MISSING";
      else if (routeJobIds.size > 0 && occurrenceSiteCount === 0) syncStatus = "OCCURRENCE_SITES_MISSING";

      const warnings: string[] = [];
      if (syncStatus === "SITE_MISSING_PROPERTY_INFO") warnings.push("Site missing property information");
      if (syncStatus === "NO_EMPLOYEES") warnings.push("No employees assigned");
      if (syncStatus === "NO_SITES") warnings.push("No Sites assigned");
      if (syncStatus === "NO_TODAY_OCCURRENCE") warnings.push("No current occurrence");
      if (syncStatus === "OCCURRENCE_EMPLOYEES_MISSING") warnings.push("Occurrence missing employees");
      if (syncStatus === "OCCURRENCE_SITES_MISSING") warnings.push("Occurrence missing Sites");

      health[route.id] = {
        recurringDays,
        employeeCount: routeEmployeeIds.size,
        siteCount: routeJobIds.size,
        todayOccurrenceId,
        occurrenceEmployeeCount,
        occurrenceSiteCount,
        syncStatus,
        warnings,
      };
    }

    setRoutes(routeRows);
    setHealthByRoute(health);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRoutes();
  }, [loadRoutes]);

  async function createRoute(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!routeName.trim()) {
      setMessage("Route name is required.");
      return;
    }
    const { data, error } = await supabase.from("routes").insert({ route_name: routeName.trim(), description: description.trim() || null, route_type: routeType }).select("id,route_name,description,active,route_type,created_at").single();
    if (error) {
      setMessage(`Could not create route. ${error.message}`);
      return;
    }
    const created = data as RouteRecord;
    setRoutes((current) => [created, ...current]);
    setRouteName("");
    setDescription("");
    setRouteType("Standard");
    setSuccess(`Route “${created.route_name}” created.`);
    setMessage("");

    await supabase.from("route_templates").upsert({
      route_id: created.id,
      route_type: routeType,
      recurrence_enabled: false,
      effective_start_date: null,
      effective_end_date: null,
      selected_weekdays: [...DAYS],
      default_start_time: null,
      notes: description.trim() || null,
    }, { onConflict: "route_id" });

    for (const day of DAYS) {
      await supabase.from("route_days").insert({ route_id: created.id, day_of_week: day, status: "Planned" });
    }
  }

  const activeRoutes = useMemo(() => routes.filter((route) => route.active !== false), [routes]);
  const displayedRoutes = useMemo(() => {
    const expectedType = routeView === "Landscape" ? "Standard" : "Snow";
    return activeRoutes.filter((route) => (route.route_type || "Standard") === expectedType);
  }, [activeRoutes, routeView]);

  useEffect(() => {
    const sync = () => {
      const pageMax = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      setRoutesBottomScrollMax(pageMax);
      setRoutesBottomScrollValue(Math.min(window.scrollX, pageMax));

      if (pageMax === 0) {
        setShowRoutesBottomScrollSlider(false);
        return;
      }

      const rect = routesScrollAnchorRef.current?.getBoundingClientRect();
      const left = Math.max(12, Math.round(rect?.left ?? 12));
      const maxWidth = Math.max(220, window.innerWidth - left - 12);
      const baseWidth = rect ? Math.round(rect.width) : (window.innerWidth - 24);
      const width = Math.max(220, Math.min(baseWidth, maxWidth, 520));
      setRoutesBottomSliderLayout({ left, width });
      setShowRoutesBottomScrollSlider(true);
    };

    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, { passive: true });

    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync);
    };
  }, [displayedRoutes.length, routeView, loading]);

  return (
    <main className="space-y-6 p-5 lg:p-8">
      <PageHeader title="Routes" description="Create weekly routes and manage daily assignments without relying on the old crew workflow." />
      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{message}</div> : null}
      {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">{success}</div> : null}

      <section className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div ref={routesScrollAnchorRef} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-xl font-bold">Create route</h2>
          <form onSubmit={createRoute} className="mt-4 space-y-4">
            <label className="block space-y-2">
              <span className="text-sm font-medium">Route name</span>
              <input value={routeName} onChange={(event) => setRouteName(event.target.value)} required className="w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="Crew 1" />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">Route type</span>
              <select value={routeType} onChange={(event) => setRouteType(event.target.value as RouteTypeValue)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
                {ROUTE_TYPE_OPTIONS.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">Description</span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="Weekly route summary" />
            </label>
            <button type="submit" className="w-full rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-white hover:bg-emerald-600">Create route</button>
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Routes</h2>
            <span className="text-sm text-slate-500">{displayedRoutes.length} active {routeView.toLowerCase()} routes</span>
          </div>
          <div className="mt-4 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button type="button" onClick={() => setRouteView("Landscape")} className={`rounded-md px-3 py-1.5 text-sm font-semibold text-white transition ${routeView === "Landscape" ? "bg-emerald-500 shadow-sm hover:bg-emerald-600" : "bg-slate-500 hover:bg-slate-600"}`}>Landscape Routes</button>
            <button type="button" onClick={() => setRouteView("Snow")} className={`rounded-md px-3 py-1.5 text-sm font-semibold text-white transition ${routeView === "Snow" ? "bg-emerald-500 shadow-sm hover:bg-emerald-600" : "bg-slate-500 hover:bg-slate-600"}`}>Snow Routes</button>
          </div>
          {loading ? <DataState message="Loading routes..." /> : displayedRoutes.length === 0 ? <p className="mt-6 text-sm text-slate-500">No {routeView.toLowerCase()} routes yet.</p> : <div className="mt-5 space-y-3">{displayedRoutes.map((route) => {
            const health = healthByRoute[route.id];
            return (
              <Link
                key={route.id}
                href={`/routes/${route.id}`}
                className="block rounded-xl border border-slate-300 bg-white p-4 text-white transition hover:border-slate-400 hover:bg-slate-100"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white">{route.route_name}</h3>
                    {route.description ? <p className="mt-1 text-sm text-slate-100">{route.description}</p> : null}
                    <div className="mt-2 grid gap-1 text-xs text-slate-100 sm:grid-cols-2">
                      <p>{route.route_type === "Snow" ? "Snow setup" : `Recurring: ${health?.recurringDays || "Not set"}`}</p>
                      <p>Employees: {health?.employeeCount ?? 0}</p>
                      <p>Sites: {health?.siteCount ?? 0}</p>
                      <p>Occurrence Sites: {health?.occurrenceSiteCount ?? 0}</p>
                    </div>
                    {health?.warnings?.length ? <p className="mt-2 text-xs font-semibold text-amber-700">Warning: {health.warnings.join("; ")}</p> : null}
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">{routeTypeLabel(route.route_type)}</span>
                    <p className="mt-2 text-xs text-slate-100">{route.active ? "Active" : "Archived"}</p>
                    <p className="mt-1 text-xs font-semibold text-white">Status: {health?.syncStatus || "READY"}</p>
                  </div>
                </div>
              </Link>
            );
          })}</div>}
        </div>
      </section>

      {showRoutesBottomScrollSlider ? <div className="fixed bottom-2 z-[70] rounded-xl border border-slate-900 bg-slate-950 p-2.5 shadow-2xl" style={{ left: routesBottomSliderLayout.left, width: routesBottomSliderLayout.width }}>
        <input
          type="range"
          min={0}
          max={Math.max(1, routesBottomScrollMax)}
          value={Math.min(routesBottomScrollValue, routesBottomScrollMax)}
          disabled={routesBottomScrollMax === 0}
          onChange={(event) => {
            const next = Number(event.target.value);
            setRoutesBottomScrollValue(next);
            window.scrollTo({ left: next, behavior: "auto" });
          }}
          className="h-2 w-full cursor-pointer accent-emerald-400"
          aria-label="Horizontal route table scroll"
        />
      </div> : null}
    </main>
  );
}
