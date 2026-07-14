"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { DataState } from "@/components/data-state";
import { supabase } from "@/lib/supabase";

type Invoice = { id:string; invoice_number:string; customer_name:string; job_name:string|null; status:string; total:number; balance_due:number; due_date:string; created_at:string };
type Job = { id:string; job_number:string|null; job_name:string|null; customers:{ company_name:string|null; first_name:string|null; last_name:string|null }|null };
type Result = { invoice_id:string; already_invoiced:boolean };
const money = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const styles:Record<string,string>={Draft:"bg-slate-100 text-slate-700",Sent:"bg-blue-100 text-blue-700",Viewed:"bg-violet-100 text-violet-700",Paid:"bg-emerald-100 text-emerald-700",Partial:"bg-amber-100 text-amber-800",Overdue:"bg-red-100 text-red-700",Cancelled:"bg-slate-200 text-slate-600"};

export default function InvoicesPage(){
 const router=useRouter();
 const [rows,setRows]=useState<Invoice[]>([]); const [jobs,setJobs]=useState<Job[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [creating,setCreating]=useState<string|null>(null);
 async function load(){ setLoading(true); setError(""); const [invoiceResult,jobResult]=await Promise.all([
  supabase.from("invoices").select("id,invoice_number,customer_name,job_name,status,total,balance_due,due_date,created_at").order("created_at",{ascending:false}),
  supabase.from("jobs").select("id,job_number,job_name,customers(company_name,first_name,last_name)").eq("status","Completed").order("created_at",{ascending:false})
 ]); if(invoiceResult.error||jobResult.error){const detail=(invoiceResult.error??jobResult.error)?.message;setError(`Could not load invoicing. ${detail} Apply supabase/009_invoicing.sql if needed.`);} else {setRows((invoiceResult.data??[]) as Invoice[]); const billed=new Set((invoiceResult.data??[]).map(row=>row.id)); void billed; const invoiceJobs=await supabase.from("invoices").select("job_id").not("job_id","is",null); const ids=new Set((invoiceJobs.data??[]).map(row=>row.job_id)); setJobs((jobResult.data??[]).filter(job=>!ids.has(job.id)) as unknown as Job[]);} setLoading(false); }
 // Initial data is loaded from Supabase; subsequent mutations navigate to the resulting record.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{void load();},[]);
 const counts=useMemo(()=>({Draft:rows.filter(row=>row.status==="Draft").length,Sent:rows.filter(row=>["Sent","Viewed"].includes(row.status)).length,Paid:rows.filter(row=>row.status==="Paid").length,Overdue:rows.filter(row=>row.status==="Overdue"||(row.balance_due>0&&row.status!=="Cancelled"&&row.due_date<new Date().toISOString().slice(0,10))).length}),[rows]);
 async function create(jobId:string){setCreating(jobId);setError("");const {data,error}=await supabase.rpc("create_invoice_from_job",{p_job_id:jobId});if(error)setError(`Could not create the invoice. ${error.message}`);else{const result=(Array.isArray(data)?data[0]:data) as Result;router.push(`/invoices/${result.invoice_id}`);}setCreating(null);}
 return <main className="space-y-8 p-5 lg:p-8"><PageHeader title="Invoices" description="Bill completed work, track delivery, and record payments." />
 {error?<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</div>:null}
 <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[["Draft",counts.Draft],["Sent",counts.Sent],["Paid",counts.Paid],["Overdue",counts.Overdue],["Unbilled Completed Jobs",jobs.length]].map(([label,value])=><div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold">{value}</p></div>)}</section>
 {jobs.length?<section className="rounded-2xl border border-amber-200 bg-amber-50 p-6"><h2 className="text-xl font-semibold">Ready to invoice</h2><p className="mt-1 text-sm text-slate-600">Completed jobs with no invoice.</p><div className="mt-4 grid gap-3">{jobs.map(job=>{const c=job.customers;const name=c?.company_name||[c?.first_name,c?.last_name].filter(Boolean).join(" ")||"Customer";return <div key={job.id} className="flex flex-col gap-3 rounded-xl bg-white p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{job.job_name||"Unnamed job"}</p><p className="text-sm text-slate-500">{job.job_number||"No job number"} · {name}</p></div><button onClick={()=>void create(job.id)} disabled={creating===job.id} className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white disabled:opacity-50">{creating===job.id?"Creating...":"Create Invoice"}</button></div>})}</div></section>:null}
 <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 px-5 py-4"><h2 className="text-xl font-semibold">All invoices</h2></div>{loading?<DataState message="Loading invoices..."/>:rows.length===0?<DataState message="No invoices have been created yet."/>:<div className="overflow-x-auto"><table className="w-full min-w-[800px]"><thead className="bg-slate-100"><tr>{["Invoice","Customer / Job","Status","Due","Total","Balance"].map(h=><th key={h} className={`px-5 py-4 text-sm font-semibold ${["Total","Balance"].includes(h)?"text-right":"text-left"}`}>{h}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-slate-200"><td className="px-5 py-4"><Link href={`/invoices/${row.id}`} className="font-semibold text-emerald-700 hover:underline">{row.invoice_number}</Link></td><td className="px-5 py-4"><p className="font-medium">{row.customer_name}</p><p className="text-sm text-slate-500">{row.job_name||"—"}</p></td><td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-sm font-semibold ${styles[row.status]}`}>{row.status}</span></td><td className="px-5 py-4">{new Date(`${row.due_date}T00:00:00`).toLocaleDateString()}</td><td className="px-5 py-4 text-right">{money.format(Number(row.total))}</td><td className="px-5 py-4 text-right font-semibold">{money.format(Number(row.balance_due))}</td></tr>)}</tbody></table></div>}</section></main>;
}
