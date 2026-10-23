-- Enforce invitation-only accounts even if the project's generic sign-up switch is on.
-- Supabase Auth sets invited_at for Dashboard/Admin API invitations, not public signUp.
create or replace function digitalshift_private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.invited_at is null then
    raise exception 'DigitalShift accounts require an invitation' using errcode = '42501';
  end if;
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  insert into public.user_roles (user_id, role) values (new.id, 'employee');
  return new;
end;
$$;
