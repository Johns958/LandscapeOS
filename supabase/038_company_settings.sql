-- LandscapeOS Company Profile settings
-- Single-row company branding and proposal defaults table.

begin;

create table if not exists public.company_settings (
  id integer primary key default 1,
  company_name text not null default 'T&J Landscape Services Inc.',
  street_address text not null default '',
  city text not null default '',
  state text not null default '',
  zip_code text not null default '',
  phone text not null default '',
  email text not null default '',
  website text not null default '',
  logo_data_url text,
  primary_brand_color text not null default '#1f4d34',
  secondary_brand_color text not null default '#c96d22',
  default_proposal_notes text not null default 'Pricing is based on the current estimate scope and field conditions at the time of proposal. Any scope changes or unforeseen site conditions may require a revised proposal.',
  default_terms_and_conditions text not null default 'Payment terms: Net 30 unless otherwise stated in writing.\n\nProposal expiration: This proposal expires 30 days from the estimate date unless stated otherwise.\n\nUtility locate: Underground utilities must be located and marked before excavation or installation work begins.\n\nChange orders: Scope changes requested after approval must be documented and may affect price, schedule, and material requirements.',
  default_warranty text not null default 'Workmanship warranty applies only to installed labor and excludes misuse, weather events, manufacturer defects, and materials supplied by others.',
  payment_terms text not null default 'Net 30 unless otherwise stated in writing.',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create or replace function public.set_company_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists company_settings_set_updated_at on public.company_settings;
create trigger company_settings_set_updated_at
before update on public.company_settings
for each row execute function public.set_company_settings_updated_at();

insert into public.company_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.company_settings enable row level security;

drop policy if exists "Development access" on public.company_settings;
create policy "Development access" on public.company_settings
for all to anon, authenticated
using (true)
with check (true);

commit;
