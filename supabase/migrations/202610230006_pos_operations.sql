-- All transaction writes use checked private functions. Public RPCs are invoker wrappers.
alter table public.inventory_movements add column order_item_id uuid references public.order_items(id);
create unique index pos_item_stock_once on public.inventory_movements (order_item_id, material_id, movement)
  where order_item_id is not null and movement in ('reserve', 'consume');

create function digitalshift_private.pos_price_item(p_item jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v record;
  f record;
  q integer;
  w numeric;
  h numeric;
  factor numeric;
  area numeric;
  base_amount numeric;
  finishing_amount numeric := 0;
  finishing_name text;
  finishing_rate numeric := 0;
  result jsonb;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  select sv.id variant_id, sv.name variant_name, sv.rate, sv.rate_unit,
    sv.min_area_sq_ft, sv.max_area_sq_ft, s.id service_id, s.name service_name,
    s.kind, s.requires_print_job, s.requires_inventory, s.min_quantity, s.max_quantity
  into v from public.service_variants sv join public.services s on s.id = sv.service_id
  join public.service_categories c on c.id = s.category_id
  where sv.id = (p_item->>'variant_id')::uuid and sv.active and s.active and c.active;
  if not found then raise exception 'Service variant is unavailable' using errcode = '22023'; end if;
  q := (p_item->>'quantity')::integer;
  if q is null or q < v.min_quantity or q > v.max_quantity then
    raise exception 'Quantity is outside service limits' using errcode = '22023';
  end if;
  if v.rate_unit = 'sq_ft' or v.kind = 'area' then
    w := (p_item->>'width')::numeric;
    h := (p_item->>'height')::numeric;
    factor := case p_item->>'dimension_unit' when 'ft' then 1 when 'in' then 1/12::numeric
      when 'cm' then 1/30.48::numeric when 'm' then 1/0.3048::numeric else null end;
    if w is null or h is null or factor is null or w <= 0 or h <= 0 or w * factor > 1000 or h * factor > 1000 then
      raise exception 'Enter valid positive dimensions and a supported unit' using errcode = '22023';
    end if;
    area := round(w * factor * h * factor, 4);
    if area <= 0 or (v.min_area_sq_ft is not null and area < v.min_area_sq_ft)
      or (v.max_area_sq_ft is not null and area > v.max_area_sq_ft) then
      raise exception 'Printing area is outside service limits' using errcode = '22023';
    end if;
  elsif p_item ? 'width' or p_item ? 'height' then
    raise exception 'Dimensions are not used for this service' using errcode = '22023';
  end if;
  if p_item ? 'finishing_id' and nullif(p_item->>'finishing_id', '') is not null then
    select sf.name, sf.rate, sf.rate_unit into f from public.service_finishings sf
    where sf.id = (p_item->>'finishing_id')::uuid and sf.service_id = v.service_id and sf.active;
    if not found then raise exception 'Finishing is unavailable' using errcode = '22023'; end if;
    if f.rate_unit = 'sq_ft' and area is null then
      raise exception 'Finishing requires dimensions' using errcode = '22023';
    end if;
    finishing_name := f.name;
    finishing_rate := f.rate;
    finishing_amount := f.rate * case when f.rate_unit = 'sq_ft' then area else 1 end;
  end if;
  base_amount := v.rate * case when v.rate_unit = 'sq_ft' then area else 1 end;
  if p_item ? 'unit_price_override' then
    if not digitalshift_private.is_manager() then
      raise exception 'Manager authorization required for price override' using errcode = '42501';
    end if;
    base_amount := (p_item->>'unit_price_override')::numeric;
    if base_amount < 0 or base_amount > 100000000 then
      raise exception 'Invalid price override' using errcode = '22023';
    end if;
  end if;
  result := jsonb_build_object(
    'service_id', v.service_id, 'variant_id', v.variant_id, 'service_name', v.service_name,
    'variant_name', v.variant_name, 'kind', v.kind, 'requires_print_job', v.requires_print_job,
    'requires_inventory', v.requires_inventory, 'quantity', q, 'width', w, 'height', h,
    'dimension_unit', p_item->>'dimension_unit', 'area_sq_ft', area, 'rate', v.rate,
    'rate_unit', v.rate_unit, 'finishing_name', finishing_name, 'finishing_rate', finishing_rate,
    'unit_amount', round(base_amount + finishing_amount, 2),
    'line_total', round((base_amount + finishing_amount) * q, 2),
    'specifications', coalesce(p_item->'specifications', '{}'::jsonb),
    'artwork_path', p_item->>'artwork_path', 'requested_for', p_item->>'requested_for'
  );
  return result;
end;
$$;

create function digitalshift_private.pos_quote_cart(p_items jsonb, p_discount numeric default 0)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare item jsonb; lines jsonb := '[]'::jsonb; subtotal numeric(14,2) := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'Order must contain 1 to 100 items' using errcode = '22023';
  end if;
  if p_discount is null or p_discount < 0 or (p_discount > 0 and not digitalshift_private.is_manager()) then
    raise exception 'Manager authorization required for discount' using errcode = '42501';
  end if;
  for item in select value from jsonb_array_elements(p_items) loop
    item := digitalshift_private.pos_price_item(item);
    subtotal := subtotal + (item->>'line_total')::numeric;
    lines := lines || jsonb_build_array(item);
  end loop;
  if p_discount > subtotal then raise exception 'Discount exceeds subtotal' using errcode = '22023'; end if;
  return jsonb_build_object('items', lines, 'subtotal', subtotal, 'discount', p_discount,
    'total', subtotal - p_discount);
end;
$$;

create function public.quote_pos_cart(p_items jsonb, p_discount numeric default 0)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.pos_quote_cart(p_items, p_discount); $$;

create function digitalshift_private.pos_apply_item_stock(p_item_id uuid, p_mode public.pos_stock_movement)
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
    select mr.material_id, round((mr.per_item * item.quantity + mr.per_sq_ft * coalesce(item.area_sq_ft, 0) * item.quantity)
      * (1 + mr.waste_percent / 100), 4) quantity
    from public.material_requirements mr where mr.variant_id = item.variant_id order by mr.material_id
  loop
    if req.quantity <= 0 then continue; end if;
    if p_mode = 'reserve' then
      update public.inventory_materials set reserved = reserved + req.quantity
      where id = req.material_id and active and on_hand - reserved >= req.quantity;
    elsif exists (select 1 from public.inventory_movements where order_item_id = p_item_id and movement = 'reserve') then
      update public.inventory_materials set reserved = reserved - req.quantity, on_hand = on_hand - req.quantity
      where id = req.material_id and active and reserved >= req.quantity;
    else
      update public.inventory_materials set on_hand = on_hand - req.quantity
      where id = req.material_id and active and on_hand - reserved >= req.quantity;
    end if;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Insufficient available material stock' using errcode = '22023'; end if;
    insert into public.inventory_movements (material_id, order_id, order_item_id, movement, quantity, recorded_by)
    values (req.material_id, item.order_id, p_item_id, p_mode, req.quantity, (select auth.uid()));
  end loop;
end;
$$;

create function digitalshift_private.pos_record_payment(p_order_id uuid, p_payment jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare method text; amount numeric(14,2); received numeric(14,2); payment_id uuid;
begin
  method := p_payment->>'method';
  amount := (p_payment->>'amount')::numeric;
  if amount is null or amount <= 0 then raise exception 'Payment amount must be positive' using errcode = '22023'; end if;
  if method = 'cash' then
    received := (p_payment->>'received')::numeric;
    if received is null or received < amount then raise exception 'Cash received is less than payment amount' using errcode = '22023'; end if;
    insert into public.payments (order_id, method, status, amount, received, change_amount, recorded_by)
    values (p_order_id, 'cash', 'confirmed', amount, received, received - amount, (select auth.uid())) returning id into payment_id;
  elsif method = 'bank_transfer' then
    if nullif(trim(p_payment->>'reference'), '') is null then
      raise exception 'Bank transfer reference is required' using errcode = '22023';
    end if;
    if nullif(p_payment->>'proof_path', '') is not null and
      split_part(p_payment->>'proof_path', '/', 1) <> (select auth.uid())::text then
      raise exception 'Payment proof path is not authorized' using errcode = '42501';
    end if;
    insert into public.payments (order_id, method, status, amount, transfer_reference, payment_date, proof_path, recorded_by)
    values (p_order_id, 'bank_transfer', 'pending', amount, trim(p_payment->>'reference'),
      coalesce((p_payment->>'payment_date')::date, current_date), nullif(p_payment->>'proof_path', ''), (select auth.uid()))
    returning id into payment_id;
  else
    raise exception 'Unsupported payment method' using errcode = '22023';
  end if;
  return payment_id;
end;
$$;

create function digitalshift_private.submit_pos_order(
  p_request_id uuid, p_action text, p_items jsonb, p_customer jsonb,
  p_payment jsonb, p_discount numeric, p_expected_total numeric
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare quote jsonb; line jsonb; existing record; order_id uuid; item_id uuid;
  customer_id uuid; customer_name text; customer_phone text; customer_email text;
  source_value public.pos_source; ref text; status_value public.pos_order_status;
  paid numeric(14,2) := 0; fingerprint text; item_count integer := 0; job_count integer := 0;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  if p_request_id is null or p_action not in ('draft', 'sale', 'job') then
    raise exception 'Invalid checkout request' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_request_id::text));
  fingerprint := md5(p_action || p_items::text || coalesce(p_customer, '{}'::jsonb)::text
    || coalesce(p_payment, '{}'::jsonb)::text || coalesce(p_discount, 0)::text);
  select id, reference, status, total, request_fingerprint into existing
  from public.orders where request_id = p_request_id;
  if found then
    if existing.request_fingerprint <> fingerprint then raise exception 'Request ID was already used with different details' using errcode = '23505'; end if;
    return jsonb_build_object('id', existing.id, 'reference', existing.reference, 'status', existing.status,
      'total', existing.total, 'replayed', true);
  end if;
  quote := digitalshift_private.pos_quote_cart(p_items, coalesce(p_discount, 0));
  if p_expected_total is null or p_expected_total <> (quote->>'total')::numeric then
    raise exception 'POS_PRICE_CHANGED' using errcode = '22023';
  end if;
  if p_action = 'sale' and exists (select 1 from jsonb_array_elements(quote->'items') x where (x->>'requires_print_job')::boolean) then
    raise exception 'Print-job services require Create Print Job' using errcode = '22023';
  end if;
  if p_action = 'job' and not exists (select 1 from jsonb_array_elements(quote->'items') x where (x->>'requires_print_job')::boolean) then
    raise exception 'Order has no print-job service' using errcode = '22023';
  end if;
  customer_name := nullif(trim(p_customer->>'name'), '');
  customer_phone := nullif(trim(p_customer->>'phone'), '');
  customer_email := nullif(trim(p_customer->>'email'), '');
  if p_action = 'job' and (customer_name is null or customer_phone is null) then
    raise exception 'Customer name and phone are required for print jobs' using errcode = '22023';
  end if;
  if nullif(p_customer->>'id', '') is not null then
    select id, name, phone, email into customer_id, customer_name, customer_phone, customer_email
      from public.customers where id = (p_customer->>'id')::uuid;
    if not found then raise exception 'Customer not found' using errcode = '22023'; end if;
  elsif customer_name is not null then
    insert into public.customers (name, phone, email) values (customer_name, customer_phone, customer_email)
    on conflict do nothing returning id into customer_id;
    if customer_id is null and customer_phone is not null then
      select id into customer_id from public.customers where phone = customer_phone;
    end if;
  end if;
  source_value := coalesce(nullif(p_customer->>'source', '')::public.pos_source, 'walk_in');
  status_value := case p_action when 'draft' then 'draft'::public.pos_order_status
    when 'sale' then 'awaiting_payment'::public.pos_order_status else 'confirmed'::public.pos_order_status end;
  ref := 'DS-' || to_char(now() at time zone 'Asia/Manila', 'YYYYMMDD') || '-'
    || lpad(nextval('public.pos_reference_sequence')::text, 6, '0');
  insert into public.orders (request_id, request_fingerprint, reference, created_by, customer_id,
    customer_name, customer_phone, customer_email, source, instructions, status, subtotal, discount, total)
  values (p_request_id, fingerprint, ref, (select auth.uid()), customer_id, customer_name,
    customer_phone, customer_email, source_value, nullif(p_customer->>'instructions', ''), status_value,
    (quote->>'subtotal')::numeric, (quote->>'discount')::numeric, (quote->>'total')::numeric)
  returning id into order_id;
  for line in select value from jsonb_array_elements(quote->'items') loop
    if nullif(line->>'artwork_path', '') is not null and
      split_part(line->>'artwork_path', '/', 1) <> (select auth.uid())::text then
      raise exception 'Artwork path is not authorized' using errcode = '42501';
    end if;
    if nullif(line->>'artwork_path', '') is not null and not exists (
      select 1 from storage.objects where bucket_id = 'digitalshift-artwork' and name = line->>'artwork_path'
    ) then raise exception 'Artwork attachment was not uploaded' using errcode = '22023'; end if;
    insert into public.order_items (order_id, service_id, variant_id, service_name, variant_name,
      service_kind, quantity, width, height, dimension_unit, area_sq_ft, rate, rate_unit,
      finishing_name, finishing_rate, line_total, specifications, artwork_path, requested_for)
    values (order_id, (line->>'service_id')::uuid, (line->>'variant_id')::uuid, line->>'service_name',
      line->>'variant_name', (line->>'kind')::public.pos_service_kind, (line->>'quantity')::integer,
      (line->>'width')::numeric, (line->>'height')::numeric, line->>'dimension_unit',
      (line->>'area_sq_ft')::numeric, (line->>'rate')::numeric, (line->>'rate_unit')::public.pos_rate_unit,
      line->>'finishing_name', (line->>'finishing_rate')::numeric, (line->>'line_total')::numeric,
      coalesce(line->'specifications', '{}'::jsonb), line->>'artwork_path', (line->>'requested_for')::timestamptz)
    returning id into item_id;
    item_count := item_count + 1;
    if p_action = 'job' and (line->>'requires_print_job')::boolean then
      insert into public.print_jobs (order_id, order_item_id, requested_for, notes)
      values (order_id, item_id, (line->>'requested_for')::timestamptz,
        nullif(line->'specifications'->>'instructions', ''));
      perform digitalshift_private.pos_apply_item_stock(item_id, 'reserve');
      job_count := job_count + 1;
    elsif p_action = 'sale' and p_payment->>'method' = 'cash' then
      perform digitalshift_private.pos_apply_item_stock(item_id, 'consume');
    end if;
  end loop;
  if p_action = 'sale' and (p_payment is null or p_payment->>'method' not in ('cash', 'bank_transfer')) then
    raise exception 'Payment is required to complete a sale' using errcode = '22023';
  end if;
  if p_action = 'draft' and p_payment is not null then
    raise exception 'Drafts cannot record payment' using errcode = '22023';
  end if;
  if p_action <> 'draft' and p_payment is not null then
    if (p_payment->>'amount')::numeric > (quote->>'total')::numeric then
      raise exception 'Payment exceeds order total' using errcode = '22023';
    end if;
    if p_action = 'sale' and (p_payment->>'amount')::numeric <> (quote->>'total')::numeric then
      raise exception 'Quick sale requires full payment' using errcode = '22023';
    end if;
    perform digitalshift_private.pos_record_payment(order_id, p_payment);
    if p_payment->>'method' = 'cash' then paid := (p_payment->>'amount')::numeric; end if;
  end if;
  update public.orders set confirmed_paid = paid,
    payment_status = case when paid = 0 then 'unpaid'::public.pos_payment_status
      when paid = total then 'paid'::public.pos_payment_status else 'partially_paid'::public.pos_payment_status end,
    status = case when p_action = 'sale' and paid = total then 'completed'::public.pos_order_status else status end
  where id = order_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'pos_' || p_action, 'order', order_id,
    jsonb_build_object('reference', ref, 'item_count', item_count, 'job_count', job_count, 'total', quote->'total'));
  return jsonb_build_object('id', order_id, 'reference', ref,
    'status', case when p_action = 'sale' and paid = (quote->>'total')::numeric then 'completed' else status_value::text end,
    'total', quote->'total', 'replayed', false);
