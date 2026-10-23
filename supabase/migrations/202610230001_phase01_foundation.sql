-- DigitalShift Phase 01. Run only against the inspected Camayo MagicTouch project.
-- Role and status changes are deliberately restricted to trusted SQL/RPC paths.

create schema if not exists digitalshift_private;
revoke all on schema digitalshift_private from public, anon, authenticated;
grant usage on schema digitalshift_private to authenticated;

create type public.app_role as enum ('manager', 'employee');
create type public.account_status as enum ('active', 'suspended');
create type public.permission_key as enum ('pos', 'print_jobs', 'inventory', 'transactions');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  account_status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role public.app_role not null default 'employee',
  created_at timestamptz not null default now()
);

create table public.employee_permissions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission public.permission_key not null,
  allowed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, permission)
);

create function digitalshift_private.is_manager()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles r
    join public.profiles p on p.id = r.user_id
    where r.user_id = (select auth.uid())
      and r.role = 'manager' and p.account_status = 'active'
  );
$$;

create function digitalshift_private.is_active()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.account_status = 'active'
  );
$$;

revoke all on function digitalshift_private.is_manager() from public, anon;
revoke all on function digitalshift_private.is_active() from public, anon;
grant execute on function digitalshift_private.is_manager() to authenticated;
grant execute on function digitalshift_private.is_active() to authenticated;

create function digitalshift_private.touch_profile()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger digitalshift_profile_updated
before update on public.profiles
for each row execute function digitalshift_private.touch_profile();

create function digitalshift_private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  -- Never read a requested role from user-controlled metadata.
  insert into public.user_roles (user_id, role) values (new.id, 'employee');
  return new;
end;
$$;

create trigger digitalshift_auth_user_created
after insert on auth.users
for each row execute function digitalshift_private.handle_new_auth_user();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.employee_permissions enable row level security;

revoke all on public.profiles, public.user_roles, public.employee_permissions from anon, authenticated;
grant select on public.profiles, public.user_roles, public.employee_permissions to authenticated;

create policy "profiles_select_own_or_manager" on public.profiles
for select to authenticated
using (id = (select auth.uid()) or (select digitalshift_private.is_manager()));

create policy "roles_select_own_or_manager" on public.user_roles
for select to authenticated
using (user_id = (select auth.uid()) or (select digitalshift_private.is_manager()));

create policy "permissions_select_own_or_manager" on public.employee_permissions
for select to authenticated
using ((user_id = (select auth.uid()) and (select digitalshift_private.is_active()))
  or (select digitalshift_private.is_manager()));

create function public.set_employee_status(target_user_id uuid, new_status public.account_status)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not digitalshift_private.is_manager() then
    raise exception 'Manager access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles where user_id = target_user_id and role = 'employee') then
    raise exception 'Target must be an employee' using errcode = '22023';
  end if;
  update public.profiles set account_status = new_status where id = target_user_id;
end;
$$;

create function public.set_employee_permission(target_user_id uuid, permission_name public.permission_key, is_allowed boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not digitalshift_private.is_manager() then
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

revoke all on function public.set_employee_status(uuid, public.account_status) from public, anon;
revoke all on function public.set_employee_permission(uuid, public.permission_key, boolean) from public, anon;
grant execute on function public.set_employee_status(uuid, public.account_status) to authenticated;
grant execute on function public.set_employee_permission(uuid, public.permission_key, boolean) to authenticated;

-- Artwork stays private. No object policies yet: Phase 02 will scope them to print jobs.
insert into storage.buckets (id, name, public)
values ('digitalshift-artwork', 'digitalshift-artwork', false)
on conflict (id) do nothing;
