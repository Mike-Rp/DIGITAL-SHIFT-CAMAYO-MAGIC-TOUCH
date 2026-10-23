-- Include reprint material consumption in production details.
create or replace function digitalshift_private.get_print_job_details(p_job_id uuid)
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
    'released_name', rp.display_name,
    'artworks', (select coalesce(jsonb_agg(to_jsonb(a) order by a.uploaded_at desc), '[]'::jsonb)
      from public.print_job_artworks a where a.print_job_id = j.id),
    'materials', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
      'unit', m.unit, 'estimated', coalesce((select sum(quantity) from public.inventory_movements
        where order_item_id = oi.id and material_id = m.id and movement = 'reserve'), 0),
      'reserved', coalesce((select sum(case when movement = 'reserve' then quantity
        when movement = 'release' then -quantity else 0 end) from public.inventory_movements
        where order_item_id = oi.id and material_id = m.id), 0),
      'consumed', coalesce((select sum(quantity) from public.inventory_movements
        where print_job_id = j.id and material_id = m.id and movement in ('consume', 'reprint_consume')), 0),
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
    left join public.profiles rp on rp.id = j.released_by
  where j.id = p_job_id;
  if result is null then raise exception 'Print job not found' using errcode = '22023'; end if;
  return result;
end;
$$;

