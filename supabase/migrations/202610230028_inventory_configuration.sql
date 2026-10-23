-- Manager-controlled catalog metadata; stock balances remain untouched here.
create function digitalshift_private.manage_inventory_lookup(
  p_kind text, p_id uuid, p_data jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); target_id uuid; label text; active_value boolean;
  contact_value text;
begin
  if actor is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  label := nullif(trim(p_data->>'name'), '');
  active_value := coalesce((p_data->>'active')::boolean, true);
  contact_value := nullif(trim(p_data->>'contact'), '');
  if label is null or length(label) < 2 or length(label) > 120
    or length(coalesce(contact_value, '')) > 160 then
    raise exception 'Invalid category or supplier details' using errcode = '22023';
  end if;
  if p_kind = 'category' then
    if length(label) > 80 then raise exception 'Category name is too long' using errcode = '22023'; end if;
    if p_id is null then
      insert into public.material_categories (name, active) values (label, active_value)
        returning id into target_id;
    else
      update public.material_categories set name = label, active = active_value, updated_at = now()
        where id = p_id returning id into target_id;
    end if;
  elsif p_kind = 'supplier' then
    if p_id is null then
      insert into public.inventory_suppliers (name, contact, active)
        values (label, contact_value, active_value) returning id into target_id;
    else
      update public.inventory_suppliers set name = label, contact = contact_value,
        active = active_value, updated_at = now() where id = p_id returning id into target_id;
    end if;
  else raise exception 'Invalid inventory list' using errcode = '22023';
  end if;
  if target_id is null then raise exception 'Category or supplier not found' using errcode = '22023'; end if;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values (actor, 'inventory_' || p_kind || '_saved', p_kind, target_id,
      jsonb_build_object('name', label, 'active', active_value));
  return target_id;
