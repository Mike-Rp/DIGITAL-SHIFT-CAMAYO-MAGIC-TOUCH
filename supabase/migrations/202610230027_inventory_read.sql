-- Bounded, permission-checked Inventory reads. Costs are returned to Managers only.
create function digitalshift_private.inventory_options()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active)
      order by name), '[]'::jsonb) from public.material_categories),
    'suppliers', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name,
      'contact', contact, 'active', active) order by name), '[]'::jsonb) from public.inventory_suppliers),
    'variants', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', s.name || ' · ' || v.name,
      'kind', s.kind) order by s.name, v.name), '[]'::jsonb)
      from public.service_variants v join public.services s on s.id = v.service_id
      where s.active and v.active and s.requires_inventory));
end;
$$;
create function public.inventory_options() returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.inventory_options(); $$;

create function digitalshift_private.list_inventory_materials(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; sort_key text := coalesce(p_filters->>'sort', 'name'); manager boolean;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 100 or p_offset not between 0 and 100000
    or sort_key not in ('name', 'available', 'status', 'updated') then
    raise exception 'Invalid inventory page or sort' using errcode = '22023';
  end if;
  manager := digitalshift_private.is_manager();
  with base as (
    select m.*, c.name category_name, s.name supplier_name,
      m.on_hand - m.reserved available,
      digitalshift_private.inventory_stock_status(m.on_hand, m.reserved, m.reorder_threshold) stock_status
    from public.inventory_materials m
      left join public.material_categories c on c.id = m.category_id
      left join public.inventory_suppliers s on s.id = m.supplier_id
    where (nullif(trim(p_filters->>'search'), '') is null or lower(concat_ws(' ',
      m.name, m.code, m.specification, c.name, s.name)) like '%' || lower(trim(p_filters->>'search')) || '%')
      and (nullif(p_filters->>'category_id', '') is null or m.category_id::text = p_filters->>'category_id')
      and (nullif(p_filters->>'supplier_id', '') is null or m.supplier_id::text = p_filters->>'supplier_id')
  ), filtered as (
    select * from base b where
      (coalesce(p_filters->>'active', 'active') = 'all'
        or (coalesce(p_filters->>'active', 'active') = 'active' and b.active)
        or (p_filters->>'active' = 'inactive' and not b.active))
      and (nullif(p_filters->>'status', '') is null or p_filters->>'status' = 'all'
        or b.stock_status = p_filters->>'status')
  ), ranked as (
    select f.*, row_number() over (order by
      case when sort_key = 'name' then f.name end asc,
      case when sort_key = 'available' then f.available end asc,
      case when sort_key = 'status' then case f.stock_status when 'out' then 0
        when 'low' then 1 else 2 end end asc,
      case when sort_key = 'updated' then f.updated_at end desc,
      f.name asc, f.id) rn from filtered f
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'summary', (select jsonb_build_object('tracked', count(*),
      'low', count(*) filter (where stock_status = 'low'),
      'out', count(*) filter (where stock_status = 'out')) from base where active),
    'materials', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'name', r.name, 'code', r.code, 'category_id', r.category_id,
      'category_name', r.category_name, 'supplier_id', r.supplier_id,
      'supplier_name', r.supplier_name, 'specification', r.specification,
      'description', r.description, 'notes', r.notes, 'unit', r.unit,
      'width_ft', r.width_ft, 'reorder_threshold', r.reorder_threshold,
      'on_hand', r.on_hand, 'reserved', r.reserved, 'available', r.available,
      'stock_status', r.stock_status, 'active', r.active,
      'unit_cost', case when manager then r.unit_cost else null end,
      'created_at', r.created_at, 'updated_at', r.updated_at) order by r.rn), '[]'::jsonb)
      from ranked r where r.rn > p_offset and r.rn <= p_offset + p_limit)
  ) into result;
  return result;
