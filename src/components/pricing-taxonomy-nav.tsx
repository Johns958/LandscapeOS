"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const taxonomyLinks = [
  ["/estimates/pricing-taxonomy/categories", "Categories"],
  ["/estimates/pricing-taxonomy/subcategories", "Subcategories"],
  ["/estimates/pricing-taxonomy/item-groups", "Item Groups"],
] as const;

export function PricingTaxonomyNav() {
  const pathname = usePathname();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="overflow-x-auto">
        <nav className="flex min-w-max flex-wrap items-center gap-2" aria-label="Pricing taxonomy navigation">
          {taxonomyLinks.map(([href, label]) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);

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
