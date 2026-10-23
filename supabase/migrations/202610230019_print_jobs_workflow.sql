-- One guarded transaction for each production mutation.
create function digitalshift_private.record_print_job_usage(p_job_id uuid, p_usage jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare job record; reserved_row record; usage_row jsonb; used_qty numeric(14,4);
  waste_qty numeric(14,4); remaining_qty numeric(14,4); affected integer; expected_count integer;
begin
  select * into job from public.print_jobs where id = p_job_id for update;
  if not found or job.status <> 'in_production' then
    raise exception 'Job must be in production' using errcode = '22023';
  end if;
  if jsonb_typeof(p_usage) <> 'array' then
    raise exception 'Material usage must be a list' using errcode = '22023';
  end if;
  select count(*) into expected_count from public.inventory_movements
    where order_item_id = job.order_item_id and movement = 'reserve';
  if jsonb_array_length(p_usage) <> expected_count then
    raise exception 'Record usage for every reserved material' using errcode = '22023';
  end if;
  for reserved_row in select material_id, quantity from public.inventory_movements
    where order_item_id = job.order_item_id and movement = 'reserve' order by material_id loop
    select entry.value into usage_row from jsonb_array_elements(p_usage) entry(value)
      where entry.value->>'material_id' = reserved_row.material_id::text;
    if not found then raise exception 'Reserved material is missing from usage' using errcode = '22023'; end if;
    used_qty := (usage_row->>'consumed')::numeric;
    waste_qty := (usage_row->>'waste')::numeric;
    if used_qty is null or waste_qty is null or used_qty < 0 or waste_qty < 0
      or used_qty > 100000000 or waste_qty > 100000000 then
      raise exception 'Invalid actual material quantities' using errcode = '22023';
    end if;
    if job.production_cycle = 1 then
      select reserved_row.quantity - coalesce(sum(quantity), 0) into remaining_qty
        from public.inventory_movements where order_item_id = job.order_item_id
          and material_id = reserved_row.material_id and movement = 'release';
      if remaining_qty < 0 then raise exception 'Material reservation is inconsistent' using errcode = '22023'; end if;
      update public.inventory_materials
        set reserved = reserved - remaining_qty, on_hand = on_hand - used_qty - waste_qty
        where id = reserved_row.material_id and active and reserved >= remaining_qty
          and on_hand - reserved + remaining_qty >= used_qty + waste_qty;
      get diagnostics affected = row_count;
      if affected <> 1 then raise exception 'Insufficient material for actual production use' using errcode = '22023'; end if;
      if remaining_qty > 0 then
        insert into public.inventory_movements
          (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by, production_cycle)
        values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id,
          'release', remaining_qty, (select auth.uid()), job.production_cycle);
      end if;
    else
      update public.inventory_materials set on_hand = on_hand - used_qty - waste_qty
        where id = reserved_row.material_id and active and on_hand - reserved >= used_qty + waste_qty;
      get diagnostics affected = row_count;
      if affected <> 1 then raise exception 'Insufficient material for reprint' using errcode = '22023'; end if;
    end if;
    if used_qty > 0 then
      insert into public.inventory_movements
        (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by, production_cycle)
      values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id,
        case when job.production_cycle = 1 then 'consume'::public.pos_stock_movement
          else 'reprint_consume'::public.pos_stock_movement end,
        used_qty, (select auth.uid()), job.production_cycle);
    end if;
    if waste_qty > 0 then
      insert into public.inventory_movements
        (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by, production_cycle)
      values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id,
        'waste', waste_qty, (select auth.uid()), job.production_cycle);
    end if;
  end loop;
end;
$$;
revoke all on function digitalshift_private.record_print_job_usage(uuid,jsonb)
  from public, anon, authenticated;

