"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database.generated";

type EmployeeTimeEntryUpdate = Database["public"]["Tables"]["employee_time_entries"]["Update"];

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
type CrewMember = { employee_id: string; crew_id: string; active: boolean | null };
type JobAssignment = { job_id: string; crew_id: string; assigned_date: string | null };
type Crew = { id: string; crew_name: string | null; active: boolean | null };
type RouteDay = { id: string; route_id: string; day_of_week: string };
type RouteDayEmployee = { route_day_id: string; employee_id: string; role: string | null };
type RouteDayJob = { route_day_id: string; job_id: string; stop_order: number | null };
type RouteRecord = { id: string; route_name: string | null; route_type: string | null; active: boolean | null };

type RouteOccurrence = {
  id: string;
  route_id: string;
  occurrence_date: string | null;
  occurrence_label: string | null;
  route_type: string | null;
  status: string | null;
  start_time: string | null;
  notes: string | null;
  routes?: { id: string; route_name: string | null; route_type: string | null }[] | { id: string; route_name: string | null; route_type: string | null } | null;
};
type RouteOccurrenceEmployee = { occurrence_id: string; employee_id: string; role: string | null };
type RouteTemplate = {
  route_id: string;
  recurrence_enabled: boolean | null;
  effective_start_date: string | null;
  effective_end_date: string | null;
  selected_weekdays: string[] | null;
};
type RouteStop = {
  id: string;
  occurrence_id: string;
  job_id: string;
  stop_order: number | null;
  service_date: string | null;
  status: string | null;
  completion_state: string | null;
  completed_at: string | null;
  notes: string | null;
  is_carried_over: boolean | null;
  carried_over_from_stop_id: string | null;
  carried_over_from_occurrence_id: string | null;
  jobs?: Job | Job[] | null;
};

type SnowSiteVisit = {
  id: string;
  route_id: string;
  job_id: string;
  employee_id: string | null;
  visit_number: number;
  site_clock_in_at: string | null;
  site_clock_out_at: string | null;
  completed_at: string;
  notes: string | null;
  photo_urls: string[] | null;
};

type SiteSource = "landscape" | "snow" | "legacy";
type RouteSite = {
  key: string;
  source: SiteSource;
  job: Job;
  routeName: string;
  routeTypeLabel: "Landscape" | "Snow" | "Legacy";
  routeTypeValue: "Standard" | "Snow" | "Legacy";
  siteOrder: number;
  status: string | null;
  completionState: string | null;
  routeNotes: string | null;
  carriedOverLabel: string | null;
  routeOccurrenceStopId?: string;
  snowVisitCount?: number;
  snowLastServiceAt?: string | null;
};

type Dialog = { kind: "note" | "photo"; site: RouteSite } | null;

