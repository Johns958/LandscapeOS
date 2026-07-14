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
  ["/invoices", "Invoices"],
  ["/schedule", "Schedule"],
  ["/employee", "Field App"],
  ["/plants", "Plants"],
  ["/products", "Products"],
  ["/suppliers", "Suppliers"],
  ["/employees", "Employee Management"],
  ["/settings", "Settings"],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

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
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-slate-950 text-white lg:flex">
        <div className="border-b border-slate-800 px-6 py-6">
          <p className="text-2xl font-bold tracking-tight">Landscape OS</p>
          <p className="mt-1 text-sm text-slate-400">T&amp;J Landscape Services</p>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
          {navigation.map(([href, label]) => {
            const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`block rounded-lg px-4 py-3 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-slate-800 px-6 py-5 text-sm">
          <p className="font-medium">Owner Account</p>
          <p className="text-slate-400">Development workspace</p>
        </div>
      </aside>

      <div className="lg:pl-64">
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
        {children}
      </div>
    </div>
  );
}
