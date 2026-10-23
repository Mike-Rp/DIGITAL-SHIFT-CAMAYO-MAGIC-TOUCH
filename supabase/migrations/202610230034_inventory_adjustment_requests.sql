-- Employees can report count discrepancies; only Managers can commit an adjustment.
create table public.stock_adjustment_requests (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  material_id uuid not null references public.inventory_materials(id),
  expected_on_hand numeric(14,4) not null check (expected_on_hand >= 0),
  counted_on_hand numeric(14,4) not null check (counted_on_hand >= 0),
  reason text not null check (length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles(id),
  reviewed_by uuid references public.profiles(id),
  review_note text,
  movement_id uuid references public.inventory_movements(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index stock_adjustment_requests_material_idx on public.stock_adjustment_requests
  (material_id, created_at desc);
create index stock_adjustment_requests_pending_idx on public.stock_adjustment_requests
  (status, created_at desc) where status = 'pending';
alter table public.stock_adjustment_requests enable row level security;
revoke all on public.stock_adjustment_requests from public, anon, authenticated;

create function digitalshift_private.request_inventory_adjustment(
  p_request_id uuid, p_material_id uuid, p_counted numeric, p_unit text, p_reason text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); material record; counted numeric(14,4);
  target_id uuid; prior record;
begin
  if actor is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_request_id is null or p_material_id is null or length(trim(coalesce(p_reason,''))) not between 3 and 1000 then
    raise exception 'Invalid count request' using errcode = '22023';
  end if;
  select * into material from public.inventory_materials where id = p_material_id for update;
  if not found or not material.active then raise exception 'Active material not found' using errcode = '22023'; end if;
  counted := digitalshift_private.inventory_convert_quantity(p_counted,p_unit,material.unit);
  select * into prior from public.stock_adjustment_requests where request_id = p_request_id;
  if found then
    if prior.material_id <> p_material_id or prior.counted_on_hand <> counted
      or prior.reason <> trim(p_reason) or prior.requested_by <> actor then
      raise exception 'Request ID was already used with different details' using errcode = '22023';
    end if;
    return prior.id;
  end if;
  if counted < material.reserved or counted = material.on_hand then
    raise exception 'Count must differ from stock and cover reservations' using errcode = '22023';
  end if;
  insert into public.stock_adjustment_requests
    (request_id,material_id,expected_on_hand,counted_on_hand,reason,requested_by)
  values (p_request_id,p_material_id,material.on_hand,counted,trim(p_reason),actor)
  returning id into target_id;
  insert into public.pos_audit_events (actor_id,action,entity_type,entity_id,details)
    values (actor,'inventory_adjustment_requested','material',p_material_id,
      jsonb_build_object('request_id',target_id,'expected',material.on_hand,'counted',counted));
  return target_id;
end;
$$;
create function public.request_inventory_adjustment(
  p_request_id uuid,p_material_id uuid,p_counted numeric,p_unit text,p_reason text
) returns uuid language sql security invoker set search_path = ''
as $$ select digitalshift_private.request_inventory_adjustment(
  p_request_id,p_material_id,p_counted,p_unit,p_reason); $$;

create function digitalshift_private.review_inventory_adjustment(
  p_id uuid,p_decision text,p_note text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); request_row record; material record; result jsonb;
  movement_uuid uuid;
begin
  if actor is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if p_decision not in ('approved','rejected') or length(coalesce(p_note,'')) > 1000 then
    raise exception 'Invalid adjustment decision' using errcode = '22023';
  end if;
  select * into request_row from public.stock_adjustment_requests where id = p_id for update;
  if not found then raise exception 'Count request not found' using errcode = '22023'; end if;
  if request_row.status <> 'pending' then
    if request_row.status = p_decision then return jsonb_build_object('id',p_id,'replayed',true); end if;
    raise exception 'Count request was already reviewed' using errcode = '22023';
  end if;
  if p_decision = 'approved' then
    select * into material from public.inventory_materials where id = request_row.material_id;
    result := digitalshift_private.record_inventory_stock(request_row.request_id,
      'adjust',request_row.material_id,jsonb_build_object(
        'unit',material.unit,'counted',request_row.counted_on_hand,
        'expected_on_hand',request_row.expected_on_hand,'reason',request_row.reason,
        'notes',nullif(trim(p_note),'')));
    movement_uuid := (result->>'id')::uuid;
  end if;
  update public.stock_adjustment_requests set status = p_decision, reviewed_by = actor,
    reviewed_at = now(), review_note = nullif(trim(p_note),''), movement_id = movement_uuid
    where id = p_id;
  insert into public.pos_audit_events (actor_id,action,entity_type,entity_id,details)
    values (actor,'inventory_adjustment_' || p_decision,'material',request_row.material_id,
      jsonb_build_object('request_id',p_id,'movement_id',movement_uuid,'note',p_note));
  return jsonb_build_object('id',p_id,'replayed',false);
end;
$$;
create function public.review_inventory_adjustment(p_id uuid,p_decision text,p_note text)
returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.review_inventory_adjustment(p_id,p_decision,p_note); $$;

create function digitalshift_private.list_inventory_adjustments(p_material_id uuid,p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor uuid := (select auth.uid()); manager boolean;
begin
  if actor is null or not digitalshift_private.can_inventory() then
    raise exception 'Inventory access required' using errcode = '42501';
  end if;
  if p_limit not between 1 and 50 then raise exception 'Invalid request limit' using errcode = '22023'; end if;
  manager := digitalshift_private.is_manager();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
    from (select r.id,r.material_id,r.expected_on_hand,r.counted_on_hand,r.reason,
      r.status,r.created_at,r.reviewed_at,r.review_note,p.display_name requested_name,
      reviewer.display_name reviewed_name
      from public.stock_adjustment_requests r join public.profiles p on p.id = r.requested_by
        left join public.profiles reviewer on reviewer.id = r.reviewed_by
      where (p_material_id is null or r.material_id = p_material_id)
        and (manager or r.requested_by = actor)
      order by r.created_at desc limit p_limit) x);
end;
$$;
create function public.list_inventory_adjustments(p_material_id uuid,p_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_inventory_adjustments(p_material_id,p_limit); $$;

revoke all on function public.request_inventory_adjustment(uuid,uuid,numeric,text,text),
  public.review_inventory_adjustment(uuid,text,text),public.list_inventory_adjustments(uuid,integer),
  digitalshift_private.request_inventory_adjustment(uuid,uuid,numeric,text,text),
  digitalshift_private.review_inventory_adjustment(uuid,text,text),
  digitalshift_private.list_inventory_adjustments(uuid,integer) from public, anon;
grant execute on function public.request_inventory_adjustment(uuid,uuid,numeric,text,text),
  public.review_inventory_adjustment(uuid,text,text),public.list_inventory_adjustments(uuid,integer),
  digitalshift_private.request_inventory_adjustment(uuid,uuid,numeric,text,text),
  digitalshift_private.review_inventory_adjustment(uuid,text,text),
  digitalshift_private.list_inventory_adjustments(uuid,integer) to authenticated;