end;
$$;
create function public.manage_inventory_lookup(p_kind text, p_id uuid, p_data jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.manage_inventory_lookup(p_kind,p_id,p_data); $$;

create function digitalshift_private.save_inventory_material(p_id uuid, p_data jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); target_id uuid; previous record;
  material_name text; material_code text; stock_unit text; category_uuid uuid;
  supplier_uuid uuid; width_value numeric; threshold_value numeric; cost_value numeric;
  active_value boolean; spec_value text; description_value text; notes_value text;
begin
  if actor is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  material_name := nullif(trim(p_data->>'name'), '');
  material_code := upper(nullif(trim(p_data->>'code'), ''));
  stock_unit := lower(nullif(trim(p_data->>'unit'), ''));
  category_uuid := nullif(p_data->>'category_id', '')::uuid;
  supplier_uuid := nullif(p_data->>'supplier_id', '')::uuid;
  width_value := nullif(p_data->>'width_ft', '')::numeric;
  threshold_value := (p_data->>'reorder_threshold')::numeric;
  cost_value := nullif(p_data->>'unit_cost', '')::numeric;
  active_value := coalesce((p_data->>'active')::boolean, true);
  spec_value := nullif(trim(p_data->>'specification'), '');
  description_value := nullif(trim(p_data->>'description'), '');
  notes_value := nullif(trim(p_data->>'notes'), '');
  if material_name is null or length(material_name) not between 2 and 120
    or material_code is null or material_code !~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'
    or stock_unit not in ('ft','m','ml','l','sheets','pieces','g','kg')
    or threshold_value is null or threshold_value < 0 or threshold_value > 100000000
    or (cost_value is not null and (cost_value < 0 or cost_value > 100000000))
    or (width_value is not null and (width_value <= 0 or stock_unit not in ('ft','m')))
    or length(coalesce(spec_value, '')) > 160 or length(coalesce(description_value, '')) > 2000
    or length(coalesce(notes_value, '')) > 2000 then
    raise exception 'Invalid material details' using errcode = '22023';
  end if;
  if category_uuid is null or not exists (select 1 from public.material_categories
    where id = category_uuid and active) then
    raise exception 'Select an active material category' using errcode = '22023';
  end if;
  if supplier_uuid is not null and not exists (select 1 from public.inventory_suppliers
    where id = supplier_uuid and active) then
    raise exception 'Select an active supplier' using errcode = '22023';
  end if;
  if exists (select 1 from public.inventory_materials
    where upper(code) = material_code and (p_id is null or id <> p_id)) then
    raise exception 'Material code already exists' using errcode = '23505';
  end if;
  if exists (select 1 from public.inventory_materials
    where name = material_name and (p_id is null or id <> p_id)) then
    raise exception 'Material name already exists' using errcode = '23505';
  end if;
  if p_id is null then
    insert into public.inventory_materials
      (name, code, category_id, supplier_id, unit, width_ft, specification,
       description, notes, reorder_threshold, unit_cost, active)
    values (material_name, material_code, category_uuid, supplier_uuid, stock_unit,
      width_value, spec_value, description_value, notes_value, threshold_value,
      cost_value, active_value) returning id into target_id;
  else
    select * into previous from public.inventory_materials where id = p_id for update;
    if not found then raise exception 'Material not found' using errcode = '22023'; end if;
    if previous.unit <> stock_unit and (exists (select 1 from public.inventory_movements
      where material_id = p_id) or exists (select 1 from public.material_requirements
      where material_id = p_id)) then
      raise exception 'A material with movements or service rules cannot change its base unit' using errcode = '22023';
    end if;
    if not active_value and previous.reserved > 0 then
      raise exception 'Release job reservations before deactivating this material' using errcode = '22023';
    end if;
    update public.inventory_materials set name = material_name, code = material_code,
      category_id = category_uuid, supplier_id = supplier_uuid, unit = stock_unit,
      width_ft = width_value, specification = spec_value, description = description_value,
      notes = notes_value, reorder_threshold = threshold_value, unit_cost = cost_value,
      active = active_value where id = p_id returning id into target_id;
  end if;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values (actor, case when p_id is null then 'inventory_material_created'
      else 'inventory_material_updated' end, 'material', target_id,
      jsonb_build_object('code', material_code, 'name', material_name,
        'previous', case when p_id is null then null else to_jsonb(previous) - 'unit_cost' end));
  return target_id;
end;
$$;
create function public.save_inventory_material(p_id uuid, p_data jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.save_inventory_material(p_id,p_data); $$;

create function digitalshift_private.set_inventory_requirement(
  p_variant_id uuid, p_material_id uuid, p_data jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); item record; material record;
  formula text := coalesce(p_data->>'formula_kind', 'legacy'); amount_item numeric;
  amount_area numeric; waste_value numeric; target_id uuid;
begin
  if actor is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  select v.id, s.kind into item from public.service_variants v join public.services s on s.id = v.service_id
    where v.id = p_variant_id and v.active and s.active and s.requires_inventory;
  select * into material from public.inventory_materials where id = p_material_id for update;
  amount_item := coalesce((p_data->>'per_item')::numeric, 0);
  amount_area := coalesce((p_data->>'per_sq_ft')::numeric, 0);
  waste_value := coalesce((p_data->>'waste_percent')::numeric, 0);
  if item.id is null or material.id is null or not material.active
    or formula not in ('legacy','roll_length') or amount_item < 0 or amount_area < 0
    or waste_value not between 0 and 100 then
    raise exception 'Invalid service material rule' using errcode = '22023';
  end if;
  if formula = 'legacy' and amount_item = 0 and amount_area = 0 then
    raise exception 'Enter a per-item or per-square-foot quantity' using errcode = '22023';
  end if;
  if formula = 'roll_length' and (item.kind <> 'area' or material.width_ft is null
    or material.unit not in ('ft','m') or amount_item <> 0 or amount_area <> 0) then
    raise exception 'Roll rules require an area service and a measured roll width' using errcode = '22023';
  end if;
  insert into public.material_requirements
    (variant_id, material_id, per_item, per_sq_ft, waste_percent, formula_kind)
  values (p_variant_id,p_material_id,amount_item,amount_area,waste_value,formula)
  on conflict (variant_id,material_id) do update set per_item = excluded.per_item,
    per_sq_ft = excluded.per_sq_ft, waste_percent = excluded.waste_percent,
    formula_kind = excluded.formula_kind returning id into target_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values (actor, 'inventory_requirement_saved', 'service_variant', p_variant_id,
      jsonb_build_object('material_id', p_material_id, 'formula_kind', formula,
        'per_item', amount_item, 'per_sq_ft', amount_area, 'waste_percent', waste_value));
  return target_id;
end;
$$;
create function public.set_inventory_requirement(p_variant_id uuid, p_material_id uuid, p_data jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.set_inventory_requirement(p_variant_id,p_material_id,p_data); $$;

revoke insert, update, delete on public.material_requirements from authenticated;
revoke all on function public.manage_inventory_lookup(text,uuid,jsonb),
  public.save_inventory_material(uuid,jsonb), public.set_inventory_requirement(uuid,uuid,jsonb)
  from public, anon;
grant execute on function public.manage_inventory_lookup(text,uuid,jsonb),
  public.save_inventory_material(uuid,jsonb), public.set_inventory_requirement(uuid,uuid,jsonb)
  to authenticated;
revoke all on function digitalshift_private.manage_inventory_lookup(text,uuid,jsonb),
  digitalshift_private.save_inventory_material(uuid,jsonb),
  digitalshift_private.set_inventory_requirement(uuid,uuid,jsonb) from public, anon;
grant execute on function digitalshift_private.manage_inventory_lookup(text,uuid,jsonb),
  digitalshift_private.save_inventory_material(uuid,jsonb),
  digitalshift_private.set_inventory_requirement(uuid,uuid,jsonb) to authenticated;