create function digitalshift_private.manage_print_job(
  p_job_id uuid, p_action text, p_data jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare job record; order_row record; actor uuid := (select auth.uid());
  manager boolean; reason text; next_state public.pos_job_status; previous_state public.pos_job_status;
  target_id uuid; equipment_row record; artwork_row record; object_meta jsonb;
  size_bytes bigint; mime text; path text; file_name text; reserved_row record;
  remaining_qty numeric(14,4); affected integer; audit_details jsonb := '{}'::jsonb;
begin
  if actor is null or not digitalshift_private.can_print_jobs() then
    raise exception 'Print Jobs access required' using errcode = '42501';
  end if;
  manager := digitalshift_private.is_manager();
  p_data := coalesce(p_data, '{}'::jsonb);
  reason := nullif(trim(coalesce(p_data->>'reason', '')), '');
  select * into job from public.print_jobs where id = p_job_id for update;
  if not found then raise exception 'Print job not found' using errcode = '22023'; end if;
  select * into order_row from public.orders where id = job.order_id for update;
  previous_state := job.status;
  if not manager and job.assigned_to is not null and job.assigned_to <> actor then
    raise exception 'This job is assigned to another employee' using errcode = '42501';
  end if;
  if p_action in ('assign', 'equipment', 'priority', 'cancel') and not manager then
    raise exception 'Manager authorization required' using errcode = '42501';
  end if;
  if p_action in ('assign', 'equipment', 'priority', 'notes', 'attach_artwork')
    and job.status in ('released', 'completed', 'cancelled') then
    raise exception 'Finished jobs cannot be changed' using errcode = '22023';
  end if;

  if p_action = 'assign' then
    target_id := nullif(p_data->>'employee_id', '')::uuid;
    if target_id is not null and not exists (
      select 1 from public.profiles p join public.user_roles r on r.user_id = p.id
      where p.id = target_id and p.account_status = 'active'
        and (r.role = 'manager' or coalesce((select ep.allowed from public.employee_permissions ep
          where ep.user_id = p.id and ep.permission = 'print_jobs'), true))) then
      raise exception 'Employee is not eligible for production' using errcode = '22023';
    end if;
    update public.print_jobs set assigned_to = target_id,
      assigned_at = case when target_id is null then null else now() end, updated_at = now()
      where id = p_job_id;
    audit_details := jsonb_build_object('from_employee', job.assigned_to, 'to_employee', target_id);
  elsif p_action = 'equipment' then
    target_id := nullif(p_data->>'equipment_id', '')::uuid;
    if target_id is not null then
      select * into equipment_row from public.production_equipment where id = target_id;
      if not found or equipment_row.status <> 'operational' then
        raise exception 'Only operational equipment can be assigned' using errcode = '22023';
      end if;
    end if;
    update public.print_jobs set equipment_id = target_id, updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from_equipment', job.equipment_id, 'to_equipment', target_id);
  elsif p_action = 'priority' then
    if p_data->>'priority' not in ('normal', 'rush') then
      raise exception 'Priority must be Normal or Rush' using errcode = '22023';
    end if;
    update public.print_jobs set priority = p_data->>'priority', updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from_priority', job.priority, 'to_priority', p_data->>'priority');
  elsif p_action = 'notes' then
    if length(coalesce(p_data->>'notes', '')) > 5000 then
      raise exception 'Instructions are too long' using errcode = '22023';
    end if;
    update public.print_jobs set notes = nullif(trim(p_data->>'notes'), ''), updated_at = now()
      where id = p_job_id;
    audit_details := jsonb_build_object('from_notes', job.notes, 'to_notes', nullif(trim(p_data->>'notes'), ''));
  elsif p_action = 'attach_artwork' then
    path := nullif(p_data->>'path', '');
    file_name := nullif(trim(p_data->>'file_name'), '');
    if path is null or split_part(path, '/', 1) <> actor::text or file_name is null
      or length(file_name) > 255 then
      raise exception 'Invalid artwork attachment' using errcode = '22023';
    end if;
    select metadata into object_meta from storage.objects
      where bucket_id = 'digitalshift-artwork' and name = path;
    if not found then raise exception 'Artwork file was not uploaded' using errcode = '22023'; end if;
    size_bytes := nullif(object_meta->>'size', '')::bigint;
    mime := object_meta->>'mimetype';
    if size_bytes is null or size_bytes not between 1 and 26214400
      or mime not in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf') then
      raise exception 'Artwork must be a PNG, JPEG, WebP, or PDF up to 25 MB' using errcode = '22023';
    end if;
    insert into public.print_job_artworks
      (print_job_id, storage_path, file_name, mime_type, file_size, approval_status, uploaded_by)
    values (p_job_id, path, file_name, mime, size_bytes,
      case when job.artwork_required then 'pending' else 'reference_only' end, actor);
    update public.order_items set artwork_path = path where id = job.order_item_id;
    if job.status in ('awaiting_artwork', 'needs_revision') then
      update public.print_jobs set status = case when job.artwork_required then 'awaiting_approval'::public.pos_job_status
        else 'queued'::public.pos_job_status end, updated_at = now() where id = p_job_id;
    end if;
    audit_details := jsonb_build_object('file_name', file_name, 'path', path);
  elsif p_action = 'approve_artwork' then
    if job.status <> 'awaiting_approval' or not job.artwork_required
      or p_data->>'customer_confirmed' <> 'true' then
      raise exception 'Customer artwork approval must be confirmed' using errcode = '22023';
    end if;
    select * into artwork_row from public.print_job_artworks
      where print_job_id = p_job_id order by uploaded_at desc limit 1 for update;
    if not found or artwork_row.approval_status <> 'pending' then
      raise exception 'Pending artwork not found' using errcode = '22023';
    end if;
    update public.print_job_artworks set approval_status = 'approved', reviewed_by = actor,
      reviewed_at = now() where id = artwork_row.id;
    update public.print_jobs set status = 'queued', updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'queued',
      'artwork_id', artwork_row.id, 'customer_confirmation_recorded', true);
  elsif p_action = 'start' then
    if job.status <> 'queued' then raise exception 'Only queued jobs can start' using errcode = '22023'; end if;
    if job.artwork_required then
      select * into artwork_row from public.print_job_artworks
        where print_job_id = p_job_id order by uploaded_at desc limit 1;
      if not found or artwork_row.approval_status <> 'approved' then
        raise exception 'Latest artwork approval is required' using errcode = '22023';
      end if;
    end if;
    if job.equipment_id is not null and not exists (
      select 1 from public.production_equipment where id = job.equipment_id and status = 'operational') then
      raise exception 'Assigned equipment is unavailable' using errcode = '22023';
    end if;
    update public.print_jobs set status = 'in_production', updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'in_production');
  elsif p_action = 'finish_production' then
    if job.status <> 'in_production' then
      raise exception 'Only active production can be finished' using errcode = '22023';
    end if;
    perform digitalshift_private.record_print_job_usage(p_job_id, p_data->'usage');
    next_state := case when job.quality_required then 'quality_check'::public.pos_job_status
      else 'ready_for_pickup'::public.pos_job_status end;
    update public.print_jobs set status = next_state, updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', next_state,
      'production_cycle', job.production_cycle, 'usage', p_data->'usage');
  elsif p_action = 'pass_quality' then
    if job.status <> 'quality_check' then
      raise exception 'Job is not awaiting quality inspection' using errcode = '22023';
    end if;
    insert into public.print_job_quality_checks
      (print_job_id, production_cycle, result, checked_by)
      values (p_job_id, job.production_cycle, 'passed', actor);
    update public.print_jobs set status = 'ready_for_pickup', quality_passed_at = now(),
      updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'ready_for_pickup',
      'quality', 'passed', 'production_cycle', job.production_cycle);
  elsif p_action = 'fail_quality' then
    if job.status <> 'quality_check' or reason is null or length(reason) < 3 then
      raise exception 'Quality failure requires a reason' using errcode = '22023';
    end if;
    insert into public.print_job_quality_checks
      (print_job_id, production_cycle, result, reason, checked_by)
      values (p_job_id, job.production_cycle, 'failed', reason, actor);
    insert into public.print_job_reprints (print_job_id, production_cycle, reason, requested_by)
      values (p_job_id, job.production_cycle + 1, reason, actor);
    update public.print_jobs set status = 'in_production',
      production_cycle = production_cycle + 1, updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'in_production',
      'quality', 'failed', 'reason', reason, 'next_cycle', job.production_cycle + 1);
  elsif p_action = 'release' then
    if job.status <> 'ready_for_pickup' then
      raise exception 'Job is not ready for pickup' using errcode = '22023';
    end if;
    if order_row.confirmed_paid < order_row.total then
      raise exception 'Confirm the remaining payment before release' using errcode = '22023';
    end if;
    if length(coalesce(p_data->>'recipient_name', '')) > 120
      or length(coalesce(p_data->>'notes', '')) > 2000 then
      raise exception 'Release details are too long' using errcode = '22023';
    end if;
    update public.print_jobs set status = 'released', released_at = now(), released_by = actor,
      recipient_name = nullif(trim(p_data->>'recipient_name'), ''),
      release_notes = nullif(trim(p_data->>'notes'), ''), updated_at = now()
      where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'released',
      'recipient_name', nullif(trim(p_data->>'recipient_name'), ''),
      'notes', nullif(trim(p_data->>'notes'), ''));
  elsif p_action = 'hold' then
    if job.status in ('on_hold', 'cancelled', 'released', 'completed')
      or reason is null or length(reason) < 3 then
      raise exception 'Holding this job requires a reason' using errcode = '22023';
    end if;
    update public.print_jobs set hold_from_status = job.status, status = 'on_hold',
      updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'on_hold', 'reason', reason);
  elsif p_action = 'resume' then
    if job.status <> 'on_hold' or job.hold_from_status is null then
      raise exception 'Job is not on hold' using errcode = '22023';
    end if;
    update public.print_jobs set status = job.hold_from_status,
      hold_from_status = null, updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', job.hold_from_status);
  elsif p_action = 'request_revision' then
    if job.status not in ('awaiting_approval', 'queued', 'on_hold')
      or reason is null or length(reason) < 3 then
      raise exception 'Revision requires a reason before production starts' using errcode = '22023';
    end if;
    update public.print_jobs set status = 'needs_revision', hold_from_status = null,
      updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'needs_revision', 'reason', reason);
  elsif p_action = 'cancel' then
    if job.status in ('released', 'completed', 'cancelled')
      or reason is null or length(reason) < 3 then
      raise exception 'Cancellation requires a reason' using errcode = '22023';
    end if;
    for reserved_row in select material_id, quantity from public.inventory_movements
      where order_item_id = job.order_item_id and movement = 'reserve' order by material_id loop
      select reserved_row.quantity - coalesce(sum(quantity), 0) into remaining_qty
        from public.inventory_movements where order_item_id = job.order_item_id
          and material_id = reserved_row.material_id and movement = 'release';
      if remaining_qty > 0 then
        update public.inventory_materials set reserved = reserved - remaining_qty
          where id = reserved_row.material_id and reserved >= remaining_qty;
        get diagnostics affected = row_count;
        if affected <> 1 then raise exception 'Material reservation is inconsistent' using errcode = '22023'; end if;
        insert into public.inventory_movements
          (material_id, order_id, order_item_id, print_job_id, movement, quantity, recorded_by, production_cycle)
        values (reserved_row.material_id, job.order_id, job.order_item_id, p_job_id,
          'release', remaining_qty, actor, job.production_cycle);
      end if;
    end loop;
    update public.print_jobs set status = 'cancelled', updated_at = now() where id = p_job_id;
    audit_details := jsonb_build_object('from', previous_state, 'to', 'cancelled', 'reason', reason);
  else
    raise exception 'Unknown print-job action' using errcode = '22023';
  end if;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values (actor, 'print_job_' || p_action, 'print_job', p_job_id, audit_details);
  return digitalshift_private.get_print_job_details(p_job_id);
end;
$$;
create function public.manage_print_job(
  p_job_id uuid, p_action text, p_data jsonb default '{}'::jsonb
)
returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.manage_print_job(p_job_id, p_action, p_data); $$;
revoke all on function public.manage_print_job(uuid,text,jsonb) from public, anon;
grant execute on function public.manage_print_job(uuid,text,jsonb) to authenticated;
revoke all on function digitalshift_private.manage_print_job(uuid,text,jsonb) from public, anon;
grant execute on function digitalshift_private.manage_print_job(uuid,text,jsonb) to authenticated;

-- The earlier POS follow-up helpers cannot bypass artwork, quality, or payment gates.
revoke execute on function public.start_pos_print_job(uuid),
  public.advance_pos_print_job(uuid,public.pos_job_status),
  public.finish_pos_print_job(uuid,jsonb) from authenticated;
revoke execute on function digitalshift_private.start_pos_print_job(uuid),
  digitalshift_private.advance_pos_print_job(uuid,public.pos_job_status),
  digitalshift_private.finish_pos_print_job(uuid,jsonb) from authenticated;

