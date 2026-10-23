-- Material history links to the job whether movement stored the job ID or its order item.
create or replace function digitalshift_private.get_inventory_material(p_material_id uuid)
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
      'job_id', coalesce(mv.print_job_id, j.id), 'job_reference', j.reference,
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

