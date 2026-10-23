-- Link POS-created jobs to service production rules and expose bounded production reads.
create function digitalshift_private.initialize_print_job()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare item record;
begin
  select oi.order_id, oi.artwork_path, s.requires_artwork, s.requires_quality_check
    into item from public.order_items oi join public.services s on s.id = oi.service_id
    where oi.id = new.order_item_id and s.requires_print_job;
  if not found or item.order_id <> new.order_id then
    raise exception 'Print job must belong to a production order item' using errcode = '23514';
  end if;
  if not exists (select 1 from public.orders o where o.id = new.order_id and o.status <> 'draft') then
    raise exception 'Draft orders cannot enter production' using errcode = '23514';
  end if;
  new.artwork_required := item.requires_artwork;
  new.quality_required := item.requires_quality_check;
  new.status := case when item.requires_artwork and item.artwork_path is null then 'awaiting_artwork'::public.pos_job_status
    when item.requires_artwork then 'awaiting_approval'::public.pos_job_status
    else 'queued'::public.pos_job_status end;
  return new;
end;
$$;
create trigger initialize_print_job_before_insert before insert on public.print_jobs
for each row execute function digitalshift_private.initialize_print_job();

create function digitalshift_private.log_new_print_job()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare item record; object_meta jsonb; size_bytes bigint;
begin
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'print_job_created', 'print_job', new.id,
    jsonb_build_object('from', null, 'to', new.status, 'order_id', new.order_id));
  select oi.artwork_path, oi.specifications into item from public.order_items oi where oi.id = new.order_item_id;
  if item.artwork_path is not null then
    select metadata into object_meta from storage.objects
      where bucket_id = 'digitalshift-artwork' and name = item.artwork_path;
    size_bytes := nullif(object_meta->>'size', '')::bigint;
    if size_bytes is null or size_bytes not between 1 and 26214400 then
      raise exception 'Artwork file must be 1 to 25 MB' using errcode = '22023';
    end if;
    insert into public.print_job_artworks
      (print_job_id, storage_path, file_name, mime_type, file_size, approval_status, uploaded_by)
    values (new.id, item.artwork_path,
      coalesce(nullif(item.specifications->>'artwork_name', ''), split_part(item.artwork_path, '/', 2)),
      coalesce(nullif(object_meta->>'mimetype', ''), 'application/octet-stream'),
      size_bytes, case when new.artwork_required then 'pending' else 'reference_only' end, (select auth.uid()));
  end if;
  return new;
end;
$$;
create trigger log_new_print_job_after_insert after insert on public.print_jobs
for each row execute function digitalshift_private.log_new_print_job();

