-- Extend the existing POS inventory ledger; retain every material, balance and movement.
alter type public.pos_stock_movement add value if not exists 'opening';
alter type public.pos_stock_movement add value if not exists 'adjustment_in';
alter type public.pos_stock_movement add value if not exists 'adjustment_out';

create table public.material_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.inventory_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 2 and 120),
  contact text check (contact is null or length(contact) <= 160),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inventory_materials
  add column code text,
  add column category_id uuid references public.material_categories(id),
  add column supplier_id uuid references public.inventory_suppliers(id),
  add column specification text,
  add column description text,
  add column notes text,
  add column width_ft numeric(12,4),
  add column reorder_threshold numeric(14,4) not null default 0,
  add column unit_cost numeric(14,2),
  add column updated_at timestamptz not null default now(),
  add constraint inventory_materials_code_format check
    (code is null or code ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'),
  add constraint inventory_materials_width_check check (width_ft is null or width_ft > 0),
  add constraint inventory_materials_threshold_check check (reorder_threshold >= 0),
  add constraint inventory_materials_cost_check check (unit_cost is null or unit_cost >= 0);
create unique index inventory_materials_code_unique on public.inventory_materials (upper(code)) where code is not null;
create index inventory_materials_category_idx on public.inventory_materials (category_id);
create index inventory_materials_supplier_idx on public.inventory_materials (supplier_id);
create index inventory_materials_updated_idx on public.inventory_materials (updated_at desc);

create function digitalshift_private.touch_inventory_material()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end; $$;
create trigger touch_inventory_material_before_update before update on public.inventory_materials
  for each row execute function digitalshift_private.touch_inventory_material();

create table public.stock_receipts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  request_hash text not null,
  material_id uuid not null references public.inventory_materials(id),
  supplier_id uuid references public.inventory_suppliers(id),
  accepted numeric(14,4) not null check (accepted >= 0),
  rejected numeric(14,4) not null check (rejected >= 0),
  input_unit text not null,
  input_accepted numeric(14,4) not null check (input_accepted >= 0),
  input_rejected numeric(14,4) not null check (input_rejected >= 0),
  unit_cost numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  base_unit_cost numeric(14,2) check (base_unit_cost is null or base_unit_cost >= 0),
  receiving_date date not null,
  reference text,
  notes text,
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (accepted + rejected > 0)
);
create index stock_receipts_material_idx on public.stock_receipts (material_id, created_at desc);
create index stock_receipts_supplier_idx on public.stock_receipts (supplier_id);
create index stock_receipts_actor_idx on public.stock_receipts (recorded_by);

alter table public.inventory_movements
  add column request_id uuid unique,
  add column request_hash text,
  add column receipt_id uuid unique references public.stock_receipts(id),
  add column supplier_id uuid references public.inventory_suppliers(id),
  add column reference text,
  add column reason text,
  add column input_quantity numeric(14,4),
  add column input_unit text;
create index inventory_movements_receipt_idx on public.inventory_movements (receipt_id);
create index inventory_movements_supplier_idx on public.inventory_movements (supplier_id);

alter table public.material_requirements
  add column formula_kind text not null default 'legacy'
    check (formula_kind in ('legacy', 'roll_length'));
alter table public.material_requirements drop constraint material_requirements_check;
alter table public.material_requirements add constraint material_requirements_formula_check
  check (formula_kind = 'roll_length' or per_item > 0 or per_sq_ft > 0);

create function digitalshift_private.can_inventory()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles p join public.user_roles r on r.user_id = p.id
    where p.id = (select auth.uid()) and p.account_status = 'active'
      and (r.role = 'manager' or (r.role = 'employee' and coalesce(
        (select ep.allowed from public.employee_permissions ep
          where ep.user_id = p.id and ep.permission = 'inventory'), true))));
$$;
revoke all on function digitalshift_private.can_inventory() from public, anon;
grant execute on function digitalshift_private.can_inventory() to authenticated;

alter table public.material_categories enable row level security;
alter table public.inventory_suppliers enable row level security;
alter table public.stock_receipts enable row level security;
revoke all on public.material_categories, public.inventory_suppliers, public.stock_receipts
  from public, anon, authenticated;
-- Material mutations are RPC-only; existing POS and Print Jobs definer operations retain access.
revoke select, insert, update, delete on public.inventory_materials from authenticated;
create policy inventory_category_read on public.material_categories for select to authenticated
  using ((select digitalshift_private.can_inventory()));
create policy inventory_supplier_read on public.inventory_suppliers for select to authenticated
  using ((select digitalshift_private.can_inventory()));
create policy inventory_receipt_read on public.stock_receipts for select to authenticated
  using ((select digitalshift_private.can_inventory()));
create policy inventory_material_read on public.inventory_materials for select to authenticated
  using ((select digitalshift_private.can_inventory()));
create policy inventory_movement_read on public.inventory_movements for select to authenticated
  using ((select digitalshift_private.can_inventory()));
