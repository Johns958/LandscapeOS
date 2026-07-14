"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CustomerTabs } from "@/components/customer-tabs";
import { supabase } from "@/lib/supabase";

type Customer = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  status: string | null;
  notes: string | null;
};

type Counts = { properties: number; estimates: number; jobs: number };

export default function CustomerDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [counts, setCounts] = useState<Counts>({ properties: 0, estimates: 0, jobs: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!id) return;

    async function loadWorkspace() {
      setLoading(true);
      setErrorMessage("");

      const [customerResult, propertyResult, estimateResult, jobResult] = await Promise.all([
        supabase
          .from("customers")
          .select("id,first_name,last_name,company_name,phone,email,address,city,state,zip_code,status,notes")
          .eq("id", id)
          .maybeSingle(),
        supabase.from("properties").select("*", { count: "exact", head: true }).eq("customer_id", id),
        supabase.from("estimates").select("*", { count: "exact", head: true }).eq("customer_id", id),
        supabase.from("jobs").select("*", { count: "exact", head: true }).eq("customer_id", id),
      ]);

      if (customerResult.error) setErrorMessage(customerResult.error.message);
      else setCustomer(customerResult.data);

      setCounts({
        properties: propertyResult.count ?? 0,
        estimates: estimateResult.count ?? 0,
        jobs: jobResult.count ?? 0,
      });
      setLoading(false);
    }

    loadWorkspace();
  }, [id]);

  if (loading) return <main className="p-8">Loading customer workspace...</main>;

  if (errorMessage || !customer) {
    return (
      <main className="p-8">
        <p className="rounded-xl bg-red-50 p-4 text-red-700">
          {errorMessage || "Customer not found."}
        </p>
      </main>
    );
  }

  const fullName = [customer.first_name, customer.last_name].filter(Boolean).join(" ");
  const displayName = customer.company_name || fullName || "Unnamed customer";

  return (
    <main className="space-y-7 p-5 lg:p-8">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <Link href="/customers" className="text-sm font-semibold text-emerald-700 hover:underline">
            ← Back to Customers
          </Link>
          <h1 className="mt-3 text-4xl font-bold text-slate-950">{displayName}</h1>
          <p className="mt-2 text-slate-600">Customer workspace</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-700">
            {customer.status || "Active"}
          </span>
          <Link
            href={`/customers/${customer.id}/edit`}
            className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
          >
            Edit Customer
          </Link>
        </div>
      </div>

      <CustomerTabs customerId={customer.id} />

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["Properties", counts.properties, `/customers/${customer.id}/properties`],
          ["Estimates", counts.estimates, `/customers/${customer.id}/estimates`],
          ["Jobs", counts.jobs, `/customers/${customer.id}/jobs`],
        ].map(([label, value, href]) => (
          <Link key={String(label)} href={String(href)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-emerald-400">
            <p className="text-sm font-medium text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-bold">{value}</p>
          </Link>
        ))}
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Contact Information</h2>
          <dl className="mt-5 space-y-4">
            <div><dt className="text-sm text-slate-500">Name</dt><dd className="font-medium">{fullName || "—"}</dd></div>
            <div><dt className="text-sm text-slate-500">Company</dt><dd className="font-medium">{customer.company_name || "—"}</dd></div>
            <div><dt className="text-sm text-slate-500">Phone</dt><dd className="font-medium">{customer.phone || "—"}</dd></div>
            <div><dt className="text-sm text-slate-500">Email</dt><dd className="font-medium">{customer.email || "—"}</dd></div>
          </dl>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold">Billing Address</h2>
          <div className="mt-5 text-slate-700">
            <p>{customer.address || "—"}</p>
            <p>{[customer.city, customer.state, customer.zip_code].filter(Boolean).join(", ") || "—"}</p>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow-sm md:col-span-2">
          <h2 className="text-xl font-semibold">Notes</h2>
          <p className="mt-4 whitespace-pre-wrap text-slate-700">{customer.notes || "No notes have been added."}</p>
        </section>
      </div>
    </main>
  );
}
