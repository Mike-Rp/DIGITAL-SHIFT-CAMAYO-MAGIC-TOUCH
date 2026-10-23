-- POS keeps the existing atomic checkout path, with roll-width-aware estimates.
create or replace function digitalshift_private.pos_apply_item_stock(p_item_id uuid, p_mode public.pos_stock_movement)
returns void language plpgsql security definer set search_path = ''
as $$
declare item record; req record; affected integer;
begin
  if p_mode not in ('reserve', 'consume') then raise exception 'Invalid stock operation' using errcode = '22023'; end if;
  select oi.*, s.requires_inventory into item from public.order_items oi
    join public.services s on s.id = oi.service_id where oi.id = p_item_id;
  if not found then raise exception 'Order item not found' using errcode = '22023'; end if;
  if not item.requires_inventory then return; end if;
  if not exists (select 1 from public.material_requirements where variant_id = item.variant_id) then
    raise exception 'Material requirements must be configured before checkout for %', item.service_name using errcode = '22023';
  end if;
  if exists (select 1 from public.inventory_movements where order_item_id = p_item_id and movement = p_mode) then return; end if;
  for req in
    select mr.material_id,
      case when mr.formula_kind = 'roll_length' then
        digitalshift_private.inventory_roll_estimate(item.width, item.height, item.dimension_unit,
          m.width_ft, item.quantity, 0, m.unit)
      else round(mr.per_item * item.quantity + mr.per_sq_ft * coalesce(item.area_sq_ft, 0) * item.quantity, 4)
      end as base_quantity,
      case when mr.formula_kind = 'roll_length' then
        digitalshift_private.inventory_roll_estimate(item.width, item.height, item.dimension_unit,
          m.width_ft, item.quantity, mr.waste_percent, m.unit)
        - digitalshift_private.inventory_roll_estimate(item.width, item.height, item.dimension_unit,
          m.width_ft, item.quantity, 0, m.unit)
      else round((mr.per_item * item.quantity + mr.per_sq_ft * coalesce(item.area_sq_ft, 0) * item.quantity)
        * mr.waste_percent / 100, 4) end as waste_quantity
    from public.material_requirements mr
      join public.inventory_materials m on m.id = mr.material_id
    where mr.variant_id = item.variant_id order by mr.material_id
  loop
    if req.base_quantity + req.waste_quantity <= 0 then continue; end if;
    if p_mode = 'reserve' then
      update public.inventory_materials set reserved = reserved + req.base_quantity + req.waste_quantity
      where id = req.material_id and active and on_hand - reserved >= req.base_quantity + req.waste_quantity;
    elsif exists (select 1 from public.inventory_movements
      where order_item_id = p_item_id and material_id = req.material_id and movement = 'reserve') then
      update public.inventory_materials set reserved = reserved - req.base_quantity - req.waste_quantity,
        on_hand = on_hand - req.base_quantity - req.waste_quantity
      where id = req.material_id and active and reserved >= req.base_quantity + req.waste_quantity;
    else
      update public.inventory_materials set on_hand = on_hand - req.base_quantity - req.waste_quantity
      where id = req.material_id and active and on_hand - reserved >= req.base_quantity + req.waste_quantity;
    end if;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Insufficient available material stock' using errcode = '22023'; end if;
    if p_mode = 'reserve' then
      insert into public.inventory_movements (material_id, order_id, order_item_id, movement, quantity, recorded_by)
      values (req.material_id, item.order_id, p_item_id, 'reserve', req.base_quantity + req.waste_quantity, (select auth.uid()));
    else
      if req.base_quantity > 0 then
        insert into public.inventory_movements (material_id, order_id, order_item_id, movement, quantity, recorded_by)
        values (req.material_id, item.order_id, p_item_id, 'consume', req.base_quantity, (select auth.uid()));
      end if;
      if req.waste_quantity > 0 then
        insert into public.inventory_movements (material_id, order_id, order_item_id, movement, quantity, recorded_by)
        values (req.material_id, item.order_id, p_item_id, 'waste', req.waste_quantity, (select auth.uid()));
      end if;
    end if;
  end loop;
end;
$$;
