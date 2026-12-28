-- Phase 4: dentist inquiries (SRS 4.1 Method A, 8.3, 8.4; BUILD_PHASES Phase 4).
--
-- A dentist sends an inquiry: a job with the status `inquiry`, a number of its own
-- (BUILD_PHASES 4.6: given at submission, kept if the inquiry is rejected) and no stages.
-- The owner then accepts it (the stages are copied from a template and the job starts),
-- rejects it with a reason, or asks for more information (D11). Until it is accepted the
-- clinic can correct it, add files to it and answer the laboratory's question.
--
-- What is new here:
--   * jobs.needs_info                the laboratory is waiting for the clinic's answer
--   * job_inquiry_messages           the question, the answer and the reason of a rejection
--   * job_files.from_clinic          a file the clinic uploaded: always visible to it (D8)
--   * submit_inquiry, update_inquiry, answer_inquiry_info       for dentists
--   * accept_inquiry, reject_inquiry, request_inquiry_info      for the owner
--   * job_history_for_dentist        a job's history without the names of laboratory staff
--   * the three upload functions now also serve a dentist, for an open inquiry of the
--     dentist's own clinic
--
-- Employees are not mentioned anywhere below, on purpose: an inquiry is not in production,
-- so the Phase 2 policies already hide it and everything that hangs off it from them, and
-- the new table has no policy for them at all.

-- ---------------------------------------------------------------------------------------
-- 1. Types, columns and the new table
-- ---------------------------------------------------------------------------------------

-- D11: the owner asked for more information and the clinic has not answered yet. The job
-- stays an inquiry; this only says whose turn it is.
alter table public.jobs add column needs_info boolean not null default false;
alter table public.jobs add constraint jobs_needs_info_only_open_inquiry
  check (not needs_info or (status = 'inquiry' and closed_at is null));

-- The owner's list of inquiries: the ones still waiting, oldest first.
create index jobs_open_inquiries_idx on public.jobs (created_at)
  where status = 'inquiry' and closed_at is null;

-- D8: what a dentist uploads is visible to their clinic, and the laboratory cannot hide a
-- clinic's own file from it.
alter table public.job_files add column from_clinic boolean not null default false;
alter table public.job_files add constraint job_files_clinic_upload_is_shared
  check (not from_clinic or visibility = 'clinic');

create type public.inquiry_message_kind as enum ('info_request', 'info_answer', 'rejection');

