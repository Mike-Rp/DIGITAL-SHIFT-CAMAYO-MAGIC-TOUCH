-- POS catalog and transaction ledger. No service prices or business records are seeded.
create type public.pos_service_kind as enum ('quick', 'area', 'custom');
create type public.pos_rate_unit as enum ('each', 'sq_ft');
create type public.pos_order_status as enum ('draft', 'awaiting_payment', 'confirmed', 'completed');
create type public.pos_payment_status as enum ('unpaid', 'partially_paid', 'paid', 'partially_refunded', 'refunded');
create type public.pos_payment_method as enum ('cash', 'bank_transfer');
create type public.pos_verification_status as enum ('pending', 'confirmed', 'rejected');
create type public.pos_source as enum ('walk_in', 'messenger', 'viber', 'phone', 'other');
create type public.pos_job_status as enum ('awaiting_approval', 'queued', 'in_production', 'ready_for_pickup', 'completed', 'cancelled');
create type public.pos_stock_movement as enum ('reserve', 'release', 'consume', 'waste', 'replenish');

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 80),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.service_categories(id),
  name text not null unique check (length(trim(name)) between 2 and 120),
  kind public.pos_service_kind not null,
  active boolean not null default true,
  requires_print_job boolean not null default false,
  requires_inventory boolean not null default true,
  min_quantity integer not null default 1 check (min_quantity > 0),
  max_quantity integer not null default 10000 check (max_quantity >= min_quantity),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'custom' or requires_print_job)
);

create table public.service_variants (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id),
  name text not null check (length(trim(name)) between 1 and 100),
  rate numeric(14,2) not null check (rate >= 0),
  rate_unit public.pos_rate_unit not null,
  min_area_sq_ft numeric(14,4) check (min_area_sq_ft > 0),
  max_area_sq_ft numeric(14,4) check (max_area_sq_ft >= min_area_sq_ft),
  active boolean not null default true,
  unique (service_id, name)
);

create table public.service_finishings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id),
  name text not null,
  rate numeric(14,2) not null check (rate >= 0),
  rate_unit public.pos_rate_unit not null,
  active boolean not null default true,
  unique (service_id, name)
);

create table public.inventory_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null check (length(trim(unit)) between 1 and 30),
  on_hand numeric(14,4) not null default 0 check (on_hand >= 0),
  reserved numeric(14,4) not null default 0 check (reserved >= 0 and reserved <= on_hand),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.material_requirements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.service_variants(id),
  material_id uuid not null references public.inventory_materials(id),
  per_item numeric(14,4) not null default 0 check (per_item >= 0),
  per_sq_ft numeric(14,4) not null default 0 check (per_sq_ft >= 0),
  waste_percent numeric(5,2) not null default 0 check (waste_percent between 0 and 100),
  unique (variant_id, material_id),
  check (per_item > 0 or per_sq_ft > 0)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  phone text,
  email text,
  created_at timestamptz not null default now()
);
create unique index customers_phone_unique on public.customers (phone) where phone is not null and phone <> '';

create sequence public.pos_reference_sequence;
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  request_fingerprint text not null,
  reference text not null unique,
  created_by uuid not null references public.profiles(id),
  customer_id uuid references public.customers(id),
  customer_name text,
  customer_phone text,
  customer_email text,
  source public.pos_source not null default 'walk_in',
  instructions text,
  status public.pos_order_status not null,
  payment_status public.pos_payment_status not null default 'unpaid',
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  total numeric(14,2) not null check (total >= 0),
  confirmed_paid numeric(14,2) not null default 0 check (confirmed_paid >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total = subtotal - discount),
  check (confirmed_paid <= total)
);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_created_by_idx on public.orders (created_by, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  service_id uuid not null references public.services(id),
  variant_id uuid not null references public.service_variants(id),
  service_name text not null,
  variant_name text not null,
  service_kind public.pos_service_kind not null,
  quantity integer not null check (quantity > 0),
  width numeric(12,4),
  height numeric(12,4),
  dimension_unit text,
  area_sq_ft numeric(14,4),
  rate numeric(14,2) not null,
  rate_unit public.pos_rate_unit not null,
  finishing_name text,
  finishing_rate numeric(14,2) not null default 0,
  line_total numeric(14,2) not null check (line_total >= 0),
  specifications jsonb not null default '{}'::jsonb,
  artwork_path text,
  requested_for timestamptz,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  method public.pos_payment_method not null,
  status public.pos_verification_status not null,
  amount numeric(14,2) not null check (amount > 0),
  received numeric(14,2),
  change_amount numeric(14,2),
  transfer_reference text,
  payment_date date,
  proof_path text,
  recorded_by uuid not null references public.profiles(id),
  verified_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  check ((method = 'cash' and status = 'confirmed' and received >= amount and change_amount = received - amount and transfer_reference is null)
      or (method = 'bank_transfer' and received is null and change_amount is null and transfer_reference is not null))
);
create index payments_order_idx on public.payments (order_id);

