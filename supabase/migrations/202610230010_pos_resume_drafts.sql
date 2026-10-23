-- A resumed draft produces one submitted order and retains the draft as an audit snapshot.
alter table public.orders add column source_draft_id uuid unique references public.orders(id);
alter table public.orders add column superseded_by uuid unique references public.orders(id);

create function digitalshift_private.submit_pos_draft(
  p_draft_id uuid, p_request_id uuid, p_action text, p_items jsonb, p_customer jsonb,
  p_payment jsonb, p_discount numeric, p_expected_total numeric
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare draft record; result jsonb; submitted_id uuid;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_pos() then
    raise exception 'POS access required' using errcode = '42501';
  end if;
  if p_action not in ('sale', 'job') then
    raise exception 'A draft must be submitted as a sale or print job' using errcode = '22023';
  end if;
  select * into draft from public.orders where id = p_draft_id for update;
  if not found or draft.status <> 'draft' or draft.created_by <> (select auth.uid()) then
    raise exception 'Draft is unavailable' using errcode = '42501';
  end if;
  result := digitalshift_private.submit_pos_order(p_request_id, p_action, p_items, p_customer,
    p_payment, p_discount, p_expected_total);
  submitted_id := (result->>'id')::uuid;
  if draft.superseded_by is not null and draft.superseded_by <> submitted_id then
    raise exception 'Draft was already submitted' using errcode = '23505';
  end if;
  update public.orders set superseded_by = submitted_id, updated_at = now() where id = p_draft_id;
  update public.orders set source_draft_id = p_draft_id where id = submitted_id;
  insert into public.pos_audit_events (actor_id, action, entity_type, entity_id, details)
    select (select auth.uid()), 'draft_submitted', 'order', submitted_id,
      jsonb_build_object('draft_id', p_draft_id)
    where not exists (select 1 from public.pos_audit_events where action = 'draft_submitted' and entity_id = submitted_id);
  return result;
end;
$$;
create function public.submit_pos_draft(
  p_draft_id uuid, p_request_id uuid, p_action text, p_items jsonb, p_customer jsonb,
  p_payment jsonb, p_discount numeric, p_expected_total numeric
)
returns jsonb language sql security invoker set search_path = ''
as $$ select digitalshift_private.submit_pos_draft(p_draft_id, p_request_id, p_action, p_items,
  p_customer, p_payment, p_discount, p_expected_total); $$;
revoke all on function public.submit_pos_draft(uuid,uuid,text,jsonb,jsonb,jsonb,numeric,numeric) from public, anon;
grant execute on function public.submit_pos_draft(uuid,uuid,text,jsonb,jsonb,jsonb,numeric,numeric) to authenticated;
revoke all on function digitalshift_private.submit_pos_draft(uuid,uuid,text,jsonb,jsonb,jsonb,numeric,numeric) from public, anon;
grant execute on function digitalshift_private.submit_pos_draft(uuid,uuid,text,jsonb,jsonb,jsonb,numeric,numeric) to authenticated;
