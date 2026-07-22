import type { CSSProperties } from "react";
import { companyProposalDefaults } from "@/lib/company-proposal-settings";
import { getPrintableEstimateCustomerName, getPrintableEstimatePropertyName, getPrintableEstimateTypeLabel, type PrintableEstimateDocument } from "@/lib/estimate-print-data";
import { type CompanyProfile } from "@/lib/company-profile";
import { EstimatePrintFooter } from "@/components/estimates/print/estimate-print-footer";
import { EstimatePrintHeader } from "@/components/estimates/print/estimate-print-header";
import { EstimatePrintItems } from "@/components/estimates/print/estimate-print-items";
import { EstimatePrintSummary } from "@/components/estimates/print/estimate-print-summary";

function normalizeTotal(value: number | null | undefined) {
  return Number(value || 0);
}

function normalizeEscapedNewlines(value: string) {
  return value.replace(/\\n/g, "\n").trim();
}

type Props = {
  document: PrintableEstimateDocument;
  companyProfile: CompanyProfile;
};

export function EstimatePrintTemplate({ document, companyProfile }: Props) {
  const { estimate, items } = document;
  const customer = Array.isArray(estimate.customers) ? estimate.customers[0] || null : estimate.customers;
  const property = Array.isArray(estimate.properties) ? estimate.properties[0] || null : estimate.properties;
  const preparedBy = Array.isArray(estimate.employees) ? estimate.employees[0] || null : estimate.employees;
  const subtotal = normalizeTotal(estimate.subtotal ?? items.reduce((sum, item) => sum + Number(item.line_revenue || 0), 0));
  const overheadAmount = normalizeTotal(estimate.overhead_amount);
  const profitAmount = normalizeTotal(estimate.profit_amount);
  const discountAmount = normalizeTotal(estimate.discount_amount);
  const taxAmount = normalizeTotal(estimate.tax_amount);
  const alternateTotal = null;
  const total = normalizeTotal(estimate.total_price ?? subtotal + overheadAmount + profitAmount - discountAmount + taxAmount);
  const rawNotes = estimate.notes?.trim() || estimate.customer_notes?.trim() || companyProfile.default_proposal_notes || companyProposalDefaults.default_proposal_notes;
  const rawTerms = estimate.terms_and_conditions?.trim() || companyProfile.default_terms_and_conditions || companyProposalDefaults.default_terms_and_conditions;
  const notes = normalizeEscapedNewlines(rawNotes);
  const terms = normalizeEscapedNewlines(rawTerms);
  const estimateTypeLabel = getPrintableEstimateTypeLabel(estimate.estimate_type || null) || estimate.project_type || "-";
  const estimateDateLabel = estimate.estimate_date ? new Date(estimate.estimate_date).toLocaleDateString() : "-";
  const validUntilLabel = estimate.valid_until ? new Date(`${estimate.valid_until}T00:00:00`).toLocaleDateString() : "-";
  const termsBlocks = terms.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  const defaultAlternatesText = "No alternates are included unless explicitly listed in the itemized scope of work.";
  const brandStyle: CSSProperties = {
    ["--proposal-green" as never]: companyProfile.primary_brand_color,
    ["--proposal-dark" as never]: companyProfile.primary_brand_color,
    ["--proposal-orange" as never]: companyProfile.secondary_brand_color,
    ["--proposal-green-soft" as never]: "#eaf3ee",
    ["--proposal-orange-soft" as never]: "#fdf2e7",
  };

  return <article style={brandStyle} className="print-page mx-auto w-full max-w-[8.1in] bg-white px-5 py-5 text-slate-900 shadow-sm print:px-0 print:py-0 print:shadow-none">
    <div className="space-y-3">
      <EstimatePrintHeader estimate={estimate} preparedBy={preparedBy} companyProfile={companyProfile} />

      <section className="print-avoid-break grid gap-3 border border-slate-300 px-3 py-2 text-[10px] leading-[1.35] text-slate-700 md:grid-cols-2">
        <div className="space-y-1">
          <div><span className="font-semibold text-slate-900">Project Name:</span> {estimate.project_name || estimate.estimate_name || "-"}</div>
          <div><span className="font-semibold text-slate-900">Estimate Type:</span> {estimateTypeLabel}</div>
        </div>
        <div className="space-y-1 md:text-right">
          <div><span className="font-semibold text-slate-900">Estimate Date:</span> {estimateDateLabel}</div>
          <div><span className="font-semibold text-slate-900">Valid Until:</span> {validUntilLabel}</div>
        </div>
      </section>

      <section className="print-avoid-break grid items-stretch gap-3 md:grid-cols-2 print:grid-cols-2">
        <section className="h-full border border-slate-300 text-[10px] leading-[1.35] text-slate-700">
          <h2 className="bg-[var(--proposal-green)] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-white">Customer</h2>
          <div className="space-y-0.5 px-3 py-2.5">
            <div className="font-semibold text-slate-900">{getPrintableEstimateCustomerName(customer)}</div>
            {customer?.phone ? <div>{customer.phone}</div> : null}
            {customer?.email ? <div>{customer.email}</div> : null}
            {customer?.company_name ? <div>{customer.company_name}</div> : null}
            {customer?.address ? <div>{customer.address}</div> : null}
            {customer?.city || customer?.state || customer?.zip_code ? <div>{[customer?.city, customer?.state, customer?.zip_code].filter(Boolean).join(", ")}</div> : null}
          </div>
        </section>

        <section className="h-full border border-slate-300 text-[10px] leading-[1.35] text-slate-700">
          <h2 className="bg-[var(--proposal-green)] px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-white">Property</h2>
          <div className="space-y-0.5 px-3 py-2.5">
            <div className="font-semibold text-slate-900">{getPrintableEstimatePropertyName(property)}</div>
            {property?.service_address ? <div>{property.service_address}</div> : null}
            {property?.city || property?.state || property?.zip_code ? <div>{[property?.city, property?.state, property?.zip_code].filter(Boolean).join(", ")}</div> : null}
            {property?.billing_address ? <div>Billing: {property.billing_address}</div> : null}
          </div>
        </section>
      </section>

      <EstimatePrintItems items={items} />

      <section className="print-avoid-break border border-slate-300 text-[9.8px] leading-[1.35] text-slate-700">
        <h3 className="bg-slate-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Alternates</h3>
        <div className="px-3 py-2.5">{defaultAlternatesText}</div>
      </section>

      <section className="space-y-2.5">
        <section className="print-avoid-break border border-slate-300 text-[10px] leading-[1.4] text-slate-700">
          <h3 className="bg-slate-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Notes</h3>
          <div className="whitespace-pre-line px-3 py-2.5">{notes}</div>
        </section>

        <section className="print-avoid-break border border-slate-300 text-[10px] leading-[1.45] text-slate-700">
          <h3 className="bg-slate-50 px-3 py-1.5 text-[9px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Terms and Conditions</h3>
          <div className="space-y-2 px-3 py-2.5">
            {termsBlocks.map((block) => <p key={block} className="whitespace-pre-line">{block}</p>)}
          </div>
        </section>
      </section>

      <section className="print-summary-row grid items-start gap-3 lg:grid-cols-[360px_minmax(0,1fr)]">
        <EstimatePrintSummary subtotal={subtotal} overheadAmount={overheadAmount} profitAmount={profitAmount} discountAmount={discountAmount} taxAmount={taxAmount} alternateTotal={alternateTotal} total={total} companyName={companyProfile.company_name} includeAcceptance={false} />

        <section className="border border-slate-300 px-3 py-2.5 text-[10px] leading-[1.35] text-slate-700">
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Acceptance</h3>
          <p className="mt-1.5">I authorize {companyProfile.company_name} to perform the work described in this proposal according to the stated scope, pricing, and terms.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-[1fr_120px]">
            <div>
              <div className="border-b border-slate-400 pb-3" />
              <div className="pt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">Signature</div>
            </div>
            <div>
              <div className="border-b border-slate-400 pb-3" />
              <div className="pt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">Date</div>
            </div>
            <div>
              <div className="border-b border-slate-400 pb-3" />
              <div className="pt-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">Printed Name</div>
            </div>
          </div>
        </section>
      </section>

      <EstimatePrintFooter companyName={companyProfile.company_name} phone={companyProfile.phone} website={companyProfile.website} />
    </div>
  </article>;
}
