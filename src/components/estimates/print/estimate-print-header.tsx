import Image from "next/image";
import { formatCompanyAddressLines, type CompanyProfile } from "@/lib/company-profile";
import { getPrintableEstimateTypeLabel, type PrintableEstimate, type PrintableEstimateEmployee } from "@/lib/estimate-print-data";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

function formatDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return dateFormatter.format(date);
}

type Props = {
  estimate: PrintableEstimate;
  preparedBy: PrintableEstimateEmployee | null;
  companyProfile: CompanyProfile;
};

type ContactIcon = "location" | "phone" | "email" | "website";

function HeaderIcon({ kind }: { kind: ContactIcon }) {
  if (kind === "location") {
    return <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="mt-[1px] h-3 w-3 text-[var(--proposal-green)]">
      <path fillRule="evenodd" d="M10 2.75a5.75 5.75 0 0 0-4.62 9.176l3.83 5.106a.98.98 0 0 0 1.58 0l3.83-5.106A5.75 5.75 0 0 0 10 2.75ZM8 8.5a2 2 0 1 1 4 0 2 2 0 0 1-4 0Z" clipRule="evenodd" />
    </svg>;
  }

  if (kind === "phone") {
    return <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="mt-[1px] h-3 w-3 text-[var(--proposal-green)]">
      <path d="M2.75 4.5A1.75 1.75 0 0 1 4.5 2.75h1.323c.65 0 1.228.417 1.433 1.034l.638 1.914a1.75 1.75 0 0 1-.398 1.79l-.818.818a11.47 11.47 0 0 0 5.017 5.017l.818-.818a1.75 1.75 0 0 1 1.79-.398l1.914.638c.617.205 1.034.783 1.034 1.433V15.5a1.75 1.75 0 0 1-1.75 1.75h-.5C8.822 17.25 2.75 11.178 2.75 3.999v-.5Z" />
    </svg>;
  }

  if (kind === "email") {
    return <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="mt-[1px] h-3 w-3 text-[var(--proposal-green)]">
      <path d="M2.5 5A2.5 2.5 0 0 1 5 2.5h10A2.5 2.5 0 0 1 17.5 5v10a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 15V5Zm2 .44V6l5.1 3.643a.75.75 0 0 0 .8 0L15.5 6v-.56L10 9.355 4.5 5.44Z" />
    </svg>;
  }

  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="mt-[1px] h-3 w-3 text-[var(--proposal-green)]">
    <path fillRule="evenodd" d="M4.75 10a5.25 5.25 0 0 1 5.25-5.25h3a.75.75 0 0 1 0 1.5h-3a3.75 3.75 0 0 0 0 7.5h3a.75.75 0 0 1 0 1.5h-3A5.25 5.25 0 0 1 4.75 10Zm4.5.75a.75.75 0 0 1 0-1.5h1.5a.75.75 0 0 1 0 1.5h-1.5Zm4-6a.75.75 0 0 1 .75-.75h1a4.25 4.25 0 0 1 0 8.5h-1a.75.75 0 0 1 0-1.5h1a2.75 2.75 0 0 0 0-5.5h-1a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" />
  </svg>;
}

export function EstimatePrintHeader({ estimate, preparedBy, companyProfile }: Props) {
  const companyAddress = formatCompanyAddressLines(companyProfile);
  const preparedByName = [preparedBy?.first_name, preparedBy?.last_name].filter(Boolean).join(" ").trim();
  const uploadedLogo = (companyProfile.logo_data_url || "").trim();
  const logoSource = uploadedLogo && (uploadedLogo.startsWith("data:image/") || uploadedLogo.startsWith("/"))
    ? uploadedLogo
    : "/Branding/tj-landscape-logo.png";
  const tagline = "Building and Maintaining Beautiful Landscapes";
  const estimateTypeLabel = getPrintableEstimateTypeLabel(estimate.estimate_type || null);

  return <header className="proposal-print-header estimate-print-header print-avoid-break">
    <div className="estimate-print-logo">
      <Image src={logoSource} alt={`${companyProfile.company_name} logo`} width={170} height={84} unoptimized className="m-0 h-auto w-[170px] object-contain" />
    </div>

    <div className="estimate-print-company min-w-0">
      <h1 className="estimate-print-company-name whitespace-nowrap">{companyProfile.company_name}</h1>
      <p className="estimate-print-tagline text-slate-600">{tagline}</p>
      <div className="estimate-print-contact-list text-slate-700">
      {companyAddress.length ? <div className="flex items-start gap-1">
          <HeaderIcon kind="location" />
          <div>{companyAddress.map((line) => <div key={line}>{line}</div>)}</div>
        </div> : null}
      {companyProfile.phone ? <div className="flex items-start gap-1"><HeaderIcon kind="phone" /><span className="whitespace-nowrap">{companyProfile.phone}</span></div> : null}
      {companyProfile.email ? <div className="flex items-start gap-1"><HeaderIcon kind="email" /><span className="whitespace-nowrap">{companyProfile.email}</span></div> : null}
      {companyProfile.website ? <div className="flex items-start gap-1"><HeaderIcon kind="website" /><span className="whitespace-nowrap">{companyProfile.website}</span></div> : null}
      </div>
    </div>

    <div className="estimate-print-info">
      <div className="estimate-print-info-title">ESTIMATE INFORMATION</div>
      <div className="estimate-print-info-row"><strong>Estimate #</strong><span className="font-semibold text-slate-900">{estimate.estimate_number || "Draft"}</span></div>
      <div className="estimate-print-info-row"><strong>Project</strong><span className="font-semibold text-slate-900">{estimate.project_name || estimate.estimate_name || "-"}</span></div>
      <div className="estimate-print-info-row"><strong>Type</strong><span className="font-semibold text-slate-900">{estimateTypeLabel || estimate.project_type || "-"}</span></div>
      <div className="estimate-print-info-row"><strong>Date</strong><span className="font-semibold text-slate-900">{formatDate(estimate.estimate_date) || "-"}</span></div>
      <div className="estimate-print-info-row"><strong>Expiration</strong><span className="font-semibold text-slate-900">{formatDate(estimate.valid_until) || "-"}</span></div>
      <div className="estimate-print-info-row"><strong>Prepared By</strong><span className="truncate whitespace-nowrap font-semibold text-slate-900">{preparedByName || "-"}</span></div>
    </div>
  </header>;
}