create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  order_item_id uuid not null unique references public.order_items(id),
  status public.pos_job_status not null default 'awaiting_approval',
  requested_for timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index print_jobs_status_idx on public.print_jobs (status, created_at);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.inventory_materials(id),
  order_id uuid references public.orders(id),
  print_job_id uuid references public.print_jobs(id),
  movement public.pos_stock_movement not null,
  quantity numeric(14,4) not null check (quantity > 0),
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index inventory_movements_material_idx on public.inventory_movements (material_id, created_at desc);

create table public.pos_audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create function digitalshift_private.can_pos()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p join public.user_roles r on r.user_id = p.id
    where p.id = (select auth.uid()) and p.account_status = 'active'
      and (r.role = 'manager' or (r.role = 'employee' and coalesce(
        (select ep.allowed from public.employee_permissions ep where ep.user_id = p.id and ep.permission = 'pos'), true)))
  );
$$;
revoke all on function digitalshift_private.can_pos() from public, anon;
grant execute on function digitalshift_private.can_pos() to authenticated;

alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_variants enable row level security;
alter table public.service_finishings enable row level security;
alter table public.inventory_materials enable row level security;
alter table public.material_requirements enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.print_jobs enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.pos_audit_events enable row level security;

revoke all on public.service_categories, public.services, public.service_variants, public.service_finishings,
  public.inventory_materials, public.material_requirements, public.customers, public.orders, public.order_items,
  public.payments, public.print_jobs, public.inventory_movements, public.pos_audit_events from anon, authenticated;
grant select on public.service_categories, public.services, public.service_variants, public.service_finishings,
  public.inventory_materials, public.material_requirements, public.customers, public.orders, public.order_items,
  public.payments, public.print_jobs, public.inventory_movements to authenticated;
grant select on public.pos_audit_events to authenticated;
grant insert, update on public.service_categories, public.services, public.service_variants, public.service_finishings,
  public.inventory_materials, public.material_requirements to authenticated;

create policy pos_catalog_read on public.service_categories for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_services_read on public.services for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_variants_read on public.service_variants for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_finishings_read on public.service_finishings for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_materials_read on public.inventory_materials for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_requirements_read on public.material_requirements for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_customers_read on public.customers for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_orders_read on public.orders for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_items_read on public.order_items for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_payments_read on public.payments for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_jobs_read on public.print_jobs for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_movements_read on public.inventory_movements for select to authenticated using ((select digitalshift_private.can_pos()));
create policy pos_audit_manager_read on public.pos_audit_events for select to authenticated using ((select digitalshift_private.is_manager()));

create policy pos_categories_manager_insert on public.service_categories for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_categories_manager_update on public.service_categories for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));
create policy pos_services_manager_insert on public.services for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_services_manager_update on public.services for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));
create policy pos_variants_manager_insert on public.service_variants for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_variants_manager_update on public.service_variants for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));
create policy pos_finishings_manager_insert on public.service_finishings for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_finishings_manager_update on public.service_finishings for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));
create policy pos_materials_manager_insert on public.inventory_materials for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_materials_manager_update on public.inventory_materials for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));
create policy pos_requirements_manager_insert on public.material_requirements for insert to authenticated with check ((select digitalshift_private.is_manager()));
create policy pos_requirements_manager_update on public.material_requirements for update to authenticated using ((select digitalshift_private.is_manager())) with check ((select digitalshift_private.is_manager()));

insert into storage.buckets (id, name, public) values ('digitalshift-payment-proofs', 'digitalshift-payment-proofs', false)
on conflict (id) do nothing;
create policy digitalshift_pos_upload on storage.objects for insert to authenticated
with check (bucket_id in ('digitalshift-artwork', 'digitalshift-payment-proofs')
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select digitalshift_private.can_pos()));
create policy digitalshift_pos_read on storage.objects for select to authenticated
using (bucket_id in ('digitalshift-artwork', 'digitalshift-payment-proofs') and (select digitalshift_private.can_pos()));
