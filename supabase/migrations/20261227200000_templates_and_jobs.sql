-- Phase 2: templates and jobs.
--
-- Tables: work_types, production_templates, template_stages, jobs, job_patient_data,
-- job_lab_instructions, job_stages, job_events. Permission tests: supabase/tests/030_*.sql,
-- behaviour: supabase/tests/040_*.sql.
--
-- Rules this file enforces (BUILD_PHASES 2, 4 and Phase 2):
--   * a job is created, changed and given its stages only through database functions;
--   * stages are COPIED from the template: a later change to either leaves the other alone;
--   * job numbers are consecutive, with no gaps, also when many jobs are created at once;
--   * at most one stage of a job is active at any time;
--   * what an employee may not see lives in its own table (patient data), and what a
--     dentist may not see lives in its own table (the laboratory's instruction), because
--     Row Level Security hides rows, not columns (D2);
--   * the job history is append-only.

-- ---------------------------------------------------------------------------------------
-- 1. Types
-- ---------------------------------------------------------------------------------------

create type public.stage_kind as enum ('production', 'prototype_approval');

-- Business status (SRS 5.1). Translated in the interface: UPIT, ZAPOČETO, KOREKCIJA, GOTOVO.
create type public.job_status as enum ('inquiry', 'started', 'correction', 'done');

-- Declared from least to most pressing, so "order by priority desc" puts urgent first.
create type public.job_priority as enum ('normal', 'high', 'urgent');

create type public.job_closed_reason as enum ('rejected', 'cancelled');

create type public.stage_status as enum (
  'pending', 'available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused',
  'completed', 'superseded'
);

-- ---------------------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------------------

create table public.work_types (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint work_types_name_length check (char_length(btrim(name)) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index work_types_name_key on public.work_types (lower(btrim(name)));

comment on table public.work_types is
  'Kinds of dental work (crown, bridge, All-on-4). Deactivated, never deleted.';

create table public.production_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint production_templates_name_length check (char_length(btrim(name)) between 1 and 120),
  description text
    constraint production_templates_description_length check (char_length(description) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index production_templates_name_key
  on public.production_templates (lower(btrim(name)));

comment on table public.production_templates is
  'Reusable lists of production stages. Jobs copy the stages; they never point back here.';

create table public.template_stages (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.production_templates (id),
  sequence integer not null
    constraint template_stages_sequence_range check (sequence between 1 and 100),
  name text not null
    constraint template_stages_name_length check (char_length(btrim(name)) between 1 and 120),
  description text
    constraint template_stages_description_length check (char_length(description) <= 500),
  kind public.stage_kind not null default 'production',
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  constraint template_stages_sequence_key unique (template_id, sequence)
);

-- A job's dentist must belong to the job's clinic. The pair is what `jobs` points at.
alter table public.dentists
  add constraint dentists_id_clinic_key unique (id, clinic_id);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  -- JOB-0001, growing past 9999 (BUILD_PHASES 4.6). Given by create_job, never by a client.
  number text not null unique constraint jobs_number_format check (number ~ '^JOB-[0-9]{4,}$'),
  clinic_id uuid not null references public.clinics (id),
  dentist_id uuid not null,
  work_type_id uuid not null references public.work_types (id),
  -- Which template the stages were copied from. Kept for the record only.
  template_id uuid references public.production_templates (id),
  -- What is to be made. Seen by everyone who sees the job, employees included (D1).
  description text constraint jobs_description_length check (char_length(description) <= 4000),
  received_date date not null default ((now() at time zone 'Europe/Zagreb')::date),
  -- D12: what the dentist asked for, and what the laboratory expects.
  requested_date date,
  expected_date date,
  deadline date generated always as (coalesce(expected_date, requested_date)) stored,
  priority public.job_priority not null default 'normal',
  status public.job_status not null,
  -- The name of the active stage, so a dentist can see it without reading job_stages (D5).
  current_stage_name text,
  completed_at timestamptz,
  closed_reason public.job_closed_reason,
  closed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint jobs_dentist_in_clinic
    foreign key (dentist_id, clinic_id) references public.dentists (id, clinic_id),
  constraint jobs_closed_together check ((closed_reason is null) = (closed_at is null))
);
create index jobs_clinic_idx on public.jobs (clinic_id);
create index jobs_dentist_idx on public.jobs (dentist_id);
-- Default order of every job list (SRS 14.3): priority, then the nearest deadline, with
-- jobs that have no deadline last within their priority.
create index jobs_default_order_idx
  on public.jobs (priority desc, deadline asc nulls last, created_at asc);
create index jobs_status_idx on public.jobs (status) where archived_at is null;

comment on table public.jobs is
  'One row per job card. Changed only through database functions (BUILD_PHASES 4.1).';

-- D1 and D2: employees must not see who the patient is, so it is not in `jobs`.
create table public.job_patient_data (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id),
  patient_name text
    constraint job_patient_name_length check (char_length(patient_name) <= 160),
  patient_reference text
    constraint job_patient_reference_length check (char_length(patient_reference) <= 80),
  case_description text
    constraint job_case_description_length check (char_length(case_description) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.job_patient_data is
  'Patient name, reference and case description. Owner and the clinic''s dentists only.';

-- What the owner tells the employees about a job. Internal to the laboratory, so it is not
-- in `jobs`, which the clinic's dentists can read.
create table public.job_lab_instructions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id),
  instruction text
    constraint job_lab_instruction_length check (char_length(instruction) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.job_lab_instructions is
  'The owner''s instruction for employees. Owner and employees only; never dentists.';

create table public.job_stages (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  -- D17: a job sent back to an earlier stage gets new rows with a higher round.
  round integer not null default 1 constraint job_stages_round_positive check (round >= 1),
  sequence integer not null
    constraint job_stages_sequence_range check (sequence between 1 and 200),
  name text not null
    constraint job_stages_name_length check (char_length(btrim(name)) between 1 and 120),
  description text
    constraint job_stages_description_length check (char_length(description) <= 500),
  kind public.stage_kind not null default 'production',
  status public.stage_status not null default 'pending',
  assignee_id uuid references public.profiles (id),
  started_at timestamptz,
  completed_at timestamptz,
  note text constraint job_stages_note_length check (char_length(note) <= 4000),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint job_stages_sequence_key unique (job_id, round, sequence)
);
-- D20 and BUILD_PHASES 4.2: one active stage per job, enforced here and not only in code.
create unique index job_stages_one_active_idx on public.job_stages (job_id)
  where status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused');
create index job_stages_assignee_idx on public.job_stages (assignee_id)
  where status = 'in_progress';

-- The job's history (SRS 4.3). Each entry says who may see it; the default is the owner
-- only (D6). `details` never carries patient data, prices or anything else an employee or a
-- dentist may not see when the matching flag is set.
create table public.job_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  type text not null constraint job_events_type_format check (type ~ '^[a-z_]+(\.[a-z_]+)+$'),
  actor_id uuid references public.profiles (id),
  details jsonb not null default '{}'::jsonb,
  visible_to_employees boolean not null default false,
  visible_to_dentist boolean not null default false,
  created_at timestamptz not null default now()
);
create index job_events_job_idx on public.job_events (job_id, created_at);

-- A notification can now point at the job it is about.
alter table public.notifications add column job_id uuid references public.jobs (id);
create index notifications_job_idx on public.notifications (job_id) where job_id is not null;

insert into public.counters (key, value) values ('job', 0);

-- ---------------------------------------------------------------------------------------
-- 3. Internal helpers
-- ---------------------------------------------------------------------------------------

-- The next number of a series, with no gaps: the update locks the row until the calling
-- transaction ends, so two jobs created at the same moment wait for each other, and a
-- failed creation gives its number back (BUILD_PHASES 4.6).
create function private.next_counter(p_key text) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_value bigint;
begin
  update public.counters set value = value + 1 where key = p_key returning value into v_value;
  if not found then
    raise exception 'counter_missing';
  end if;
  return v_value;
end
$$;

-- JOB-0001 ... JOB-9999, JOB-10000 ... (lpad alone would cut a longer number short).
create function private.job_number(p_value bigint) returns text
language sql immutable set search_path = ''
as $$
  select 'JOB-' || lpad(p_value::text, greatest(4, length(p_value::text)), '0')
$$;

create function private.blank_to_null(p_text text) returns text
language sql immutable set search_path = ''
as $$ select nullif(btrim(coalesce(p_text, '')), '') $$;

create function private.add_job_event(
  p_job_id uuid,
  p_type text,
  p_details jsonb,
  p_visible_to_employees boolean,
  p_visible_to_dentist boolean
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.job_events
    (job_id, type, actor_id, details, visible_to_employees, visible_to_dentist)
  values (
    p_job_id, p_type, (select auth.uid()), coalesce(p_details, '{}'::jsonb),
    p_visible_to_employees, p_visible_to_dentist
  )
$$;

-- Used by the policies of the tables that hang off a job. They read `jobs` with the
-- owner's rights, so a policy does not have to pass through the policies of `jobs` again.

-- BUILD_PHASES 4.8: employees see jobs that are in production and not archived.
create function private.job_in_production(p_job_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.jobs j
    where j.id = p_job_id
      and j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
  )
$$;

create function private.job_clinic_id(p_job_id uuid) returns uuid
language sql stable security definer set search_path = ''
as $$ select j.clinic_id from public.jobs j where j.id = p_job_id $$;

-- Checks a list of stages sent by the editor: [{"name": "...", "description": "...",
-- "kind": "production"}, ...] in the order they are to run.
create function private.check_stage_list(p_stages jsonb, p_minimum integer) returns void
language plpgsql immutable set search_path = ''
as $$
declare
  v_stage jsonb;
begin
  if p_stages is null or jsonb_typeof(p_stages) <> 'array' then
    raise exception 'stages_invalid';
  end if;
  if jsonb_array_length(p_stages) < p_minimum then
    raise exception 'stages_required';
  end if;
  if jsonb_array_length(p_stages) > 50 then
    raise exception 'too_many_stages';
  end if;

  for v_stage in select value from jsonb_array_elements(p_stages) loop
    if jsonb_typeof(v_stage) <> 'object' then
      raise exception 'stages_invalid';
    end if;
    if private.blank_to_null(v_stage ->> 'name') is null
       or char_length(btrim(v_stage ->> 'name')) > 120 then
      raise exception 'stage_name_required';
    end if;
    if char_length(coalesce(v_stage ->> 'description', '')) > 500 then
      raise exception 'stages_invalid';
    end if;
    if coalesce(v_stage ->> 'kind', 'production') not in ('production', 'prototype_approval') then
      raise exception 'stage_kind_invalid';
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------------------------

create trigger work_types_touch before update on public.work_types
  for each row execute function private.touch_updated_at();
create trigger production_templates_touch before update on public.production_templates
  for each row execute function private.touch_updated_at();
create trigger jobs_touch before update on public.jobs
  for each row execute function private.touch_updated_at();
create trigger job_patient_data_touch before update on public.job_patient_data
  for each row execute function private.touch_updated_at();
create trigger job_lab_instructions_touch before update on public.job_lab_instructions
  for each row execute function private.touch_updated_at();
create trigger job_stages_touch before update on public.job_stages
  for each row execute function private.touch_updated_at();

create trigger work_types_created_by before insert on public.work_types
  for each row execute function private.stamp_created_by();
create trigger production_templates_created_by before insert on public.production_templates
  for each row execute function private.stamp_created_by();
create trigger template_stages_created_by before insert on public.template_stages
  for each row execute function private.stamp_created_by();
create trigger jobs_created_by before insert on public.jobs
  for each row execute function private.stamp_created_by();
create trigger job_patient_data_created_by before insert on public.job_patient_data
  for each row execute function private.stamp_created_by();
create trigger job_lab_instructions_created_by before insert on public.job_lab_instructions
  for each row execute function private.stamp_created_by();
create trigger job_stages_created_by before insert on public.job_stages
  for each row execute function private.stamp_created_by();

-- SRS 22.3: job creation, job modifications and status changes are in the audit log.
create trigger work_types_audit after insert or update or delete on public.work_types
  for each row execute function private.audit_row_change();
create trigger production_templates_audit
  after insert or update or delete on public.production_templates
  for each row execute function private.audit_row_change();
create trigger template_stages_audit after insert or update or delete on public.template_stages
  for each row execute function private.audit_row_change();
create trigger jobs_audit after insert or update or delete on public.jobs
  for each row execute function private.audit_row_change();
create trigger job_patient_data_audit after insert or update or delete on public.job_patient_data
  for each row execute function private.audit_row_change();
create trigger job_lab_instructions_audit
  after insert or update or delete on public.job_lab_instructions
  for each row execute function private.audit_row_change();
create trigger job_stages_audit after insert or update or delete on public.job_stages
  for each row execute function private.audit_row_change();

-- BUILD_PHASES 3.3: job_events is append-only. A mistake is corrected by a new entry.
create trigger job_events_append_only
  before update or delete on public.job_events
  for each row execute function private.forbid_change();
create trigger job_events_no_truncate
  before truncate on public.job_events
  for each statement execute function private.forbid_change();

-- ---------------------------------------------------------------------------------------
-- 5. Functions called by the application
-- ---------------------------------------------------------------------------------------
-- All of them are security definer with an empty search_path, check the caller's role
-- inside, and are executable by signed-in users only (see the grants at the end).

-- Creates a template (p_template_id null) or replaces the name, description and stage list
-- of an existing one. Jobs made from the template earlier are not touched: they have their
-- own copies of the stages.
--
-- Every parameter that may be null has a default, here and in update_job, so that a caller
-- leaves an empty value out instead of sending null (the generated TypeScript types have
-- no way to say "null allowed" for a function argument).
create function public.save_template(
  p_template_id uuid default null,
  p_name text default null,
  p_description text default null,
  p_stages jsonb default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := p_template_id;
  v_name text := private.blank_to_null(p_name);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'name_required';
  end if;
  perform private.check_stage_list(p_stages, 1);

  if exists (
    select 1
    from public.production_templates t
    where lower(btrim(t.name)) = lower(v_name) and (v_id is null or t.id <> v_id)
  ) then
    raise exception 'name_taken';
  end if;

  if v_id is null then
    perform private.set_audit_action('template.created');
    insert into public.production_templates (name, description)
    values (v_name, private.blank_to_null(p_description))
    returning id into v_id;
  else
    perform private.set_audit_action('template.saved');
    update public.production_templates
    set name = v_name, description = private.blank_to_null(p_description)
    where id = v_id;
    if not found then
      raise exception 'template_not_found';
    end if;
    delete from public.template_stages where template_id = v_id;
  end if;

  insert into public.template_stages (template_id, sequence, name, description, kind)
  select
    v_id,
    s.ordinality::integer,
    btrim(s.value ->> 'name'),
    private.blank_to_null(s.value ->> 'description'),
    coalesce(s.value ->> 'kind', 'production')::public.stage_kind
  from jsonb_array_elements(p_stages) with ordinality as s (value, ordinality);

  perform private.set_audit_action('');
  return v_id;
end
$$;

create function public.duplicate_template(p_template_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := private.blank_to_null(p_name);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'name_required';
  end if;
  if exists (
    select 1 from public.production_templates t where lower(btrim(t.name)) = lower(v_name)
  ) then
    raise exception 'name_taken';
  end if;

  perform private.set_audit_action('template.duplicated');

  insert into public.production_templates (name, description)
  select v_name, t.description
  from public.production_templates t
  where t.id = p_template_id
  returning id into v_id;
  if v_id is null then
    raise exception 'template_not_found';
  end if;

  insert into public.template_stages (template_id, sequence, name, description, kind)
  select v_id, s.sequence, s.name, s.description, s.kind
  from public.template_stages s
  where s.template_id = p_template_id;

  perform private.set_audit_action('');
  return v_id;
end
$$;

-- Method B (SRS 4.1): the owner registers a job directly. It starts at once: the first
-- stage becomes active in the same transaction.
create function public.create_job(
  p_clinic_id uuid,
  p_dentist_id uuid,
  p_work_type_id uuid,
  p_template_id uuid,
  p_description text default null,
  p_lab_instruction text default null,
  p_requested_date date default null,
  p_expected_date date default null,
  p_priority public.job_priority default 'normal',
  p_patient_name text default null,
  p_patient_reference text default null,
  p_case_description text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_job_id uuid;
  v_number text;
  v_first_name text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if not exists (select 1 from public.clinics c where c.id = p_clinic_id and c.is_active) then
    raise exception 'clinic_not_found';
  end if;
  if not exists (
    select 1
    from public.dentists d
    where d.id = p_dentist_id and d.clinic_id = p_clinic_id and d.is_active
  ) then
    raise exception 'dentist_not_found';
  end if;
  if not exists (select 1 from public.work_types w where w.id = p_work_type_id and w.is_active) then
    raise exception 'work_type_not_found';
  end if;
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

  perform private.set_audit_action('job.created');

  -- Last of the checks and first of the writes: from here the counter row is locked, so
  -- the number is taken only by a job that is really going to exist.
  v_number := private.job_number(private.next_counter('job'));

  insert into public.jobs (
    number, clinic_id, dentist_id, work_type_id, template_id, description,
    requested_date, expected_date, priority, status, current_stage_name
  )
  values (
    v_number, p_clinic_id, p_dentist_id, p_work_type_id, p_template_id,
    private.blank_to_null(p_description), p_requested_date, p_expected_date,
    coalesce(p_priority, 'normal'), 'started', v_first_name
  )
  returning id into v_job_id;

  insert into public.job_patient_data (job_id, patient_name, patient_reference, case_description)
  values (
    v_job_id,
    private.blank_to_null(p_patient_name),
    private.blank_to_null(p_patient_reference),
    private.blank_to_null(p_case_description)
  );

  insert into public.job_lab_instructions (job_id, instruction)
  values (v_job_id, private.blank_to_null(p_lab_instruction));

  -- The stages are copied. The first one is active straight away: a production stage
  -- waits for an employee to take it, an approval stage waits for the owner.
  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    v_job_id,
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

  perform private.add_job_event(
    v_job_id, 'job.created', jsonb_build_object('number', v_number), true, true
  );

  perform private.set_audit_action('');
  return v_job_id;
end
$$;

-- The owner corrects a job's details. The clinic cannot be changed: it decides who sees
-- the job. Status and stages are not touched here.
--
-- Every field is replaced by what is sent: a field that is left out is emptied. The form
-- always sends all of them.
create function public.update_job(
  p_job_id uuid,
  p_dentist_id uuid,
  p_work_type_id uuid,
  p_description text default null,
  p_lab_instruction text default null,
  p_requested_date date default null,
  p_expected_date date default null,
  p_priority public.job_priority default null,
  p_patient_name text default null,
  p_patient_reference text default null,
  p_case_description text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_patient public.job_patient_data;
  v_instruction text;
  v_fields text[] := '{}';
  v_patient_changed boolean := false;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_closed';
  end if;

  if p_dentist_id is distinct from v_job.dentist_id and not exists (
    select 1
    from public.dentists d
    where d.id = p_dentist_id and d.clinic_id = v_job.clinic_id and d.is_active
  ) then
    raise exception 'dentist_not_found';
  end if;
  if p_work_type_id is distinct from v_job.work_type_id and not exists (
    select 1 from public.work_types w where w.id = p_work_type_id and w.is_active
  ) then
    raise exception 'work_type_not_found';
  end if;
  if p_priority is null then
    raise exception 'priority_required';
  end if;

  select * into v_patient from public.job_patient_data where job_id = p_job_id for update;
  select i.instruction into v_instruction
  from public.job_lab_instructions i where i.job_id = p_job_id for update;

  -- Names of what changed, for the history. Values are not copied there.
  if p_dentist_id is distinct from v_job.dentist_id then v_fields := array_append(v_fields, 'dentist'); end if;
  if p_work_type_id is distinct from v_job.work_type_id then
    v_fields := array_append(v_fields, 'work_type');
  end if;
  if private.blank_to_null(p_description) is distinct from v_job.description then
    v_fields := array_append(v_fields, 'description');
  end if;
  if private.blank_to_null(p_lab_instruction) is distinct from v_instruction then
    v_fields := array_append(v_fields, 'lab_instruction');
  end if;
  if p_requested_date is distinct from v_job.requested_date then
    v_fields := array_append(v_fields, 'requested_date');
  end if;
  if p_expected_date is distinct from v_job.expected_date then
    v_fields := array_append(v_fields, 'expected_date');
  end if;
  if p_priority is distinct from v_job.priority then v_fields := array_append(v_fields, 'priority'); end if;

  v_patient_changed :=
    private.blank_to_null(p_patient_name) is distinct from v_patient.patient_name
    or private.blank_to_null(p_patient_reference) is distinct from v_patient.patient_reference
    or private.blank_to_null(p_case_description) is distinct from v_patient.case_description;

  if cardinality(v_fields) = 0 and not v_patient_changed then
    return;
  end if;

  perform private.set_audit_action('job.updated');

  update public.jobs
  set dentist_id = p_dentist_id,
      work_type_id = p_work_type_id,
      description = private.blank_to_null(p_description),
      requested_date = p_requested_date,
      expected_date = p_expected_date,
      priority = p_priority
  where id = p_job_id;

  update public.job_lab_instructions
  set instruction = private.blank_to_null(p_lab_instruction)
  where job_id = p_job_id;

  update public.job_patient_data
  set patient_name = private.blank_to_null(p_patient_name),
      patient_reference = private.blank_to_null(p_patient_reference),
      case_description = private.blank_to_null(p_case_description)
  where job_id = p_job_id;

  if cardinality(v_fields) > 0 then
    -- Employees see that the job changed (a new deadline, a new priority).
    perform private.add_job_event(
      p_job_id, 'job.updated', jsonb_build_object('fields', to_jsonb(v_fields)), true, false
    );
  end if;
  if v_patient_changed then
    -- That patient data exists at all is not an employee's business.
    perform private.add_job_event(p_job_id, 'job.patient_updated', '{}'::jsonb, false, false);
  end if;

  perform private.set_audit_action('');
end
$$;

-- Replaces the stages of a job that have not started yet (BUILD_PHASES 4.2: only pending
-- stages can be edited, removed or reordered). Stages that are active or finished stay
-- exactly as they are, and the template the job came from is not touched.
create function public.save_job_stages(p_job_id uuid, p_stages jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_round integer;
  v_base integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_editable';
  end if;
  perform private.check_stage_list(p_stages, 0);

  select coalesce(max(s.round), 1) into v_round from public.job_stages s where s.job_id = p_job_id;
  select coalesce(max(s.sequence), 0) into v_base
  from public.job_stages s
  where s.job_id = p_job_id and s.round = v_round and s.status <> 'pending';

  perform private.set_audit_action('job.stages_changed');

  delete from public.job_stages s
  where s.job_id = p_job_id and s.round = v_round and s.status = 'pending';

  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    p_job_id,
    v_round,
    v_base + s.ordinality::integer,
    btrim(s.value ->> 'name'),
    private.blank_to_null(s.value ->> 'description'),
    coalesce(s.value ->> 'kind', 'production')::public.stage_kind,
    'pending'
  from jsonb_array_elements(p_stages) with ordinality as s (value, ordinality);

  perform private.add_job_event(
    p_job_id, 'job.stages_changed',
    jsonb_build_object('pending', jsonb_array_length(p_stages)), true, false
  );

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Row Level Security (BUILD_PHASES 4.8)
-- ---------------------------------------------------------------------------------------

alter table public.work_types enable row level security;
alter table public.production_templates enable row level security;
alter table public.template_stages enable row level security;
alter table public.jobs enable row level security;
alter table public.job_patient_data enable row level security;
alter table public.job_lab_instructions enable row level security;
alter table public.job_stages enable row level security;
alter table public.job_events enable row level security;

-- work_types: a plain list. The owner manages it; employees and dentists read it, because
-- a job they can see names its kind of work. The accountant has no use for it.
create policy work_types_select_lab_and_dentists on public.work_types
  for select to authenticated
  using ((select private.active_role()) in ('owner', 'employee', 'dentist'));
create policy work_types_insert_owner on public.work_types
  for insert to authenticated
  with check ((select private.is_owner()));
create policy work_types_update_owner on public.work_types
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- Templates are the owner's alone. Everyone else meets stages only as copies on a job.
create policy production_templates_select_owner on public.production_templates
  for select to authenticated
  using ((select private.is_owner()));
create policy production_templates_update_owner on public.production_templates
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));
create policy template_stages_select_owner on public.template_stages
  for select to authenticated
  using ((select private.is_owner()));

-- jobs: the owner sees all; an employee the jobs in production; a dentist the jobs of
-- their own clinic (D4). Nobody writes directly.
create policy jobs_select_owner on public.jobs
  for select to authenticated
  using ((select private.is_owner()));
create policy jobs_select_employee on public.jobs
  for select to authenticated
  using (
    (select private.has_role('employee'))
    and status in ('started', 'correction')
    and archived_at is null
    and closed_at is null
  );
create policy jobs_select_dentist on public.jobs
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

-- Patient data: the owner and the clinic's dentists. No policy for employees at all.
create policy job_patient_data_select_owner on public.job_patient_data
  for select to authenticated
  using ((select private.is_owner()));
create policy job_patient_data_select_dentist on public.job_patient_data
  for select to authenticated
  using (private.job_clinic_id(job_id) = (select private.current_clinic_id()));

-- The laboratory's instruction: the owner, and employees while the job is in production.
-- No policy for dentists at all.
create policy job_lab_instructions_select_owner on public.job_lab_instructions
  for select to authenticated
  using ((select private.is_owner()));
create policy job_lab_instructions_select_employee on public.job_lab_instructions
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

-- Stages: the owner, and employees while the job is in production. Dentists never read
-- this table; they see the name of the current stage on the job itself (D5).
create policy job_stages_select_owner on public.job_stages
  for select to authenticated
  using ((select private.is_owner()));
create policy job_stages_select_employee on public.job_stages
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

-- History: the owner sees everything; an employee the entries marked for employees, while
-- the job is in production. Dentists get their view of the history with the dentist portal
-- (Phase 4), in a form that does not name laboratory staff.
create policy job_events_select_owner on public.job_events
  for select to authenticated
  using ((select private.is_owner()));
create policy job_events_select_employee on public.job_events
  for select to authenticated
  using (
    visible_to_employees
    and (select private.has_role('employee'))
    and private.job_in_production(job_id)
  );

-- ---------------------------------------------------------------------------------------
-- 7. Grants
-- ---------------------------------------------------------------------------------------

revoke all on table
  public.work_types, public.production_templates, public.template_stages, public.jobs,
  public.job_patient_data, public.job_lab_instructions, public.job_stages, public.job_events
from public, anon, authenticated, service_role;

-- Reading is decided row by row by the policies above.
grant select on table
  public.work_types, public.production_templates, public.template_stages, public.jobs,
  public.job_patient_data, public.job_lab_instructions, public.job_stages, public.job_events
to authenticated;

-- The only direct writes: the owner's list of work types, and switching a template on or
-- off. Everything else goes through the functions above.
grant insert (name) on table public.work_types to authenticated;
grant update (name, is_active) on table public.work_types to authenticated;
grant update (is_active) on table public.production_templates to authenticated;

revoke execute on function
  private.next_counter(text), private.job_number(bigint), private.blank_to_null(text),
  private.add_job_event(uuid, text, jsonb, boolean, boolean),
  private.job_in_production(uuid), private.job_clinic_id(uuid),
  private.check_stage_list(jsonb, integer)
from public, anon, authenticated, service_role;

-- Called from policies, so signed-in users must be able to run them.
grant execute on function private.job_in_production(uuid), private.job_clinic_id(uuid)
to authenticated;

revoke execute on function
  public.save_template(uuid, text, text, jsonb),
  public.duplicate_template(uuid, text),
  public.create_job(
    uuid, uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
  ),
  public.update_job(
    uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
  ),
  public.save_job_stages(uuid, jsonb)
from public, anon, authenticated, service_role;

grant execute on function
  public.save_template(uuid, text, text, jsonb),
  public.duplicate_template(uuid, text),
  public.create_job(
    uuid, uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
  ),
  public.update_job(
    uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
  ),
  public.save_job_stages(uuid, jsonb)
to authenticated;
