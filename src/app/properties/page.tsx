"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Property = {
  id: string;
  property_name: string;
  property_type: string | null;
  service_address: string | null;
  city: string | null;
  state: string | null;
  customers: { first_name: string | null; last_name: string | null; company_name: string | null } | null;
};

export default function PropertiesPage() {
  const [rows, setRows] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from("properties")
        .select("id, property_name, property_type, service_address, city, state, customers(first_name,last_name,company_name)")
        .order("created_at", { ascending: false });
      if (error) setError(error.message);
      setRows((data ?? []) as unknown as Property[]);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Properties" description="Manage customer service locations and site information." actionHref="/properties/new" actionLabel="+ Add Property" />
      {error ? <div className="rounded-lg bg-red-50 p-4 text-red-700">{error}</div> : null}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <DataState message="Loading properties..." /> : rows.length === 0 ? <DataState message="No properties have been added yet." /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px]">
              <thead className="bg-slate-100"><tr><th className="px-5 py-4 text-left text-sm font-semibold">Property</th><th className="px-5 py-4 text-left text-sm font-semibold">Customer</th><th className="px-5 py-4 text-left text-sm font-semibold">Type</th><th className="px-5 py-4 text-left text-sm font-semibold">Address</th><th className="px-5 py-4 text-left text-sm font-semibold">City / State</th></tr></thead>
              <tbody>{rows.map((row) => {
                const customerName = row.customers?.company_name || [row.customers?.first_name,row.customers?.last_name].filter(Boolean).join(" ") || "—";
                return <tr key={row.id} className="border-t border-slate-200"><td className="px-5 py-4 font-medium"><Link href={`/properties/${row.id}`} className="text-emerald-700 hover:underline">{row.property_name}</Link></td><td className="px-5 py-4 text-slate-700">{customerName}</td><td className="px-5 py-4 text-slate-700">{row.property_type || "—"}</td><td className="px-5 py-4 text-slate-700">{row.service_address || "—"}</td><td className="px-5 py-4 text-slate-700">{[row.city,row.state].filter(Boolean).join(", ") || "—"}</td></tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
