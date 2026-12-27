-- Phase 3: files (SRS 11, 4.3; BUILD_PHASES 4.7, D8).
--
-- A file on a job is a row in `job_files`; each upload of it is a row in
-- `job_file_versions`. An STL file can have many versions; a photograph or an attachment
-- has one. The bytes are in Supabase Storage, in the private bucket `clinic-files`, under a
-- path made of ids only.
--
-- Who reads what (BUILD_PHASES 4.8, "Clinic files"):
--   owner      everything
--   dentist    files of the own clinic that are shared with the clinic (D8)
--   employee   nothing (SRS 7.7: no STL files, no photographs)
--   accountant nothing
--
-- In this phase only the owner uploads. Uploads by dentists arrive with the dentist portal
-- (Phase 4), files for employees with the employee screens (Phase 5).
--
-- An upload has three steps (BUILD_PHASES 4.7):
--   1. start_file_upload   checks everything and records a pending version
--   2. the browser sends the bytes straight to Storage; the policy below lets a signed-in
--      user write exactly the one path that step 1 recorded for them, nothing else
--   3. finish_file_upload  confirms the bytes arrived and makes the version visible

-- ---------------------------------------------------------------------------------------
-- 1. Types and tables
-- ---------------------------------------------------------------------------------------

create type public.file_category as enum ('stl', 'photo', 'attachment');

-- private: the owner alone. clinic: the owner and the dentists of the job's clinic.
create type public.file_visibility as enum ('private', 'clinic');

create type public.file_upload_status as enum ('pending', 'ready');

-- So that a file can be tied to "this job of this clinic" by a foreign key.
alter table public.jobs add constraint jobs_id_clinic_key unique (id, clinic_id);

create table public.job_files (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  clinic_id uuid not null references public.clinics (id),
  category public.file_category not null,
  visibility public.file_visibility not null default 'private',
  -- The name of the first upload, shown in lists. Protected exactly like the file itself:
  -- a file name can contain a patient's name.
  name text not null constraint job_files_name_length check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint job_files_job_in_clinic
    foreign key (job_id, clinic_id) references public.jobs (id, clinic_id)
);
create index job_files_job_idx on public.job_files (job_id, category, created_at);

create table public.job_file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.job_files (id),
  -- Given when the upload is finished: 1, 2, 3 in the order the uploads were completed.
  version integer constraint job_file_versions_version_positive check (version >= 1),
  description text
    constraint job_file_versions_description_length check (length(description) <= 500),
  original_name text not null
    constraint job_file_versions_name_length check (length(original_name) between 1 and 200),
  extension text not null
    constraint job_file_versions_extension_format check (extension ~ '^[a-z0-9]{1,10}$'),
  mime_type text constraint job_file_versions_mime_length check (length(mime_type) <= 150),
  size_bytes bigint not null constraint job_file_versions_size_positive check (size_bytes > 0),
  bucket text not null default 'clinic-files',
  -- Ids only, never a file name or a patient's name (BUILD_PHASES 4.7).
  storage_path text not null
    constraint job_file_versions_path_format
    check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  status public.file_upload_status not null default 'pending',
  is_final boolean not null default false,
  uploaded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint job_file_versions_path_key unique (bucket, storage_path),
  constraint job_file_versions_number_key unique (file_id, version),
  constraint job_file_versions_ready_has_number
    check ((status = 'ready') = (version is not null and completed_at is not null)),
  constraint job_file_versions_final_is_ready check (not is_final or status = 'ready')
);
create index job_file_versions_file_idx on public.job_file_versions (file_id, version);
-- "Only one version is marked final" is a rule of the database, not of the screen.
create unique index job_file_versions_one_final_idx
  on public.job_file_versions (file_id) where is_final;
create index job_file_versions_pending_idx
  on public.job_file_versions (created_at) where status = 'pending';

-- The largest file the application accepts, in megabytes (Q13, default 100). The bucket
-- below has the same limit; a Supabase project also has a limit of its own for the whole
-- project (50 MB on the Free plan), and the smallest of the three wins.
insert into public.settings (key, value) values ('max_file_size_mb', '100'::jsonb);

-- ---------------------------------------------------------------------------------------
-- 2. Internal helpers
-- ---------------------------------------------------------------------------------------

