"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Customer = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  status: string | null;
};

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadCustomers() {
      const { data, error } = await supabase
        .from("customers")
        .select(
          "id, first_name, last_name, company_name, phone, email, city, status"
        )
        .order("created_at", { ascending: false });

      if (error) {
        setErrorMessage(error.message);
      } else {
        setCustomers(data ?? []);
      }

      setLoading(false);
    }

    loadCustomers();
  }, []);

  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold text-slate-900">
              Customers
            </h1>

            <p className="mt-2 text-slate-500">
              Manage all T&amp;J Landscape Services customers.
            </p>
          </div>

          <Link
            href="/customers/new"
            className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700"
          >
            + Add Customer
          </Link>
        </div>

        {errorMessage && (
          <div className="mt-6 rounded-lg bg-red-50 p-4 text-red-700">
            {errorMessage}
          </div>
        )}

        <div className="mt-10 overflow-hidden rounded-xl bg-white shadow">
          <table className="w-full">
            <thead className="bg-slate-200">
              <tr>
                <th className="p-4 text-left">Customer</th>
                <th className="p-4 text-left">Phone</th>
                <th className="p-4 text-left">Email</th>
                <th className="p-4 text-left">City</th>
                <th className="p-4 text-left">Status</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td className="p-6 text-slate-500" colSpan={5}>
                    Loading customers...
                  </td>
                </tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td className="p-6 text-slate-500" colSpan={5}>
                    No customers have been added yet.
                  </td>
                </tr>
              ) : (
                customers.map((customer) => {
                  const fullName = [
                    customer.first_name,
                    customer.last_name,
                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <tr
                      key={customer.id}
                      className="border-t border-slate-200"
                    >
                      <td className="p-4 font-medium text-slate-900">
                        <Link
                          href={`/customers/${customer.id}`}
                          className="text-emerald-700 hover:underline"
                        >
                          {customer.company_name || fullName || "Unnamed customer"}
                        </Link>
                      </td>

                      <td className="p-4 text-slate-600">
                        {customer.phone || "—"}
                      </td>

                      <td className="p-4 text-slate-600">
                        {customer.email || "—"}
                      </td>

                      <td className="p-4 text-slate-600">
                        {customer.city || "—"}
                      </td>

                      <td className="p-4">
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-700">
                          {customer.status || "Active"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}