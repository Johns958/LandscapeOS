"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function NewCustomerPage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    const form = new FormData(event.currentTarget);

    const customer = {
      first_name: String(form.get("first_name") || ""),
      last_name: String(form.get("last_name") || ""),
      company_name: String(form.get("company_name") || ""),
      phone: String(form.get("phone") || ""),
      email: String(form.get("email") || ""),
      address: String(form.get("address") || ""),
      city: String(form.get("city") || ""),
      state: String(form.get("state") || ""),
      zip_code: String(form.get("zip_code") || ""),
      status: "Active",
      notes: String(form.get("notes") || ""),
    };

    const { error } = await supabase.from("customers").insert(customer);

    setSaving(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    router.push("/customers");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold text-slate-900">
          Add Customer
        </h1>

        <p className="mt-2 text-slate-600">
          Create a new T&amp;J Landscape Services customer record.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-6 rounded-2xl bg-white p-8 shadow"
        >
          <div className="grid gap-6 md:grid-cols-2">
            <input name="first_name" placeholder="First name" className="rounded-lg border p-3" />
            <input name="last_name" placeholder="Last name" className="rounded-lg border p-3" />
            <input name="company_name" placeholder="Company name" className="rounded-lg border p-3 md:col-span-2" />
            <input name="phone" placeholder="Phone" className="rounded-lg border p-3" />
            <input name="email" type="email" placeholder="Email" className="rounded-lg border p-3" />
            <input name="address" placeholder="Address" className="rounded-lg border p-3 md:col-span-2" />
            <input name="city" placeholder="City" className="rounded-lg border p-3" />
            <input name="state" placeholder="State" className="rounded-lg border p-3" />
            <input name="zip_code" placeholder="ZIP code" className="rounded-lg border p-3" />

            <textarea
              name="notes"
              placeholder="Notes"
              rows={5}
              className="rounded-lg border p-3 md:col-span-2"
            />
          </div>

          {message && (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {message}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Customer"}
            </button>

            <button
              type="button"
              onClick={() => router.push("/customers")}
              className="rounded-lg border border-slate-300 px-5 py-3 font-semibold text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}