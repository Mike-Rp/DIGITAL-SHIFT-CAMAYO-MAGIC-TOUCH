-- Enforce the artwork rule at storage and at the metadata boundary, including POS checkout.
update storage.buckets set file_size_limit = 26214400,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']::text[]
where id = 'digitalshift-artwork';

create or replace function digitalshift_private.guard_print_job_artwork()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare job_row record; object_meta jsonb; object_size bigint; object_mime text;
begin
  select status, artwork_required into job_row from public.print_jobs
    where id = new.print_job_id for update;
  if not found or job_row.status not in
    ('awaiting_artwork', 'awaiting_approval', 'needs_revision', 'queued') then
    raise exception 'Artwork cannot be changed at this production stage' using errcode = '22023';
  end if;
  if (select auth.uid()) is null or new.uploaded_by <> (select auth.uid())
    or split_part(new.storage_path, '/', 1) <> (select auth.uid())::text then
    raise exception 'Artwork uploader must own the private file' using errcode = '42501';
  end if;
  select metadata into object_meta from storage.objects
    where bucket_id = 'digitalshift-artwork' and name = new.storage_path;
  if not found then raise exception 'Private artwork file not found' using errcode = '22023'; end if;
  object_size := nullif(object_meta->>'size', '')::bigint;
  object_mime := object_meta->>'mimetype';
  if object_size is null or object_size not between 1 and 26214400
    or object_mime not in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')
    or new.file_size <> object_size or new.mime_type <> object_mime then
    raise exception 'Artwork type or size is invalid' using errcode = '22023';
  end if;
  if job_row.artwork_required and job_row.status = 'queued' then
    update public.print_jobs set status = 'awaiting_approval', updated_at = now()
      where id = new.print_job_id;
  end if;
  return new;
end;
$$;