end;
$$;
create function public.list_inventory_materials(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_inventory_materials(p_filters,p_limit,p_offset); $$;

create function digitalshift_private.list_inventory_movements(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 100 or p_offset not between 0 and 100000 then
    raise exception 'Invalid movement page' using errcode = '22023';
  end if;
  with base as (
    select mv.*, m.name material_name, m.code material_code, m.unit,
      p.display_name actor_name, j.reference job_reference, coalesce(mv.reference, j.reference, o.reference,
        r.reference) display_reference
    from public.inventory_movements mv join public.inventory_materials m on m.id = mv.material_id
      left join public.profiles p on p.id = mv.recorded_by
      left join public.orders o on o.id = mv.order_id
      left join public.print_jobs j on j.id = mv.print_job_id or j.order_item_id = mv.order_item_id
      left join public.stock_receipts r on r.id = mv.receipt_id
    where (nullif(p_filters->>'material_id', '') is null or mv.material_id::text = p_filters->>'material_id')
      and (nullif(p_filters->>'movement', '') is null or mv.movement::text = p_filters->>'movement')
      and (nullif(trim(p_filters->>'search'), '') is null or lower(concat_ws(' ',
        m.name, m.code, mv.reference, o.reference, j.reference, r.reference))
        like '%' || lower(trim(p_filters->>'search')) || '%')
  )
  select jsonb_build_object('total', (select count(*) from base),
    'movements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc), '[]'::jsonb)
      from (select * from base order by created_at desc, id desc limit p_limit offset p_offset) x))
    into result;
  return result;
end;
$$;
create function public.list_inventory_movements(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_inventory_movements(p_filters,p_limit,p_offset); $$;

create function digitalshift_private.list_stock_receipts(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; manager boolean;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 100 or p_offset not between 0 and 100000 then
    raise exception 'Invalid receiving page' using errcode = '22023';
  end if;
  manager := digitalshift_private.is_manager();
  with base as (
    select r.*, m.name material_name, m.code material_code, m.unit,
      s.name supplier_name, p.display_name actor_name
    from public.stock_receipts r join public.inventory_materials m on m.id = r.material_id
      left join public.inventory_suppliers s on s.id = r.supplier_id
      left join public.profiles p on p.id = r.recorded_by
    where (nullif(p_filters->>'material_id', '') is null or r.material_id::text = p_filters->>'material_id')
      and (nullif(p_filters->>'supplier_id', '') is null or r.supplier_id::text = p_filters->>'supplier_id')
      and (nullif(trim(p_filters->>'search'), '') is null or lower(concat_ws(' ',
        m.name, m.code, s.name, r.reference)) like '%' || lower(trim(p_filters->>'search')) || '%')
  )
  select jsonb_build_object('total', (select count(*) from base),
    'receipts', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'material_id', x.material_id, 'material_name', x.material_name,
      'material_code', x.material_code, 'unit', x.unit, 'supplier_name', x.supplier_name,
      'accepted', x.accepted, 'rejected', x.rejected, 'input_unit', x.input_unit,
      'input_accepted', x.input_accepted, 'input_rejected', x.input_rejected,
      'unit_cost', case when manager then x.unit_cost else null end,
      'receiving_date', x.receiving_date, 'reference', x.reference,
      'notes', x.notes, 'actor_name', x.actor_name, 'created_at', x.created_at)
      order by x.created_at desc, x.id desc), '[]'::jsonb)
      from (select * from base order by created_at desc, id desc limit p_limit offset p_offset) x))
    into result;
  return result;
end;
$$;
create function public.list_stock_receipts(
  p_filters jsonb default '{}'::jsonb, p_limit integer default 25, p_offset integer default 0
) returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_stock_receipts(p_filters,p_limit,p_offset); $$;

