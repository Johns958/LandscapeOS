"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const navigation = [
  ["/", "Dashboard"],
  ["/customers", "Customers"],
  ["/properties", "Properties"],
  ["/estimates", "Estimates"],
  ["/jobs", "Jobs"],
  ["/routes", "Routes"],
  ["/employee", "Field App"],
  ["/employees", "Employee Management"],
  ["/missed-services", "Missed Services"],
  ["/invoices", "Invoices"],
  ["/reports", "Reports"],
  ["/settings", "Settings"],
] as const;

const pricingLinks = [
  ["/estimates/pricing-library", "Pricing Library"],
  ["/estimates/pricing-taxonomy/categories", "Categories"],
  ["/estimates/pricing-taxonomy/subcategories", "Subcategories"],
  ["/estimates/pricing-taxonomy/item-groups", "Item Groups"],
] as const;

const productionLinks = [
  ["/estimates/production-library", "Production Templates"],
  ["/estimates/labor-hours", "Labor Rates"],
  ["/estimates/assemblies", "Assemblies"],
  ["/estimates/production-sources", "Assignments"],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPricingLibraryRoute = pathname === "/estimates/pricing-library" || pathname.startsWith("/estimates/pricing-library/");

  if (pathname === "/employee" || pathname.startsWith("/employee/")) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-950">
        <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950 px-4 py-3 text-white shadow-sm">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
            <Link href="/employee" className="font-bold tracking-tight">Landscape OS</Link>
            <span className="text-sm font-medium text-slate-300">Employee</span>
          </div>
        </header>
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-950">
      <aside className="fixed inset-y-0 left-0 hidden w-44 flex-col bg-[#143726] text-white lg:flex">
        <div className="border-b border-emerald-900/70 px-3 py-3.5">
          <p className="text-[18px] font-bold tracking-tight">LandscapeOS</p>
          <p className="mt-0.5 text-[11px] text-emerald-100/70">Pricing Library</p>
        </div>

        <nav className="space-y-0.5 px-1.5 py-2">
          {navigation.map(([href, label]) => {
            const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`block rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "bg-emerald-600 text-white"
                    : "text-emerald-100/85 hover:bg-emerald-900/40 hover:text-white"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="flex-1 space-y-2 overflow-y-auto px-1.5 pb-2.5">
          <section>
            <p className="px-2 pb-1 text-[9px] font-semibold uppercase tracking-wide text-emerald-100/70">Pricing</p>
            <div className="space-y-0.5">
              {pricingLinks.map(([href, label]) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`block rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-emerald-600 text-white"
                        : "text-emerald-100/85 hover:bg-emerald-900/40 hover:text-white"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          </section>

          <section>
            <p className="px-2 pb-1 text-[9px] font-semibold uppercase tracking-wide text-emerald-100/70">Production</p>
            <div className="space-y-0.5">
              {productionLinks.map(([href, label]) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`block rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "bg-emerald-600 text-white"
                        : "text-emerald-100/85 hover:bg-emerald-900/40 hover:text-white"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          </section>
        </div>

        <div className="border-t border-emerald-900/70 px-3 py-2.5 text-[11px]">
          <p className="font-medium">Owner Account</p>
          <p className="text-emerald-100/70">Development workspace</p>
        </div>
      </aside>

      <div className="lg:pl-44">
        {isPricingLibraryRoute ? (
          <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#1d2628] px-4 py-2.5 text-white lg:px-6">
            <div className="flex items-center justify-end gap-3">
              <input
                aria-label="Global pricing search"
                placeholder="Search pricing library..."
                className="w-64 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-400"
              />
              <span className="text-slate-300">?</span>
              <span className="text-slate-300">o</span>
              <div className="h-7 w-7 rounded-full bg-slate-600" aria-hidden="true" />
              <div className="text-xs leading-tight text-slate-200">
                <p className="font-semibold">John D.</p>
                <p className="text-[11px] text-slate-400">Administrator</p>
              </div>
            </div>
          </header>
        ) : (
          <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur lg:px-8">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold lg:hidden">Landscape OS</p>
                <p className="text-sm text-slate-500">T&amp;J business command center</p>
              </div>
              <Link
                href="/customers/new"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                + Add Customer
              </Link>
            </div>
          </header>
        )}
        {children}
      </div>
    </div>
  );
}
