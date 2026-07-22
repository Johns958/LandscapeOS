"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase, supabaseConfigured } from "@/lib/supabase";

const statDefinitions = [
  ["customers", "Customers"],
  ["estimates", "Estimates"],
  ["jobs", "Jobs"],
  ["products", "Products"],
] as const;

export default function DashboardPage() {
  const [stats, setStats] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!supabaseConfigured) return;
    Promise.all(
      statDefinitions.map(async ([table]) => {
        const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
        return [table, count ?? 0] as const;
      })
    ).then((rows) => setStats(Object.fromEntries(rows)));
  }, []);

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <section className="rounded-3xl bg-slate-950 p-7 text-white shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wider text-emerald-400">Landscape OS</p>
        <h1 className="mt-2 text-3xl font-bold">Good morning, T&amp;J team.</h1>
        <p className="mt-3 max-w-2xl text-slate-300">Manage customers, estimating, jobs, plants, products, suppliers and employees from one workspace.</p>
      </section>

      {!supabaseConfigured ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          Add your Supabase URL and publishable key to <code>.env.local</code>, then restart the development server.
        </div>
      ) : null}

      <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {statDefinitions.map(([key, label]) => (
          <article key={key} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{label}</p>
            <p className="mt-3 text-3xl font-bold">{stats[key] ?? 0}</p>
            <p className="mt-2 text-sm text-slate-500">Records in Landscape OS</p>
          </article>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm xl:col-span-2">
          <h2 className="text-lg font-semibold">Operations overview</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {[['/routes','Manage routes'],['/missed-services','Review missed services'],['/reports','Open billing reports']].map(([href,label]) => (
              <Link key={href} href={href} className="rounded-xl border border-slate-200 p-5 font-semibold hover:border-emerald-400 hover:bg-emerald-50">{label} →</Link>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Quick actions</h2>
          <div className="mt-5 space-y-3">
            {[['/customers/new','+ Add customer'],['/properties/new','+ Add property'],['/jobs/new','+ Add job'],['/estimates/new','+ Add estimate'],['/estimates/pricing-library','Pricing Library']].map(([href,label]) => (
              <Link key={href} href={href} className="block rounded-lg border border-slate-300 px-4 py-3 font-semibold hover:bg-slate-50">{label}</Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
