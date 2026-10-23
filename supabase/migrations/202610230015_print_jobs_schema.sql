-- Additive production schema. Existing orders and print jobs are retained.
alter type public.pos_job_status add value if not exists 'awaiting_artwork';
alter type public.pos_job_status add value if not exists 'on_hold';
alter type public.pos_job_status add value if not exists 'needs_revision';
alter type public.pos_job_status add value if not exists 'quality_check';
alter type public.pos_job_status add value if not exists 'released';

create sequence if not exists public.print_job_reference_sequence;
alter table public.services
  add column if not exists requires_artwork boolean not null default false,
  add column if not exists requires_quality_check boolean not null default true;

create table public.production_equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 100),
  status text not null default 'operational'
    check (status in ('operational', 'under_maintenance', 'unavailable')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.print_jobs
  add column if not exists reference text,
  add column if not exists priority text not null default 'normal' check (priority in ('normal', 'rush')),
  add column if not exists assigned_to uuid references public.profiles(id),
  add column if not exists assigned_at timestamptz,
  add column if not exists equipment_id uuid references public.production_equipment(id),
  add column if not exists artwork_required boolean not null default false,
  add column if not exists quality_required boolean not null default true,
  add column if not exists hold_from_status public.pos_job_status,
  add column if not exists production_cycle integer not null default 1 check (production_cycle > 0),
  add column if not exists quality_passed_at timestamptz,
  add column if not exists released_at timestamptz,
  add column if not exists released_by uuid references public.profiles(id),
  add column if not exists recipient_name text,
  add column if not exists release_notes text;
update public.print_jobs
set reference = 'JOB-' || lpad(nextval('public.print_job_reference_sequence'::regclass)::text, 6, '0')
where reference is null;
alter table public.print_jobs alter column reference set not null;
alter table public.print_jobs alter column reference
  set default 'JOB-' || lpad(nextval('public.print_job_reference_sequence'::regclass)::text, 6, '0');
create unique index print_jobs_reference_idx on public.print_jobs (reference);
create index print_jobs_due_idx on public.print_jobs (requested_for) where requested_for is not null;
create index print_jobs_assigned_idx on public.print_jobs (assigned_to) where assigned_to is not null;
create index print_jobs_equipment_idx on public.print_jobs (equipment_id) where equipment_id is not null;
create index print_jobs_updated_idx on public.print_jobs (updated_at desc);
create index print_jobs_priority_idx on public.print_jobs (priority, requested_for);

alter table public.inventory_movements
  add column if not exists production_cycle integer check (production_cycle > 0);

create table public.print_job_artworks (
  id uuid primary key default gen_random_uuid(),
  print_job_id uuid not null references public.print_jobs(id),
  storage_path text not null,
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  mime_type text not null,
  file_size bigint not null check (file_size between 1 and 26214400),
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected', 'reference_only')),
  uploaded_by uuid not null references public.profiles(id),
  uploaded_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  unique (print_job_id, storage_path)
);
create index print_job_artworks_job_idx on public.print_job_artworks (print_job_id, uploaded_at desc);

create table public.print_job_quality_checks (
  id uuid primary key default gen_random_uuid(),
  print_job_id uuid not null references public.print_jobs(id),
  production_cycle integer not null check (production_cycle > 0),
  result text not null check (result in ('passed', 'failed')),
  reason text,
  checked_by uuid not null references public.profiles(id),
  checked_at timestamptz not null default now(),
  unique (print_job_id, production_cycle)
);
create index print_job_quality_checks_job_idx on public.print_job_quality_checks (print_job_id, checked_at desc);

create table public.print_job_reprints (
  id uuid primary key default gen_random_uuid(),
  print_job_id uuid not null references public.print_jobs(id),
  production_cycle integer not null check (production_cycle > 1),
  reason text not null check (length(trim(reason)) between 3 and 1000),
  requested_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (print_job_id, production_cycle)
);
create index print_job_reprints_job_idx on public.print_job_reprints (print_job_id, created_at desc);

create or replace function digitalshift_private.can_print_jobs()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p join public.user_roles r on r.user_id = p.id
    where p.id = (select auth.uid()) and p.account_status = 'active'
      and (r.role = 'manager' or (r.role = 'employee' and coalesce(
        (select ep.allowed from public.employee_permissions ep
          where ep.user_id = p.id and ep.permission = 'print_jobs'), true)))
  );
$$;
revoke all on function digitalshift_private.can_print_jobs() from public, anon;
grant execute on function digitalshift_private.can_print_jobs() to authenticated;

alter table public.production_equipment enable row level security;
alter table public.print_job_artworks enable row level security;
alter table public.print_job_quality_checks enable row level security;
alter table public.print_job_reprints enable row level security;
revoke all on public.production_equipment, public.print_job_artworks,
  public.print_job_quality_checks, public.print_job_reprints from public, anon, authenticated;
grant select on public.production_equipment, public.print_job_artworks,
  public.print_job_quality_checks, public.print_job_reprints to authenticated;
create policy equipment_read on public.production_equipment for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy artwork_read on public.print_job_artworks for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy quality_read on public.print_job_quality_checks for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy reprints_read on public.print_job_reprints for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));

create policy print_jobs_permission_read on public.print_jobs for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy print_jobs_order_read on public.orders for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy print_jobs_item_read on public.order_items for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy print_jobs_material_read on public.inventory_materials for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy print_jobs_movements_read on public.inventory_movements for select to authenticated
  using ((select digitalshift_private.can_print_jobs()));
create policy print_jobs_audit_read on public.pos_audit_events for select to authenticated
  using ((select digitalshift_private.can_print_jobs()) and entity_type = 'print_job');
create policy print_jobs_storage_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'digitalshift-artwork'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select digitalshift_private.can_print_jobs()));
create policy print_jobs_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'digitalshift-artwork' and (select digitalshift_private.can_print_jobs()));
