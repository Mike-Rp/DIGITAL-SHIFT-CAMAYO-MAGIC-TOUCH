-- Service choices reflect actual linked production jobs, including retired services.
create function digitalshift_private.list_print_job_services()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not digitalshift_private.can_print_jobs() then
    raise exception 'Print Jobs access required' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', service_id, 'name', service_name)
    order by service_name), '[]'::jsonb) into result
  from (select distinct oi.service_id, oi.service_name from public.print_jobs j
    join public.order_items oi on oi.id = j.order_item_id) services;
  return result;
end;
$$;
create function public.list_print_job_services()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select digitalshift_private.list_print_job_services(); $$;
revoke all on function public.list_print_job_services(),
  digitalshift_private.list_print_job_services() from public, anon;
grant execute on function public.list_print_job_services(),
  digitalshift_private.list_print_job_services() to authenticated;
