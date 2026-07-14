"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

const inputClassName =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-slate-100";

function optionalValue(formData: FormData, name: string) {
  const value = String(formData.get(name) ?? "").trim();
  return value || null;
}

export default function NewEmployeePage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");

    const formData = new FormData(event.currentTarget);
    const hourlyRate = String(formData.get("hourly_rate") ?? "").trim();
    const employee = {
      first_name: String(formData.get("first_name") ?? "").trim(),
      last_name: String(formData.get("last_name") ?? "").trim(),
      email: optionalValue(formData, "email"),
      phone: optionalValue(formData, "phone"),
      role: optionalValue(formData, "role"),
      hourly_rate: hourlyRate ? Number(hourlyRate) : 0,
      active: formData.get("active") === "on",
      notes: optionalValue(formData, "notes"),
    };

    try {
      const { error: insertError } = await supabase.from("employees").insert(employee);

      if (insertError) {
        setError(`We couldn't save this employee. ${insertError.message}`);
        return;
      }

      router.push("/employees?created=1");
      router.refresh();
    } catch {
      setError("We couldn't save this employee. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Add Employee" description="Create a field or office employee record." />

      <form
        onSubmit={handleSubmit}
        className="max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8"
      >
        <fieldset disabled={saving} className="grid gap-5 md:grid-cols-2">
          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">First name</span>
            <input name="first_name" type="text" autoComplete="given-name" required className={inputClassName} />
          </label>

          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Last name</span>
            <input name="last_name" type="text" autoComplete="family-name" required className={inputClassName} />
          </label>

          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Email</span>
            <input name="email" type="email" autoComplete="email" className={inputClassName} />
          </label>

          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Phone</span>
            <input name="phone" type="tel" autoComplete="tel" className={inputClassName} />
          </label>

          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Role</span>
            <input name="role" type="text" placeholder="e.g. Crew Lead" className={inputClassName} />
          </label>

          <label className="space-y-2">
            <span className="text-sm font-medium text-slate-700">Hourly rate</span>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">$</span>
              <input
                name="hourly_rate"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                defaultValue="0.00"
                className={`${inputClassName} pl-7`}
              />
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <input
              name="active"
              type="checkbox"
              defaultChecked
              className="mt-0.5 h-5 w-5 rounded border-slate-300 accent-emerald-600"
            />
            <span>
              <span className="block text-sm font-semibold text-slate-800">Active employee</span>
              <span className="mt-1 block text-sm text-slate-500">Active employees are available for scheduling and time tracking.</span>
            </span>
          </label>

          <label className="space-y-2 md:col-span-2">
            <span className="text-sm font-medium text-slate-700">Notes</span>
            <textarea name="notes" rows={5} className={inputClassName} />
          </label>
        </fieldset>

        {error ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-6">
          <button
            type="submit"
            disabled={saving}
            aria-busy={saving}
            className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving employee..." : "Save Employee"}
          </button>
          <Link
            href="/employees"
            aria-disabled={saving}
            className={`rounded-lg border border-slate-300 px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50 ${saving ? "pointer-events-none opacity-60" : ""}`}
          >
            Cancel
          </Link>
        </div>
      </form>
    </main>
  );
}
