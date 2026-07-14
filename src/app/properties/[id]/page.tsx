"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Property = { id:string; customer_id:string; property_name:string; property_type:string|null; service_address:string|null; city:string|null; state:string|null; zip_code:string|null; billing_address:string|null; lot_size:string|null; turf_area:string|null; irrigation:boolean|null; gate_code:string|null; notes:string|null; customers:{first_name:string|null;last_name:string|null;company_name:string|null}|null };
export default function PropertyDetailsPage(){
 const {id}=useParams<{id:string}>(); const [row,setRow]=useState<Property|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 useEffect(()=>{ if(!id)return; supabase.from("properties").select("id,customer_id,property_name,property_type,service_address,city,state,zip_code,billing_address,lot_size,turf_area,irrigation,gate_code,notes,customers(first_name,last_name,company_name)").eq("id",id).maybeSingle().then(({data,error})=>{if(error)setError(error.message);setRow(data as unknown as Property|null);setLoading(false);});},[id]);
 if(loading)return <main className="p-8">Loading property...</main>;
 if(error||!row)return <main className="p-8"><p className="rounded-lg bg-red-50 p-4 text-red-700">{error||"Property not found."}</p></main>;
 const customerName=row.customers?.company_name||[row.customers?.first_name,row.customers?.last_name].filter(Boolean).join(" ")||"Customer";
 return <main className="space-y-8 p-5 lg:p-8"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><Link href="/properties" className="text-emerald-700 hover:underline">← Back to Properties</Link><h1 className="mt-3 text-4xl font-bold">{row.property_name}</h1><p className="mt-2 text-slate-600">{customerName}</p></div><div className="flex gap-3"><Link href={`/customers/${row.customer_id}/properties`} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold">Customer Properties</Link><Link href={`/properties/${row.id}/edit`} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Edit Property</Link></div></div>
 <div className="grid gap-6 md:grid-cols-2"><section className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-semibold">Location</h2><div className="mt-4 space-y-2 text-slate-700"><p>{row.service_address||"—"}</p><p>{[row.city,row.state,row.zip_code].filter(Boolean).join(", ")||"—"}</p><p>Type: {row.property_type||"—"}</p></div></section><section className="rounded-2xl bg-white p-6 shadow-sm"><h2 className="text-xl font-semibold">Site Information</h2><div className="mt-4 space-y-2 text-slate-700"><p>Lot size: {row.lot_size||"—"}</p><p>Turf area: {row.turf_area||"—"}</p><p>Irrigation: {row.irrigation?"Yes":"No"}</p><p>Gate code: {row.gate_code||"—"}</p></div></section><section className="rounded-2xl bg-white p-6 shadow-sm md:col-span-2"><h2 className="text-xl font-semibold">Notes</h2><p className="mt-4 whitespace-pre-wrap text-slate-700">{row.notes||"No notes added."}</p></section></div></main>;
}
