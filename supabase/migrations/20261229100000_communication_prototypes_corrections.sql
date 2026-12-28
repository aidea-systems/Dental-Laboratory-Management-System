-- Phase 7: communication, prototypes and corrections
-- (SRS 9, 10, 15.2, 15.3; BUILD_PHASES 4.1, 4.2, 4.4, 4.7, 4.8; D3, D5, D15 to D18).
--
-- What is new:
--   * two comment threads per job, in two tables with separate policies: the external one
--     (owner and the clinic's dentists) and the internal one (owner and employees). Each
--     has its own function for sending, so nothing can be sent "to the other side" by a
--     wrong argument;
--   * who has read a thread up to where (`comment_reads`), for the unread marks;
--   * the approval of a prototype: the owner marks it ready, the dentist approves or asks
--     for a correction, and the owner can record either on the dentist's behalf (D15);
--   * correction requests (BUILD_PHASES 4.4): the job becomes `correction`, the active
--     stage is paused (D16), and the owner returns the job to production or declines.
--     Finished stages are never reopened: a return creates new rows with a higher round
--     (D17). Several requests can be open at once; the job leaves `correction` when the
--     last one is handled;
--   * the owner's instruction for employees (D3) in a table of its own, because a dentist
--     reads the clinic's correction requests and must not read the instruction;
--   * internal files (SRS 10.2) in a third private bucket, `internal-files`;
--   * a dentist may add files to a job while a correction request on it is open.
--
-- Dentists never read `internal_comments`, `correction_instructions` or `internal_files`;
-- employees never read `external_comments`, `prototype_reviews` or `correction_requests`.

-- ---------------------------------------------------------------------------------------
-- 1. Types, columns and tables
-- ---------------------------------------------------------------------------------------

-- How a decision of a dentist reached the laboratory. `portal`: the dentist entered it.
-- Anything else was entered by the owner on the dentist's behalf (D15).
create type public.decision_source as enum ('portal', 'phone', 'email', 'in_person');

create type public.review_result as enum ('pending', 'approved', 'correction_requested');

create type public.correction_status as enum ('open', 'returned', 'declined');

create type public.comment_channel as enum ('external', 'internal');

-- What a paused stage was before the correction arrived, so that it can go back to it.
alter table public.job_stages add column paused_from public.stage_status;
alter table public.job_stages add constraint job_stages_paused_remembers
  check ((status = 'paused') = (paused_from is not null));
alter table public.job_stages add constraint job_stages_paused_from_known
  check (paused_from is null or paused_from in ('available', 'in_progress', 'awaiting_owner'));
alter table public.job_stages add constraint job_stages_paused_assignee
  check (
    paused_from is null
    or (paused_from = 'in_progress') = (assignee_id is not null)
  );

-- What a job in `correction` goes back to when every request is handled.
alter table public.jobs add column correction_from public.job_status;
alter table public.jobs add constraint jobs_correction_remembers
  check ((status = 'correction') = (correction_from is not null));
alter table public.jobs add constraint jobs_correction_from_known
  check (correction_from is null or correction_from in ('started', 'done'));

-- The external thread: the laboratory and the clinic (SRS 10.1).
create table public.external_comments (
  id uuid primary key default gen_random_uuid(),
  -- The order of the thread, and what "read up to here" points at.
  seq bigint generated always as identity,
  job_id uuid not null,
  clinic_id uuid not null references public.clinics (id),
  body text not null
    constraint external_comments_body_length check (char_length(btrim(body)) between 1 and 4000),
  from_laboratory boolean not null,
  author_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint external_comments_job_in_clinic
    foreign key (job_id, clinic_id) references public.jobs (id, clinic_id)
);
create index external_comments_job_idx on public.external_comments (job_id, seq);

comment on table public.external_comments is
  'Messages between the laboratory and the clinic. Owner and the clinic''s dentists; never employees. Append-only.';

-- The internal thread: the owner and the employees (SRS 10.2).
create table public.internal_comments (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  job_id uuid not null references public.jobs (id),
  body text not null
    constraint internal_comments_body_length check (char_length(btrim(body)) between 1 and 4000),
  author_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
create index internal_comments_job_idx on public.internal_comments (job_id, seq);

comment on table public.internal_comments is
  'Notes inside the laboratory. Owner, and employees while the job is in production; never dentists. Append-only.';

-- Up to which message a person has read a thread. A row is the person's own.
create table public.comment_reads (
  profile_id uuid not null references public.profiles (id),
  job_id uuid not null references public.jobs (id),
  channel public.comment_channel not null,
  last_seq bigint not null default 0,
  read_at timestamptz not null default now(),
  primary key (profile_id, job_id, channel)
);

-- One round of approval of a prototype (SRS 9.1, 9.2).
create table public.prototype_reviews (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  clinic_id uuid not null references public.clinics (id),
  stage_id uuid not null references public.job_stages (id),
  -- The first, second, third review of this job.
  round integer not null constraint prototype_reviews_round_positive check (round >= 1),
  -- What the laboratory wrote to the dentist with it.
  note text constraint prototype_reviews_note_length check (char_length(note) <= 2000),
  result public.review_result not null default 'pending',
  requested_at timestamptz not null default now(),
  requested_by uuid references public.profiles (id),
  decided_at timestamptz,
  -- Who entered the decision: the dentist, or the owner on the dentist's behalf.
  decided_by uuid references public.profiles (id),
  -- Whose decision it is.
  dentist_id uuid references public.dentists (id),
  source public.decision_source,
  correction_id uuid,
  constraint prototype_reviews_job_in_clinic
    foreign key (job_id, clinic_id) references public.jobs (id, clinic_id),
  constraint prototype_reviews_round_key unique (job_id, round),
  constraint prototype_reviews_decided_together check (
    (result = 'pending') = (decided_at is null)
    and (result = 'pending') = (source is null)
    and (result = 'pending') = (decided_by is null)
  ),
  constraint prototype_reviews_correction_linked
    check ((result = 'correction_requested') = (correction_id is not null))
);
create unique index prototype_reviews_one_pending_idx on public.prototype_reviews (job_id)
  where result = 'pending';
create index prototype_reviews_job_idx on public.prototype_reviews (job_id, round);

comment on table public.prototype_reviews is
  'Approval rounds of a prototype. Owner and the clinic''s dentists. Changed only through functions.';

-- A correction the clinic asked for (SRS 9.3, BUILD_PHASES 4.4).
create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  clinic_id uuid not null references public.clinics (id),
  description text not null
    constraint correction_requests_description_length
    check (char_length(btrim(description)) between 1 and 4000),
  status public.correction_status not null default 'open',
  source public.decision_source not null,
  -- Whose request it is, and who entered it (the owner, when on the dentist's behalf).
  dentist_id uuid not null references public.dentists (id),
  requested_by uuid not null references public.profiles (id),
  -- Made by the form: the same request arriving twice is recorded once.
  request_key uuid not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id),
  -- What the laboratory tells the clinic when it declines.
  decline_reason text
    constraint correction_requests_reason_length check (char_length(decline_reason) <= 2000),
  constraint correction_requests_job_in_clinic
    foreign key (job_id, clinic_id) references public.jobs (id, clinic_id),
  constraint correction_requests_key unique (requested_by, request_key),
  constraint correction_requests_resolved_together
    check ((status = 'open') = (resolved_at is null)),
  constraint correction_requests_declined_has_reason
    check ((status = 'declined') = (decline_reason is not null))
);
create index correction_requests_job_idx on public.correction_requests (job_id, created_at);
create index correction_requests_open_idx on public.correction_requests (created_at)
  where status = 'open';

comment on table public.correction_requests is
  'Corrections asked for by a clinic. Owner and the clinic''s dentists; never employees. Changed only through functions.';

alter table public.prototype_reviews
  add constraint prototype_reviews_correction_fkey
  foreign key (correction_id) references public.correction_requests (id);

-- D3: what the employees are told to fix. Not a column of `correction_requests`: a dentist
-- reads those rows, and Row Level Security hides rows, not columns.
create table public.correction_instructions (
  id uuid primary key default gen_random_uuid(),
  -- One instruction per request.
  correction_id uuid not null unique references public.correction_requests (id),
  job_id uuid not null references public.jobs (id),
  -- The stage the work continues at.
  stage_id uuid not null references public.job_stages (id),
  instruction text not null
    constraint correction_instructions_length
    check (char_length(btrim(instruction)) between 1 and 4000),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
create index correction_instructions_job_idx on public.correction_instructions (job_id);

comment on table public.correction_instructions is
  'The owner''s instruction for employees when a correction returns to production (D3). Owner and employees; never dentists.';

-- Files of the laboratory's own (SRS 10.2). The same three steps as every other file.
create table public.internal_files (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  original_name text not null
    constraint internal_files_name_length check (char_length(original_name) between 1 and 200),
  extension text not null
    constraint internal_files_extension_format check (extension ~ '^[a-z0-9]{1,10}$'),
  size_bytes bigint not null constraint internal_files_size_positive check (size_bytes > 0),
  mime_type text,
  bucket text not null default 'internal-files',
  -- Ids only: {job}/{file}.
  storage_path text not null unique
    constraint internal_files_path_format
    check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  status public.file_upload_status not null default 'pending',
  uploaded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint internal_files_ready_together
    check ((status = 'ready') = (completed_at is not null))
);
create index internal_files_job_idx on public.internal_files (job_id, created_at);
create index internal_files_pending_idx on public.internal_files (created_at)
  where status = 'pending';

comment on table public.internal_files is
  'Files of the laboratory''s own. Owner, and employees while the job is in production; never dentists.';

-- ---------------------------------------------------------------------------------------
-- 2. Triggers
-- ---------------------------------------------------------------------------------------

create trigger external_comments_append_only
  before update or delete on public.external_comments
  for each row execute function private.forbid_change();
create trigger external_comments_no_truncate
  before truncate on public.external_comments
  for each statement execute function private.forbid_change();

create trigger internal_comments_append_only
  before update or delete on public.internal_comments
  for each row execute function private.forbid_change();
create trigger internal_comments_no_truncate
  before truncate on public.internal_comments
  for each statement execute function private.forbid_change();

create trigger prototype_reviews_audit
  after insert or update or delete on public.prototype_reviews
  for each row execute function private.audit_row_change();

create trigger correction_requests_audit
  after insert or update or delete on public.correction_requests
  for each row execute function private.audit_row_change();

create trigger correction_instructions_created_by before insert on public.correction_instructions
  for each row execute function private.stamp_created_by();
create trigger correction_instructions_audit
  after insert or update or delete on public.correction_instructions
  for each row execute function private.audit_row_change();
create trigger correction_instructions_append_only
  before update or delete on public.correction_instructions
  for each row execute function private.forbid_change();
create trigger correction_instructions_no_truncate
  before truncate on public.correction_instructions
  for each statement execute function private.forbid_change();

create trigger internal_files_audit
  after insert or update or delete on public.internal_files
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 3. Internal helpers
-- ---------------------------------------------------------------------------------------

-- A message, a description, an instruction or an explanation: required, and not longer
-- than its column allows.
create function private.required_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
begin
  if v_text = '' then
    raise exception 'message_required';
  end if;
  if char_length(v_text) > p_max then
    raise exception 'message_too_long';
  end if;
  return v_text;
end
$$;

-- Where a decision came from. A dentist enters their own and names no source; the owner
-- enters one on the dentist's behalf and must say how it arrived (D15).
create function private.decision_source(p_source public.decision_source)
returns public.decision_source
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.is_owner() then
    if p_source is null or p_source = 'portal' then
      raise exception 'source_required';
    end if;
    return p_source;
  end if;
  if private.current_dentist_id() is null or p_source is not null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return 'portal';
end
$$;

-- A job for the two sides of the external channel, locked: the owner any job, a dentist a
-- job of their own clinic. A job of another clinic is answered exactly like one that does
-- not exist.
create function private.lock_job_for_clinic_side(p_job_id uuid) returns public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_owner boolean := private.is_owner();
begin
  if not (v_owner or private.current_dentist_id() is not null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found
     or (not v_owner and v_job.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'job_not_found';
  end if;
  return v_job;
end
$$;

-- Messages, files of the laboratory and corrections belong to a job that exists as a job:
-- not to an inquiry, not to a rejected or cancelled one, not to an archived one.
create function private.check_job_open(p_job public.jobs) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_job.archived_at is not null then
    raise exception 'job_archived';
  end if;
  if p_job.status = 'inquiry' or p_job.closed_at is not null then
    raise exception 'job_not_open';
  end if;
end
$$;

-- Records that the caller has read a thread up to its last message.
create function private.mark_comments_read(p_job_id uuid, p_channel public.comment_channel)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_last bigint;
begin
  if p_channel = 'external' then
    select coalesce(max(c.seq), 0) into v_last
    from public.external_comments c where c.job_id = p_job_id;
  else
    select coalesce(max(c.seq), 0) into v_last
    from public.internal_comments c where c.job_id = p_job_id;
  end if;
  insert into public.comment_reads (profile_id, job_id, channel, last_seq, read_at)
  values ((select auth.uid()), p_job_id, p_channel, v_last, now())
  on conflict (profile_id, job_id, channel) do update
  set last_seq = greatest(public.comment_reads.last_seq, excluded.last_seq), read_at = now();
end
$$;

-- The person a job's active stage is with, if anybody: in work, or paused in their hands.
create function private.active_stage_assignee(p_job_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select s.assignee_id
  from public.job_stages s
  where s.job_id = p_job_id and s.status in ('in_progress', 'paused')
$$;

-- Storage asks these two for every object of the `internal-files` bucket.
create function private.can_upload_internal_file(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (
    select 1
    from public.internal_files f
    where f.bucket = p_bucket
      and f.storage_path = p_name
      and f.status = 'pending'
      and f.uploaded_by = (select auth.uid())
  )
$$;

create function private.can_read_internal_file(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.internal_files f
    where f.bucket = p_bucket
      and f.storage_path = p_name
      and (
        private.is_owner()
        or (
          f.status = 'ready'
          and private.has_role('employee')
          and private.job_in_production(f.job_id)
        )
      )
  )
$$;

-- ---------------------------------------------------------------------------------------
-- 4. The two threads
-- ---------------------------------------------------------------------------------------

-- "Pošalji doktoru" for the owner, "Pošalji laboratoriju" for a dentist. There is no
-- argument that could turn this into an internal note.
create function public.send_external_comment(p_job_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_body text;
  v_id uuid;
  v_from_laboratory boolean := private.is_owner();
begin
  v_job := private.lock_job_for_clinic_side(p_job_id);
  perform private.check_job_open(v_job);
  v_body := private.required_text(p_body, 4000);

  insert into public.external_comments (job_id, clinic_id, body, from_laboratory, author_id)
  values (v_job.id, v_job.clinic_id, v_body, v_from_laboratory, (select auth.uid()))
  returning id into v_id;
  perform private.mark_comments_read(v_job.id, 'external');

  -- The notification names the job, never the text: a message can hold a patient's name.
  if v_from_laboratory then
    perform private.notify_job_dentist(
      'laboratory_comment', v_job.id, jsonb_build_object('number', v_job.number)
    );
  else
    perform private.notify_owners_about_job(
      'clinic_comment', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'clinic', (select c.name from public.clinics c where c.id = v_job.clinic_id),
        'dentist', (
          select d.full_name from public.dentists d where d.id = private.current_dentist_id()
        )
      )
    );
  end if;
  return v_id;
end
$$;

-- "Pošalji zaposlenicima" for the owner, a note for the laboratory for an employee.
create function public.send_internal_comment(p_job_id uuid, p_body text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_job public.jobs;
  v_body text;
  v_id uuid;
  v_assignee uuid;
  v_payload jsonb;
begin
  if not (v_owner or private.has_role('employee')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  -- To an employee a job that is not in production does not exist.
  if not found or (not v_owner and not private.job_in_production(p_job_id)) then
    raise exception 'job_not_found';
  end if;
  perform private.check_job_open(v_job);
  v_body := private.required_text(p_body, 4000);

  insert into public.internal_comments (job_id, body, author_id)
  values (v_job.id, v_body, v_me)
  returning id into v_id;
  perform private.mark_comments_read(v_job.id, 'internal');

  v_payload := jsonb_build_object('number', v_job.number, 'from', private.profile_name(v_me));
  if not v_owner then
    perform private.notify_owners_about_job('internal_comment', v_job.id, v_payload);
  end if;
  v_assignee := private.active_stage_assignee(v_job.id);
  if v_assignee is not null and v_assignee <> v_me then
    perform private.notify_about_job(v_assignee, 'internal_comment', v_job.id, v_payload);
  end if;
  return v_id;
end
$$;

create function public.mark_external_comments_read(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.jobs j
    where j.id = p_job_id
      and (private.is_owner() or j.clinic_id = private.current_clinic_id())
  ) then
    raise exception 'job_not_found';
  end if;
  perform private.mark_comments_read(p_job_id, 'external');
end
$$;

create function public.mark_internal_comments_read(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not (
    (private.is_owner() and exists (select 1 from public.jobs j where j.id = p_job_id))
    or (private.has_role('employee') and private.job_in_production(p_job_id))
  ) then
    raise exception 'job_not_found';
  end if;
  perform private.mark_comments_read(p_job_id, 'internal');
end
$$;

-- "Poruke": every job that has an external thread, the one with the newest message first,
-- with how many messages of the other side the caller has not read. It runs with the
-- caller's own rights, so Row Level Security decides which jobs and messages it sees: an
-- employee gets nothing.
create function public.external_conversations()
returns table (
  job_id uuid,
  job_number text,
  last_body text,
  last_from_laboratory boolean,
  last_at timestamptz,
  unread_count bigint
)
language sql stable security invoker set search_path = ''
as $$
  select
    j.id,
    j.number,
    l.body,
    l.from_laboratory,
    l.created_at,
    (
      select count(*)
      from public.external_comments c
      where c.job_id = j.id
        and c.author_id <> (select auth.uid())
        and c.seq > coalesce(r.last_seq, 0)
    )
  from public.jobs j
  join lateral (
    select c.body, c.from_laboratory, c.created_at, c.seq
    from public.external_comments c
    where c.job_id = j.id
    order by c.seq desc
    limit 1
  ) l on true
  left join public.comment_reads r
    on r.job_id = j.id and r.channel = 'external' and r.profile_id = (select auth.uid())
  order by l.seq desc
  limit 200
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Approval of a prototype (SRS 9.1, 9.2; BUILD_PHASES 4.2, 4.3)
-- ---------------------------------------------------------------------------------------

-- The owner says the prototype is ready: the approval stage now waits for the dentist.
create function public.mark_prototype_ready(p_stage_id uuid, p_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_stage public.job_stages;
  v_note text;
  v_round integer;
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_note := private.short_text(p_note, 2000);
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from public.job_stages s where s.id = p_stage_id for update;
  if v_stage.kind <> 'prototype_approval' or v_stage.status <> 'awaiting_owner' then
    raise exception 'stage_not_awaiting_owner';
  end if;

  select count(*) + 1 into v_round from public.prototype_reviews r where r.job_id = v_job.id;

  perform private.set_audit_action('prototype.ready');
  update public.job_stages set status = 'awaiting_dentist' where id = p_stage_id;
  insert into public.prototype_reviews (job_id, clinic_id, stage_id, round, note, requested_by)
  values (v_job.id, v_job.clinic_id, p_stage_id, v_round, v_note, (select auth.uid()))
  returning id into v_id;

  perform private.add_job_event(
    v_job.id, 'prototype.ready', jsonb_build_object('stage', v_stage.name), true, true
  );
  perform private.notify_job_dentist(
    'prototype_ready', v_job.id, jsonb_build_object('number', v_job.number)
  );
  perform private.set_audit_action('');
  return v_id;
end
$$;

-- "Odobri prototip": by a dentist of the clinic, or by the owner on the dentist's behalf
-- with the way the approval arrived (D15). The approval stage is completed and the stage
-- after it opens (BUILD_PHASES 4.3). Approving twice changes nothing the second time.
create function public.approve_prototype(
  p_review_id uuid,
  p_source public.decision_source default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_source public.decision_source := private.decision_source(p_source);
  v_review public.prototype_reviews;
  v_job public.jobs;
  v_stage public.job_stages;
  v_next public.job_stages;
begin
  select * into v_review from public.prototype_reviews r where r.id = p_review_id;
  if not found
     or (not v_owner and v_review.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'review_not_found';
  end if;
  select * into v_job from public.jobs j where j.id = v_review.job_id for update;
  select * into v_review from public.prototype_reviews r where r.id = p_review_id for update;

  if v_review.result = 'approved' then
    return;
  end if;
  select * into v_stage from public.job_stages s where s.id = v_review.stage_id for update;
  if v_review.result <> 'pending' or v_stage.status <> 'awaiting_dentist' then
    raise exception 'review_not_pending';
  end if;
  if v_job.status <> 'started' or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;

  perform private.set_audit_action('prototype.approved');
  update public.prototype_reviews
  set result = 'approved', decided_at = now(), decided_by = v_me, source = v_source,
      dentist_id = coalesce(private.current_dentist_id(), v_job.dentist_id)
  where id = p_review_id;

  -- The finished stage first: a job has one active stage at most.
  update public.job_stages set status = 'completed', completed_at = now() where id = v_stage.id;

  select * into v_next
  from public.job_stages s
  where s.job_id = v_job.id
    and s.round = v_stage.round
    and s.sequence > v_stage.sequence
    and s.status = 'pending'
  order by s.sequence
  limit 1;

  if v_next.id is null then
    update public.jobs
    set status = 'done', completed_at = now(), current_stage_name = null
    where id = v_job.id;
  else
    update public.job_stages
    set status = case when v_next.kind = 'prototype_approval' then 'awaiting_owner'
                      else 'available' end::public.stage_status
    where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;
  end if;

  perform private.add_job_event(
    v_job.id, 'prototype.approved',
    jsonb_build_object('stage', v_stage.name, 'next', v_next.name, 'source', v_source),
    true, true
  );
  if v_next.id is null then
    perform private.add_job_event(v_job.id, 'job.completed', '{}'::jsonb, true, true);
  end if;
  if not v_owner then
    perform private.notify_owners_about_job(
      'prototype_approved', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'dentist', (
          select d.full_name from public.dentists d where d.id = private.current_dentist_id()
        )
      )
    );
  end if;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Corrections (SRS 9.3; BUILD_PHASES 4.4)
-- ---------------------------------------------------------------------------------------

-- "Zatraži korekciju": by a dentist of the clinic, or by the owner on the dentist's behalf
-- (D15). Possible while the job is in production and after it is done, until it is
-- archived (D18).
--
-- The first open request puts the job into `correction` and pauses the stage that is on
-- turn (D16); a review of a prototype that was waiting is closed as "correction requested"
-- (4.4, point 5). A request that arrives while another is open is added to the list.
create function public.request_correction(
  p_job_id uuid,
  p_description text,
  p_request_key uuid,
  p_source public.decision_source default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_source public.decision_source := private.decision_source(p_source);
  v_dentist uuid := private.current_dentist_id();
  v_job public.jobs;
  v_description text;
  v_stage public.job_stages;
  v_from public.stage_status;
  v_id uuid;
begin
  if p_request_key is null then
    raise exception 'value_required';
  end if;
  v_job := private.lock_job_for_clinic_side(p_job_id);

  -- The same request again (a double tap, a bad connection): already recorded.
  select c.id into v_id
  from public.correction_requests c
  where c.requested_by = v_me and c.request_key = p_request_key;
  if v_id is not null then
    return v_id;
  end if;

  perform private.check_job_open(v_job);
  v_description := private.required_text(p_description, 4000);

  perform private.set_audit_action('correction.requested');
  insert into public.correction_requests
    (job_id, clinic_id, description, source, dentist_id, requested_by, request_key)
  values (
    v_job.id, v_job.clinic_id, v_description, v_source,
    coalesce(v_dentist, v_job.dentist_id), v_me, p_request_key
  )
  returning id into v_id;

  if v_job.status <> 'correction' then
    update public.jobs
    set status = 'correction', correction_from = v_job.status
    where id = v_job.id;

    select * into v_stage
    from public.job_stages s
    where s.job_id = v_job.id
      and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist')
    for update;
    if found then
      v_from := v_stage.status;
      if v_stage.status = 'awaiting_dentist' then
        -- The review is over; if the correction is declined the owner sends the
        -- prototype for approval again.
        update public.prototype_reviews
        set result = 'correction_requested', decided_at = now(), decided_by = v_me,
            source = v_source, dentist_id = coalesce(v_dentist, v_job.dentist_id),
            correction_id = v_id
        where job_id = v_job.id and result = 'pending';
        v_from := 'awaiting_owner';
      end if;
      update public.job_stages set status = 'paused', paused_from = v_from where id = v_stage.id;
      if v_stage.assignee_id is not null then
        perform private.notify_about_job(
          v_stage.assignee_id, 'stage_paused', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
        );
      end if;
    end if;
  end if;

  -- The entry says that a correction was asked for, never what it says.
  perform private.add_job_event(
    v_job.id, 'correction.requested', jsonb_build_object('source', v_source), true, true
  );
  if not v_owner then
    perform private.notify_owners_about_job(
      'correction_requested', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'clinic', (select c.name from public.clinics c where c.id = v_job.clinic_id),
        'dentist', (select d.full_name from public.dentists d where d.id = v_dentist)
      )
    );
  end if;
  perform private.set_audit_action('');
  return v_id;
end
$$;

-- The owner handles one request (BUILD_PHASES 4.4, point 2).
--
--   p_decision 'decline'  with p_explanation for the clinic;
--   p_decision 'return'   with p_stage_id (where the work continues), p_instruction for
--                         the employees (D3) and, if wanted, p_assignee_id.
--
-- Returning to the paused stage resumes it. Returning to any other stage leaves every
-- finished stage as it is, marks the unfinished ones `superseded`, and creates new rows
-- from the chosen stage to the end with the next round (D17).
--
-- While other requests are still open the job stays in `correction` and its stage stays
-- paused; when the last one is handled the job goes back to production if at least one
-- request was returned, and otherwise to what it was before.
create function public.resolve_correction(
  p_correction_id uuid,
  p_decision text,
  p_explanation text default null,
  p_stage_id uuid default null,
  p_instruction text default null,
  p_assignee_id uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_request public.correction_requests;
  v_job public.jobs;
  v_text text;
  v_target public.job_stages;
  v_active public.job_stages;
  v_lost public.job_stages;
  v_round integer;
  v_state public.stage_status;
  v_previous uuid;
  v_open_left integer;
  v_back public.job_status;
  v_requester_role public.user_role;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('return', 'decline') then
    raise exception 'value_required';
  end if;

  select * into v_request from public.correction_requests c where c.id = p_correction_id;
  if not found then
    raise exception 'correction_not_found';
  end if;
  select * into v_job from public.jobs j where j.id = v_request.job_id for update;
  select * into v_request
  from public.correction_requests c where c.id = p_correction_id for update;
  if v_request.status <> 'open' then
    raise exception 'correction_already_resolved';
  end if;

  if p_decision = 'decline' then
    v_text := private.required_text(p_explanation, 2000);
    perform private.set_audit_action('correction.declined');
    update public.correction_requests
    set status = 'declined', resolved_at = now(), resolved_by = v_me, decline_reason = v_text
    where id = p_correction_id;
    perform private.add_job_event(v_job.id, 'correction.declined', '{}'::jsonb, false, true);
  else
    v_text := private.required_text(p_instruction, 4000);
    if p_stage_id is null then
      raise exception 'stage_required';
    end if;
    -- The stage must be one of the job's plan: for every position the newest row that
    -- was not superseded.
    select s.* into v_target
    from public.job_stages s
    where s.id = p_stage_id
      and s.job_id = v_job.id
      and s.id in (
        select distinct on (p.sequence) p.id
        from public.job_stages p
        where p.job_id = v_job.id and p.status <> 'superseded'
        order by p.sequence, p.round desc
      )
    for update;
    if not found then
      raise exception 'stage_not_found';
    end if;
    if p_assignee_id is not null then
      if v_target.kind <> 'production' then
        raise exception 'handover_not_possible';
      end if;
      if not private.is_active_employee(p_assignee_id) then
        raise exception 'assignee_not_found';
      end if;
    end if;

    perform private.set_audit_action('correction.returned');
    if v_target.status = 'paused' then
      -- The paused stage itself: it resumes where it was, or with the person named.
      v_active := v_target;
      v_previous := v_target.assignee_id;
      v_state := case when p_assignee_id is not null then 'in_progress'
                      else v_target.paused_from end;
      if p_assignee_id is not null and p_assignee_id is distinct from v_previous then
        update public.job_stages
        set assignee_id = p_assignee_id, started_at = now(), paused_from = 'in_progress'
        where id = v_active.id;
      end if;
    else
      select coalesce(max(s.round), 1) + 1 into v_round
      from public.job_stages s where s.job_id = v_job.id;

      insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
      select v_job.id, v_round, p.sequence, p.name, p.description, p.kind, 'pending'
      from (
        select distinct on (s.sequence) s.sequence, s.name, s.description, s.kind
        from public.job_stages s
        where s.job_id = v_job.id and s.status <> 'superseded'
        order by s.sequence, s.round desc
      ) p
      where p.sequence >= v_target.sequence;

      -- Whoever had the stage that is given up is told.
      select * into v_lost
      from public.job_stages s
      where s.job_id = v_job.id and s.status = 'paused' and s.assignee_id is not null;
      if found then
        perform private.notify_about_job(
          v_lost.assignee_id, 'stage_superseded', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_lost.name)
        );
      end if;

      update public.job_stages s
      set status = 'superseded', paused_from = null
      where s.job_id = v_job.id
        and s.round < v_round
        and s.status in
          ('pending', 'available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused');

      select * into v_active
      from public.job_stages s
      where s.job_id = v_job.id and s.round = v_round and s.sequence = v_target.sequence;
      v_previous := null;
      v_state := case
        when v_active.kind = 'prototype_approval' then 'awaiting_owner'
        when p_assignee_id is not null then 'in_progress'
        else 'available'
      end;
      -- Paused for now: it starts below, when no other request is waiting.
      update public.job_stages
      set status = 'paused', paused_from = v_state,
          assignee_id = p_assignee_id,
          started_at = case when p_assignee_id is not null then now() end
      where id = v_active.id;
    end if;

    if p_assignee_id is not null and p_assignee_id is distinct from v_previous then
      perform private.record_assignment(
        v_job.id, v_active.id,
        case when v_previous is null then 'assigned' else 'reassigned' end
          ::public.stage_assignment_kind,
        v_previous, p_assignee_id, null
      );
      perform private.notify_about_job(
        p_assignee_id, 'stage_assigned', v_job.id,
        jsonb_build_object('number', v_job.number, 'stage', v_active.name)
      );
      if v_previous is not null then
        perform private.notify_about_job(
          v_previous, 'stage_reassigned', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_active.name)
        );
      end if;
    end if;

    update public.correction_requests
    set status = 'returned', resolved_at = now(), resolved_by = v_me
    where id = p_correction_id;
    insert into public.correction_instructions (correction_id, job_id, stage_id, instruction)
    values (p_correction_id, v_job.id, v_active.id, v_text);

    -- From now on the job goes back to production, whatever it was before.
    update public.jobs
    set correction_from = 'started', current_stage_name = v_active.name, completed_at = null
    where id = v_job.id;

    perform private.add_job_event(
      v_job.id, 'correction.returned', jsonb_build_object('stage', v_active.name), true, true
    );
  end if;

  -- Whoever asked is told, and the dentist the job is for.
  select p.role into v_requester_role from public.profiles p where p.id = v_request.requested_by;
  perform private.notify_job_dentist(
    case when p_decision = 'decline' then 'correction_declined' else 'correction_accepted' end,
    v_job.id, jsonb_build_object('number', v_job.number)
  );
  if v_requester_role = 'dentist' and not exists (
    select 1 from public.dentists d
    where d.id = v_job.dentist_id and d.profile_id = v_request.requested_by
  ) then
    perform private.notify_about_job(
      v_request.requested_by,
      case when p_decision = 'decline' then 'correction_declined' else 'correction_accepted' end,
      v_job.id, jsonb_build_object('number', v_job.number)
    );
  end if;

  -- The last open request: the job leaves `correction`.
  select count(*) into v_open_left
  from public.correction_requests c
  where c.job_id = v_job.id and c.status = 'open';
  if v_open_left = 0 then
    select j.correction_from into v_back from public.jobs j where j.id = v_job.id;
    update public.jobs set status = v_back, correction_from = null where id = v_job.id;

    update public.job_stages s
    set status = s.paused_from, paused_from = null
    where s.job_id = v_job.id and s.status = 'paused'
    returning * into v_active;
    -- The person whose stage carries on is told, unless they were just given it.
    if v_active.id is not null
       and v_active.assignee_id is not null
       and v_active.assignee_id is distinct from p_assignee_id then
      perform private.notify_about_job(
        v_active.assignee_id, 'stage_resumed', v_job.id,
        jsonb_build_object('number', v_job.number, 'stage', v_active.name)
      );
    end if;
  end if;

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 7. Internal files (SRS 10.2; BUILD_PHASES 4.7)
-- ---------------------------------------------------------------------------------------

-- Step 1 of an upload: records what is about to arrive and says where the bytes must go.
-- The owner for any job that is open; an employee for a job in production. What may be
-- uploaded is what a job's attachment may be (`features/files/rules.ts`).
create function public.start_internal_file(
  p_job_id uuid,
  p_original_name text,
  p_size_bytes bigint,
  p_mime_type text default null
) returns table (file_id uuid, bucket_name text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner boolean := private.is_owner();
  v_job public.jobs;
  v_name text;
  v_extension text;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if not (v_owner or private.has_role('employee')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id;
  if not found or (not v_owner and not private.job_in_production(p_job_id)) then
    raise exception 'job_not_found';
  end if;
  perform private.check_job_open(v_job);

  v_name := btrim(regexp_replace(coalesce(p_original_name, ''), '^.*[/\\]', ''));
  if v_name = '' or length(v_name) > 200 or v_name ~ '[[:cntrl:]]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.file_extension_allowed('attachment', v_extension) then
    raise exception 'file_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > private.setting_int('max_file_size_mb', 100)::bigint * 1024 * 1024 then
    raise exception 'file_too_large';
  end if;

  perform private.cleanup_unfinished_uploads();

  v_path := v_job.id::text || '/' || v_id::text;
  perform private.set_audit_action('internal_file.started');
  insert into public.internal_files
    (id, job_id, original_name, extension, size_bytes, mime_type, storage_path, uploaded_by)
  values (
    v_id, v_job.id, v_name, v_extension, p_size_bytes,
    nullif(left(btrim(coalesce(p_mime_type, '')), 150), ''), v_path, (select auth.uid())
  );
  perform private.set_audit_action('');
  return query select v_id, 'internal-files'::text, v_path;
end
$$;

-- Makes a pending internal file visible, if its bytes have arrived.
create function private.complete_internal_file(p_file_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_file public.internal_files;
  v_size bigint;
begin
  select * into v_file from public.internal_files f where f.id = p_file_id for update;
  if not found or v_file.status <> 'pending' then
    return false;
  end if;
  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_file.bucket and o.name = v_file.storage_path;
  if not found then
    return false;
  end if;

  perform private.set_audit_action('internal_file.added');
  update public.internal_files f
  set status = 'ready', size_bytes = coalesce(v_size, f.size_bytes), completed_at = now()
  where f.id = p_file_id;
  -- The history says that a file was added, never its name.
  insert into public.job_events (job_id, type, actor_id, details, visible_to_employees)
  values (v_file.job_id, 'internal_file.added', v_file.uploaded_by, '{}'::jsonb, true);
  perform private.set_audit_action('');
  return true;
end
$$;

-- Whether the caller may finish or give up this upload: the owner any, an employee their
-- own.
create function private.may_settle_internal_file(p_file_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() or (
    private.has_role('employee') and exists (
      select 1 from public.internal_files f
      where f.id = p_file_id and f.uploaded_by = (select auth.uid())
    )
  )
$$;

-- Step 3: the bytes have arrived. Asking again for a finished file is not an error.
create function public.finish_internal_file(p_file_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.file_upload_status;
begin
  select f.status into v_status from public.internal_files f where f.id = p_file_id;
  if not found or not private.may_settle_internal_file(p_file_id) then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' then
    return;
  end if;
  if not private.complete_internal_file(p_file_id) then
    raise exception 'upload_incomplete';
  end if;
end
$$;

-- The person gave up on an upload that has not finished.
create function public.cancel_internal_file(p_file_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.internal_files f where f.id = p_file_id) then
    return;
  end if;
  if not private.may_settle_internal_file(p_file_id) then
    raise exception 'file_not_found';
  end if;
  perform private.set_audit_action('internal_file.discarded');
  delete from public.internal_files f where f.id = p_file_id and f.status = 'pending';
  perform private.set_audit_action('');
end
$$;

-- The clean-up of abandoned uploads (BUILD_PHASES 4.7), extended once more: pending
-- internal files older than a day. Where the bytes did arrive the file is kept.
create or replace function private.cleanup_unfinished_uploads() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_document public.purchase_documents;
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

  for v_document in
    select d.*
    from public.purchase_documents d
    where d.status = 'pending' and d.created_at < now() - interval '24 hours'
    order by d.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_document.bucket and o.name = v_document.storage_path
    ) then
      perform private.set_audit_action('purchase.document_added');
      update public.purchase_documents d
      set status = 'ready', completed_at = now()
      where d.id = v_document.id;
    else
      perform private.set_audit_action('purchase.document_discarded');
      delete from public.purchase_documents d where d.id = v_document.id;
    end if;
    v_count := v_count + 1;
  end loop;

  for v_id in
    select f.id
    from public.internal_files f
    where f.status = 'pending' and f.created_at < now() - interval '24 hours'
    order by f.created_at
    limit 200
  loop
    if not private.complete_internal_file(v_id) then
      perform private.set_audit_action('internal_file.discarded');
      delete from public.internal_files f where f.id = v_id and f.status = 'pending';
    end if;
    v_count := v_count + 1;
  end loop;
  perform private.set_audit_action('');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 8. A dentist's files for a correction (SRS 9.3: "optional photographs, supporting files")
-- ---------------------------------------------------------------------------------------

-- As in Phase 4, with one more case for a dentist: besides an inquiry that is still open,
-- the clinic may add files to a job while a correction request on it is open.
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
  -- The clinic adds files while its inquiry is waiting, or while a correction it asked
  -- for is waiting; not to a job that is simply in production.
  if v_from_clinic
     and not (v_job.status = 'inquiry' and v_job.closed_at is null)
     and not exists (
       select 1 from public.correction_requests c
       where c.job_id = v_job.id and c.status = 'open'
     ) then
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

-- ---------------------------------------------------------------------------------------
-- 9. Row Level Security (BUILD_PHASES 4.8)
--
--    Internal files and comments   owner all, employee active jobs, dentist NO
--    External comments             owner all, employee NO, dentist own clinic
-- ---------------------------------------------------------------------------------------

alter table public.external_comments enable row level security;
alter table public.internal_comments enable row level security;
alter table public.comment_reads enable row level security;
alter table public.prototype_reviews enable row level security;
alter table public.correction_requests enable row level security;
alter table public.correction_instructions enable row level security;
alter table public.internal_files enable row level security;

-- No policy for writing on any of them: every change goes through the functions above.

create policy external_comments_select_owner on public.external_comments
  for select to authenticated
  using ((select private.is_owner()));
create policy external_comments_select_dentist on public.external_comments
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

create policy internal_comments_select_owner on public.internal_comments
  for select to authenticated
  using ((select private.is_owner()));
create policy internal_comments_select_employee on public.internal_comments
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

create policy comment_reads_select_own on public.comment_reads
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.is_active()));

create policy prototype_reviews_select_owner on public.prototype_reviews
  for select to authenticated
  using ((select private.is_owner()));
create policy prototype_reviews_select_dentist on public.prototype_reviews
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

create policy correction_requests_select_owner on public.correction_requests
  for select to authenticated
  using ((select private.is_owner()));
create policy correction_requests_select_dentist on public.correction_requests
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

create policy correction_instructions_select_owner on public.correction_instructions
  for select to authenticated
  using ((select private.is_owner()));
create policy correction_instructions_select_employee on public.correction_instructions
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

create policy internal_files_select_owner on public.internal_files
  for select to authenticated
  using ((select private.is_owner()));
create policy internal_files_select_employee on public.internal_files
  for select to authenticated
  using (
    (select private.has_role('employee'))
    and private.job_in_production(job_id)
    and (status = 'ready' or uploaded_by = (select auth.uid()))
  );

-- ---------------------------------------------------------------------------------------
-- 10. Storage: the private bucket `internal-files` and its two policies
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('internal-files', 'internal-files', false, 104857600)
on conflict (id) do nothing;

-- As for the other buckets: writing only where a pending record of the caller points, and
-- no policy for changing or deleting an object.
create policy internal_files_insert_pending on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'internal-files' and private.can_upload_internal_file(bucket_id, name)
  );

create policy internal_files_select_permitted on storage.objects
  for select to authenticated
  using (bucket_id = 'internal-files' and private.can_read_internal_file(bucket_id, name));

-- ---------------------------------------------------------------------------------------
-- 11. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table
  public.external_comments, public.internal_comments, public.comment_reads,
  public.prototype_reviews, public.correction_requests, public.correction_instructions,
  public.internal_files
from public, anon, authenticated, service_role;

grant select on table
  public.external_comments, public.internal_comments, public.comment_reads,
  public.prototype_reviews, public.correction_requests, public.correction_instructions,
  public.internal_files
to authenticated;

revoke execute on function
  private.required_text(text, integer),
  private.decision_source(public.decision_source),
  private.lock_job_for_clinic_side(uuid),
  private.check_job_open(public.jobs),
  private.mark_comments_read(uuid, public.comment_channel),
  private.active_stage_assignee(uuid),
  private.can_upload_internal_file(text, text),
  private.can_read_internal_file(text, text),
  private.complete_internal_file(uuid),
  private.may_settle_internal_file(uuid)
from public, anon, authenticated, service_role;

-- Storage evaluates its policies as the signed-in user.
grant execute on function
  private.can_upload_internal_file(text, text),
  private.can_read_internal_file(text, text)
to authenticated;

revoke execute on function
  public.send_external_comment(uuid, text),
  public.send_internal_comment(uuid, text),
  public.mark_external_comments_read(uuid),
  public.mark_internal_comments_read(uuid),
  public.external_conversations(),
  public.mark_prototype_ready(uuid, text),
  public.approve_prototype(uuid, public.decision_source),
  public.request_correction(uuid, text, uuid, public.decision_source),
  public.resolve_correction(uuid, text, text, uuid, text, uuid),
  public.start_internal_file(uuid, text, bigint, text),
  public.finish_internal_file(uuid),
  public.cancel_internal_file(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.send_external_comment(uuid, text),
  public.send_internal_comment(uuid, text),
  public.mark_external_comments_read(uuid),
  public.mark_internal_comments_read(uuid),
  public.external_conversations(),
  public.mark_prototype_ready(uuid, text),
  public.approve_prototype(uuid, public.decision_source),
  public.request_correction(uuid, text, uuid, public.decision_source),
  public.resolve_correction(uuid, text, text, uuid, text, uuid),
  public.start_internal_file(uuid, text, bigint, text),
  public.finish_internal_file(uuid),
  public.cancel_internal_file(uuid)
to authenticated;
