"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type CustomerForm = {
  first_name: string;
  last_name: string;
  company_name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  zip_code: string;
  status: string;
  notes: string;
};

const emptyForm: CustomerForm = {
  first_name: "",
  last_name: "",
  company_name: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  state: "",
  zip_code: "",
  status: "Active",
  notes: "",
};

export default function EditCustomerPage() {
  const { id: customerId } = useParams<{ id: string }>();
  const router = useRouter();

  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCustomer() {
      const { data, error } = await supabase
        .from("customers")
        .select(
          "first_name, last_name, company_name, phone, email, address, city, state, zip_code, status, notes"
        )
        .eq("id", customerId)
        .maybeSingle();

      if (!active) return;

      if (error) {
        setMessage(error.message);
      } else if (data) {
        setForm({
          first_name: data.first_name ?? "",
          last_name: data.last_name ?? "",
          company_name: data.company_name ?? "",
          phone: data.phone ?? "",
          email: data.email ?? "",
          address: data.address ?? "",
          city: data.city ?? "",
          state: data.state ?? "",
          zip_code: data.zip_code ?? "",
          status: data.status ?? "Active",
          notes: data.notes ?? "",
        });
      } else {
        setMessage("Customer not found.");
      }

      setLoading(false);
    }

    loadCustomer();
    return () => {
      active = false;
    };
  }, [customerId]);

  function updateField(field: keyof CustomerForm, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!customerId) {
      setMessage("Customer ID is missing.");
      return;
    }

    setSaving(true);
    setMessage("");

    const { error } = await supabase
      .from("customers")
      .update(form)
      .eq("id", customerId);

    setSaving(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    router.push(`/customers/${customerId}`);
    router.refresh();
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-8">
        Loading customer...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-8">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold text-slate-900">
          Edit Customer
        </h1>

        <p className="mt-2 text-slate-600">
          Update the customer record, then select Save Changes.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-6 rounded-2xl bg-white p-8 shadow"
        >
          <div className="grid gap-6 md:grid-cols-2">
            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">
                First name
              </span>
              <input
                value={form.first_name}
                onChange={(event) =>
                  updateField("first_name", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">
                Last name
              </span>
              <input
                value={form.last_name}
                onChange={(event) =>
                  updateField("last_name", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-medium text-slate-700">
                Company name
              </span>
              <input
                value={form.company_name}
                onChange={(event) =>
                  updateField("company_name", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">Phone</span>
              <input
                value={form.phone}
                onChange={(event) =>
                  updateField("phone", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(event) =>
                  updateField("email", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-medium text-slate-700">
                Address
              </span>
              <input
                value={form.address}
                onChange={(event) =>
                  updateField("address", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">City</span>
              <input
                value={form.city}
                onChange={(event) =>
                  updateField("city", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">State</span>
              <input
                value={form.state}
                onChange={(event) =>
                  updateField("state", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">
                ZIP code
              </span>
              <input
                value={form.zip_code}
                onChange={(event) =>
                  updateField("zip_code", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-medium text-slate-700">Status</span>
              <select
                value={form.status}
                onChange={(event) =>
                  updateField("status", event.target.value)
                }
                className="w-full rounded-lg border border-slate-300 p-3"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Prospect">Prospect</option>
              </select>
            </label>

            <label className="space-y-2 md:col-span-2">
              <span className="text-sm font-medium text-slate-700">Notes</span>
              <textarea
                value={form.notes}
                onChange={(event) =>
                  updateField("notes", event.target.value)
                }
                rows={5}
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </label>
          </div>

          {message && (
            <p className="rounded-lg bg-red-50 p-3 text-red-700">
              {message}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>

            <button
              type="button"
              onClick={() => router.push(`/customers/${customerId}`)}
              className="rounded-lg border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