-- Which kinds of file each category takes. An allow-list: anything not named is refused.
-- Keep in step with `features/files/rules.ts` (a test compares the two).
create function private.file_extension_allowed(p_category public.file_category, p_extension text)
returns boolean
language sql immutable set search_path = ''
as $$
  select case p_category
    when 'stl' then p_extension in ('stl')
    when 'photo' then p_extension in ('jpg', 'jpeg', 'png', 'webp', 'heic', 'heif')
    when 'attachment' then p_extension in (
      'pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'stl', 'ply', 'obj', '3mf', 'dcm',
      'zip', 'doc', 'docx', 'xls', 'xlsx', 'odt', 'ods', 'txt', 'csv'
    )
  end
$$;

-- The clinic a file is shared with, or null when it is not shared. Used by the policy of
-- the versions table, so that it does not pass through the policies of `job_files` again.
create function private.file_shared_with_clinic(p_file_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select f.clinic_id from public.job_files f where f.id = p_file_id and f.visibility = 'clinic'
$$;

-- Storage asks these two for every object it is about to write or hand out.

-- A signed-in, active user may write an object only where a pending upload of their own
-- points. The check that they may add a file to that job at all was made when the pending
-- upload was recorded.
create function private.can_upload_object(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (
    select 1
    from public.job_file_versions v
    where v.bucket = p_bucket
      and v.storage_path = p_name
      and v.status = 'pending'
      and v.uploaded_by = (select auth.uid())
  )
$$;

-- The owner reads every object that belongs to a file. A dentist reads the finished
-- uploads of files shared with their clinic. Nobody else reads anything; an object that no
-- record points at can be read by nobody.
create function private.can_read_object(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.job_file_versions v
    join public.job_files f on f.id = v.file_id
    where v.bucket = p_bucket
      and v.storage_path = p_name
      and (
        private.is_owner()
        or (
          v.status = 'ready'
          and f.visibility = 'clinic'
          and f.clinic_id = private.current_clinic_id()
        )
      )
  )
$$;

-- Makes a pending upload visible, if its bytes have arrived. Returns false when they have
-- not. The caller has already decided that this may be done.
create function private.complete_upload(p_version_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_version public.job_file_versions;
  v_file public.job_files;
  v_size bigint;
  v_number integer;
begin
  select * into v_version from public.job_file_versions v where v.id = p_version_id for update;
  if not found or v_version.status <> 'pending' then
    return false;
  end if;

  -- Locking the file gives two uploads that finish together two different numbers.
  select * into v_file from public.job_files f where f.id = v_version.file_id for update;

  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_version.bucket and o.name = v_version.storage_path;
  if not found then
    return false;
  end if;

  select coalesce(max(v.version), 0) + 1 into v_number
  from public.job_file_versions v
  where v.file_id = v_file.id;

  perform private.set_audit_action('file.uploaded');
  update public.job_file_versions v
  set status = 'ready',
      version = v_number,
      size_bytes = coalesce(v_size, v.size_bytes),
      completed_at = now()
  where v.id = v_version.id;

  -- The history says what kind of file it was, never its name.
  insert into public.job_events (job_id, type, actor_id, details)
  values (
    v_file.job_id,
    case when v_number = 1 then 'file.added' else 'file.version_added' end,
    v_version.uploaded_by,
    jsonb_build_object('category', v_file.category, 'version', v_number)
  );
  return true;
end;
$$;

-- Removes a pending upload, and the file with it when nothing else was ever uploaded to it.
create function private.discard_upload(p_version_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_file_id uuid;
begin
  perform private.set_audit_action('file.upload_discarded');
  delete from public.job_file_versions v
  where v.id = p_version_id and v.status = 'pending'
  returning v.file_id into v_file_id;
  if v_file_id is null then
    return;
  end if;
  delete from public.job_files f
  where f.id = v_file_id
    and not exists (select 1 from public.job_file_versions v where v.file_id = f.id);
end;
$$;

-- Uploads that were started more than a day ago and never confirmed (BUILD_PHASES 4.7).
-- Where the bytes did arrive the upload is completed, as the person meant it to be; where
-- they did not, the record is removed. Storage discards the unfinished bytes by itself
-- (an upload address is valid for 24 hours). Returns how many records it dealt with.
create function private.cleanup_unfinished_uploads() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select v.id
    from public.job_file_versions v
    where v.status = 'pending' and v.created_at < now() - interval '24 hours'
    order by v.created_at
    limit 200
  loop
    if not private.complete_upload(v_id) then
      perform private.discard_upload(v_id);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Triggers
-- ---------------------------------------------------------------------------------------

create trigger job_files_touch before update on public.job_files
  for each row execute function private.touch_updated_at();
create trigger job_files_created_by before insert on public.job_files
  for each row execute function private.stamp_created_by();

create trigger job_files_audit after insert or update or delete on public.job_files
  for each row execute function private.audit_row_change();
create trigger job_file_versions_audit
  after insert or update or delete on public.job_file_versions
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 4. What the application calls
-- ---------------------------------------------------------------------------------------

-- Step 1 of an upload. With p_file_id it is a new version of an existing STL file.
-- Returns where the browser must send the bytes.
create function public.start_file_upload(
  p_job_id uuid,
  p_category public.file_category,
  p_original_name text,
  p_size_bytes bigint,
  p_mime_type text default null,
  p_description text default null,
  p_file_id uuid default null
) returns table (version_id uuid, parent_file_id uuid, bucket_name text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_file public.job_files;
  v_name text;
  v_extension text;
  v_file_id uuid;
  v_version_id uuid := gen_random_uuid();
  v_path text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from public.jobs j where j.id = p_job_id;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.archived_at is not null then
    raise exception 'job_archived';
  end if;

  -- Only the last part of a path counts as the name.
  v_name := btrim(regexp_replace(coalesce(p_original_name, ''), '^.*[/\\]', ''));
  if v_name = '' or length(v_name) > 200 or v_name ~ '[[:cntrl:]]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.file_extension_allowed(p_category, v_extension) then
    raise exception 'file_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > private.setting_int('max_file_size_mb', 100)::bigint * 1024 * 1024 then
    raise exception 'file_too_large';
  end if;

  -- Uploads that were abandoned are tidied whenever a new one starts.
  perform private.cleanup_unfinished_uploads();

  perform private.set_audit_action('file.upload_started');
  if p_file_id is null then
    insert into public.job_files (job_id, clinic_id, category, name)
    values (v_job.id, v_job.clinic_id, p_category, v_name)
    returning id into v_file_id;
  else
    select * into v_file
    from public.job_files f
    where f.id = p_file_id and f.job_id = v_job.id
    for update;
    if not found then
      raise exception 'file_not_found';
    end if;
    if v_file.category <> 'stl' or p_category <> 'stl' then
      raise exception 'file_has_no_versions';
    end if;
    v_file_id := v_file.id;
  end if;

  v_path := v_job.clinic_id::text || '/' || v_job.id::text || '/' || v_version_id::text;
  insert into public.job_file_versions
    (id, file_id, description, original_name, extension, mime_type, size_bytes,
     storage_path, uploaded_by)
  values (
    v_version_id,
    v_file_id,
    private.blank_to_null(p_description),
    v_name,
    v_extension,
    nullif(left(btrim(coalesce(p_mime_type, '')), 150), ''),
    p_size_bytes,
    v_path,
    (select auth.uid())
  );

  return query select v_version_id, v_file_id, 'clinic-files'::text, v_path;
end;
$$;

-- Step 3 of an upload. Calling it again for a finished upload changes nothing.
create function public.finish_file_upload(p_version_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.file_upload_status;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from public.job_file_versions v where v.id = p_version_id;
  if not found then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' then
    return;
  end if;
  if not private.complete_upload(p_version_id) then
    raise exception 'upload_incomplete';
  end if;
end;
$$;

-- The person gave up on an upload. Returns true when the upload is gone. An upload whose
-- bytes have all arrived cannot be given up any more: it is finished instead, so that
-- nothing is left in Storage without a record, and the answer is false.
create function public.cancel_file_upload(p_version_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.file_upload_status;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from public.job_file_versions v where v.id = p_version_id;
  if not found then
    return true;
  end if;
  if v_status = 'ready' or private.complete_upload(p_version_id) then
    return false;
  end if;
  perform private.discard_upload(p_version_id);
  return true;
end;
$$;

-- "Podijeli s ordinacijom" (D8): shows a file to the dentists of the job's clinic, or hides
-- it from them again.
create function public.set_file_shared(p_file_id uuid, p_shared boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_file public.job_files;
  v_wanted public.file_visibility;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shared is null then
    raise exception 'value_required';
  end if;
  select * into v_file from public.job_files f where f.id = p_file_id for update;
  if not found then
    raise exception 'file_not_found';
  end if;

  v_wanted := case when p_shared then 'clinic' else 'private' end;
  if v_file.visibility = v_wanted then
    return;
  end if;

  perform private.set_audit_action(case when p_shared then 'file.shared' else 'file.unshared' end);
  update public.job_files f set visibility = v_wanted where f.id = v_file.id;
  perform private.add_job_event(
    v_file.job_id,
    case when p_shared then 'file.shared' else 'file.unshared' end,
    jsonb_build_object('category', v_file.category),
    false,
    false
  );
end;
$$;

-- "Konačna verzija": marks one version of an STL file as the final one, or takes the mark
-- away. Marking a version takes the mark from the version that had it.
create function public.set_final_version(p_version_id uuid, p_final boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_version public.job_file_versions;
  v_file public.job_files;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_final is null then
    raise exception 'value_required';
  end if;
  select * into v_version from public.job_file_versions v where v.id = p_version_id;
  if not found then
    raise exception 'file_not_found';
  end if;
  select * into v_file from public.job_files f where f.id = v_version.file_id for update;
  if v_file.category <> 'stl' then
    raise exception 'file_has_no_versions';
  end if;
  if v_version.status <> 'ready' then
    raise exception 'upload_incomplete';
  end if;
  -- Read again now that the file is locked: another request may have just changed it.
  select * into v_version from public.job_file_versions v where v.id = p_version_id;
  if v_version.is_final = p_final then
    return;
  end if;

  perform private.set_audit_action(
    case when p_final then 'file.final_marked' else 'file.final_unmarked' end
  );
  update public.job_file_versions v
  set is_final = false
  where v.file_id = v_file.id and v.is_final;
  if p_final then
    update public.job_file_versions v set is_final = true where v.id = v_version.id;
  end if;
  perform private.add_job_event(
    v_file.job_id,
    case when p_final then 'file.final_marked' else 'file.final_unmarked' end,
    jsonb_build_object('category', v_file.category, 'version', v_version.version),
    false,
    false
  );
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------------------------

alter table public.job_files enable row level security;
alter table public.job_file_versions enable row level security;

-- No policy for employees or the accountant on either table, and none for writing: every
-- change goes through the functions above.
create policy job_files_select_owner on public.job_files
  for select to authenticated
  using ((select private.is_owner()));
create policy job_files_select_dentist on public.job_files
  for select to authenticated
  using (visibility = 'clinic' and clinic_id = (select private.current_clinic_id()));

create policy job_file_versions_select_owner on public.job_file_versions
  for select to authenticated
  using ((select private.is_owner()));
create policy job_file_versions_select_dentist on public.job_file_versions
  for select to authenticated
  using (
    status = 'ready'
    and private.file_shared_with_clinic(file_id) = (select private.current_clinic_id())
  );

-- ---------------------------------------------------------------------------------------
-- 6. Storage: one private bucket and its two policies
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('clinic-files', 'clinic-files', false, 104857600)
on conflict (id) do nothing;

-- Writing: only where a pending upload of the caller points. There is no policy for
-- changing or deleting an object, so an uploaded version can never be replaced or removed
-- through the API; and none for anyone who is not signed in.
create policy clinic_files_insert_pending on storage.objects
  for insert to authenticated
  with check (bucket_id = 'clinic-files' and private.can_upload_object(bucket_id, name));

-- Reading, which is also what listing, downloading and making a download link need.
create policy clinic_files_select_permitted on storage.objects
  for select to authenticated
  using (bucket_id = 'clinic-files' and private.can_read_object(bucket_id, name));

-- ---------------------------------------------------------------------------------------
-- 7. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table public.job_files, public.job_file_versions from public, anon, authenticated;
grant select on table public.job_files, public.job_file_versions to authenticated;

revoke execute on function
  private.file_extension_allowed(public.file_category, text),
  private.file_shared_with_clinic(uuid),
  private.can_upload_object(text, text),
  private.can_read_object(text, text),
  private.complete_upload(uuid),
  private.discard_upload(uuid),
  private.cleanup_unfinished_uploads()
from public, anon, authenticated, service_role;

-- The three that policies call.
grant execute on function
  private.file_shared_with_clinic(uuid),
  private.can_upload_object(text, text),
  private.can_read_object(text, text)
to authenticated;

revoke execute on function
  public.start_file_upload(uuid, public.file_category, text, bigint, text, text, uuid),
  public.finish_file_upload(uuid),
  public.cancel_file_upload(uuid),
  public.set_file_shared(uuid, boolean),
  public.set_final_version(uuid, boolean)
from public, anon, authenticated, service_role;

grant execute on function
  public.start_file_upload(uuid, public.file_category, text, bigint, text, text, uuid),
  public.finish_file_upload(uuid),
  public.cancel_file_upload(uuid),
  public.set_file_shared(uuid, boolean),
  public.set_final_version(uuid, boolean)
to authenticated;
