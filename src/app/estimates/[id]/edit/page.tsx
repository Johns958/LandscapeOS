"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { EstimateForm, type InitialEstimate } from "@/components/estimates/estimate-form";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

export default function EditEstimatePage() {
  const { id } = useParams<{ id: string }>();
  const [initial, setInitial] = useState<InitialEstimate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("estimates").select("id,customer_id,property_id,estimate_number,project_name,project_type,status,overhead_percent,profit_percent,tax_percent,valid_until,notes").eq("id", id).maybeSingle(),
      supabase.from("estimate_items").select("id,category,description,quantity,unit,material_cost,labor_hours,labor_rate,equipment_cost,unit_price").eq("estimate_id", id).order("sort_order"),
    ]).then(([estimateResult, itemResult]) => {
      if (!active) return;
      const queryError = estimateResult.error ?? itemResult.error;
      if (queryError) setError(`Could not load this estimate. ${queryError.message}`);
      else if (!estimateResult.data) setError("This estimate could not be found. It may have been deleted.");
      else setInitial({ ...estimateResult.data, items: itemResult.data ?? [] } as InitialEstimate);
      setLoading(false);
    });
    return () => { active = false; };
  }, [id]);

  if (loading) return <main className="p-5 lg:p-8"><div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-500 shadow-sm">Loading estimate...</div></main>;
  if (error || !initial) return <main className="space-y-5 p-5 lg:p-8"><div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div><Link href="/estimates" className="inline-block font-semibold text-emerald-700 hover:underline">Back to estimates</Link></main>;
  return <main className="space-y-8 p-5 lg:p-8"><PageHeader title="Edit Estimate" description="Update pricing, scope, and status." /><EstimateForm initial={initial} /></main>;
}
