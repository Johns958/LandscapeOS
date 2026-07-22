"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { EstimatePrintTemplate } from "@/components/estimates/print/estimate-print-template";
import { loadCompanyProfile, type CompanyProfile } from "@/lib/company-profile";
import { loadPrintableEstimateDocument, type PrintableEstimateDocument } from "@/lib/estimate-print-data";

export default function EstimatePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [document, setDocument] = useState<PrintableEstimateDocument | null>(null);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");

      const [documentResult, profileResult] = await Promise.all([
        loadPrintableEstimateDocument(id),
        loadCompanyProfile(),
      ]);

      if (!active) return;

      const loadError = documentResult.error || profileResult.error;
      if (loadError) {
        setError(`Could not load print preview. ${loadError.message}`);
        setLoading(false);
        return;
      }

      if (!documentResult.data || !profileResult.data) {
        setError("This estimate could not be loaded for printing.");
        setLoading(false);
        return;
      }

      setDocument(documentResult.data);
      setCompanyProfile(profileResult.data);
      setLoading(false);
    }

    void loadData();

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <main className="space-y-4 p-5 lg:p-8">
      <div className="no-print flex flex-wrap gap-2">
        <Link href={`/estimates/${id}/edit`} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Back to Estimate Workspace</Link>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">Loading print preview...</section>
    </main>;
  }

  if (error || !document || !companyProfile) {
    return <main className="space-y-4 p-5 lg:p-8">
      <div className="no-print flex flex-wrap gap-2">
        <Link href={`/estimates/${id}/edit`} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Back to Estimate Workspace</Link>
      </div>
      <section className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800 shadow-sm">
        <h1 className="text-lg font-semibold">Print preview unavailable</h1>
        <p className="mt-2 text-sm">{error || "Could not load estimate for printing."}</p>
      </section>
    </main>;
  }

  return <main className="space-y-4 p-4 lg:p-6">
    <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div>
        <h1 className="text-base font-semibold text-slate-900">Estimate Print Preview</h1>
        <p className="text-sm text-slate-600">Use your browser print dialog to print or save as PDF.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/estimates/${id}/edit`} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">Back</Link>
        <button type="button" onClick={() => window.print()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Print Estimate</button>
      </div>
    </div>

    <EstimatePrintTemplate document={document} companyProfile={companyProfile} />
  </main>;
}
