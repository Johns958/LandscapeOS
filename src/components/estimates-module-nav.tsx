"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const estimateModuleLinks = [
  ["/estimates", "Estimates Dashboard"],
  ["/estimates/pricing-library", "Pricing Library"],
  ["/estimates/pricing-taxonomy/categories", "Taxonomy Categories"],
  ["/estimates/pricing-taxonomy/subcategories", "Taxonomy Subcategories"],
  ["/estimates/pricing-taxonomy/item-groups", "Taxonomy Item Groups"],
  ["/estimates/production-library", "Production Library"],
  ["/estimates/production-sources", "Production Sources"],
  ["/estimates/production-versions", "Production Versions"],
  ["/estimates/production-comparison", "Production Comparison"],
  ["/estimates/labor-hours", "Labor Hours"],
  ["/estimates/templates", "Templates"],
  ["/estimates/assemblies", "Assemblies"],
] as const;

export function EstimatesModuleNav() {
  const pathname = usePathname();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="overflow-x-auto">
        <nav className="flex min-w-max flex-wrap items-center gap-2" aria-label="Estimates module navigation">
          {estimateModuleLinks.map(([href, label]) => {
            const active = href === "/estimates"
              ? pathname === "/estimates"
              : pathname === href || pathname.startsWith(`${href}/`);

            return (
              <Link
                key={href}
                href={href}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${active
                  ? "bg-emerald-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
