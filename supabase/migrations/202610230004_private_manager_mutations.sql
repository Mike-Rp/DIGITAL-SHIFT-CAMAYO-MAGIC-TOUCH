-- Keep privileged code outside the exposed public API schema.
-- Public RPCs are thin SECURITY INVOKER wrappers around checked private functions.

create function digitalshift_private.set_employee_status(target_user_id uuid, new_status public.account_status)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles where user_id = target_user_id and role = 'employee') then
    raise exception 'Target must be an employee' using errcode = '22023';
  end if;
  update public.profiles set account_status = new_status where id = target_user_id;
end;
$$;

create function digitalshift_private.set_employee_permission(target_user_id uuid, permission_name public.permission_key, is_allowed boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles where user_id = target_user_id and role = 'employee') then
    raise exception 'Target must be an employee' using errcode = '22023';
  end if;
  insert into public.employee_permissions (user_id, permission, allowed)
  values (target_user_id, permission_name, is_allowed)
  on conflict (user_id, permission)
  do update set allowed = excluded.allowed, updated_at = now();
end;
$$;

revoke all on function digitalshift_private.set_employee_status(uuid, public.account_status) from public, anon;
revoke all on function digitalshift_private.set_employee_permission(uuid, public.permission_key, boolean) from public, anon;
grant execute on function digitalshift_private.set_employee_status(uuid, public.account_status) to authenticated;
grant execute on function digitalshift_private.set_employee_permission(uuid, public.permission_key, boolean) to authenticated;

create or replace function public.set_employee_status(target_user_id uuid, new_status public.account_status)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform digitalshift_private.set_employee_status(target_user_id, new_status);
end;
$$;

create or replace function public.set_employee_permission(target_user_id uuid, permission_name public.permission_key, is_allowed boolean)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  perform digitalshift_private.set_employee_permission(target_user_id, permission_name, is_allowed);
end;
$$;