-- What the laboratory and the clinic tell each other about an inquiry before it becomes a
-- job in production. Not in `jobs`: an employee reads `jobs` once the job has started, and
-- a question or an answer can name the patient. The messages of a running job
-- (`external_comments`) arrive with Phase 7.
create table public.job_inquiry_messages (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  kind public.inquiry_message_kind not null,
  body text not null
    constraint job_inquiry_messages_body_length check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
create index job_inquiry_messages_job_idx on public.job_inquiry_messages (job_id, created_at);

comment on table public.job_inquiry_messages is
  'Information requests, answers and rejection reasons of an inquiry. Owner and the clinic''s dentists only. Append-only.';

-- ---------------------------------------------------------------------------------------
-- 2. Internal helpers
-- ---------------------------------------------------------------------------------------

-- The dentist record of the signed-in dentist, or null. The same conditions as
-- `private.current_clinic_id()`.
create function private.current_dentist_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.id
  from public.dentists d
  join public.profiles p on p.id = d.profile_id
  where d.profile_id = (select auth.uid())
    and d.is_active
    and p.status = 'active'
    and p.role = 'dentist'
$$;

-- "Today" for a deadline is the day in Zagreb (BUILD_PHASES 3.3).
create function private.today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- A notification that points at a job. The payload never holds patient data.
create function private.notify_owners_about_job(p_type text, p_job_id uuid, p_payload jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, p_job_id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
$$;

-- Tells the dentist a job is for, when that dentist has a login that is in use.
create function private.notify_job_dentist(p_type text, p_job_id uuid, p_payload jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, j.id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.jobs j
  join public.dentists d on d.id = j.dentist_id
  join public.profiles p on p.id = d.profile_id
  where j.id = p_job_id and d.is_active and p.status = 'active' and p.role = 'dentist'
$$;

-- A reason, a question or an answer: required, and not longer than the column allows.
create function private.inquiry_text(p_text text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
begin
  if v_text = '' then
    raise exception 'message_required';
  end if;
  if char_length(v_text) > 2000 then
    raise exception 'message_too_long';
  end if;
  return v_text;
end
$$;

-- Locks an inquiry for the owner and checks that it is still waiting for a decision. The
-- lock is what makes "accept" pressed twice (two tabs, a double tap) safe: the second call
-- waits here, then finds the inquiry already accepted and stops.
create function private.open_inquiry_for_owner(p_job_id uuid) returns public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.closed_at is not null or v_job.archived_at is not null then
    raise exception 'inquiry_closed';
  end if;
  if v_job.status <> 'inquiry' then
    raise exception 'inquiry_already_accepted';
  end if;
  return v_job;
end
$$;

-- The same for a dentist. An inquiry of another clinic is answered exactly like one that
-- does not exist.
create function private.open_inquiry_for_dentist(p_job_id uuid) returns public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  if not private.has_role('dentist') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found or v_job.clinic_id is distinct from private.current_clinic_id() then
    raise exception 'job_not_found';
  end if;
  if v_job.status <> 'inquiry' or v_job.closed_at is not null or v_job.archived_at is not null then
    raise exception 'inquiry_not_open';
  end if;
  return v_job;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Triggers
-- ---------------------------------------------------------------------------------------

create trigger job_inquiry_messages_created_by before insert on public.job_inquiry_messages
  for each row execute function private.stamp_created_by();
create trigger job_inquiry_messages_audit
  after insert or update or delete on public.job_inquiry_messages
  for each row execute function private.audit_row_change();

-- What was said stays said (BUILD_PHASES 3.3).
create trigger job_inquiry_messages_append_only
  before update or delete on public.job_inquiry_messages
  for each row execute function private.forbid_change();
create trigger job_inquiry_messages_no_truncate
  before truncate on public.job_inquiry_messages
  for each statement execute function private.forbid_change();

-- ---------------------------------------------------------------------------------------
-- 4. What a dentist calls
-- ---------------------------------------------------------------------------------------

-- Method A (SRS 4.1): a dentist sends an inquiry. The clinic and the dentist are read from
-- the account of the caller; nothing the browser sends can name another clinic.
create function public.submit_inquiry(
  p_work_type_id uuid,
  p_description text default null,
  p_requested_date date default null,
  p_patient_name text default null,
  p_patient_reference text default null,
  p_case_description text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_dentist public.dentists;
  v_clinic public.clinics;
  v_job_id uuid;
  v_number text;
begin
  if not private.has_role('dentist') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select d.* into v_dentist
  from public.dentists d
  where d.id = private.current_dentist_id();
  if not found then
    raise exception 'clinic_missing';
  end if;
  select c.* into v_clinic from public.clinics c where c.id = v_dentist.clinic_id;
  if not v_clinic.is_active then
    raise exception 'clinic_inactive';
  end if;

  if not exists (select 1 from public.work_types w where w.id = p_work_type_id and w.is_active) then
    raise exception 'work_type_not_found';
  end if;
  if p_requested_date < private.today() then
    raise exception 'date_in_past';
  end if;

  perform private.set_audit_action('inquiry.submitted');

  -- Last of the checks and first of the writes, as in create_job.
  v_number := private.job_number(private.next_counter('job'));

  insert into public.jobs (
    number, clinic_id, dentist_id, work_type_id, description, requested_date, status
  )
  values (
    v_number, v_dentist.clinic_id, v_dentist.id, p_work_type_id,
    private.blank_to_null(p_description), p_requested_date, 'inquiry'
  )
  returning id into v_job_id;

  insert into public.job_patient_data (job_id, patient_name, patient_reference, case_description)
  values (
    v_job_id,
    private.blank_to_null(p_patient_name),
    private.blank_to_null(p_patient_reference),
    private.blank_to_null(p_case_description)
  );

  -- Empty until the owner accepts the inquiry; the row exists so that update_job works on
  -- an inquiry exactly as on any other job.
  insert into public.job_lab_instructions (job_id, instruction) values (v_job_id, null);

  perform private.add_job_event(
    v_job_id, 'inquiry.submitted', jsonb_build_object('number', v_number), false, true
  );
  perform private.notify_owners_about_job(
    'inquiry_new', v_job_id,
    jsonb_build_object('number', v_number, 'clinic', v_clinic.name, 'dentist', v_dentist.full_name)
  );

  perform private.set_audit_action('');
  return v_job_id;
end
$$;

-- The clinic corrects an inquiry that has not been accepted yet. Every field is replaced by
-- what is sent, as in update_job. Any dentist of the clinic may do it (D4: they all see the
-- job); the history says who did.
create function public.update_inquiry(
  p_job_id uuid,
  p_work_type_id uuid,
  p_description text default null,
  p_requested_date date default null,
  p_patient_name text default null,
  p_patient_reference text default null,
  p_case_description text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_patient public.job_patient_data;
  v_fields text[] := '{}';
begin
  v_job := private.open_inquiry_for_dentist(p_job_id);

  if p_work_type_id is distinct from v_job.work_type_id and not exists (
    select 1 from public.work_types w where w.id = p_work_type_id and w.is_active
  ) then
    raise exception 'work_type_not_found';
  end if;
  -- A date that was fine when the inquiry was sent may stay; a new one must not be past.
  if p_requested_date is distinct from v_job.requested_date
     and p_requested_date < private.today() then
    raise exception 'date_in_past';
  end if;

  select * into v_patient from public.job_patient_data where job_id = p_job_id for update;

  -- Names of what changed, for the history. Values are not copied there.
  if p_work_type_id is distinct from v_job.work_type_id then
    v_fields := array_append(v_fields, 'work_type');
  end if;
  if private.blank_to_null(p_description) is distinct from v_job.description then
    v_fields := array_append(v_fields, 'description');
  end if;
  if p_requested_date is distinct from v_job.requested_date then
    v_fields := array_append(v_fields, 'requested_date');
  end if;
  if private.blank_to_null(p_patient_name) is distinct from v_patient.patient_name
     or private.blank_to_null(p_patient_reference) is distinct from v_patient.patient_reference
     or private.blank_to_null(p_case_description) is distinct from v_patient.case_description then
    v_fields := array_append(v_fields, 'patient');
  end if;

  if cardinality(v_fields) = 0 then
    return;
  end if;

  perform private.set_audit_action('inquiry.updated');

  update public.jobs
  set work_type_id = p_work_type_id,
      description = private.blank_to_null(p_description),
      requested_date = p_requested_date
  where id = p_job_id;

  update public.job_patient_data
  set patient_name = private.blank_to_null(p_patient_name),
      patient_reference = private.blank_to_null(p_patient_reference),
      case_description = private.blank_to_null(p_case_description)
  where job_id = p_job_id;

  perform private.add_job_event(
    p_job_id, 'inquiry.updated', jsonb_build_object('fields', to_jsonb(v_fields)), false, true
  );

  perform private.set_audit_action('');
end
$$;

-- The clinic answers the laboratory's question. The inquiry is the owner's turn again.
create function public.answer_inquiry_info(p_job_id uuid, p_message text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_text text;
  v_clinic_name text;
  v_dentist_name text;
begin
  v_job := private.open_inquiry_for_dentist(p_job_id);
  if not v_job.needs_info then
    raise exception 'info_not_requested';
  end if;
  v_text := private.inquiry_text(p_message);

  perform private.set_audit_action('inquiry.info_answered');

  update public.jobs set needs_info = false where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'info_answer', v_text);

  select c.name into v_clinic_name from public.clinics c where c.id = v_job.clinic_id;
  select d.full_name into v_dentist_name
  from public.dentists d where d.id = private.current_dentist_id();

  perform private.add_job_event(p_job_id, 'inquiry.info_answered', '{}'::jsonb, false, true);
  perform private.notify_owners_about_job(
    'inquiry_info_answered', p_job_id,
    jsonb_build_object('number', v_job.number, 'clinic', v_clinic_name, 'dentist', v_dentist_name)
  );

  perform private.set_audit_action('');
end
$$;

-- A job's history as a dentist may see it (D5, D6): only the entries marked for dentists,
-- and nobody from the laboratory by name. `actor_name` is filled only when the entry was
-- made by a dentist of the same clinic; `by_laboratory` says the rest was the laboratory.
create function public.job_history_for_dentist(p_job_id uuid)
returns table (
  id uuid,
  type text,
  details jsonb,
  by_laboratory boolean,
  actor_name text,
  created_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.type, e.details, d.id is null, d.full_name, e.created_at
  from public.job_events e
  join public.jobs j on j.id = e.job_id
  left join public.dentists d on d.profile_id = e.actor_id and d.clinic_id = j.clinic_id
  where e.job_id = p_job_id
    and e.visible_to_dentist
    and j.clinic_id = private.current_clinic_id()
  order by e.created_at desc, e.id
$$;

-- ---------------------------------------------------------------------------------------
-- 5. What the owner calls
-- ---------------------------------------------------------------------------------------

-- The inquiry becomes a job in production: the stages are copied from the template and the
-- first one becomes active, exactly as in create_job. Calling it a second time changes
-- nothing and says so.
create function public.accept_inquiry(
  p_job_id uuid,
  p_template_id uuid,
  p_expected_date date default null,
  p_priority public.job_priority default 'normal',
  p_lab_instruction text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_first_name text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);

  if not exists (
    select 1 from public.production_templates t where t.id = p_template_id and t.is_active
  ) then
    raise exception 'template_not_found';
  end if;
  select s.name into v_first_name
  from public.template_stages s
  where s.template_id = p_template_id
  order by s.sequence
  limit 1;
  if v_first_name is null then
    raise exception 'template_empty';
  end if;

  perform private.set_audit_action('inquiry.accepted');

  update public.jobs
  set status = 'started',
      template_id = p_template_id,
      expected_date = p_expected_date,
      priority = coalesce(p_priority, 'normal'),
      needs_info = false,
      current_stage_name = v_first_name
  where id = p_job_id;

  insert into public.job_lab_instructions (job_id, instruction)
  values (p_job_id, private.blank_to_null(p_lab_instruction))
  on conflict (job_id) do update set instruction = excluded.instruction;

  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    p_job_id,
    1,
    row_number() over (order by s.sequence)::integer,
    s.name,
    s.description,
    s.kind,
    case
      when row_number() over (order by s.sequence) > 1 then 'pending'
      when s.kind = 'prototype_approval' then 'awaiting_owner'
      else 'available'
    end::public.stage_status
  from public.template_stages s
  where s.template_id = p_template_id;

  -- From here on employees see the job, and this is where its history starts for them.
  perform private.add_job_event(
    p_job_id, 'inquiry.accepted', jsonb_build_object('number', v_job.number), true, true
  );
  perform private.notify_job_dentist(
    'inquiry_accepted', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$$;

-- The laboratory will not take the work. The inquiry is closed, keeps its number (D10,
-- BUILD_PHASES 4.6) and the clinic is told why.
create function public.reject_inquiry(p_job_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_text text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);
  v_text := private.inquiry_text(p_reason);

  perform private.set_audit_action('inquiry.rejected');

  update public.jobs
  set closed_reason = 'rejected', closed_at = now(), needs_info = false
  where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'rejection', v_text);

  perform private.add_job_event(p_job_id, 'inquiry.rejected', '{}'::jsonb, false, true);
  perform private.notify_job_dentist(
    'inquiry_rejected', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$$;

-- D11: the owner needs to know more before deciding. The inquiry stays an inquiry and is
-- marked as waiting for the clinic.
create function public.request_inquiry_info(p_job_id uuid, p_message text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_text text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);
  v_text := private.inquiry_text(p_message);

  perform private.set_audit_action('inquiry.info_requested');

  update public.jobs set needs_info = true where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'info_request', v_text);

  perform private.add_job_event(p_job_id, 'inquiry.info_requested', '{}'::jsonb, false, true);
  perform private.notify_job_dentist(
    'inquiry_info_requested', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Uploads: a dentist adds files to an open inquiry of their own clinic (D8)
-- ---------------------------------------------------------------------------------------
-- The three functions of the files migration are replaced by versions that also serve a
-- dentist. For the owner nothing changes. Storage needs no new policy: it already lets a
-- signed-in user write only where a pending upload of their own points, and lets a dentist
-- read the finished uploads of files shared with their clinic.

create or replace function public.start_file_upload(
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
  v_from_clinic boolean := false;
begin
  if private.has_role('dentist') then
    v_from_clinic := true;
  elsif not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from public.jobs j where j.id = p_job_id;
  -- A job of another clinic is answered exactly like one that does not exist.
  if not found
     or (v_from_clinic and v_job.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'job_not_found';
  end if;
  if v_job.archived_at is not null then
    raise exception 'job_archived';
  end if;
  -- The clinic adds files while its inquiry is waiting, not to a job in production.
  if v_from_clinic and (v_job.status <> 'inquiry' or v_job.closed_at is not null) then
    raise exception 'inquiry_not_open';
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
    insert into public.job_files (job_id, clinic_id, category, name, visibility, from_clinic)
    values (
      v_job.id, v_job.clinic_id, p_category, v_name,
      case when v_from_clinic then 'clinic' else 'private' end::public.file_visibility,
      v_from_clinic
    )
    returning id into v_file_id;
  else
    select * into v_file
    from public.job_files f
    where f.id = p_file_id and f.job_id = v_job.id
    for update;
    -- A dentist adds a version only to a file that came from the clinic.
    if not found or (v_from_clinic and not v_file.from_clinic) then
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

-- Whether the caller may finish or give up this upload: the owner any, a dentist only an
-- upload of their own, and only while they still belong to the clinic of the file.
create function private.may_settle_upload(p_version_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() or exists (
    select 1
    from public.job_file_versions v
    join public.job_files f on f.id = v.file_id
    where v.id = p_version_id
      and v.uploaded_by = (select auth.uid())
      and f.clinic_id = private.current_clinic_id()
  )
$$;

-- Step 3 of an upload. Calling it again for a finished upload changes nothing. An upload
-- that was started while the inquiry was open is finished even if the inquiry has been
-- accepted in the meantime: its bytes are in Storage and must not be left without a record.
create or replace function public.finish_file_upload(p_version_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.file_upload_status;
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from public.job_file_versions v where v.id = p_version_id;
  if not found or not private.may_settle_upload(p_version_id) then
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

-- The person gave up on an upload. Returns true when the upload is gone, false when every
-- byte had already arrived and the upload was finished instead.
create or replace function public.cancel_file_upload(p_version_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.file_upload_status;
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from public.job_file_versions v where v.id = p_version_id;
  if not found then
    return true;
  end if;
  if not private.may_settle_upload(p_version_id) then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' or private.complete_upload(p_version_id) then
    return false;
  end if;
  perform private.discard_upload(p_version_id);
  return true;
end;
$$;

-- "Podijeli s ordinacijom" (D8). New here: a file the clinic uploaded itself cannot be
-- hidden from the clinic.
create or replace function public.set_file_shared(p_file_id uuid, p_shared boolean) returns void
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
  if v_file.from_clinic then
    raise exception 'file_from_clinic';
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

-- ---------------------------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------------------------

alter table public.job_inquiry_messages enable row level security;

-- The owner and the dentists of the job's clinic. No policy for employees or the
-- accountant, and none for writing: every message is written by a function above.
create policy job_inquiry_messages_select_owner on public.job_inquiry_messages
  for select to authenticated
  using ((select private.is_owner()));
create policy job_inquiry_messages_select_dentist on public.job_inquiry_messages
  for select to authenticated
  using (private.job_clinic_id(job_id) = (select private.current_clinic_id()));

-- ---------------------------------------------------------------------------------------
-- 8. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table public.job_inquiry_messages from public, anon, authenticated, service_role;
grant select on table public.job_inquiry_messages to authenticated;

revoke execute on function
  private.current_dentist_id(),
  private.today(),
  private.notify_owners_about_job(text, uuid, jsonb),
  private.notify_job_dentist(text, uuid, jsonb),
  private.inquiry_text(text),
  private.open_inquiry_for_owner(uuid),
  private.open_inquiry_for_dentist(uuid),
  private.may_settle_upload(uuid)
from public, anon, authenticated, service_role;

revoke execute on function
  public.submit_inquiry(uuid, text, date, text, text, text),
  public.update_inquiry(uuid, uuid, text, date, text, text, text),
  public.answer_inquiry_info(uuid, text),
  public.job_history_for_dentist(uuid),
  public.accept_inquiry(uuid, uuid, date, public.job_priority, text),
  public.reject_inquiry(uuid, text),
  public.request_inquiry_info(uuid, text)
from public, anon, authenticated, service_role;

grant execute on function
  public.submit_inquiry(uuid, text, date, text, text, text),
  public.update_inquiry(uuid, uuid, text, date, text, text, text),
  public.answer_inquiry_info(uuid, text),
  public.job_history_for_dentist(uuid),
  public.accept_inquiry(uuid, uuid, date, public.job_priority, text),
  public.reject_inquiry(uuid, text),
  public.request_inquiry_info(uuid, text)
to authenticated;
