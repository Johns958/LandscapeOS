import { PageHeader } from "@/components/page-header";

export default function SettingsPage() {
  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="Settings" description="Configure company defaults and Landscape OS preferences." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Company profile</h2>
          <div className="mt-5 space-y-4">
            <input defaultValue="T&J Landscape Services Inc." className="w-full rounded-lg border border-slate-300 p-3" />
            <input placeholder="Company phone" className="w-full rounded-lg border border-slate-300 p-3" />
            <input placeholder="Company email" className="w-full rounded-lg border border-slate-300 p-3" />
          </div>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold">Estimating defaults</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <input placeholder="Default markup %" type="number" className="rounded-lg border border-slate-300 p-3" />
            <input placeholder="Target margin %" type="number" className="rounded-lg border border-slate-300 p-3" />
            <input placeholder="Tax rate %" type="number" className="rounded-lg border border-slate-300 p-3" />
          </div>
        </section>
      </div>
      
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold">Pricing Library settings</h2>
        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between rounded-lg bg-slate-50 p-4">
            <div className="flex-1">
              <label className="block font-medium text-slate-900">
                Prevent duplicate Item + Size combinations
              </label>
              <p className="mt-1 text-sm text-slate-600">
                When enabled, prevents duplicate Pricing Library items that share the same item and size within the same estimate type. Users will be prompted to use an existing item, update it, or save as a variation.
              </p>
            </div>
            <div className="ml-4 flex-shrink-0">
              <input type="checkbox" className="h-5 w-5 rounded border-slate-300" />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
