-- Manager catalog setup is atomic; no sample prices are inserted.
create function digitalshift_private.create_pos_service(
  p_category text, p_name text, p_kind public.pos_service_kind,
  p_variant text, p_rate numeric, p_rate_unit public.pos_rate_unit,
  p_requires_inventory boolean, p_requires_print_job boolean
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare category_id uuid; service_id uuid; variant_id uuid;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if p_category is null or length(trim(p_category)) not between 2 and 80
    or p_name is null or length(trim(p_name)) not between 2 and 120
    or p_variant is null or length(trim(p_variant)) not between 1 and 100
    or p_rate is null or p_rate < 0 then
    raise exception 'Complete the category, service, variant, and rate' using errcode = '22023';
  end if;
  if (p_kind = 'area' and p_rate_unit <> 'sq_ft') or (p_kind = 'quick' and p_rate_unit <> 'each') then
    raise exception 'Pricing unit does not match service kind' using errcode = '22023';
  end if;
  if p_kind = 'custom' and not p_requires_print_job then
    raise exception 'Customized services require a print job' using errcode = '22023';
  end if;
  insert into public.service_categories (name) values (trim(p_category))
    on conflict (name) do update set active = true returning id into category_id;
  insert into public.services (category_id, name, kind, requires_inventory, requires_print_job)
    values (category_id, trim(p_name), p_kind, p_requires_inventory, p_requires_print_job)
    returning id into service_id;
  insert into public.service_variants (service_id, name, rate, rate_unit)
    values (service_id, trim(p_variant), p_rate, p_rate_unit) returning id into variant_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'service_created', 'service', service_id,
      jsonb_build_object('variant_id', variant_id, 'rate', p_rate, 'rate_unit', p_rate_unit));
  return service_id;
end;
$$;
create function public.create_pos_service(
  p_category text, p_name text, p_kind public.pos_service_kind,
  p_variant text, p_rate numeric, p_rate_unit public.pos_rate_unit,
  p_requires_inventory boolean, p_requires_print_job boolean
)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.create_pos_service(p_category, p_name, p_kind, p_variant,
  p_rate, p_rate_unit, p_requires_inventory, p_requires_print_job); $$;

create function digitalshift_private.configure_pos_material(
  p_variant_id uuid, p_name text, p_unit text, p_opening_stock numeric,
  p_per_item numeric, p_per_sq_ft numeric, p_waste_percent numeric
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare material_id uuid; variant_exists boolean;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  select exists (select 1 from public.service_variants where id = p_variant_id) into variant_exists;
  if not variant_exists or p_name is null or length(trim(p_name)) < 2 or p_unit is null or length(trim(p_unit)) < 1
    or p_opening_stock is null or p_opening_stock < 0 or p_per_item is null or p_per_item < 0
    or p_per_sq_ft is null or p_per_sq_ft < 0 or (p_per_item = 0 and p_per_sq_ft = 0)
    or p_waste_percent is null or p_waste_percent not between 0 and 100 then
    raise exception 'Invalid material setup' using errcode = '22023';
  end if;
  insert into public.inventory_materials (name, unit, on_hand)
    values (trim(p_name), trim(p_unit), p_opening_stock)
    on conflict (name) do nothing returning id into material_id;
  if material_id is null then
    select id into material_id from public.inventory_materials where name = trim(p_name);
    if p_opening_stock > 0 then
      raise exception 'Existing material stock must be adjusted separately' using errcode = '22023';
    end if;
  elsif p_opening_stock > 0 then
    insert into public.inventory_movements (material_id, movement, quantity, recorded_by)
      values (material_id, 'replenish', p_opening_stock, (select auth.uid()));
  end if;
  insert into public.material_requirements (variant_id, material_id, per_item, per_sq_ft, waste_percent)
    values (p_variant_id, material_id, p_per_item, p_per_sq_ft, p_waste_percent)
    on conflict (variant_id, material_id) do update
      set per_item = excluded.per_item, per_sq_ft = excluded.per_sq_ft, waste_percent = excluded.waste_percent;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'material_requirement_configured', 'service_variant', p_variant_id,
      jsonb_build_object('material_id', material_id, 'per_item', p_per_item, 'per_sq_ft', p_per_sq_ft));
  return material_id;
end;
$$;
create function public.configure_pos_material(
  p_variant_id uuid, p_name text, p_unit text, p_opening_stock numeric,
  p_per_item numeric, p_per_sq_ft numeric, p_waste_percent numeric
)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.configure_pos_material(p_variant_id, p_name, p_unit,
  p_opening_stock, p_per_item, p_per_sq_ft, p_waste_percent); $$;

revoke all on function public.create_pos_service(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean),
  public.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric) from public, anon;
grant execute on function public.create_pos_service(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean),
  public.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric) to authenticated;
revoke all on function digitalshift_private.create_pos_service(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean),
  digitalshift_private.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric) from public, anon;
grant execute on function digitalshift_private.create_pos_service(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean),
  digitalshift_private.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric) to authenticated;
