-- Mixed confirmed orders consume their immediate-service materials exactly once.
create function digitalshift_private.pos_immediate_item_stock()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare order_status public.pos_order_status; needs_job boolean;
begin
  select status into order_status from public.orders where id = new.order_id;
  select requires_print_job into needs_job from public.services where id = new.service_id;
  if order_status = 'confirmed' and not needs_job then
    perform digitalshift_private.pos_apply_item_stock(new.id, 'consume');
  end if;
  return new;
end;
$$;
create trigger digitalshift_pos_immediate_stock after insert on public.order_items
for each row execute function digitalshift_private.pos_immediate_item_stock();

create function digitalshift_private.add_pos_payment(p_order_id uuid, p_payment jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare order_row record; payment_id uuid; amount numeric(14,2); committed numeric(14,2); item record; paid numeric(14,2);
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  select * into order_row from public.orders where id = p_order_id for update;
  if not found or order_row.status = 'draft' then
    raise exception 'Only submitted orders can receive payments' using errcode = '22023';
  end if;
  amount := (p_payment->>'amount')::numeric;
  select coalesce(sum(amount), 0) into committed from public.payments
    where order_id = p_order_id and status in ('confirmed', 'pending');
  if amount is null or amount <= 0 or committed + amount > order_row.total then
    raise exception 'Payment exceeds the remaining payable amount' using errcode = '22023';
  end if;
  payment_id := digitalshift_private.pos_record_payment(p_order_id, p_payment);
  paid := order_row.confirmed_paid + case when p_payment->>'method' = 'cash' then amount else 0 end;
  if order_row.status = 'awaiting_payment' and paid = order_row.total then
    for item in select id from public.order_items where order_id = p_order_id order by id loop
      perform digitalshift_private.pos_apply_item_stock(item.id, 'consume');
    end loop;
  end if;
  update public.orders set confirmed_paid = paid,
    payment_status = case when paid = 0 then 'unpaid'::public.pos_payment_status
      when paid = total then 'paid'::public.pos_payment_status else 'partially_paid'::public.pos_payment_status end,
    status = case when status = 'awaiting_payment' and paid = total then 'completed'::public.pos_order_status else status end,
    updated_at = now() where id = p_order_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'payment_recorded', 'payment', payment_id,
      jsonb_build_object('order_id', p_order_id, 'method', p_payment->>'method', 'amount', amount));
  return jsonb_build_object('payment_id', payment_id, 'confirmed_paid', paid, 'balance', order_row.total - paid);
end;
$$;
create function public.add_pos_payment(p_order_id uuid, p_payment jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.add_pos_payment(p_order_id, p_payment); $$;

create function digitalshift_private.reject_pos_bank_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare payment record;
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Rejection reason is required' using errcode = '22023'; end if;
  select * into payment from public.payments where id = p_payment_id for update;
  if not found or payment.method <> 'bank_transfer' or payment.status <> 'pending' then
    raise exception 'Pending bank payment not found' using errcode = '22023';
  end if;
  update public.payments set status = 'rejected', verified_by = (select auth.uid()), verified_at = now()
    where id = p_payment_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'bank_payment_rejected', 'payment', p_payment_id,
      jsonb_build_object('order_id', payment.order_id, 'reason', trim(p_reason)));
end;
$$;
create function public.reject_pos_bank_payment(p_payment_id uuid, p_reason text)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.reject_pos_bank_payment(p_payment_id, p_reason); $$;

create function digitalshift_private.advance_pos_print_job(p_job_id uuid, p_status public.pos_job_status)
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
    or (job.status = 'in_production' and p_status = 'ready_for_pickup')
    or (job.status = 'ready_for_pickup' and p_status = 'completed')) then
    raise exception 'Invalid print-job transition' using errcode = '22023';
  end if;
  update public.print_jobs set status = p_status, updated_at = now() where id = p_job_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'print_job_status_changed', 'print_job', p_job_id,
      jsonb_build_object('from', job.status, 'to', p_status));
end;
$$;
create function public.advance_pos_print_job(p_job_id uuid, p_status public.pos_job_status)
returns void language sql security invoker set search_path = ''
as $$ select digitalshift_private.advance_pos_print_job(p_job_id, p_status); $$;

revoke all on function public.add_pos_payment(uuid,jsonb), public.reject_pos_bank_payment(uuid,text),
  public.advance_pos_print_job(uuid,public.pos_job_status) from public, anon;
grant execute on function public.add_pos_payment(uuid,jsonb), public.reject_pos_bank_payment(uuid,text),
  public.advance_pos_print_job(uuid,public.pos_job_status) to authenticated;
revoke all on function digitalshift_private.add_pos_payment(uuid,jsonb), digitalshift_private.reject_pos_bank_payment(uuid,text),
  digitalshift_private.advance_pos_print_job(uuid,public.pos_job_status) from public, anon;
grant execute on function digitalshift_private.add_pos_payment(uuid,jsonb), digitalshift_private.reject_pos_bank_payment(uuid,text),
  digitalshift_private.advance_pos_print_job(uuid,public.pos_job_status) to authenticated;