create function digitalshift_private.list_print_jobs(p_filters jsonb default '{}'::jsonb,
  p_limit integer default 25, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; sort_key text := coalesce(p_filters->>'sort', 'queue');
begin
  if (select auth.uid()) is null or not digitalshift_private.can_print_jobs() then
    raise exception 'Print Jobs access required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 100 or p_offset not between 0 and 100000 then
    raise exception 'Invalid page size or offset' using errcode = '22023';
  end if;
  if sort_key not in ('queue', 'due', 'created', 'priority', 'updated') then
    raise exception 'Invalid production sort' using errcode = '22023';
  end if;
  with base as (
    select j.id, j.reference, j.order_id, j.order_item_id, j.status, j.priority,
      j.requested_for, j.created_at, j.updated_at, j.assigned_to, j.equipment_id,
      coalesce(nullif(p.display_name, ''), 'Employee') assigned_name,
      e.name equipment_name, o.reference order_reference, o.customer_name, o.payment_status,
      oi.service_id, oi.service_name, oi.variant_name, oi.quantity, oi.width, oi.height,
      oi.dimension_unit, oi.specifications,
      (j.requested_for is not null and j.requested_for < now()
        and j.status not in ('released', 'completed', 'cancelled')) overdue
    from public.print_jobs j
      join public.orders o on o.id = j.order_id
      join public.order_items oi on oi.id = j.order_item_id
      left join public.profiles p on p.id = j.assigned_to
      left join public.production_equipment e on e.id = j.equipment_id
    where (nullif(trim(p_filters->>'search'), '') is null or lower(concat_ws(' ',
        j.reference, j.id::text, o.reference, o.customer_name, oi.service_name))
        like '%' || lower(trim(p_filters->>'search')) || '%')
      and (nullif(p_filters->>'priority', '') is null or j.priority = p_filters->>'priority')
      and (nullif(p_filters->>'assigned_to', '') is null
        or (p_filters->>'assigned_to' = 'unassigned' and j.assigned_to is null)
        or j.assigned_to::text = p_filters->>'assigned_to')
      and (nullif(p_filters->>'service_id', '') is null or oi.service_id::text = p_filters->>'service_id')
      and (nullif(p_filters->>'equipment_id', '') is null or j.equipment_id::text = p_filters->>'equipment_id')
      and (nullif(p_filters->>'due_from', '') is null or j.requested_for >= (p_filters->>'due_from')::timestamptz)
      and (nullif(p_filters->>'due_to', '') is null or j.requested_for < (p_filters->>'due_to')::timestamptz)
  ), filtered as (
    select * from base b where
      (nullif(p_filters->>'status', '') is null or p_filters->>'status' = 'all'
        or (p_filters->>'status' = 'completed' and b.status in ('completed', 'released'))
        or b.status::text = p_filters->>'status')
      and (p_filters->>'overdue' is distinct from 'true' or b.overdue)
  ), ranked as (
    select f.*, row_number() over (order by
      case when sort_key = 'queue' then f.overdue::integer else 0 end desc,
      case when sort_key in ('queue', 'priority') and f.priority = 'rush' then 1 else 0 end desc,
      case when sort_key in ('queue', 'due', 'priority') then f.requested_for end asc nulls last,
      case when sort_key = 'created' then f.created_at end desc,
      case when sort_key = 'updated' then f.updated_at end desc,
      f.created_at asc, f.id) rn
    from filtered f
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'summary', (select jsonb_build_object(
      'queued', count(*) filter (where status = 'queued'),
      'in_production', count(*) filter (where status = 'in_production'),
      'ready_for_pickup', count(*) filter (where status = 'ready_for_pickup'),
      'overdue', count(*) filter (where overdue),
      'all', count(*),
      'quality_check', count(*) filter (where status = 'quality_check'),
      'completed', count(*) filter (where status in ('completed', 'released'))
    ) from base),
    'jobs', (select coalesce(jsonb_agg(to_jsonb(r) - 'rn' order by r.rn), '[]'::jsonb)
      from (select * from ranked where rn > p_offset and rn <= p_offset + p_limit) r)
  ) into result;
  return result;
end;
$$;
create function public.list_print_jobs(p_filters jsonb default '{}'::jsonb,
  p_limit integer default 25, p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_print_jobs(p_filters, p_limit, p_offset); $$;

create function digitalshift_private.get_print_job_details(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_print_jobs() then
    raise exception 'Print Jobs access required' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'job', to_jsonb(j),
    'order', jsonb_build_object('id', o.id, 'reference', o.reference, 'customer_name', o.customer_name,
      'customer_phone', o.customer_phone, 'customer_email', o.customer_email,
      'instructions', o.instructions, 'payment_status', o.payment_status,
      'total', o.total, 'confirmed_paid', o.confirmed_paid),
    'item', to_jsonb(oi),
    'assigned_name', p.display_name,
    'equipment_name', e.name,
    'artworks', (select coalesce(jsonb_agg(to_jsonb(a) order by a.uploaded_at desc), '[]'::jsonb)
      from public.print_job_artworks a where a.print_job_id = j.id),
    'materials', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
      'unit', m.unit, 'estimated', coalesce((select sum(quantity) from public.inventory_movements
        where order_item_id = oi.id and material_id = m.id and movement = 'reserve'), 0),
      'reserved', coalesce((select sum(case when movement = 'reserve' then quantity
        when movement = 'release' then -quantity else 0 end) from public.inventory_movements
        where order_item_id = oi.id and material_id = m.id), 0),
      'consumed', coalesce((select sum(quantity) from public.inventory_movements
        where print_job_id = j.id and material_id = m.id and movement = 'consume'), 0),
      'waste', coalesce((select sum(quantity) from public.inventory_movements
        where print_job_id = j.id and material_id = m.id and movement = 'waste'), 0)
    ) order by m.name), '[]'::jsonb)
      from public.inventory_materials m where m.id in (
        select material_id from public.material_requirements where variant_id = oi.variant_id
        union select material_id from public.inventory_movements where order_item_id = oi.id)),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'action', a.action, 'details', a.details, 'created_at', a.created_at,
      'actor_name', coalesce(nullif(ap.display_name, ''), 'Employee')) order by a.created_at desc), '[]'::jsonb)
      from public.pos_audit_events a left join public.profiles ap on ap.id = a.actor_id
      where a.entity_type = 'print_job' and a.entity_id = j.id),
    'quality_checks', (select coalesce(jsonb_agg(to_jsonb(q) order by q.checked_at desc), '[]'::jsonb)
      from public.print_job_quality_checks q where q.print_job_id = j.id),
    'reprints', (select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb)
      from public.print_job_reprints r where r.print_job_id = j.id)
  ) into result
  from public.print_jobs j join public.orders o on o.id = j.order_id
    join public.order_items oi on oi.id = j.order_item_id
    left join public.profiles p on p.id = j.assigned_to
    left join public.production_equipment e on e.id = j.equipment_id
  where j.id = p_job_id;
  if result is null then raise exception 'Print job not found' using errcode = '22023'; end if;
  return result;
end;
$$;
create function public.get_print_job_details(p_job_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.get_print_job_details(p_job_id); $$;

create function digitalshift_private.list_print_job_staff()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when (select auth.uid()) is not null and digitalshift_private.can_print_jobs()
    then coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name',
      coalesce(nullif(p.display_name, ''), 'Employee')) order by p.display_name), '[]'::jsonb)
    else '[]'::jsonb end
  from public.profiles p join public.user_roles r on r.user_id = p.id
  where p.account_status = 'active' and (r.role = 'manager' or coalesce(
    (select ep.allowed from public.employee_permissions ep
      where ep.user_id = p.id and ep.permission = 'print_jobs'), true));
$$;
create function public.list_print_job_staff()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_print_job_staff(); $$;

revoke all on function public.list_print_jobs(jsonb,integer,integer),
  public.get_print_job_details(uuid), public.list_print_job_staff() from public, anon;
grant execute on function public.list_print_jobs(jsonb,integer,integer),
  public.get_print_job_details(uuid), public.list_print_job_staff() to authenticated;
revoke all on function digitalshift_private.list_print_jobs(jsonb,integer,integer),
  digitalshift_private.get_print_job_details(uuid), digitalshift_private.list_print_job_staff() from public, anon;
grant execute on function digitalshift_private.list_print_jobs(jsonb,integer,integer),
  digitalshift_private.get_print_job_details(uuid), digitalshift_private.list_print_job_staff() to authenticated;
