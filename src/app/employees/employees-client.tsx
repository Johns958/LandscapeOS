"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Row = Record<string, unknown> & { id: string };

const columns = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "role", label: "Role" },
  { key: "hourly_rate", label: "Hourly rate" },
];

export function EmployeesClient({ employeeCreated }: { employeeCreated: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadEmployees() {
      setLoading(true);
      setError("");

      try {
        const { data, error: loadError } = await supabase
          .from("employees")
          .select("*")
          .order("created_at", { ascending: false });

        if (!active) return;

        if (loadError) {
          setError(`We couldn't load employees. ${loadError.message}`);
          return;
        }

        setRows((data ?? []) as Row[]);
      } catch {
        if (active) setError("We couldn't load employees. Check your connection and try again.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadEmployees();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader
        title="Employees"
        description="Manage field and office employees, roles and labor rates."
        actionHref="/employees/new"
        actionLabel="+ Add Employee"
      />

      {employeeCreated ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          Employee added successfully.
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <DataState message="Loading employees..." />
        ) : rows.length === 0 ? (
          <DataState message="No employees have been added yet. Use + Add Employee to create the first one." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead className="bg-slate-100">
                <tr>
                  {columns.map((column) => (
                    <th key={column.key} className="px-5 py-4 text-left text-sm font-semibold">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-slate-200">
                    {columns.map((column) => (
                      <td key={column.key} className="px-5 py-4 text-slate-700">
                        {String(row[column.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
