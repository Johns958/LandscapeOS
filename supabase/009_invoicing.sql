-- LandscapeOS invoicing. Safe to run repeatedly after the jobs migrations.
begin;
create extension if not exists pgcrypto;

create sequence if not exists public.invoice_number_seq start 1001;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  property_id uuid references public.properties(id) on delete set null,
  job_id uuid references public.jobs(id) on delete restrict,
  status text not null default 'Draft',
  customer_name text not null,
  customer_email text,
  billing_address text,
  property_name text,
  service_address text,
  job_number text,
  job_name text,
  subtotal numeric(14,2) not null default 0,
  tax_percent numeric(8,2) not null default 0,
  tax_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0,
  balance_due numeric(14,2) not null default 0,
  issue_date date not null default current_date,
  due_date date not null default (current_date + 30),
  sent_at timestamptz,
  viewed_at timestamptz,
  paid_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoices_status_check check (status in ('Draft','Sent','Viewed','Paid','Partial','Overdue','Cancelled'))
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  source_job_item_id uuid references public.job_items(id) on delete set null,
  category text not null default 'Service',
  description text not null,
  quantity numeric(14,3) not null default 1,
  unit text not null default 'each',
  labor_hours numeric(14,2) not null default 0,
  labor_rate numeric(14,2) not null default 0,
  material_cost numeric(14,2) not null default 0,
  equipment_cost numeric(14,2) not null default 0,
  unit_price numeric(14,2) not null default 0,
  line_total numeric(14,2) not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('Check','Cash','Credit Card','ACH')),
  reference text,
  payment_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

create unique index if not exists invoices_job_id_unique_idx on public.invoices(job_id) where job_id is not null;
create index if not exists invoices_customer_id_idx on public.invoices(customer_id);
create index if not exists invoices_status_idx on public.invoices(status);
create index if not exists invoice_items_invoice_id_idx on public.invoice_items(invoice_id);
create index if not exists invoice_payments_invoice_id_idx on public.invoice_payments(invoice_id);

create or replace function public.next_invoice_number()
returns text language sql volatile set search_path = public
as $$ select 'INV-' || to_char(current_date, 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 5, '0') $$;

create or replace function public.set_invoice_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists invoices_set_updated_at on public.invoices;
create trigger invoices_set_updated_at before update on public.invoices
for each row execute function public.set_invoice_updated_at();

create or replace function public.create_invoice_from_job(p_job_id uuid)
returns table(invoice_id uuid, already_invoiced boolean)
language plpgsql security invoker set search_path = public as $$
declare
  v_job public.jobs%rowtype;
  v_customer public.customers%rowtype;
  v_property public.properties%rowtype;
  v_estimate public.estimates%rowtype;
  v_invoice_id uuid;
  v_subtotal numeric(14,2);
  v_tax_percent numeric(8,2) := 0;
  v_tax_amount numeric(14,2) := 0;