end;
$$;

create function public.submit_pos_order(p_request_id uuid, p_action text, p_items jsonb,
  p_customer jsonb, p_payment jsonb, p_discount numeric, p_expected_total numeric)
returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.submit_pos_order(p_request_id, p_action, p_items, p_customer, p_payment, p_discount, p_expected_total); $$;

create function digitalshift_private.verify_pos_bank_payment(p_payment_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare payment record; order_row record; item record; paid numeric(14,2);
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  select * into payment from public.payments where id = p_payment_id for update;
  if not found or payment.method <> 'bank_transfer' then raise exception 'Bank payment not found' using errcode = '22023'; end if;
  if payment.status = 'confirmed' then return; end if;
  if payment.status = 'rejected' then raise exception 'Rejected payment cannot be verified' using errcode = '22023'; end if;
  select * into order_row from public.orders where id = payment.order_id for update;
  if order_row.confirmed_paid + payment.amount > order_row.total then
    raise exception 'Verification would exceed order total' using errcode = '22023';
  end if;
  update public.payments set status = 'confirmed', verified_by = (select auth.uid()), verified_at = now()
    where id = p_payment_id;
  paid := order_row.confirmed_paid + payment.amount;
  if order_row.status = 'awaiting_payment' and paid = order_row.total then
    for item in select id from public.order_items where order_id = order_row.id order by id loop
      perform digitalshift_private.pos_apply_item_stock(item.id, 'consume');
    end loop;
  end if;
  update public.orders set confirmed_paid = paid,
    payment_status = case when paid = total then 'paid'::public.pos_payment_status else 'partially_paid'::public.pos_payment_status end,
    status = case when status = 'awaiting_payment' and paid = total then 'completed'::public.pos_order_status else status end,
    updated_at = now() where id = order_row.id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'bank_payment_verified', 'payment', p_payment_id, jsonb_build_object('order_id', order_row.id, 'amount', payment.amount));
