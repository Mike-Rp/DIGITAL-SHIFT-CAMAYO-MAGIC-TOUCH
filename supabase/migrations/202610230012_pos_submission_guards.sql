-- Reject null or unsupported actions and missing quick-sale payment before any write.
create or replace function public.submit_pos_order(p_request_id uuid, p_action text, p_items jsonb,
  p_customer jsonb, p_payment jsonb, p_discount numeric, p_expected_total numeric)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  if p_action is null or p_action not in ('draft', 'sale', 'job') then
    raise exception 'Invalid checkout action' using errcode = '22023';
  end if;
  if p_action = 'sale' and coalesce(p_payment->>'method', '') not in ('cash', 'bank_transfer') then
    raise exception 'Payment is required for a quick sale' using errcode = '22023';
  end if;
  if p_action = 'draft' and p_payment is not null then
    raise exception 'Drafts cannot record payment' using errcode = '22023';
  end if;
  return digitalshift_private.submit_pos_order(p_request_id, p_action, p_items, p_customer,
    p_payment, p_discount, p_expected_total);
end;
$$;

create or replace function public.submit_pos_draft(p_draft_id uuid, p_request_id uuid, p_action text,
  p_items jsonb, p_customer jsonb, p_payment jsonb, p_discount numeric, p_expected_total numeric)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  if p_action is null or p_action not in ('sale', 'job') then
    raise exception 'A draft must be submitted as a sale or print job' using errcode = '22023';
  end if;
  if p_action = 'sale' and coalesce(p_payment->>'method', '') not in ('cash', 'bank_transfer') then
    raise exception 'Payment is required for a quick sale' using errcode = '22023';
  end if;
  return digitalshift_private.submit_pos_draft(p_draft_id, p_request_id, p_action,
    p_items, p_customer, p_payment, p_discount, p_expected_total);
end;
$$;
