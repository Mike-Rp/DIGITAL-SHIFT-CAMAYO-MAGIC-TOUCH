-- GoTrue inserts an invited Auth user first, then sets invited_at in an update.
-- Create DigitalShift access only after that trusted invitation marker exists.
create or replace function digitalshift_private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.invited_at is null then
    return new;
  end if;
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role)
  values (new.id, 'employee')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger digitalshift_auth_user_invited
after update of invited_at on auth.users
for each row
when (old.invited_at is null and new.invited_at is not null)
execute function digitalshift_private.handle_new_auth_user();