const statusStyles: Record<string, string> = {
  Scheduled: "bg-blue-100 text-blue-800",
  Ready: "bg-blue-100 text-blue-800",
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

function employeeName(employee: Employee | null | undefined) {
  if (!employee) return "Unnamed employee";
  return [employee.first_name, employee.last_name].filter(Boolean).join(" ") || "Unnamed employee";
}

function firstItem<T>(value: T | T[] | null | undefined) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function isJobVisibleForToday(job: Job, today: string) {
  if (!job.scheduled_start) return false;
  const start = job.scheduled_start;
  const end = job.scheduled_end || job.scheduled_start;
  return start <= today && end >= today;
}

function isAssignmentActiveForToday(assignment: JobAssignment, today: string) {
  if (!assignment.assigned_date) return true;
  return assignment.assigned_date <= today;
}

function isAssignedTo(job: Job, employee: Employee, crewMembers: CrewMember[], jobAssignments: JobAssignment[], crews: Crew[], today: string) {
  const crew = (job.crew || "").toLocaleLowerCase();
  const fullName = employeeName(employee).toLocaleLowerCase();
  if (crew.includes(fullName)) return true;
  const assignedCrewIds = new Set(jobAssignments.filter((assignment) => assignment.job_id === job.id && isAssignmentActiveForToday(assignment, today)).map((assignment) => assignment.crew_id));
  const activeCrewIds = new Set(crews.filter((crewEntry) => crewEntry.active !== false).map((crewEntry) => crewEntry.id));
  return crewMembers.some((member) => member.employee_id === employee.id && member.active !== false && activeCrewIds.has(member.crew_id) && assignedCrewIds.has(member.crew_id));
}

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatDateTime(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function customerName(job: Job) {
  return job.customers?.company_name || [job.customers?.first_name, job.customers?.last_name].filter(Boolean).join(" ") || "No customer";
}

function addressText(job: Job) {
  return [job.properties?.service_address, job.properties?.city, job.properties?.state, job.properties?.zip_code].filter(Boolean).join(", ") || "No address";
}

function propertyText(job: Job) {
  return job.properties?.property_name || "No property";
}

function serviceText(job: Job) {
  return job.job_name || job.job_number || "Route Site";
}

function hasValidRouteSiteDetails(job: Job | null | undefined) {
  if (!job) return false;
  if (!job.properties?.property_name) return false;
  if (!job.properties?.service_address) return false;
  const hasCustomer = Boolean(job.customers?.company_name || job.customers?.first_name || job.customers?.last_name);
  if (!hasCustomer) return false;
  return true;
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
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [crewMembers, setCrewMembers] = useState<CrewMember[]>([]);
  const [jobAssignments, setJobAssignments] = useState<JobAssignment[]>([]);
  const [crews, setCrews] = useState<Crew[]>([]);
  const [routeOccurrences, setRouteOccurrences] = useState<RouteOccurrence[]>([]);
  const [routeAssignments, setRouteAssignments] = useState<RouteOccurrenceEmployee[]>([]);
  const [routeDays, setRouteDays] = useState<RouteDay[]>([]);
  const [routeDayEmployees, setRouteDayEmployees] = useState<RouteDayEmployee[]>([]);
  const [routeDayJobs, setRouteDayJobs] = useState<RouteDayJob[]>([]);
  const [routeTemplates, setRouteTemplates] = useState<RouteTemplate[]>([]);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([]);
  const [snowSiteVisits, setSnowSiteVisits] = useState<SnowSiteVisit[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [selectedRouteId, setSelectedRouteId] = useState("");
  const [activeSiteIndex, setActiveSiteIndex] = useState(0);
  const [openEntries, setOpenEntries] = useState<Record<string, TimeEntry>>({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [note, setNote] = useState("");
  const [caption, setCaption] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [snowVisitNotesByStopId, setSnowVisitNotesByStopId] = useState<Record<string, string>>({});
  const [snowVisitPhotosByStopId, setSnowVisitPhotosByStopId] = useState<Record<string, string[]>>({});

  const today = useMemo(() => dateKey(new Date()), []);
  const todayWeekday = useMemo(() => new Date(`${today}T00:00:00`).toLocaleDateString("en-US", { weekday: "long" }), [today]);
  const selectedEmployee = useMemo(() => employees.find((employee) => employee.id === employeeId) ?? null, [employeeId, employees]);

  const activeRoutes = useMemo(() => routes.filter((route) => route.active !== false), [routes]);

  const assignedRoutes = useMemo(() => {
    if (!selectedEmployee) return [] as RouteRecord[];
    const assignedRouteIds = new Set(routeDays
      .filter((day) => routeDayEmployees.some((assignment) => assignment.route_day_id === day.id && assignment.employee_id === selectedEmployee.id))
      .map((day) => day.route_id));

    return activeRoutes.filter((route) => assignedRouteIds.has(route.id));
  }, [activeRoutes, routeDayEmployees, routeDays, selectedEmployee]);

  const selectedRoute = useMemo(() => {
    if (!selectedEmployee || assignedRoutes.length === 0) return null;
    return assignedRoutes.find((route) => route.id === selectedRouteId)
      ?? assignedRoutes[0]
      ?? null;
  }, [assignedRoutes, selectedEmployee, selectedRouteId]);

  const snowVisitStats = useMemo(() => {
    const countByRouteJob = new Map<string, number>();
    const lastByRouteJob = new Map<string, string>();
    for (const visit of snowSiteVisits) {
      const key = `${visit.route_id}:${visit.job_id}`;
      countByRouteJob.set(key, (countByRouteJob.get(key) ?? 0) + 1);
      const current = lastByRouteJob.get(key);
      if (!current || new Date(visit.completed_at).getTime() > new Date(current).getTime()) {
        lastByRouteJob.set(key, visit.completed_at);
      }
    }
    return { countByRouteJob, lastByRouteJob };
  }, [snowSiteVisits]);

  const landscapeAssignedOccurrences = useMemo(() => {
    if (!selectedEmployee) return [] as RouteOccurrence[];
    return routeOccurrences
      .filter((occurrence) => (occurrence.route_type || firstItem(occurrence.routes)?.route_type || "Standard") !== "Snow")
      .filter((occurrence) => routeAssignments.some((assignment) => assignment.occurrence_id === occurrence.id && assignment.employee_id === selectedEmployee.id))
      .filter((occurrence) => occurrence.status !== "Cancelled")
      .sort((left, right) => (left.occurrence_date || "").localeCompare(right.occurrence_date || ""));
  }, [routeAssignments, routeOccurrences, selectedEmployee]);

  const todayLandscapeOccurrence = useMemo(() => {
    const byDate = landscapeAssignedOccurrences.find((occurrence) => occurrence.occurrence_date === today);
    if (byDate) return byDate;
    const byWeekdayLabel = landscapeAssignedOccurrences.find((occurrence) => (occurrence.occurrence_label || "").toLowerCase() === todayWeekday.toLowerCase());
    if (byWeekdayLabel) return byWeekdayLabel;
    return null;
  }, [landscapeAssignedOccurrences, today, todayWeekday]);

  const assignedLandscapeRouteIds = useMemo(() => {
    return Array.from(new Set(landscapeAssignedOccurrences.map((occurrence) => occurrence.route_id)));
  }, [landscapeAssignedOccurrences]);

  const recurringTemplateFound = useMemo(() => {
    if (assignedLandscapeRouteIds.length === 0) return false;
    return routeTemplates.some((template) => {
      if (!assignedLandscapeRouteIds.includes(template.route_id)) return false;
      if (!template.recurrence_enabled) return false;
      const weekdays = template.selected_weekdays ?? [];
      return weekdays.length === 0 || weekdays.includes(todayWeekday);
    });
  }, [assignedLandscapeRouteIds, routeTemplates, todayWeekday]);

  const landscapeEmployeeRole = useMemo(() => {
    if (!selectedEmployee || !todayLandscapeOccurrence) return null;
    return routeAssignments.find((assignment) => assignment.occurrence_id === todayLandscapeOccurrence.id && assignment.employee_id === selectedEmployee.id)?.role ?? null;
  }, [routeAssignments, selectedEmployee, todayLandscapeOccurrence]);

  const todayLandscapeAssignment = useMemo(() => {
    if (!selectedEmployee || !todayLandscapeOccurrence) return null;
    return routeAssignments.find((assignment) => assignment.occurrence_id === todayLandscapeOccurrence.id && assignment.employee_id === selectedEmployee.id) ?? null;
  }, [routeAssignments, selectedEmployee, todayLandscapeOccurrence]);

  const todayLandscapeAssignedSiteCount = useMemo(() => {
    if (!todayLandscapeOccurrence) return 0;
    return routeStops.filter((stop) => stop.occurrence_id === todayLandscapeOccurrence.id).length;
  }, [routeStops, todayLandscapeOccurrence]);

  const expectedTodaySetupSiteCount = useMemo(() => {
    if (!todayLandscapeOccurrence) return 0;
    const todayDayIds = new Set(
      routeDays
        .filter((day) => day.route_id === todayLandscapeOccurrence.route_id && day.day_of_week === todayWeekday)
        .map((day) => day.id),
    );
    if (todayDayIds.size === 0) return 0;
    return new Set(
      routeDayJobs
        .filter((job) => todayDayIds.has(job.route_day_id))
        .map((job) => job.job_id),
    ).size;
  }, [routeDayJobs, routeDays, todayLandscapeOccurrence, todayWeekday]);

  const landscapeOccurrenceSyncError = useMemo(() => {
    return Boolean(todayLandscapeOccurrence && expectedTodaySetupSiteCount > 0 && todayLandscapeAssignedSiteCount === 0);
  }, [expectedTodaySetupSiteCount, todayLandscapeAssignedSiteCount, todayLandscapeOccurrence]);

  const snowSites = useMemo<RouteSite[]>(() => {
    if (!selectedRoute || (selectedRoute.route_type || "Standard") !== "Snow") return [] as RouteSite[];
    const routeDayIds = routeDays.filter((day) => day.route_id === selectedRoute.id).map((day) => day.id);
    const routeJobRows = routeDayJobs
      .filter((entry) => routeDayIds.includes(entry.route_day_id))
      .sort((left, right) => (left.stop_order ?? 0) - (right.stop_order ?? 0) || left.job_id.localeCompare(right.job_id));
    const routeName = selectedRoute.route_name || "Snow Route";
    const seenJobIds = new Set<string>();

    const sites: RouteSite[] = [];
    for (const stop of routeJobRows) {
      const job = jobs.find((entry) => entry.id === stop.job_id) ?? null;
      if (!job) continue;
      if (seenJobIds.has(stop.job_id)) continue;
      seenJobIds.add(stop.job_id);
      const key = `${selectedRoute.id}:${stop.job_id}`;
      sites.push({
        key: `snow:${selectedRoute.id}:${stop.job_id}`,
        source: "snow" as const,
        job,
        routeName,
        routeTypeLabel: "Snow" as const,
        routeTypeValue: "Snow" as const,
        siteOrder: sites.length + 1,
        status: "Ready",
        completionState: snowVisitStats.countByRouteJob.get(key) ? "Completed" : "Not Started",
        routeNotes: null,
        carriedOverLabel: null,
        snowVisitCount: snowVisitStats.countByRouteJob.get(key) ?? 0,
        snowLastServiceAt: snowVisitStats.lastByRouteJob.get(key) ?? null,
      });
    }
    return sites;
  }, [jobs, routeDayJobs, routeDays, selectedRoute, snowVisitStats.countByRouteJob, snowVisitStats.lastByRouteJob]);

  const landscapeSitesAll = useMemo<RouteSite[]>(() => {
    const routeSiteRows: RouteSite[] = [];
    const seenJobIds = new Set<string>();
    const occurrenceById = new Map(landscapeAssignedOccurrences.map((occurrence) => [occurrence.id, occurrence]));

    if (todayLandscapeOccurrence) {
      const todaysStops = routeStops
        .filter((stop) => stop.occurrence_id === todayLandscapeOccurrence.id)
        .sort((left, right) => (left.stop_order ?? 0) - (right.stop_order ?? 0));
      for (const stop of todaysStops) {
        const job = firstItem(stop.jobs);
        if (!job) continue;
        if (seenJobIds.has(stop.job_id)) continue;
        seenJobIds.add(stop.job_id);
        routeSiteRows.push({
          key: `landscape:today:${stop.id}`,
          source: "landscape",
          job,
          routeName: firstItem(todayLandscapeOccurrence.routes)?.route_name || "Route",
          routeTypeLabel: "Landscape",
          routeTypeValue: "Standard",
          siteOrder: stop.stop_order ?? 0,
          status: stop.status,
          completionState: stop.completion_state,
          routeNotes: stop.notes || todayLandscapeOccurrence.notes || null,
          carriedOverLabel: stop.is_carried_over
            ? `Carried over from ${formatDate(occurrenceById.get(stop.carried_over_from_occurrence_id || "")?.occurrence_date || null)}`
            : null,
          routeOccurrenceStopId: stop.id,
        });
      }
    }

    return routeSiteRows;
  }, [landscapeAssignedOccurrences, routeStops, todayLandscapeOccurrence]);

  const landscapeInvalidSiteCount = useMemo(() => {
    return landscapeSitesAll.filter((site) => !hasValidRouteSiteDetails(site.job)).length;
  }, [landscapeSitesAll]);

  const landscapeActiveQueue = useMemo(() => {
    return landscapeSitesAll.filter((site) => site.completionState !== "Completed");
  }, [landscapeSitesAll]);

  const legacySites = useMemo<RouteSite[]>(() => {
    if (!selectedEmployee) return [] as RouteSite[];
    const assigned = jobs.filter((job) => isAssignedTo(job, selectedEmployee, crewMembers, jobAssignments, crews, today));
    return assigned.map((job, index) => ({
      key: `legacy:${job.id}`,
      source: "legacy" as const,
      job,
      routeName: "Legacy assignment",
      routeTypeLabel: "Legacy" as const,
      routeTypeValue: "Legacy" as const,
      siteOrder: index + 1,
      status: job.status,
      completionState: job.status === "Completed" ? "Completed" : "Not Started",
      routeNotes: null,
      carriedOverLabel: null,
    }));
  }, [crews, crewMembers, jobAssignments, jobs, selectedEmployee, today]);

  const routeMode = useMemo<"snow" | "landscape" | "legacy" | "none">(() => {
    if (!selectedRoute) return legacySites.length > 0 ? "legacy" : "none";
    if ((selectedRoute.route_type || "Standard") === "Snow") return "snow";
    return "landscape";
  }, [legacySites.length, selectedRoute]);

  const routeSites = useMemo<RouteSite[]>(() => {
    if (routeMode === "snow") return snowSites;
    if (routeMode === "landscape") return landscapeActiveQueue.length > 0 ? landscapeActiveQueue : landscapeSitesAll;
    if (routeMode === "legacy") return legacySites;
    return [] as RouteSite[];
  }, [landscapeActiveQueue, landscapeSitesAll, legacySites, routeMode, snowSites]);

  const activeRouteName = useMemo(() => {
    if (routeMode === "snow") return selectedRoute?.route_name || snowSites[0]?.routeName || "Snow Route";
    if (routeMode === "landscape") return landscapeSitesAll[0]?.routeName || "Landscape Route";
    if (routeMode === "legacy") return "Legacy Work Queue";
    return "No Route Assigned";
  }, [landscapeSitesAll, routeMode, selectedRoute, snowSites]);

  const activeRouteType = useMemo(() => {
    if (routeMode === "snow") return "Snow";
    if (routeMode === "landscape") return "Landscape";
    if (routeMode === "legacy") return "Legacy";
    return "None";
  }, [routeMode]);

  const completedLandscapeCount = useMemo(() => {
    return landscapeSitesAll.filter((site) => site.completionState === "Completed").length;
  }, [landscapeSitesAll]);

  const totalLandscapeCount = landscapeSitesAll.length;

  const selectedRoleLabel = useMemo(() => {
    if (routeMode === "landscape") return landscapeEmployeeRole || selectedEmployee?.role || "Crew Member";
    return selectedEmployee?.role || "Crew Member";
  }, [landscapeEmployeeRole, routeMode, selectedEmployee]);

  const clampedActiveSiteIndex = routeSites.length === 0 ? 0 : Math.min(activeSiteIndex, routeSites.length - 1);
  const activeSite = routeSites[clampedActiveSiteIndex] ?? null;

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("routes").select("id,route_name,route_type,active").eq("active", true).order("route_name"),
      supabase.from("employees").select("id,first_name,last_name,role").eq("active", true).order("first_name"),
      supabase.from("jobs").select("id,job_name,job_number,status,scheduled_start,scheduled_end,crew,customers(first_name,last_name,company_name),properties(property_name,service_address,city,state,zip_code)").order("scheduled_start"),
      supabase.from("crew_members").select("employee_id,crew_id,active"),
      supabase.from("job_crew_assignments").select("job_id,crew_id,assigned_date"),
      supabase.from("crews").select("id,crew_name,active"),
      supabase.from("route_occurrences").select("id,route_id,occurrence_date,occurrence_label,route_type,status,start_time,notes,routes(id,route_name,route_type)").order("occurrence_date"),
      supabase.from("route_occurrence_employees").select("occurrence_id,employee_id,role"),
      supabase.from("route_days").select("id,route_id,day_of_week"),
      supabase.from("route_day_employees").select("route_day_id,employee_id,role"),
      supabase.from("route_day_jobs").select("route_day_id,job_id,stop_order"),
      supabase.from("route_templates").select("route_id,recurrence_enabled,effective_start_date,effective_end_date,selected_weekdays"),
      supabase.from("route_occurrence_stops").select("id,occurrence_id,job_id,stop_order,service_date,status,completion_state,completed_at,notes,is_carried_over,carried_over_from_stop_id,carried_over_from_occurrence_id,jobs(id,job_name,job_number,status,scheduled_start,scheduled_end,crew,customers(first_name,last_name,company_name),properties(property_name,service_address,city,state,zip_code))"),
      supabase.from("snow_site_visits").select("id,snow_event_id,route_id,round_id,round_stop_id,job_id,employee_id,visit_number,site_clock_in_at,site_clock_out_at,completed_at,notes,photo_urls").order("completed_at", { ascending: false }),
    ]).then(([routeResult, employeeResult, jobResult, crewMemberResult, jobAssignmentResult, crewResult, routeOccurrenceResult, routeAssignmentResult, routeDayResult, routeDayEmployeeResult, routeDayJobResult, routeTemplateResult, routeStopResult, snowVisitResult]) => {
      if (!active) return;
      const queryError = routeResult.error ?? employeeResult.error ?? jobResult.error ?? crewMemberResult.error ?? jobAssignmentResult.error ?? crewResult.error ?? routeOccurrenceResult.error ?? routeAssignmentResult.error ?? routeDayResult.error ?? routeDayEmployeeResult.error ?? routeDayJobResult.error ?? routeTemplateResult.error ?? routeStopResult.error ?? snowVisitResult.error;
      if (queryError) setMessage(friendlyError(queryError, "load route assignments"));
      setRoutes((routeResult.data ?? []) as RouteRecord[]);
      const activeEmployees = (employeeResult.data ?? []) as Employee[];
      const todaysJobs = ((jobResult.data ?? []) as unknown as Job[]).filter((job) => isJobVisibleForToday(job, today));
      setEmployees(activeEmployees);
      setJobs(todaysJobs);
      setCrewMembers((crewMemberResult.data ?? []) as CrewMember[]);
      setJobAssignments((jobAssignmentResult.data ?? []) as JobAssignment[]);
      setCrews((crewResult.data ?? []) as Crew[]);
      setRouteOccurrences((routeOccurrenceResult.data ?? []) as unknown as RouteOccurrence[]);
      setRouteAssignments((routeAssignmentResult.data ?? []) as unknown as RouteOccurrenceEmployee[]);
      setRouteDays((routeDayResult.data ?? []) as RouteDay[]);
      setRouteDayEmployees((routeDayEmployeeResult.data ?? []) as RouteDayEmployee[]);
      setRouteDayJobs((routeDayJobResult.data ?? []) as RouteDayJob[]);
      setRouteTemplates((routeTemplateResult.data ?? []) as RouteTemplate[]);
      setRouteStops((routeStopResult.data ?? []) as unknown as RouteStop[]);
      setSnowSiteVisits((snowVisitResult.data ?? []) as SnowSiteVisit[]);
      const savedEmployee = window.localStorage.getItem("landscapeos-employee-id");
      const initialEmployee = activeEmployees.some((employee) => employee.id === savedEmployee) ? savedEmployee : activeEmployees[0]?.id;
      setEmployeeId(initialEmployee || "");
      const savedRoute = window.localStorage.getItem(`landscapeos-route-id:${initialEmployee || ""}`);
      setSelectedRouteId(savedRoute || "");
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [today]);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    if (!employeeId) return;

    const assignedTodayEmployee = Boolean(todayLandscapeAssignment);
    const assignedRoute = firstItem(todayLandscapeOccurrence?.routes);
    const fallbackReason = routeMode !== "legacy"
      ? "none"
      : snowSites.length > 0
        ? "snow route available"
        : landscapeAssignedOccurrences.length === 0
          ? "no assigned landscape occurrences for selected employee"
          : !todayLandscapeOccurrence
            ? "no today landscape occurrence (date/weekday mismatch)"
            : landscapeActiveQueue.length === 0
              ? "today occurrence has zero incomplete landscape sites"
              : "legacy selected by route mode";

    const hasRoute = assignedLandscapeRouteIds.length > 0;
    const hasEmployeeAssignment = routeAssignments.some((assignment) => assignment.employee_id === employeeId);
    const hasOccurrence = landscapeAssignedOccurrences.length > 0;
    const legacyFallbackBug = routeMode === "legacy" && hasRoute && hasEmployeeAssignment && hasOccurrence;

    console.groupCollapsed("[FieldApp Diagnostics] assignment flow");
    console.log("selectedEmployee", {
      employeeId,
      employeeName: employeeName(selectedEmployee),
    });
    console.log("assignedRoute", {
      routeId: todayLandscapeOccurrence?.route_id ?? null,
      routeName: assignedRoute?.route_name ?? null,
      routeType: todayLandscapeOccurrence?.route_type || assignedRoute?.route_type || null,
      assignedRole: landscapeEmployeeRole,
    });
    console.log("recurrenceFound", {
      recurringTemplateFound,
      weekday: todayWeekday,
    });
    console.log("occurrenceFound", {
      occurrenceId: todayLandscapeOccurrence?.id ?? null,
      occurrenceDate: todayLandscapeOccurrence?.occurrence_date ?? null,
      today,
    });
    console.log("employeeAssignmentFound", assignedTodayEmployee);
    console.log("siteCountFound", {
      setupSitesExpectedToday: expectedTodaySetupSiteCount,
      assignedTodayOccurrenceSites: todayLandscapeAssignedSiteCount,
      invalidLandscapeSites: landscapeInvalidSiteCount,
      assignedLandscapeOccurrences: landscapeAssignedOccurrences.length,
      landscapeActiveSites: landscapeActiveQueue.length,
      snow: snowSites.length,
      legacy: legacySites.length,
    });
    if (landscapeOccurrenceSyncError) {
      console.error("landscapeOccurrenceSyncError", {
        occurrenceId: todayLandscapeOccurrence?.id ?? null,
        expectedTodaySetupSiteCount,
        todayLandscapeAssignedSiteCount,
        message: "This Route has Sites configured, but today's Route occurrence was not synchronized.",
      });
    }
    console.log("routeMode", routeMode);
    console.log("legacyFallbackReason", fallbackReason);
    if (legacyFallbackBug) {
      console.error("legacyFallbackBug", {
        hasRoute,
        hasEmployeeAssignment,
        hasOccurrence,
        message: "Legacy fallback used even though route assignment chain exists.",
      });
    }
    console.groupEnd();
  }, [
    assignedLandscapeRouteIds,
    employeeId,
    landscapeEmployeeRole,
    landscapeActiveQueue.length,
    landscapeAssignedOccurrences.length,
    landscapeInvalidSiteCount,
    landscapeOccurrenceSyncError,
    legacySites.length,
    expectedTodaySetupSiteCount,
    recurringTemplateFound,
    routeAssignments,
    routeDayJobs,
    routeDays,
    routeMode,
    routeStops,
    selectedEmployee,
    snowSites.length,
    today,
    todayLandscapeAssignedSiteCount,
    todayLandscapeAssignment,
    todayLandscapeOccurrence,
    todayWeekday,
  ]);

  useEffect(() => {
    let active = true;
    const jobIds = routeSites.map((site) => site.job.id);
    if (!employeeId || jobIds.length === 0) {
      return () => {
        active = false;
      };
    }
    supabase.from("employee_time_entries").select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours").eq("employee_id", employeeId).in("job_id", jobIds).is("clock_out", null).order("clock_in", { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage(friendlyError(error, "load current time entries"));
      const byJob = ((data ?? []) as TimeEntry[]).reduce<Record<string, TimeEntry>>((entries, entry) => {
        if (!entries[entry.job_id]) entries[entry.job_id] = entry;
        return entries;
      }, {});
      setOpenEntries(byJob);
    });
    return () => {
      active = false;
    };
  }, [employeeId, routeSites]);

  function selectEmployee(id: string) {
    setEmployeeId(id);
    setOpenEntries({});
    setActiveSiteIndex(0);
    window.localStorage.setItem("landscapeos-employee-id", id);
    setSelectedRouteId(window.localStorage.getItem(`landscapeos-route-id:${id}`) || "");
    setMessage("");
    setSuccess("");
  }

  function openDirections(site: RouteSite) {
    const address = encodeURIComponent(addressText(site.job));
    window.open(`https://www.google.com/maps/search/?api=1&query=${address}`, "_blank", "noopener,noreferrer");
  }

  async function runTimeAction(site: RouteSite, action: "clock-in" | "clock-out" | "break-start" | "break-end") {
    if (!employeeId) return;
    const actionKey = `${site.job.id}:${action}`;
    const currentEntry = openEntries[site.job.id];
    setBusyAction(actionKey);
    setMessage("");
    setSuccess("");

    if (action === "clock-in") {
      const { data, error } = await supabase.from("employee_time_entries").insert({ employee_id: employeeId, job_id: site.job.id }).select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours").single();
      if (error) setMessage(friendlyError(error, "clock in"));
      else {
        setOpenEntries((entries) => ({ ...entries, [site.job.id]: data as TimeEntry }));
        setSuccess(`Clocked in at ${serviceText(site.job)}.`);
      }
    } else if (currentEntry) {
      const field = action === "clock-out" ? "clock_out" : action === "break-start" ? "break_start" : "break_end";
      const now = new Date().toISOString();
      const updatePayload: EmployeeTimeEntryUpdate = field === "clock_out"
        ? { clock_out: now }
        : field === "break_start"
          ? { break_start: now }
          : { break_end: now };
      const { data, error } = await supabase.from("employee_time_entries").update(updatePayload).eq("id", currentEntry.id).select("id,job_id,clock_in,clock_out,break_start,break_end,total_hours").single();
      if (error) setMessage(friendlyError(error, action.replace("-", " ")));
      else if (action === "clock-out") {
        setOpenEntries((entries) => {
          const next = { ...entries };
          delete next[site.job.id];
          return next;
        });
        setSuccess(`Clocked out of ${serviceText(site.job)}. Total: ${Number(data.total_hours).toFixed(2)} hours.`);
      } else {
        setOpenEntries((entries) => ({ ...entries, [site.job.id]: data as TimeEntry }));
        setSuccess(action === "break-start" ? "Break started." : "Break ended.");
      }
    }
    setBusyAction("");
  }

  async function completeSite(site: RouteSite) {
    setBusyAction(`${site.job.id}:complete`);
    setMessage("");
    setSuccess("");
    const completedAt = new Date().toISOString();

    if (site.source === "landscape" && site.routeOccurrenceStopId) {
      const { error } = await supabase
        .from("route_occurrence_stops")
        .update({ completion_state: "Completed", status: "Completed", completed_at: completedAt, completed_by_employee_id: employeeId })
        .eq("id", site.routeOccurrenceStopId);

      if (error) {
        setMessage(friendlyError(error, "complete the site"));
      } else {
        setRouteStops((current) => current.map((row) => (row.id === site.routeOccurrenceStopId ? { ...row, completion_state: "Completed", status: "Completed", completed_at: completedAt } : row)));
        setSuccess(`${serviceText(site.job)} completed.`);
        setActiveSiteIndex((index) => Math.min(index, Math.max(routeSites.length - 2, 0)));
      }
      setBusyAction("");
      return;
    }

    if (site.source === "snow") {
      const routeId = selectedRoute?.id;
      if (!routeId) {
        setMessage("Could not record the snow site visit. Missing route context.");
        setBusyAction("");
        return;
      }

      const currentEntry = openEntries[site.job.id];
      const visitKey = site.key;
      const visitNote = snowVisitNotesByStopId[visitKey] || null;
      const visitPhotos = snowVisitPhotosByStopId[visitKey] || [];

      const { data, error } = await supabase.rpc("record_snow_site_visit", {
        p_route_id: routeId,
        p_job_id: site.job.id,
        p_employee_id: employeeId || undefined,
        p_site_clock_in_at: currentEntry?.clock_in ?? undefined,
        p_site_clock_out_at: currentEntry?.clock_out ?? completedAt,
        p_completed_at: completedAt,
        p_notes: visitNote || undefined,
        p_photo_urls: visitPhotos,
      });

      if (error) {
        setMessage(friendlyError(error, "record the snow site visit"));
      } else {
        const visit = (Array.isArray(data) ? data[0] : data) as {
          visit_id: string;
          visit_number: number;
          route_id: string;
          job_id: string;
          employee_id: string | null;
          completed_at: string;
        } | null;

        if (visit) {
          setSnowSiteVisits((current) => [{
            id: visit.visit_id,
            route_id: visit.route_id,
            job_id: visit.job_id,
            employee_id: visit.employee_id,
            visit_number: visit.visit_number,
            site_clock_in_at: currentEntry?.clock_in ?? null,
            site_clock_out_at: currentEntry?.clock_out ?? completedAt,
            completed_at: visit.completed_at,
            notes: visitNote,
            photo_urls: visitPhotos,
          }, ...current]);
        }

        setSnowVisitNotesByStopId((current) => {
          const next = { ...current };
          delete next[visitKey];
          return next;
        });
        setSnowVisitPhotosByStopId((current) => {
          const next = { ...current };
          delete next[visitKey];
          return next;
        });
        setOpenEntries((entries) => {
          const next = { ...entries };
          delete next[site.job.id];
          return next;
        });

        setSuccess(`${serviceText(site.job)} visit recorded.`);
        setActiveSiteIndex((index) => (routeSites.length > 0 ? (index + 1) % routeSites.length : 0));
      }
      setBusyAction("");
      return;
    }

    const { error } = await supabase.from("jobs").update({ status: "Completed" }).eq("id", site.job.id);
    if (error) {
      setMessage(friendlyError(error, "complete the site"));
    } else {
      setJobs((current) => current.map((row) => (row.id === site.job.id ? { ...row, status: "Completed" } : row)));
      setSuccess(`${serviceText(site.job)} completed.`);
      setActiveSiteIndex((index) => Math.min(index, Math.max(routeSites.length - 2, 0)));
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
    if (!dialog || !employeeId || !note.trim()) return;
    setBusyAction("dialog");
    setMessage("");
    const { error } = await supabase.from("job_notes").insert({ employee_id: employeeId, job_id: dialog.site.job.id, note: note.trim() });
    if (error) {
      setMessage(friendlyError(error, "add the note"));
    } else {
      if (dialog.site.source === "snow") {
        setSnowVisitNotesByStopId((current) => ({ ...current, [dialog.site.key]: note.trim() }));
      }
      setSuccess(`Note added to ${serviceText(dialog.site.job)}.`);
      closeDialog();
    }
    setBusyAction("");
  }

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog || !employeeId || !photo) return;
    if (photo.size > 10 * 1024 * 1024) {
      setMessage("Could not upload the photo. Choose an image smaller than 10 MB.");
      return;
    }
    setBusyAction("dialog");
    setMessage("");
    const safeName = photo.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${employeeId}/${dialog.site.job.id}/${Date.now()}-${safeName}`;
    const uploadResult = await supabase.storage.from("job-photos").upload(path, photo, { contentType: photo.type, upsert: false });
    if (uploadResult.error) {
      setMessage(friendlyError(uploadResult.error, "upload the photo"));
      setBusyAction("");
      return;
    }
    const { data: urlData } = supabase.storage.from("job-photos").getPublicUrl(path);
    const { error } = await supabase.from("job_photos").insert({ employee_id: employeeId, job_id: dialog.site.job.id, photo_url: urlData.publicUrl, caption: caption.trim() || null });
    if (error) {
      await supabase.storage.from("job-photos").remove([path]);
      setMessage(friendlyError(error, "save the photo"));
    } else {
      if (dialog.site.source === "snow") {
        setSnowVisitPhotosByStopId((current) => ({
          ...current,
          [dialog.site.key]: [...(current[dialog.site.key] ?? []), urlData.publicUrl],
        }));
      }
      setSuccess(`Photo uploaded to ${serviceText(dialog.site.job)}.`);
      closeDialog();
    }
    setBusyAction("");
  }

  const currentSiteEntry = activeSite ? openEntries[activeSite.job.id] : undefined;
  const currentSiteOnBreak = Boolean(currentSiteEntry?.break_start && !currentSiteEntry?.break_end);
  const activeSiteBusy = activeSite ? busyAction.startsWith(`${activeSite.job.id}:`) : false;

  const routeProgressPercent = routeMode === "landscape" && totalLandscapeCount > 0
    ? Math.round((completedLandscapeCount / totalLandscapeCount) * 100)
    : 0;

  const emptyStateMessage = useMemo(() => {
    if (!selectedEmployee) return "No employee selected.";
    if (routeMode === "snow") {
      if (snowSites.length === 0) return "Snow route has no Sites.";
    }
    if (routeMode === "none") return "No Routes assigned.";
    if (routeSites.length === 0) return "Route has no Sites.";
    return "";
  }, [routeMode, routeSites.length, selectedEmployee, snowSites.length]);

  return (
    <main className="mx-auto min-h-[calc(100vh-53px)] max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
      <section className="rounded-2xl bg-slate-950 p-5 text-white shadow-sm sm:p-6">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-emerald-400">Field App</p>
        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            <h1 className="text-2xl font-bold">Today&apos;s Route</h1>
            <p className="text-slate-300">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
            <div className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
              <p><span className="text-slate-400">Route:</span> {activeRouteName}</p>
              <p><span className="text-slate-400">Route Type:</span> {activeRouteType}</p>
              <p><span className="text-slate-400">Role:</span> {selectedRoleLabel || "Crew Member"}</p>
              <p><span className="text-slate-400">Current Site:</span> {routeSites.length === 0 ? "0 of 0" : `${clampedActiveSiteIndex + 1} of ${routeSites.length}`}</p>
              <p><span className="text-slate-400">Completed Sites:</span> {routeMode === "landscape" ? `${completedLandscapeCount}` : "Per-visit"}</p>
              {routeMode === "snow" && activeSite ? <p><span className="text-slate-400">Site Visits:</span> {activeSite.snowVisitCount ?? 0}</p> : null}
            </div>
            {assignedRoutes.length > 1 ? (
              <label className="block max-w-sm space-y-2 pt-2 text-sm text-slate-200">
                <span className="font-medium">Route</span>
                <select
                  value={selectedRoute?.id || assignedRoutes[0]?.id || ""}
                  onChange={(event) => {
                    setSelectedRouteId(event.target.value);
                    window.localStorage.setItem(`landscapeos-route-id:${employeeId}`, event.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-600 bg-white px-3 py-2 text-slate-950"
                >
                  <option value="">Choose route</option>
                  {assignedRoutes.map((route) => (
                    <option key={route.id} value={route.id}>
                      {route.route_name || "Route"}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {routeMode === "landscape" ? <div className="mt-2"><div className="h-2 w-full overflow-hidden rounded-full bg-slate-700"><div className="h-full bg-emerald-500" style={{ width: `${routeProgressPercent}%` }} /></div><p className="mt-1 text-xs text-slate-300">{completedLandscapeCount} / {totalLandscapeCount} complete</p></div> : null}
          </div>
          <label className="block space-y-2 self-start">
            <span className="text-sm font-medium text-slate-200">Selected employee</span>
            <select value={employeeId} onChange={(event) => selectEmployee(event.target.value)} disabled={loading || employees.length === 0} className="w-full rounded-xl border border-slate-600 bg-white px-4 py-3 text-base font-semibold text-slate-950 disabled:opacity-60">
              <option value="">Choose employee</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employeeName(employee)}{employee.role ? ` — ${employee.role}` : ""}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-slate-700">Employee Actions</p>
          <button type="button" disabled={!activeSite || activeSiteBusy || !currentSiteEntry || Boolean(currentSiteEntry.break_start)} onClick={() => activeSite ? void runTimeAction(activeSite, "break-start") : undefined} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40">Start Break</button>
          <button type="button" disabled={!activeSite || activeSiteBusy || !currentSiteOnBreak} onClick={() => activeSite ? void runTimeAction(activeSite, "break-end") : undefined} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40">End Break</button>
        </div>
      </section>

      {message ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">{message}</div> : null}
      {success ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{success}</div> : null}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500 shadow-sm">Loading route...</div>
      ) : !selectedEmployee ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">No employee selected</h2><p className="mt-2 text-sm text-slate-600">Select an employee to open assigned route sites.</p></div>
      ) : routeMode === "none" ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">No Route assigned today</h2><p className="mt-2 text-sm text-slate-600">{emptyStateMessage}</p></div>
      ) : routeMode === "landscape" && landscapeInvalidSiteCount > 0 ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-8 text-center"><h2 className="font-bold">Route setup required</h2><p className="mt-2 text-sm text-amber-900">One or more Route Sites are missing property or customer information. Update the Route setup before field execution.</p></div>
      ) : routeMode === "snow" && emptyStateMessage ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">Snow route status</h2><p className="mt-2 text-sm text-slate-600">{emptyStateMessage}</p></div>
      ) : routeSites.length === 0 ? (
        landscapeOccurrenceSyncError
          ? <div className="rounded-2xl border border-amber-300 bg-amber-50 p-8 text-center"><h2 className="font-bold">Route synchronization required</h2><p className="mt-2 text-sm text-amber-900">This Route has Sites configured, but today&apos;s Route occurrence was not synchronized.</p></div>
          : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><h2 className="font-bold">Route has no Sites</h2><p className="mt-2 text-sm text-slate-600">Add at least one site to continue field execution.</p></div>
      ) : activeSite ? (
        <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Route Site</p>
                  <h2 className="mt-1 text-2xl font-bold text-slate-950">{serviceText(activeSite.job)}</h2>
                  <p className="mt-1 text-sm text-slate-600">Site {clampedActiveSiteIndex + 1} of {routeSites.length}</p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusStyles[activeSite.status || "Ready"] ?? statusStyles.Ready}`}>{activeSite.status || "Ready"}</span>
              </div>
              {activeSite.carriedOverLabel ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">{activeSite.carriedOverLabel}</p> : null}
              {activeSite.source === "snow" ? <div className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900"><p className="font-semibold">Snow route visit history</p><p>Visits on this route: {activeSite.snowVisitCount ?? 0}</p><p>Last service: {formatDateTime(activeSite.snowLastServiceAt || null)}</p></div> : null}
              {currentSiteEntry ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{currentSiteOnBreak ? "On break" : `Clocked in at ${formatTime(currentSiteEntry.clock_in)}`}</p> : null}
            </div>

            <dl className="grid grid-cols-1 gap-4 p-5 text-sm md:grid-cols-2">
              <div><dt className="text-slate-500">Property</dt><dd className="mt-1 font-semibold text-slate-900">{propertyText(activeSite.job)}</dd></div>
              <div><dt className="text-slate-500">Customer</dt><dd className="mt-1 font-semibold text-slate-900">{customerName(activeSite.job)}</dd></div>
              <div className="md:col-span-2"><dt className="text-slate-500">Address</dt><dd className="mt-1 font-semibold text-slate-900">{addressText(activeSite.job)}</dd></div>
              <div><dt className="text-slate-500">Route</dt><dd className="mt-1 font-semibold text-slate-900">{activeSite.routeName}</dd></div>
              <div><dt className="text-slate-500">Route Type</dt><dd className="mt-1 font-semibold text-slate-900">{activeSite.routeTypeLabel}</dd></div>
              <div className="md:col-span-2"><dt className="text-slate-500">Route/Site Notes</dt><dd className="mt-1 text-slate-800">{activeSite.routeNotes || "None"}</dd></div>
            </dl>

            <div className="border-t border-slate-200 bg-slate-50 p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {!currentSiteEntry ? (
                  <>
                    <button type="button" disabled={activeSiteBusy} onClick={() => void runTimeAction(activeSite, "clock-in")} className="min-h-12 rounded-xl bg-emerald-600 px-3 py-3 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">Clock In</button>
                    <button type="button" onClick={() => openDirections(activeSite)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800">Directions</button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={activeSiteBusy || currentSiteOnBreak} onClick={() => void runTimeAction(activeSite, "clock-out")} className="min-h-12 rounded-xl bg-slate-950 px-3 py-3 font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">Clock Out</button>
                    <button type="button" onClick={() => setDialog({ kind: "note", site: activeSite })} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800">Add Note</button>
                    <button type="button" onClick={() => setDialog({ kind: "photo", site: activeSite })} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 py-3 font-semibold text-slate-800">Add Photo</button>
                    <button type="button" disabled={activeSiteBusy || (activeSite.job.status === "Completed" && activeSite.source !== "snow")} onClick={() => void completeSite(activeSite)} className="col-span-2 min-h-12 rounded-xl bg-emerald-100 px-3 py-3 font-bold text-emerald-900 hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-3">Site Complete</button>
                  </>
                )}
              </div>
              <div className="mt-3 flex justify-between gap-3">
                <button type="button" disabled={clampedActiveSiteIndex === 0} onClick={() => setActiveSiteIndex((current) => Math.max(current - 1, 0))} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Previous Site</button>
                <button type="button" disabled={clampedActiveSiteIndex >= routeSites.length - 1 && routeMode !== "snow"} onClick={() => setActiveSiteIndex((current) => {
                  if (routeSites.length === 0) return 0;
                  if (routeMode === "snow") return (current + 1) % routeSites.length;
                  return Math.min(current + 1, routeSites.length - 1);
                })} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">Next Site</button>
              </div>
            </div>
          </article>

          <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-lg font-bold">Site Queue</h2>
            <div className="mt-3 space-y-2">
              {routeSites.map((site, index) => (
                <button key={site.key} type="button" onClick={() => setActiveSiteIndex(index)} className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${index === clampedActiveSiteIndex ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white"}`}>
                  <p className="font-semibold text-slate-900">Site {index + 1} · {serviceText(site.job)}</p>
                  <p className="text-slate-600">{site.routeName}</p>
                  {site.source === "snow" ? <p className="text-slate-500">Visits: {site.snowVisitCount ?? 0}</p> : null}
                  {site.carriedOverLabel ? <p className="text-amber-700">{site.carriedOverLabel}</p> : null}
                </button>
              ))}
            </div>
          </aside>
        </section>
      ) : null}

      {dialog ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="employee-dialog-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="employee-dialog-title" className="text-xl font-bold">{dialog.kind === "note" ? "Add Site Note" : "Upload Site Photo"}</h2>
                <p className="mt-1 text-sm text-slate-600">{serviceText(dialog.site.job)}</p>
              </div>
              <button type="button" onClick={closeDialog} aria-label="Close" className="rounded-lg px-2 text-2xl text-slate-500">×</button>
            </div>
            {dialog.kind === "note" ? (
              <form onSubmit={addNote} className="mt-5 space-y-4">
                <label className="block space-y-2">
                  <span className="text-sm font-medium">Note</span>
                  <textarea value={note} onChange={(event) => setNote(event.target.value)} required rows={5} autoFocus className="w-full rounded-xl border border-slate-300 p-3" placeholder="Work completed, site conditions, or follow-up details" />
                </label>
                <button disabled={busyAction === "dialog" || !note.trim()} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white disabled:opacity-50">{busyAction === "dialog" ? "Saving..." : "Save Note"}</button>
              </form>
            ) : (
              <form onSubmit={uploadPhoto} className="mt-5 space-y-4">
                <label className="block space-y-2">
                  <span className="text-sm font-medium">Photo</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture="environment" required onChange={(event) => setPhoto(event.target.files?.[0] ?? null)} className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm" />
                </label>
                <label className="block space-y-2">
                  <span className="text-sm font-medium">Caption</span>
                  <input value={caption} onChange={(event) => setCaption(event.target.value)} className="w-full rounded-xl border border-slate-300 p-3" placeholder="Optional photo description" />
                </label>
                <button disabled={busyAction === "dialog" || !photo} className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white disabled:opacity-50">{busyAction === "dialog" ? "Uploading..." : "Upload Photo"}</button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}