end;
$$;
create function public.verify_pos_bank_payment(p_payment_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.verify_pos_bank_payment(p_payment_id); $$;

create function digitalshift_private.start_pos_print_job(p_job_id uuid)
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
  perform digitalshift_private.pos_apply_item_stock(job.order_item_id, 'consume');
  update public.print_jobs set status = 'in_production', updated_at = now() where id = p_job_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id)
  values ((select auth.uid()), 'print_job_started', 'print_job', p_job_id);
end;
$$;
create function public.start_pos_print_job(p_job_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.start_pos_print_job(p_job_id); $$;

revoke all on function public.quote_pos_cart(jsonb, numeric), public.submit_pos_order(uuid, text, jsonb, jsonb, jsonb, numeric, numeric),
  public.verify_pos_bank_payment(uuid), public.start_pos_print_job(uuid) from public, anon;
grant execute on function public.quote_pos_cart(jsonb, numeric), public.submit_pos_order(uuid, text, jsonb, jsonb, jsonb, numeric, numeric),
  public.verify_pos_bank_payment(uuid), public.start_pos_print_job(uuid) to authenticated;
revoke all on function digitalshift_private.pos_price_item(jsonb), digitalshift_private.pos_quote_cart(jsonb, numeric),
  digitalshift_private.pos_apply_item_stock(uuid, public.pos_stock_movement), digitalshift_private.pos_record_payment(uuid, jsonb),
  digitalshift_private.submit_pos_order(uuid, text, jsonb, jsonb, jsonb, numeric, numeric),
  digitalshift_private.verify_pos_bank_payment(uuid), digitalshift_private.start_pos_print_job(uuid) from public, anon;
grant execute on function digitalshift_private.pos_quote_cart(jsonb, numeric),
  digitalshift_private.submit_pos_order(uuid, text, jsonb, jsonb, jsonb, numeric, numeric),
  digitalshift_private.verify_pos_bank_payment(uuid), digitalshift_private.start_pos_print_job(uuid) to authenticated;