begin
  select id into v_invoice_id from public.invoices where job_id = p_job_id;
  if v_invoice_id is not null then return query select v_invoice_id, true; return; end if;
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then raise exception using errcode='P0002', message='Job not found.'; end if;
  if lower(coalesce(v_job.status,'')) <> 'completed' then
    raise exception using errcode='P0001', message='Only completed jobs can be invoiced.';
  end if;
  if v_job.customer_id is null then raise exception using errcode='P0001', message='The job needs a customer before it can be invoiced.'; end if;
  select * into v_customer from public.customers where id = v_job.customer_id;
  if v_job.property_id is not null then select * into v_property from public.properties where id = v_job.property_id; end if;
  if v_job.source_estimate_id is not null then
    select * into v_estimate from public.estimates where id = v_job.source_estimate_id;
    v_tax_percent := coalesce(v_estimate.tax_percent, 0);
  end if;
  select coalesce(sum(line_total),0) into v_subtotal from public.job_items where job_id = p_job_id;
  v_tax_amount := round(v_subtotal * v_tax_percent / 100, 2);

  insert into public.invoices (
    invoice_number, customer_id, property_id, job_id, customer_name, customer_email,
    billing_address, property_name, service_address, job_number, job_name,
    subtotal, tax_percent, tax_amount, total, balance_due, notes
  ) values (
    public.next_invoice_number(), v_job.customer_id, v_job.property_id, v_job.id,
    coalesce(nullif(v_customer.company_name,''), nullif(trim(concat_ws(' ',v_customer.first_name,v_customer.last_name)),''), 'Customer'),
    v_customer.email, concat_ws(', ',nullif(v_customer.address,''),nullif(v_customer.city,''),nullif(v_customer.state,''),nullif(v_customer.zip_code,'')),
    v_property.property_name, concat_ws(', ',nullif(v_property.service_address,''),nullif(v_property.city,''),nullif(v_property.state,''),nullif(v_property.zip_code,'')),
    v_job.job_number, v_job.job_name, v_subtotal, v_tax_percent, v_tax_amount,
    v_subtotal + v_tax_amount, v_subtotal + v_tax_amount, v_job.notes
  ) returning id into v_invoice_id;

  insert into public.invoice_items (invoice_id,source_job_item_id,category,description,quantity,unit,labor_hours,labor_rate,material_cost,equipment_cost,unit_price,line_total,sort_order)
  select v_invoice_id,id,category,description,quantity,unit,labor_hours,labor_rate,material_cost,equipment_cost,unit_price,line_total,sort_order
  from public.job_items where job_id=p_job_id order by sort_order;
  return query select v_invoice_id, false;
end; $$;

create or replace function public.record_invoice_payment(p_invoice_id uuid,p_amount numeric,p_method text,p_reference text default null,p_payment_date date default current_date,p_notes text default null)
returns public.invoices language plpgsql security invoker set search_path=public as $$
declare v_invoice public.invoices%rowtype; v_paid numeric(14,2);
begin
  select * into v_invoice from public.invoices where id=p_invoice_id for update;
  if not found then raise exception using errcode='P0002',message='Invoice not found.'; end if;
  if v_invoice.status='Cancelled' then raise exception using errcode='P0001',message='Payments cannot be added to a cancelled invoice.'; end if;
  if p_amount<=0 or p_amount>v_invoice.balance_due then raise exception using errcode='P0001',message='Payment must be greater than zero and no more than the balance due.'; end if;
  insert into public.invoice_payments(invoice_id,amount,method,reference,payment_date,notes) values(p_invoice_id,p_amount,p_method,nullif(p_reference,''),p_payment_date,nullif(p_notes,''));
  select coalesce(sum(amount),0) into v_paid from public.invoice_payments where invoice_id=p_invoice_id;
  update public.invoices set amount_paid=v_paid,balance_due=greatest(total-v_paid,0),status=case when v_paid>=total then 'Paid' else 'Partial' end,paid_at=case when v_paid>=total then now() else null end where id=p_invoice_id returning * into v_invoice;
  return v_invoice;
end; $$;

alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_payments enable row level security;
drop policy if exists "Development access" on public.invoices;
create policy "Development access" on public.invoices for all to anon using(true) with check(true);
drop policy if exists "Development access" on public.invoice_items;
create policy "Development access" on public.invoice_items for all to anon using(true) with check(true);
drop policy if exists "Development access" on public.invoice_payments;
create policy "Development access" on public.invoice_payments for all to anon using(true) with check(true);
revoke all on function public.create_invoice_from_job(uuid) from public;
grant execute on function public.create_invoice_from_job(uuid) to anon,authenticated;
revoke all on function public.record_invoice_payment(uuid,numeric,text,text,date,text) from public;
grant execute on function public.record_invoice_payment(uuid,numeric,text,text,date,text) to anon,authenticated;
grant usage,select on sequence public.invoice_number_seq to anon,authenticated;
commit;
