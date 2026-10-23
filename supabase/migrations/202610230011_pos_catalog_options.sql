create function digitalshift_private.add_pos_catalog_option(
  p_service_id uuid, p_name text, p_option_type text, p_rate numeric,
  p_rate_unit public.pos_rate_unit
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare service_kind public.pos_service_kind; option_id uuid;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  select kind into service_kind from public.services where id = p_service_id;
  if not found or p_name is null or length(trim(p_name)) not between 1 and 100
    or p_rate is null or p_rate < 0 or p_option_type not in ('variant', 'finishing') then
    raise exception 'Invalid catalog option' using errcode = '22023';
  end if;
  if p_option_type = 'variant' then
    if (service_kind = 'quick' and p_rate_unit <> 'each') or (service_kind = 'area' and p_rate_unit <> 'sq_ft') then
      raise exception 'Pricing unit does not match the service kind' using errcode = '22023';
    end if;
    insert into public.service_variants (service_id, name, rate, rate_unit)
      values (p_service_id, trim(p_name), p_rate, p_rate_unit) returning id into option_id;
  else
    insert into public.service_finishings (service_id, name, rate, rate_unit)
      values (p_service_id, trim(p_name), p_rate, p_rate_unit) returning id into option_id;
  end if;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'catalog_option_created', p_option_type, option_id,
      jsonb_build_object('service_id', p_service_id, 'rate', p_rate, 'rate_unit', p_rate_unit));
  return option_id;
end;
$$;
create function public.add_pos_catalog_option(
  p_service_id uuid, p_name text, p_option_type text, p_rate numeric,
  p_rate_unit public.pos_rate_unit
)
returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.add_pos_catalog_option(p_service_id, p_name, p_option_type,
  p_rate, p_rate_unit); $$;
revoke all on function public.add_pos_catalog_option(uuid,text,text,numeric,public.pos_rate_unit) from public, anon;
grant execute on function public.add_pos_catalog_option(uuid,text,text,numeric,public.pos_rate_unit) to authenticated;
revoke all on function digitalshift_private.add_pos_catalog_option(uuid,text,text,numeric,public.pos_rate_unit) from public, anon;
grant execute on function digitalshift_private.add_pos_catalog_option(uuid,text,text,numeric,public.pos_rate_unit) to authenticated;
