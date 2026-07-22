"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { defaultEstimateType, estimateTypeDescriptions, estimateTypes, type EstimateType } from "@/lib/estimate-types";
import { supabase } from "@/lib/supabase";

type CustomerOption = {
  id: string;
  label: string;
};

type PropertyOption = {
  id: string;
  customer_id: string | null;
  property_name: string | null;
};

type TemplateOption = {
  id: string;
  template_name: string;
  estimate_type: EstimateType;
  description: string | null;
  is_archived: boolean;
  active: boolean;
};

type TemplatePreview = {
  sections: number;
  items: number;
  missingLinkedItems: number;
};

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function plusDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export default function NewEstimatePage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);

  const [customerId, setCustomerId] = useState(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("customerId") || "";
  });
  const [propertyId, setPropertyId] = useState("");
  const [estimateName, setEstimateName] = useState("");
  const [estimateDate, setEstimateDate] = useState(todayDate());
  const [validUntil, setValidUntil] = useState(plusDays(30));
  const [estimateType, setEstimateType] = useState<EstimateType>(defaultEstimateType);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templatePreview, setTemplatePreview] = useState<TemplatePreview | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name", { ascending: true }),
      supabase.from("properties").select("id,customer_id,property_name").order("property_name", { ascending: true }),
      supabase.from("estimate_templates").select("id,template_name,estimate_type,description,is_archived,active").eq("is_archived", false).eq("active", true).order("updated_at", { ascending: false }),
    ]).then(([customerResult, propertyResult, templateResult]) => {
      if (!active) return;
      const queryError = customerResult.error ?? propertyResult.error ?? templateResult.error;
      if (queryError) {
        setError(`Could not load customers and properties. ${queryError.message}`);
      } else {
        setCustomers((customerResult.data ?? []).map((row) => ({
          id: row.id,
          label: row.company_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || "Unnamed customer",
        })));
        setProperties(propertyResult.data ?? []);
        setTemplates(((templateResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          id: String(row.id),
          template_name: String(row.template_name || "Template"),
          estimate_type: row.estimate_type as EstimateType,
          description: row.description ? String(row.description) : null,
          is_archived: Boolean(row.is_archived),
          active: Boolean(row.active),
        })));
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const availableProperties = properties.filter((item) => !customerId || item.customer_id === customerId);
  const availableTemplates = templates.filter((item) => item.estimate_type === estimateType && !item.is_archived && item.active);
  const activeTemplateId = selectedTemplateId || availableTemplates[0]?.id || "";

  useEffect(() => {
    if (!activeTemplateId) return;

    let active = true;
    Promise.all([
      supabase.from("estimate_template_sections").select("id").eq("template_id", activeTemplateId),
      supabase.from("estimate_template_items").select("pricing_library_item_id").eq("template_id", activeTemplateId),
    ]).then(async ([sectionsResult, itemsResult]) => {
      if (!active) return;
      if (sectionsResult.error || itemsResult.error) {
        setTemplatePreview(null);
        return;
      }

      const templateItems = (itemsResult.data ?? []) as Array<{ pricing_library_item_id: string | null }>;
      const linkedIds = Array.from(new Set(templateItems.map((item) => item.pricing_library_item_id).filter(Boolean))) as string[];

      let missingLinkedItems = 0;
      if (linkedIds.length) {
        const { data: activeLinkedRows } = await supabase
          .from("estimate_labor_unit_defaults")
          .select("id")
          .in("id", linkedIds)
          .eq("active", true);

        const activeLinkedSet = new Set((activeLinkedRows ?? []).map((row) => row.id));
        missingLinkedItems = linkedIds.filter((entry) => !activeLinkedSet.has(entry)).length;
      }

      setTemplatePreview({
        sections: (sectionsResult.data ?? []).length,
        items: templateItems.length,
        missingLinkedItems,
      });
    });

    return () => {
      active = false;
    };
  }, [activeTemplateId]);

  function validateStep(currentStep: number) {
    if (currentStep === 1) {
      if (!customerId) return "Select a customer.";
      if (!estimateName.trim()) return "Enter an estimate name.";
      if (!estimateDate) return "Set an estimate date.";
      if (!validUntil) return "Set a valid-until date.";
      if (new Date(validUntil) < new Date(estimateDate)) return "Valid until must be on or after estimate date.";
    }
    if (currentStep === 2 && !estimateType) {
      return "Select an estimate type.";
    }
    return "";
  }

  async function createEstimate() {
    const stepOneError = validateStep(1);
    const stepTwoError = validateStep(2);
    if (stepOneError || stepTwoError) {
      setError(stepOneError || stepTwoError);
      return;
    }

    setSaving(true);
    setError("");

    if (activeTemplateId) {
      const { data: createdData, error: createError } = await supabase.rpc("create_estimate_from_template", {
        p_template_id: activeTemplateId,
        p_customer_id: customerId,
        p_property_id: propertyId || undefined,
        p_estimate_name: estimateName.trim(),
        p_estimate_date: estimateDate,
        p_valid_until: validUntil,
      });

      const createdRow = Array.isArray(createdData) ? createdData[0] : createdData;
      if (createError || !createdRow?.new_estimate_id) {
        setSaving(false);
        setError(`Could not create estimate from template. ${createError?.message || "No estimate record returned."}`);
        return;
      }

      if (Number(createdRow.skipped_linked_items || 0) > 0) {
        sessionStorage.setItem("estimates-list-message", `${createdRow.skipped_linked_items} template line(s) were skipped due to missing or inactive Pricing Library links.`);
      }

      router.push(`/estimates/${createdRow.new_estimate_id}`);
      router.refresh();
      return;
    }

    const { data, error: insertError } = await supabase.from("estimates").insert({
      customer_id: customerId,
      property_id: propertyId || null,
      estimate_name: estimateName.trim(),
      project_name: estimateName.trim(),
      estimate_type: estimateType,
      project_type: estimateType,
      estimate_date: estimateDate,
      valid_until: validUntil,
      status: "Draft",
    }).select("id").single();

    if (insertError || !data) {
      setSaving(false);
      setError(`Could not create estimate. ${insertError?.message || "No estimate record returned."}`);
      return;
    }

    router.push(`/estimates/${data.id}`);
    router.refresh();
  }

  return <main className="space-y-8 p-5 lg:p-8">
    <PageHeader title="New Estimate" description="Three-step estimate setup for customer, type, and review." />

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <ol className="grid gap-3 text-sm font-semibold md:grid-cols-3">
        {[
          { id: 1, label: "Customer and Property" },
          { id: 2, label: "Estimate Type" },
          { id: 3, label: "Review and Create" },
        ].map((entry) => <li key={entry.id} className={`rounded-xl border px-4 py-3 shadow-sm transition ${step === entry.id ? "border-emerald-700 bg-emerald-700 text-white shadow-emerald-900/20" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>{entry.id}. {entry.label}</li>)}
      </ol>
    </section>

    {step === 1 ? <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-2 lg:p-6">
      <label className="space-y-2"><span className="text-sm font-medium">Customer</span><select value={customerId} onChange={(event) => { setCustomerId(event.target.value); setPropertyId(""); }} disabled={loading || saving} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"><option value="">{loading ? "Loading customers..." : "Select customer"}</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.label}</option>)}</select></label>
      <label className="space-y-2"><span className="text-sm font-medium">Property</span><select value={propertyId} onChange={(event) => setPropertyId(event.target.value)} disabled={loading || saving || !customerId} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"><option value="">{customerId ? "Select property" : "Select customer first"}</option>{availableProperties.map((property) => <option key={property.id} value={property.id}>{property.property_name || "Unnamed property"}</option>)}</select></label>
      <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Estimate Name</span><input value={estimateName} onChange={(event) => setEstimateName(event.target.value)} maxLength={160} placeholder="Example: 2026 Front Entrance Renovation" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" /></label>
      <label className="space-y-2"><span className="text-sm font-medium">Estimate Date</span><input type="date" value={estimateDate} onChange={(event) => setEstimateDate(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" /></label>
      <label className="space-y-2"><span className="text-sm font-medium">Valid Until</span><input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" /></label>
    </section> : null}

    {step === 2 ? <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {estimateTypes.map((type) => <button key={type} type="button" onClick={() => { setEstimateType(type); setSelectedTemplateId(""); }} className={`rounded-xl border bg-emerald-700 p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-2 ${estimateType === type ? "border-emerald-200" : "border-emerald-600 hover:border-emerald-300 hover:bg-emerald-600"}`}><p className="font-semibold text-white">{type}</p><p className="mt-1 text-xs text-white">{estimateTypeDescriptions[type]}</p></button>)}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2">
          <span className="text-sm font-medium">Template (Optional)</span>
          <select value={selectedTemplateId} onChange={(event) => setSelectedTemplateId(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100">
            <option value="">Use default template (if available)</option>
            {availableTemplates.map((template) => <option key={template.id} value={template.id}>{template.template_name}</option>)}
          </select>
        </label>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Template Preview</p>
          {activeTemplateId && templatePreview ? <div className="mt-2 space-y-1">
            <p>Sections: {templatePreview.sections}</p>
            <p>Items: {templatePreview.items}</p>
            <p className={templatePreview.missingLinkedItems > 0 ? "font-semibold text-amber-700" : "text-slate-600"}>Missing/Inactive Pricing Links: {templatePreview.missingLinkedItems}</p>
          </div> : <p className="mt-2 text-slate-500">No template selected for this type. A blank estimate will be created.</p>}
        </div>
      </div>
    </section> : null}

    {step === 3 ? <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:p-6">
      <h2 className="text-xl font-semibold text-slate-900">Review</h2>
      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-slate-500">Customer</dt><dd className="font-semibold text-slate-900">{customers.find((customer) => customer.id === customerId)?.label || "Not selected"}</dd></div>
        <div><dt className="text-slate-500">Property</dt><dd className="font-semibold text-slate-900">{availableProperties.find((property) => property.id === propertyId)?.property_name || "Not selected"}</dd></div>
        <div><dt className="text-slate-500">Estimate Name</dt><dd className="font-semibold text-slate-900">{estimateName || "Not set"}</dd></div>
        <div><dt className="text-slate-500">Estimate Date</dt><dd className="font-semibold text-slate-900">{estimateDate || "Not set"}</dd></div>
        <div><dt className="text-slate-500">Valid Until</dt><dd className="font-semibold text-slate-900">{validUntil || "Not set"}</dd></div>
        <div><dt className="text-slate-500">Estimate Type</dt><dd className="font-semibold text-slate-900">{estimateType}</dd></div>
      </dl>
    </section> : null}

    {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div> : null}

    <section className="flex flex-col-reverse gap-3 sm:flex-row">
      <button type="button" onClick={() => step > 1 ? setStep(step - 1) : router.push("/estimates")} disabled={saving} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold hover:bg-slate-50 disabled:opacity-50">{step === 1 ? "Cancel" : "Back"}</button>
      {step < 3 ? <button type="button" onClick={() => {
        const validationError = validateStep(step);
        if (validationError) {
          setError(validationError);
          return;
        }
        setError("");
        setStep(step + 1);
      }} disabled={loading || saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">Continue</button> : <button type="button" onClick={createEstimate} disabled={saving || loading} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Creating estimate..." : "Create Estimate"}</button>}
    </section>
  </main>;
}
