"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { supabase } from "@/lib/supabase";

type Customer = { id: string; first_name: string | null; last_name: string | null; company_name: string | null };

export default function NewPropertyPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => { supabase.from("customers").select("id,first_name,last_name,company_name").order("company_name").then(({data}) => setCustomers(data ?? [])); }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage("");
    const f = new FormData(event.currentTarget);
    const record = {
      customer_id: String(f.get("customer_id") || ""), property_name: String(f.get("property_name") || ""), property_type: String(f.get("property_type") || "Residential"),
      service_address: String(f.get("service_address") || ""), city: String(f.get("city") || ""), state: String(f.get("state") || ""), zip_code: String(f.get("zip_code") || ""),
      billing_address: String(f.get("billing_address") || ""), lot_size: String(f.get("lot_size") || ""), turf_area: String(f.get("turf_area") || ""), irrigation: f.get("irrigation") === "on", gate_code: String(f.get("gate_code") || ""), notes: String(f.get("notes") || "")
    };
    const { data, error } = await supabase.from("properties").insert(record).select("id").single();
    setSaving(false); if (error) { setMessage(error.message); return; }
    router.push(`/properties/${data.id}`); router.refresh();
  }

  return <main className="space-y-8 p-5 lg:p-8"><PageHeader title="Add Property" description="Create a service location and link it to a customer." /><PropertyForm customers={customers} saving={saving} message={message} onSubmit={handleSubmit} onCancel={() => router.push('/properties')} /></main>;
}

function PropertyForm({customers,saving,message,onSubmit,onCancel}:{customers:Customer[]; saving:boolean; message:string; onSubmit:(e:FormEvent<HTMLFormElement>)=>void; onCancel:()=>void}) {
  return <form onSubmit={onSubmit} className="max-w-4xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:p-8"><div className="grid gap-5 md:grid-cols-2">
    <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Customer</span><select name="customer_id" required className="w-full rounded-lg border border-slate-300 p-3"><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.company_name || [c.first_name,c.last_name].filter(Boolean).join(' ') || 'Unnamed customer'}</option>)}</select></label>
    <label className="space-y-2"><span className="text-sm font-medium">Property name</span><input name="property_name" required className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="space-y-2"><span className="text-sm font-medium">Property type</span><select name="property_type" className="w-full rounded-lg border border-slate-300 p-3"><option>Residential</option><option>Commercial</option><option>HOA</option><option>Municipal</option></select></label>
    <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Service address</span><input name="service_address" required className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="space-y-2"><span className="text-sm font-medium">City</span><input name="city" className="w-full rounded-lg border border-slate-300 p-3" /></label><label className="space-y-2"><span className="text-sm font-medium">State</span><input name="state" className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="space-y-2"><span className="text-sm font-medium">ZIP code</span><input name="zip_code" className="w-full rounded-lg border border-slate-300 p-3" /></label><label className="space-y-2"><span className="text-sm font-medium">Gate code</span><input name="gate_code" className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="space-y-2"><span className="text-sm font-medium">Lot size</span><input name="lot_size" placeholder="0.75 acre" className="w-full rounded-lg border border-slate-300 p-3" /></label><label className="space-y-2"><span className="text-sm font-medium">Turf area</span><input name="turf_area" placeholder="12,500 sq ft" className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="flex items-center gap-3 md:col-span-2"><input type="checkbox" name="irrigation" className="h-5 w-5"/><span className="text-sm font-medium">Property has irrigation</span></label>
    <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Billing address</span><input name="billing_address" className="w-full rounded-lg border border-slate-300 p-3" /></label>
    <label className="space-y-2 md:col-span-2"><span className="text-sm font-medium">Notes</span><textarea name="notes" rows={5} className="w-full rounded-lg border border-slate-300 p-3" /></label>
  </div>{message ? <p className="rounded-lg bg-red-50 p-3 text-red-700">{message}</p>:null}<div className="flex gap-3"><button disabled={saving} className="rounded-lg bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{saving?'Saving...':'Save Property'}</button><button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-5 py-3 font-semibold">Cancel</button></div></form>;
}
