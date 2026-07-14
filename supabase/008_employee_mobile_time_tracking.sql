-- LandscapeOS Phase 1 employee mobile and time tracking.
-- Safe to run more than once. Run after 007_scheduling.sql.

begin;

create extension if not exists pgcrypto;

create table if not exists public.employee_time_entries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  break_start timestamptz,
  break_end timestamptz,
  total_hours numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_notes (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.job_photos (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  photo_url text not null,
  caption text,
  created_at timestamptz not null default now()
);

create index if not exists employee_time_entries_employee_id_idx on public.employee_time_entries(employee_id);
create index if not exists employee_time_entries_job_id_idx on public.employee_time_entries(job_id);
create unique index if not exists employee_time_entries_one_open_idx on public.employee_time_entries(employee_id, job_id) where clock_out is null;
create index if not exists job_notes_job_id_created_at_idx on public.job_notes(job_id, created_at desc);
create index if not exists job_photos_job_id_created_at_idx on public.job_photos(job_id, created_at desc);

create or replace function public.set_employee_time_entry_totals()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  worked_seconds numeric;
  break_seconds numeric := 0;
begin
  new.updated_at = now();

  if new.clock_out is null then
    new.total_hours = 0;
    return new;
  end if;

  worked_seconds = extract(epoch from (new.clock_out - new.clock_in));
  if new.break_start is not null and new.break_end is not null then
    break_seconds = greatest(extract(epoch from (new.break_end - new.break_start)), 0);
  end if;

  new.total_hours = round((greatest(worked_seconds - break_seconds, 0) / 3600)::numeric, 2);
  return new;
end;
$$;

drop trigger if exists employee_time_entries_set_totals on public.employee_time_entries;
create trigger employee_time_entries_set_totals
before insert or update on public.employee_time_entries
for each row execute function public.set_employee_time_entry_totals();

alter table public.employee_time_entries enable row level security;
alter table public.job_notes enable row level security;
alter table public.job_photos enable row level security;

drop policy if exists "Development access" on public.employee_time_entries;
create policy "Development access" on public.employee_time_entries for all to anon using (true) with check (true);
drop policy if exists "Development access" on public.job_notes;
create policy "Development access" on public.job_notes for all to anon using (true) with check (true);
drop policy if exists "Development access" on public.job_photos;
create policy "Development access" on public.job_photos for all to anon using (true) with check (true);

-- Public development bucket used by the Phase 1 photo uploader.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Development users can view job photos" on storage.objects;
create policy "Development users can view job photos" on storage.objects for select to anon
using (bucket_id = 'job-photos');
drop policy if exists "Development users can upload job photos" on storage.objects;
create policy "Development users can upload job photos" on storage.objects for insert to anon
with check (bucket_id = 'job-photos');
drop policy if exists "Development users can update job photos" on storage.objects;
create policy "Development users can update job photos" on storage.objects for update to anon
using (bucket_id = 'job-photos') with check (bucket_id = 'job-photos');
drop policy if exists "Development users can delete job photos" on storage.objects;
create policy "Development users can delete job photos" on storage.objects for delete to anon
using (bucket_id = 'job-photos');

commit;
