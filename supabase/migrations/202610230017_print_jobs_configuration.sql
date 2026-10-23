-- Manager-controlled production setup.

create function digitalshift_private.create_pos_service_with_rules(
  p_category text, p_name text, p_kind public.pos_service_kind,
  p_variant text, p_rate numeric, p_rate_unit public.pos_rate_unit,
  p_requires_inventory boolean, p_requires_print_job boolean,
  p_requires_artwork boolean, p_requires_quality_check boolean
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare service_id uuid;
begin
  if p_requires_artwork and not p_requires_print_job then
    raise exception 'Artwork requirement needs a print job' using errcode = '22023';
  end if;
  service_id := digitalshift_private.create_pos_service(p_category, p_name, p_kind,
    p_variant, p_rate, p_rate_unit, p_requires_inventory, p_requires_print_job);
  update public.services set requires_artwork = coalesce(p_requires_artwork, false),
    requires_quality_check = coalesce(p_requires_quality_check, true)
    where id = service_id;
  return service_id;
end;
$$;
create function public.create_pos_service_with_rules(
  p_category text, p_name text, p_kind public.pos_service_kind,
  p_variant text, p_rate numeric, p_rate_unit public.pos_rate_unit,
  p_requires_inventory boolean, p_requires_print_job boolean,
  p_requires_artwork boolean, p_requires_quality_check boolean
)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.create_pos_service_with_rules(p_category, p_name, p_kind,
  p_variant, p_rate, p_rate_unit, p_requires_inventory, p_requires_print_job,
  p_requires_artwork, p_requires_quality_check); $$;

create function digitalshift_private.set_service_production_rules(
  p_service_id uuid, p_requires_artwork boolean, p_requires_quality_check boolean
)
returns void language plpgsql security definer set search_path = ''
as $$
declare old_values record;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  select requires_artwork, requires_quality_check, requires_print_job into old_values
    from public.services where id = p_service_id for update;
  if not found then raise exception 'Service not found' using errcode = '22023'; end if;
  if p_requires_artwork and not old_values.requires_print_job then
    raise exception 'Artwork requirement needs a print job' using errcode = '22023';
  end if;
  update public.services set requires_artwork = p_requires_artwork,
    requires_quality_check = p_requires_quality_check, updated_at = now()
    where id = p_service_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'production_rules_changed', 'service', p_service_id,
      jsonb_build_object('old_artwork', old_values.requires_artwork,
        'new_artwork', p_requires_artwork, 'old_quality', old_values.requires_quality_check,
        'new_quality', p_requires_quality_check));
end;
$$;
create function public.set_service_production_rules(
  p_service_id uuid, p_requires_artwork boolean, p_requires_quality_check boolean
)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.set_service_production_rules(
  p_service_id, p_requires_artwork, p_requires_quality_check); $$;

create function digitalshift_private.configure_print_equipment(
  p_id uuid, p_name text, p_status text, p_notes text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare equipment_id uuid; old_values record; old_json jsonb;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100
    or p_status not in ('operational', 'under_maintenance', 'unavailable')
    or length(coalesce(p_notes, '')) > 2000 then
    raise exception 'Invalid equipment details' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.production_equipment (name, status, notes)
      values (trim(p_name), p_status, nullif(trim(p_notes), '')) returning id into equipment_id;
  else
    select name, status, notes into old_values from public.production_equipment where id = p_id for update;
    if not found then raise exception 'Equipment not found' using errcode = '22023'; end if;
    old_json := to_jsonb(old_values);
    update public.production_equipment set name = trim(p_name), status = p_status,
      notes = nullif(trim(p_notes), ''), updated_at = now() where id = p_id returning id into equipment_id;
  end if;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), case when p_id is null then 'equipment_created' else 'equipment_changed' end,
      'equipment', equipment_id, jsonb_build_object('old', old_json,
        'name', trim(p_name), 'status', p_status, 'notes', nullif(trim(p_notes), '')));
  return equipment_id;
end;
$$;
create function public.configure_print_equipment(
  p_id uuid, p_name text, p_status text, p_notes text
)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.configure_print_equipment(p_id, p_name, p_status, p_notes); $$;

revoke all on function public.create_pos_service_with_rules(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean,boolean,boolean),
  public.set_service_production_rules(uuid,boolean,boolean),
  public.configure_print_equipment(uuid,text,text,text) from public, anon;
grant execute on function public.create_pos_service_with_rules(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean,boolean,boolean),
  public.set_service_production_rules(uuid,boolean,boolean),
  public.configure_print_equipment(uuid,text,text,text) to authenticated;
revoke all on function digitalshift_private.create_pos_service_with_rules(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean,boolean,boolean),
  digitalshift_private.set_service_production_rules(uuid,boolean,boolean),
  digitalshift_private.configure_print_equipment(uuid,text,text,text) from public, anon;
grant execute on function digitalshift_private.create_pos_service_with_rules(text,text,public.pos_service_kind,text,numeric,public.pos_rate_unit,boolean,boolean,boolean,boolean),
  digitalshift_private.set_service_production_rules(uuid,boolean,boolean),
  digitalshift_private.configure_print_equipment(uuid,text,text,text) to authenticated;
