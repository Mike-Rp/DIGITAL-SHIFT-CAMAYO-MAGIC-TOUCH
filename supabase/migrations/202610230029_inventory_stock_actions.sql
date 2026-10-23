-- Each receiving, opening, waste or adjustment request is one locked transaction.
create function digitalshift_private.record_inventory_stock(
  p_request_id uuid, p_action text, p_material_id uuid, p_data jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); manager boolean; material record;
  existing_hash text; existing_id uuid; fingerprint text;
  stock_unit text; qty numeric(14,4); accepted_input numeric; rejected_input numeric;
  accepted_base numeric(14,4); rejected_base numeric(14,4); counted numeric(14,4);
  difference numeric(14,4); receipt_id uuid; movement_id uuid; supplier_uuid uuid;
  job_uuid uuid; cost_value numeric(14,2); base_cost numeric(14,2);
  reference_value text; reason_value text; notes_value text; receive_date date;
begin
  if actor is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_request_id is null or p_material_id is null
    or p_action not in ('receive','opening','waste','adjust') then
    raise exception 'Invalid inventory request' using errcode = '22023';
  end if;
  manager := digitalshift_private.is_manager();
  if p_action in ('opening','adjust') and not manager then
    raise exception 'Manager authorization required' using errcode = '42501';
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);
  fingerprint := md5(jsonb_build_object('action', p_action, 'material_id', p_material_id,
    'data', p_data)::text);
  if p_action = 'receive' then
    select id, request_hash into existing_id, existing_hash
      from public.stock_receipts where request_id = p_request_id;
  else
    select id, request_hash into existing_id, existing_hash
      from public.inventory_movements where request_id = p_request_id;
  end if;
  if existing_id is not null then
    if existing_hash <> fingerprint then
      raise exception 'Request ID was already used with different stock details' using errcode = '22023';
    end if;
    return jsonb_build_object('id', existing_id, 'replayed', true);
  end if;
  select * into material from public.inventory_materials where id = p_material_id for update;
  if not found or not material.active then
    raise exception 'Active material not found' using errcode = '22023';
  end if;
  stock_unit := nullif(trim(p_data->>'unit'), '');
  if stock_unit is null then raise exception 'Stock unit is required' using errcode = '22023'; end if;
  reference_value := nullif(trim(p_data->>'reference'), '');
  reason_value := nullif(trim(p_data->>'reason'), '');
  notes_value := nullif(trim(p_data->>'notes'), '');
  if length(coalesce(reference_value, '')) > 100 or length(coalesce(notes_value, '')) > 2000
    or length(coalesce(reason_value, '')) > 1000 then
    raise exception 'Stock reference, reason or notes are too long' using errcode = '22023';
  end if;

  if p_action = 'receive' then
    accepted_input := (p_data->>'accepted')::numeric;
    rejected_input := coalesce((p_data->>'rejected')::numeric, 0);
    supplier_uuid := nullif(p_data->>'supplier_id', '')::uuid;
    cost_value := nullif(p_data->>'unit_cost', '')::numeric;
    receive_date := coalesce(nullif(p_data->>'receiving_date', '')::date,
      (now() at time zone 'Asia/Manila')::date);
    if accepted_input is null or accepted_input < 0 or rejected_input < 0
      or accepted_input + rejected_input <= 0 or accepted_input + rejected_input > 100000000
      or receive_date > (now() at time zone 'Asia/Manila')::date
      or (cost_value is not null and (not manager or cost_value < 0 or cost_value > 100000000)) then
      raise exception 'Invalid receiving quantity, date or cost' using errcode = '22023';
    end if;
    if supplier_uuid is not null and not exists (select 1 from public.inventory_suppliers
      where id = supplier_uuid and active) then
      raise exception 'Supplier is unavailable' using errcode = '22023';
    end if;
    accepted_base := digitalshift_private.inventory_convert_quantity(accepted_input,stock_unit,material.unit);
    rejected_base := digitalshift_private.inventory_convert_quantity(rejected_input,stock_unit,material.unit);
    if cost_value is not null then
      base_cost := round(cost_value / digitalshift_private.inventory_convert_quantity(1,stock_unit,material.unit), 2);
    end if;
    insert into public.stock_receipts
      (request_id,request_hash,material_id,supplier_id,accepted,rejected,input_unit,
       input_accepted,input_rejected,unit_cost,base_unit_cost,receiving_date,reference,notes,recorded_by)
    values (p_request_id,fingerprint,p_material_id,supplier_uuid,accepted_base,rejected_base,
      stock_unit,accepted_input,rejected_input,cost_value,base_cost,receive_date,
      reference_value,notes_value,actor) returning id into receipt_id;
    if accepted_base > 0 then
      update public.inventory_materials set on_hand = on_hand + accepted_base,
        unit_cost = case when base_cost is null then unit_cost else base_cost end
        where id = p_material_id;
      insert into public.inventory_movements
        (material_id,movement,quantity,recorded_by,request_id,request_hash,receipt_id,
         supplier_id,reference,reason,input_quantity,input_unit)
      values (p_material_id,'replenish',accepted_base,actor,p_request_id,fingerprint,
        receipt_id,supplier_uuid,reference_value,'Accepted delivery',accepted_input,stock_unit)
      returning id into movement_id;
    end if;
    existing_id := receipt_id;
  elsif p_action = 'opening' then
    qty := digitalshift_private.inventory_convert_quantity((p_data->>'quantity')::numeric,
      stock_unit,material.unit);
    if qty <= 0 or material.on_hand <> 0 or material.reserved <> 0
      or exists (select 1 from public.inventory_movements where material_id = p_material_id
        and movement in ('opening','replenish','consume','reprint_consume','waste','adjustment_in','adjustment_out')) then
      raise exception 'Opening balance requires a new material with no stock history' using errcode = '22023';
    end if;
    update public.inventory_materials set on_hand = qty where id = p_material_id;
    insert into public.inventory_movements
      (material_id,movement,quantity,recorded_by,request_id,request_hash,reference,reason,
       input_quantity,input_unit)
    values (p_material_id,'opening',qty,actor,p_request_id,fingerprint,reference_value,
      coalesce(reason_value,'Opening balance'),(p_data->>'quantity')::numeric,stock_unit)
    returning id into existing_id;
  elsif p_action = 'waste' then
    qty := digitalshift_private.inventory_convert_quantity((p_data->>'quantity')::numeric,
      stock_unit,material.unit);
    job_uuid := nullif(p_data->>'job_id', '')::uuid;
    if qty <= 0 or reason_value is null or reason_value not in ('Printing Error','Damaged Material',
      'Incorrect Design','Cutting Waste','Equipment Malfunction','Other') then
      raise exception 'Wastage requires a positive quantity and reason' using errcode = '22023';
    end if;
    if job_uuid is not null and not exists (
      select 1 from public.print_jobs j join public.order_items oi on oi.id = j.order_item_id
      where j.id = job_uuid and j.status not in ('released','cancelled','completed')
        and (exists (select 1 from public.material_requirements mr
          where mr.variant_id = oi.variant_id and mr.material_id = p_material_id)
          or exists (select 1 from public.inventory_movements mv
            where mv.order_item_id = oi.id and mv.material_id = p_material_id))
    ) then raise exception 'Print job is not linked to this material' using errcode = '22023'; end if;
    update public.inventory_materials set on_hand = on_hand - qty
      where id = p_material_id and on_hand - reserved >= qty;
    if not found then raise exception 'Insufficient unreserved stock for wastage' using errcode = '22023'; end if;
    insert into public.inventory_movements
      (material_id,print_job_id,movement,quantity,recorded_by,request_id,request_hash,
       reference,reason,input_quantity,input_unit)
    values (p_material_id,job_uuid,'waste',qty,actor,p_request_id,fingerprint,
      reference_value,reason_value,(p_data->>'quantity')::numeric,stock_unit)
    returning id into existing_id;
  else
    counted := digitalshift_private.inventory_convert_quantity((p_data->>'counted')::numeric,
      stock_unit,material.unit);
    if reason_value is null or length(reason_value) < 3 then
      raise exception 'Adjustment requires a reason' using errcode = '22023';
    end if;
    if (p_data->>'expected_on_hand')::numeric is distinct from material.on_hand then
      raise exception 'Stock changed since this count was opened; refresh before adjusting' using errcode = '22023';
    end if;
    difference := counted - material.on_hand;
    if counted < material.reserved or difference = 0 then
      raise exception 'Count must differ from stock and cover existing reservations' using errcode = '22023';
    end if;
    update public.inventory_materials set on_hand = counted where id = p_material_id;
    insert into public.inventory_movements
      (material_id,movement,quantity,recorded_by,request_id,request_hash,
       reference,reason,input_quantity,input_unit)
    values (p_material_id,case when difference > 0 then 'adjustment_in'::public.pos_stock_movement
        else 'adjustment_out'::public.pos_stock_movement end,abs(difference),actor,
      p_request_id,fingerprint,reference_value,reason_value,(p_data->>'counted')::numeric,stock_unit)
    returning id into existing_id;
  end if;
  insert into public.pos_audit_events (actor_id,action,entity_type,entity_id,details)
    values (actor,'inventory_' || p_action,'material',p_material_id,
      jsonb_build_object('request_id',p_request_id,'record_id',existing_id,
        'from_on_hand',material.on_hand,'input_unit',stock_unit,
        'reason',reason_value,'notes',notes_value));
  return jsonb_build_object('id',existing_id,'replayed',false);
end;
$$;
create function public.record_inventory_stock(
  p_request_id uuid,p_action text,p_material_id uuid,p_data jsonb
) returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.record_inventory_stock(p_request_id,p_action,p_material_id,p_data); $$;
revoke all on function public.record_inventory_stock(uuid,text,uuid,jsonb),
  digitalshift_private.record_inventory_stock(uuid,text,uuid,jsonb) from public, anon;
grant execute on function public.record_inventory_stock(uuid,text,uuid,jsonb),
  digitalshift_private.record_inventory_stock(uuid,text,uuid,jsonb) to authenticated;