create function digitalshift_private.get_inventory_material(p_material_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; manager boolean;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  manager := digitalshift_private.is_manager();
  select jsonb_build_object(
    'material', jsonb_build_object('id', m.id, 'name', m.name, 'code', m.code,
      'category_id', m.category_id, 'category_name', c.name,
      'supplier_id', m.supplier_id, 'supplier_name', s.name,
      'specification', m.specification, 'description', m.description, 'notes', m.notes,
      'unit', m.unit, 'width_ft', m.width_ft, 'reorder_threshold', m.reorder_threshold,
      'on_hand', m.on_hand, 'reserved', m.reserved, 'available', m.on_hand - m.reserved,
      'stock_status', digitalshift_private.inventory_stock_status(m.on_hand,m.reserved,m.reorder_threshold),
      'active', m.active, 'unit_cost', case when manager then m.unit_cost else null end,
      'created_at', m.created_at, 'updated_at', m.updated_at),
    'movements', (select coalesce(jsonb_agg(jsonb_build_object('id', mv.id,
      'movement', mv.movement, 'quantity', mv.quantity, 'reason', mv.reason,
      'reference', coalesce(mv.reference, j.reference, o.reference, r.reference),
      'job_id', mv.print_job_id, 'job_reference', j.reference,
      'actor_name', coalesce(p.display_name, 'Employee'), 'created_at', mv.created_at)
      order by mv.created_at desc, mv.id desc), '[]'::jsonb)
      from (select * from public.inventory_movements where material_id = m.id
        order by created_at desc, id desc limit 30) mv
        left join public.profiles p on p.id = mv.recorded_by
        left join public.orders o on o.id = mv.order_id
        left join public.print_jobs j on j.id = mv.print_job_id or j.order_item_id = mv.order_item_id
        left join public.stock_receipts r on r.id = mv.receipt_id),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'reference', q.reference,
      'order_reference', q.order_reference, 'reserved', q.reserved) order by q.reference), '[]'::jsonb)
      from (select j.id, j.reference, o.reference order_reference,
        sum(case when mv.movement = 'reserve' then mv.quantity
          when mv.movement = 'release' then -mv.quantity else 0 end) reserved
        from public.inventory_movements mv join public.print_jobs j on j.order_item_id = mv.order_item_id
          join public.orders o on o.id = j.order_id
        where mv.material_id = m.id and mv.movement in ('reserve','release')
          and j.status not in ('released','cancelled','completed')
        group by j.id,j.reference,o.reference
        having sum(case when mv.movement = 'reserve' then mv.quantity
          when mv.movement = 'release' then -mv.quantity else 0 end) > 0
        order by j.reference limit 20) q),
    'requirements', (select coalesce(jsonb_agg(jsonb_build_object('id', mr.id,
      'variant_id', v.id, 'service_name', sv.name, 'variant_name', v.name,
      'formula_kind', mr.formula_kind, 'per_item', mr.per_item,
      'per_sq_ft', mr.per_sq_ft, 'waste_percent', mr.waste_percent)
      order by sv.name, v.name), '[]'::jsonb)
      from public.material_requirements mr join public.service_variants v on v.id = mr.variant_id
        join public.services sv on sv.id = v.service_id where mr.material_id = m.id)
  ) into result from public.inventory_materials m
    left join public.material_categories c on c.id = m.category_id
    left join public.inventory_suppliers s on s.id = m.supplier_id
  where m.id = p_material_id;
  if result is null then raise exception 'Material not found' using errcode = '22023'; end if;
  return result;
end;
$$;
create function public.get_inventory_material(p_material_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.get_inventory_material(p_material_id); $$;

revoke all on function public.inventory_options(), public.list_inventory_materials(jsonb,integer,integer),
  public.list_inventory_movements(jsonb,integer,integer), public.list_stock_receipts(jsonb,integer,integer),
  public.get_inventory_material(uuid) from public, anon;
grant execute on function public.inventory_options(), public.list_inventory_materials(jsonb,integer,integer),
  public.list_inventory_movements(jsonb,integer,integer), public.list_stock_receipts(jsonb,integer,integer),
  public.get_inventory_material(uuid) to authenticated;
revoke all on function digitalshift_private.inventory_options(),
  digitalshift_private.list_inventory_materials(jsonb,integer,integer),
  digitalshift_private.list_inventory_movements(jsonb,integer,integer),
  digitalshift_private.list_stock_receipts(jsonb,integer,integer),
  digitalshift_private.get_inventory_material(uuid) from public, anon;
grant execute on function digitalshift_private.inventory_options(),
  digitalshift_private.list_inventory_materials(jsonb,integer,integer),
  digitalshift_private.list_inventory_movements(jsonb,integer,integer),
  digitalshift_private.list_stock_receipts(jsonb,integer,integer),
  digitalshift_private.get_inventory_material(uuid) to authenticated;
