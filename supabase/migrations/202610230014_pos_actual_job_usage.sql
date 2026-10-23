-- Starting production preserves reservations. Actual consumption is entered when production finishes.
create or replace function digitalshift_private.start_pos_print_job(p_job_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare job record;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  select * into job from public.print_jobs where id = p_job_id for update;
  if not found then raise exception 'Print job not found' using errcode = '22023'; end if;
  if job.status = 'in_production' then return; end if;
  if job.status not in ('awaiting_approval', 'queued') then
    raise exception 'Print job cannot start from its current status' using errcode = '22023';
  end if;
  update public.print_jobs set status = 'in_production', updated_at = now() where id = p_job_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id)
    values ((select auth.uid()), 'print_job_started', 'print_job', p_job_id);
end;
$$;

create function digitalshift_private.finish_pos_print_job(p_job_id uuid, p_usage jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare job record; reserved_row record; usage_row jsonb; base_qty numeric(14,4); waste_qty numeric(14,4);
  expected_count integer; affected integer;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  select * into job from public.print_jobs where id = p_job_id for update;
  if not found then raise exception 'Print job not found' using errcode = '22023'; end if;
  if job.status = 'ready_for_pickup' then return; end if;
  if job.status <> 'in_production' then raise exception 'Job must be in production' using errcode = '22023'; end if;
  if jsonb_typeof(p_usage) <> 'array' then raise exception 'Material usage must be a list' using errcode = '22023'; end if;
  select count(*) into expected_count from public.inventory_movements
    where order_item_id = job.order_item_id and movement = 'reserve';
  if jsonb_array_length(p_usage) <> expected_count then
    raise exception 'Record actual usage for every reserved material' using errcode = '22023';
  end if;
  for reserved_row in select material_id, quantity from public.inventory_movements
    where order_item_id = job.order_item_id and movement = 'reserve' order by material_id loop
    select entry.value into usage_row from jsonb_array_elements(p_usage) as entry(value)
      where entry.value->>'material_id' = reserved_row.material_id::text;
    if not found then raise exception 'A reserved material is missing from usage' using errcode = '22023'; end if;
    base_qty := (usage_row->>'consumed')::numeric;
    waste_qty := (usage_row->>'waste')::numeric;
    if base_qty is null or waste_qty is null or base_qty < 0 or waste_qty < 0
      or base_qty > 100000000 or waste_qty > 100000000 then
      raise exception 'Actual material and waste quantities must be non-negative' using errcode = '22023';
    end if;
    update public.inventory_materials
      set reserved = reserved - reserved_row.quantity, on_hand = on_hand - base_qty - waste_qty
      where id = reserved_row.material_id and active and reserved >= reserved_row.quantity
        and on_hand - reserved + reserved_row.quantity >= base_qty + waste_qty;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Insufficient material for actual production use' using errcode = '22023'; end if;
    insert into public.inventory_movements (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by)
      values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id, 'release', reserved_row.quantity, (select auth.uid()));
    if base_qty > 0 then
      insert into public.inventory_movements (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by)
        values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id, 'consume', base_qty, (select auth.uid()));
    end if;
    if waste_qty > 0 then
      insert into public.inventory_movements (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by)
        values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id, 'waste', waste_qty, (select auth.uid()));
    end if;
  end loop;
  update public.print_jobs set status = 'ready_for_pickup', updated_at = now() where id = p_job_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'print_job_materials_recorded', 'print_job', p_job_id,
      jsonb_build_object('usage', p_usage));
end;
$$;

create or replace function digitalshift_private.advance_pos_print_job(p_job_id uuid, p_status public.pos_job_status)
returns void language plpgsql security definer set search_path = ''
as $$
declare job record;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  select * into job from public.print_jobs where id = p_job_id for update;
  if not found then raise exception 'Print job not found' using errcode = '22023'; end if;
  if job.status = p_status then return; end if;
  if p_status = 'in_production' and job.status in ('awaiting_approval', 'queued') then
    perform digitalshift_private.start_pos_print_job(p_job_id);
    return;
  end if;
  if not ((job.status = 'awaiting_approval' and p_status = 'queued')
    or (job.status = 'ready_for_pickup' and p_status = 'completed')) then
    raise exception 'Invalid print-job transition; actual material use is required before pickup' using errcode = '22023';
  end if;
  update public.print_jobs set status = p_status, updated_at = now() where id = p_job_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'print_job_status_changed', 'print_job', p_job_id,
      jsonb_build_object('from', job.status, 'to', p_status));
end;
$$;

create function public.finish_pos_print_job(p_job_id uuid, p_usage jsonb)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.finish_pos_print_job(p_job_id, p_usage); $$;
revoke all on function public.finish_pos_print_job(uuid,jsonb) from public, anon;
grant execute on function public.finish_pos_print_job(uuid,jsonb) to authenticated;
revoke all on function digitalshift_private.finish_pos_print_job(uuid,jsonb) from public, anon;
grant execute on function digitalshift_private.finish_pos_print_job(uuid,jsonb) to authenticated;
