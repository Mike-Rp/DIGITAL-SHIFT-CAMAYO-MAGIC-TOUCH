-- The old POS setup RPC could create uncategorized stock with an opening balance.
-- Inventory now provides separate, auditable material and opening-balance actions.
revoke execute on function public.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric)
  from authenticated;
revoke execute on function digitalshift_private.configure_pos_material(uuid,text,text,numeric,numeric,numeric,numeric)
  from authenticated;
