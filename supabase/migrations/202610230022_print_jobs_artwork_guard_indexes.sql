-- New customer artwork on a queued job must be approved before production.
-- Keep attachments out of active, completed, and held production stages.
create function digitalshift_private.guard_print_job_artwork()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare job_row record;
begin
  select status, artwork_required into job_row from public.print_jobs
    where id = new.print_job_id for update;
  if not found or job_row.status not in
    ('awaiting_artwork', 'awaiting_approval', 'needs_revision', 'queued') then
    raise exception 'Artwork cannot be changed at this production stage' using errcode = '22023';
  end if;
  if job_row.artwork_required and job_row.status = 'queued' then
    update public.print_jobs set status = 'awaiting_approval', updated_at = now()
      where id = new.print_job_id;
  end if;
  return new;
end;
$$;
revoke all on function digitalshift_private.guard_print_job_artwork() from public, anon, authenticated;
create trigger guard_print_job_artwork_before_insert
  before insert on public.print_job_artworks for each row
  execute function digitalshift_private.guard_print_job_artwork();

create index print_job_artworks_uploaded_by_idx on public.print_job_artworks (uploaded_by);
create index print_job_artworks_reviewed_by_idx on public.print_job_artworks (reviewed_by);
create index print_job_quality_checks_checked_by_idx on public.print_job_quality_checks (checked_by);
create index print_job_reprints_requested_by_idx on public.print_job_reprints (requested_by);
create index print_jobs_released_by_idx on public.print_jobs (released_by);
