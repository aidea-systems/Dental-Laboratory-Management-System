-- Phase 5: production by employees (SRS 7, 15.1; BUILD_PHASES Phase 5 and 4.3).
--
-- An employee takes a stage that is free, works on it, completes it with a note and either
-- leaves the next stage for whoever takes it or hands it to a colleague. A colleague can
-- take a stage over, with a reason; the owner can give any stage to anybody.
--
-- What is new here:
--   * job_stages.completed_by        who completed the stage (not always its assignee)
--   * job_stages.completion_key      a repeated "complete" request is recognised by it
--   * stage_assignments              who had a stage, from whom, when and why. Append-only
--   * note_phrases                   the owner's quick phrases for production notes
--   * take_stage, take_over_stage    for employees
--   * reassign_stage                 for the owner
--   * complete_stage                 for the stage's employee, or the owner
--   * production_staff, job_names    names an employee needs and cannot read from the tables
--   * my_activity                    what the caller has completed (D7)
--
-- Materials and LOTs are recorded when a stage is completed from Phase 6 on; complete_stage
-- is replaced there. Prototype approval, pausing for a correction and returning a job to an
-- earlier stage belong to Phase 7.

-- ---------------------------------------------------------------------------------------
-- 1. Columns, types and tables
-- ---------------------------------------------------------------------------------------

alter table public.job_stages add column completed_by uuid references public.profiles (id);

-- BUILD_PHASES 4.3: a repeated request (a double tap, a bad connection) must not complete
-- twice. The form makes one key and sends it with every attempt.
alter table public.job_stages add column completion_key uuid;
create unique index job_stages_completion_key_key on public.job_stages (completion_key)
  where completion_key is not null;

-- What the functions below keep true, said once more where no function can forget it.
alter table public.job_stages add constraint job_stages_completed_together
  check ((status = 'completed') = (completed_at is not null));
alter table public.job_stages add constraint job_stages_in_progress_has_assignee
  check (status <> 'in_progress' or assignee_id is not null);
alter table public.job_stages add constraint job_stages_waiting_has_no_assignee
  check (status not in ('pending', 'available') or assignee_id is null);

create index job_stages_completed_by_idx on public.job_stages (completed_by, completed_at desc)
  where completed_by is not null;

create type public.stage_assignment_kind as enum (
  'taken',        -- an employee took a free stage
  'assigned',     -- the owner gave a free stage to an employee
  'handed_over',  -- an employee finished a stage and gave the next one to a colleague
  'taken_over',   -- an employee took a stage a colleague was working on
  'reassigned',   -- the owner moved a stage from one employee to another
  'released'      -- the owner put a stage back among the free ones
);

-- SRS 7.5: "The complete reassignment history must remain available."
create table public.stage_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  stage_id uuid not null references public.job_stages (id),
  kind public.stage_assignment_kind not null,
  -- Who had the stage before; for a handover, who handed it over.
  from_profile_id uuid references public.profiles (id),
  to_profile_id uuid references public.profiles (id),
  reason text
    constraint stage_assignments_reason_length check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  -- Who made the change.
  created_by uuid references public.profiles (id),
  constraint stage_assignments_has_target check (to_profile_id is not null or kind = 'released'),
  constraint stage_assignments_taking_away_is_explained check (
    kind not in ('taken_over', 'reassigned', 'released')
    or (from_profile_id is not null and reason is not null)
  )
);
create index stage_assignments_job_idx on public.stage_assignments (job_id, created_at);

comment on table public.stage_assignments is
  'Who had a stage, from whom, when and why. Owner, and employees while the job is in production. Append-only.';

-- Sentences the owner prepares so that a production note takes one tap instead of typing.
create table public.note_phrases (
  id uuid primary key default gen_random_uuid(),
  body text not null
    constraint note_phrases_body_length check (char_length(btrim(body)) between 1 and 120),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index note_phrases_body_key on public.note_phrases (lower(btrim(body)));

comment on table public.note_phrases is
  'Quick phrases for production notes. Written by the owner; employees read the active ones.';

-- ---------------------------------------------------------------------------------------
-- 2. Triggers
-- ---------------------------------------------------------------------------------------

create trigger stage_assignments_created_by before insert on public.stage_assignments
  for each row execute function private.stamp_created_by();
create trigger stage_assignments_audit after insert or update or delete on public.stage_assignments
  for each row execute function private.audit_row_change();
create trigger stage_assignments_append_only
  before update or delete on public.stage_assignments
  for each row execute function private.forbid_change();
create trigger stage_assignments_no_truncate
  before truncate on public.stage_assignments
  for each statement execute function private.forbid_change();

create trigger note_phrases_touch before update on public.note_phrases
  for each row execute function private.touch_updated_at();
create trigger note_phrases_created_by before insert on public.note_phrases
  for each row execute function private.stamp_created_by();
create trigger note_phrases_audit after insert or update or delete on public.note_phrases
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 3. Internal helpers
-- ---------------------------------------------------------------------------------------

-- D21: every employee can take every production stage. Only an account that is in use.
create function private.is_active_employee(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_profile_id and p.role = 'employee' and p.status = 'active'
  )
$$;

create function private.profile_name(p_profile_id uuid) returns text
language sql stable security definer set search_path = ''
as $$ select p.full_name from public.profiles p where p.id = p_profile_id $$;

-- A notification about a job, for one person whose account is in use. The payload holds
-- the job's number, the stage's name and a colleague's name; never anything of a patient.
create function private.notify_about_job(
  p_recipient uuid,
  p_type text,
  p_job_id uuid,
  p_payload jsonb
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, p_job_id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.id = p_recipient and p.status = 'active'
$$;

create function private.record_assignment(
  p_job_id uuid,
  p_stage_id uuid,
  p_kind public.stage_assignment_kind,
  p_from uuid,
  p_to uuid,
  p_reason text
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.stage_assignments
    (job_id, stage_id, kind, from_profile_id, to_profile_id, reason)
  values (p_job_id, p_stage_id, p_kind, p_from, p_to, p_reason)
$$;

-- Why a stage is taken from somebody: required, and not longer than the column allows.
create function private.stage_reason(p_text text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := btrim(coalesce(p_text, ''));
begin
  if v_text = '' then
    raise exception 'reason_required';
  end if;
  if char_length(v_text) > 500 then
    raise exception 'reason_too_long';
  end if;
  return v_text;
end
$$;

-- The job of a stage, locked until the calling transaction ends, so that everything that
-- changes the stages of one job happens one after another. Raises when the stage does not
-- exist or its job is not in production.
create function private.lock_job_of_stage(p_stage_id uuid) returns public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job_id uuid;
  v_job public.jobs;
begin
  select s.job_id into v_job_id from public.job_stages s where s.id = p_stage_id;
  if v_job_id is null then
    raise exception 'stage_not_found';
  end if;
  select * into v_job from public.jobs j where j.id = v_job_id for update;
  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;
  return v_job;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Functions for employees
-- ---------------------------------------------------------------------------------------

-- "Preuzmi" (SRS 7.2, BUILD_PHASES 4.3): one conditional update. Whoever arrives second
-- finds nothing to update and is told who was faster; nothing is raised for that, because
-- it is an ordinary outcome and the app has to say the name.
create function public.take_stage(p_stage_id uuid)
returns table (taken boolean, assignee_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_stage public.job_stages;
begin
  if not private.has_role('employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('stage.taken');

  update public.job_stages s
  set status = 'in_progress', assignee_id = v_me, started_at = now()
  where s.id = p_stage_id
    and s.status = 'available'
    and s.kind = 'production'
    and private.job_in_production(s.job_id)
  returning s.* into v_stage;

  if found then
    perform private.record_assignment(v_stage.job_id, v_stage.id, 'taken', null, v_me, null);
    perform private.add_job_event(
      v_stage.job_id, 'stage.taken', jsonb_build_object('stage', v_stage.name), true, false
    );
    perform private.set_audit_action('');
    return query select true, null::text;
    return;
  end if;
  perform private.set_audit_action('');

  select s.* into v_stage
  from public.job_stages s
  where s.id = p_stage_id and private.job_in_production(s.job_id);
  if not found then
    raise exception 'stage_not_found';
  end if;
  if v_stage.status = 'in_progress' and v_stage.assignee_id = v_me then
    -- A second tap, or a request sent twice: the stage is the caller's already.
    return query select true, null::text;
    return;
  end if;
  if v_stage.status = 'in_progress' then
    return query select false, private.profile_name(v_stage.assignee_id);
    return;
  end if;
  raise exception 'stage_not_available';
end
$$;

-- "Preuzmi od kolege" (SRS 7.5): a reason is required and the previous employee is told.
-- The start of the stage stays what it was: it says how long the stage has been open, not
-- how long anybody worked (D19).
create function public.take_over_stage(p_stage_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_reason text;
  v_job public.jobs;
  v_stage public.job_stages;
begin
  if not private.has_role('employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_reason := private.stage_reason(p_reason);
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from public.job_stages s where s.id = p_stage_id for update;
  if v_stage.status <> 'in_progress' or v_stage.kind <> 'production' then
    raise exception 'stage_not_in_progress';
  end if;
  if v_stage.assignee_id = v_me then
    raise exception 'stage_already_yours';
  end if;

  perform private.set_audit_action('stage.taken_over');
  update public.job_stages set assignee_id = v_me where id = p_stage_id;
  perform private.record_assignment(
    v_job.id, p_stage_id, 'taken_over', v_stage.assignee_id, v_me, v_reason
  );
  perform private.add_job_event(
    v_job.id, 'stage.taken_over', jsonb_build_object('stage', v_stage.name), true, false
  );
  perform private.notify_about_job(
    v_stage.assignee_id, 'stage_taken_over', v_job.id,
    jsonb_build_object(
      'number', v_job.number, 'stage', v_stage.name, 'by', private.profile_name(v_me)
    )
  );
  perform private.set_audit_action('');
end
$$;

-- "Završi fazu" (SRS 7.3, 7.4; BUILD_PHASES 4.3). For the employee the stage is assigned
-- to, or for the owner. In one transaction: the note is saved, the stage is completed, the
-- next one is opened and the handover choice is applied; completing the last stage makes
-- the job GOTOVO.
--
--   p_request_id        made once by the form; the same request arriving again does nothing
--   p_next_assignee_id  null: the next stage is free for whoever takes it. Otherwise it
--                       goes straight to that employee (who may be the caller)
create function public.complete_stage(
  p_stage_id uuid,
  p_note text,
  p_request_id uuid,
  p_next_assignee_id uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_role public.user_role := private.active_role();
  v_note text := btrim(coalesce(p_note, ''));
  v_job_id uuid;
  v_job public.jobs;
  v_stage public.job_stages;
  v_next public.job_stages;
  v_kind public.stage_assignment_kind;
  v_handover text;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'value_required';
  end if;

  select s.job_id into v_job_id from public.job_stages s where s.id = p_stage_id;
  if v_job_id is null then
    raise exception 'stage_not_found';
  end if;
  -- Everything about one job waits here for whatever is already changing it, so a second
  -- copy of this request finds the stage completed by the first.
  select * into v_job from public.jobs j where j.id = v_job_id for update;
  select * into v_stage from public.job_stages s where s.id = p_stage_id for update;

  if v_stage.status = 'completed'
     and v_stage.completion_key = p_request_id
     and v_stage.completed_by = v_me then
    return;
  end if;

  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;
  if v_stage.kind <> 'production' then
    raise exception 'stage_not_in_progress';
  end if;
  if v_role = 'employee' then
    if v_stage.status <> 'in_progress' then
      raise exception 'stage_not_in_progress';
    end if;
    if v_stage.assignee_id <> v_me then
      raise exception 'stage_not_yours';
    end if;
  elsif v_stage.status not in ('available', 'in_progress') then
    raise exception 'stage_not_in_progress';
  end if;

  if v_note = '' then
    raise exception 'note_required';
  end if;
  if char_length(v_note) > 4000 then
    raise exception 'note_too_long';
  end if;

  select * into v_next
  from public.job_stages s
  where s.job_id = v_job.id
    and s.round = v_stage.round
    and s.sequence > v_stage.sequence
    and s.status = 'pending'
  order by s.sequence
  limit 1;

  if p_next_assignee_id is not null then
    -- BUILD_PHASES 4.3: no handover to a person when nothing follows, or when what follows
    -- is the approval of a prototype.
    if v_next.id is null or v_next.kind <> 'production' then
      raise exception 'handover_not_possible';
    end if;
    if not private.is_active_employee(p_next_assignee_id) then
      raise exception 'assignee_not_found';
    end if;
  end if;

  perform private.set_audit_action('stage.completed');

  -- The finished stage first: a job has one active stage at most (job_stages_one_active_idx).
  update public.job_stages
  set status = 'completed', completed_at = now(), completed_by = v_me,
      note = v_note, completion_key = p_request_id
  where id = p_stage_id;

  if v_next.id is null then
    v_handover := 'none';
    update public.jobs
    set status = 'done', completed_at = now(), current_stage_name = null
    where id = v_job.id;
  elsif v_next.kind = 'prototype_approval' then
    v_handover := 'approval';
    update public.job_stages set status = 'awaiting_owner' where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;
  elsif p_next_assignee_id is null then
    v_handover := 'queue';
    update public.job_stages set status = 'available' where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;
  else
    v_handover := 'person';
    -- D19: a stage given to a person starts when it is given.
    update public.job_stages
    set status = 'in_progress', assignee_id = p_next_assignee_id, started_at = now()
    where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;

    v_kind := case
      when p_next_assignee_id = v_me then 'taken'
      when v_role = 'owner' then 'assigned'
      else 'handed_over'
    end;
    perform private.record_assignment(
      v_job.id, v_next.id, v_kind,
      case when v_kind = 'handed_over' then v_me end,
      p_next_assignee_id, null
    );
    if p_next_assignee_id <> v_me then
      perform private.notify_about_job(
        p_next_assignee_id,
        case when v_role = 'owner' then 'stage_assigned' else 'stage_handed_over' end,
        v_job.id,
        jsonb_build_object(
          'number', v_job.number, 'stage', v_next.name, 'from', private.profile_name(v_me)
        )
      );
    end if;
  end if;

  -- The entry names the stage and what follows; the note itself stays on the stage.
  perform private.add_job_event(
    v_job.id, 'stage.completed',
    jsonb_build_object('stage', v_stage.name, 'next', v_next.name, 'handover', v_handover),
    true, false
  );
  if v_next.id is null then
    perform private.add_job_event(v_job.id, 'job.completed', '{}'::jsonb, true, true);
  end if;

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. The owner assigns and reassigns any stage (SRS 7.5, 7.6)
-- ---------------------------------------------------------------------------------------

-- p_assignee_id null puts the stage back among the free ones. Taking a stage from somebody
-- needs a reason; giving a free stage to somebody does not.
create function public.reassign_stage(
  p_stage_id uuid,
  p_assignee_id uuid default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text := private.blank_to_null(p_reason);
  v_job public.jobs;
  v_stage public.job_stages;
  v_kind public.stage_assignment_kind;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from public.job_stages s where s.id = p_stage_id for update;
  if v_stage.status not in ('available', 'in_progress') or v_stage.kind <> 'production' then
    raise exception 'stage_not_assignable';
  end if;
  if p_assignee_id is not distinct from v_stage.assignee_id then
    raise exception 'stage_already_assigned';
  end if;
  if p_assignee_id is not null and not private.is_active_employee(p_assignee_id) then
    raise exception 'assignee_not_found';
  end if;
  if v_stage.assignee_id is not null then
    v_reason := private.stage_reason(p_reason);
  elsif char_length(v_reason) > 500 then
    raise exception 'reason_too_long';
  end if;

  v_kind := case
    when p_assignee_id is null then 'released'
    when v_stage.assignee_id is null then 'assigned'
    else 'reassigned'
  end;

  perform private.set_audit_action('stage.' || v_kind::text);
  if p_assignee_id is null then
    update public.job_stages
    set status = 'available', assignee_id = null, started_at = null
    where id = p_stage_id;
  elsif v_stage.assignee_id is null then
    update public.job_stages
    set status = 'in_progress', assignee_id = p_assignee_id, started_at = now()
    where id = p_stage_id;
  else
    update public.job_stages set assignee_id = p_assignee_id where id = p_stage_id;
  end if;

  perform private.record_assignment(
    v_job.id, p_stage_id, v_kind, v_stage.assignee_id, p_assignee_id, v_reason
  );
  perform private.add_job_event(
    v_job.id, 'stage.' || v_kind::text, jsonb_build_object('stage', v_stage.name), true, false
  );
  if p_assignee_id is not null then
    perform private.notify_about_job(
      p_assignee_id, 'stage_assigned', v_job.id,
      jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
    );
  end if;
  if v_stage.assignee_id is not null then
    perform private.notify_about_job(
      v_stage.assignee_id, 'stage_reassigned', v_job.id,
      jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
    );
  end if;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Names and activity
-- ---------------------------------------------------------------------------------------

-- The people of the laboratory, by name: for "Radi: ..." on a stage and for choosing a
-- colleague. Employees cannot read `profiles` (it holds e-mail addresses and telephone
-- numbers), so they get the names here and nothing else.
create function public.production_staff()
returns table (id uuid, full_name text, role public.user_role, is_active boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, p.role, p.status = 'active'
  from public.profiles p
  where p.role in ('owner', 'employee')
    and p.status in ('active', 'deactivated')
    and (select private.active_role()) in ('owner', 'employee')
$$;

-- D1: an employee sees the clinic and the dentist of a job in production, by name. The
-- tables themselves (addresses, OIB, contacts, the list of all clinics) stay closed.
create function public.job_names(p_job_ids uuid[])
returns table (job_id uuid, clinic_name text, dentist_name text)
language sql stable security definer set search_path = ''
as $$
  select j.id, c.name, d.full_name
  from public.jobs j
  join public.clinics c on c.id = j.clinic_id
  join public.dentists d on d.id = j.dentist_id
  where j.id = any (p_job_ids)
    and (select private.has_role('employee'))
    and j.status in ('started', 'correction')
    and j.archived_at is null
    and j.closed_at is null
$$;

-- "Moja aktivnost" (D7): the job's number, the stage, when, and the caller's own note.
-- Nothing else of the job, which may be finished or archived and closed to an employee.
create function public.my_activity(p_limit integer default 50)
returns table (
  stage_id uuid,
  job_number text,
  stage_name text,
  completed_at timestamptz,
  note text
)
language sql stable security definer set search_path = ''
as $$
  select s.id, j.number, s.name, s.completed_at, s.note
  from public.job_stages s
  join public.jobs j on j.id = s.job_id
  where s.completed_by = (select auth.uid())
    and s.status = 'completed'
    and (select private.active_role()) in ('owner', 'employee')
  order by s.completed_at desc, s.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- ---------------------------------------------------------------------------------------
-- 7. Row Level Security (BUILD_PHASES 4.8: "Stages, notes, assignments")
-- ---------------------------------------------------------------------------------------

alter table public.stage_assignments enable row level security;
alter table public.note_phrases enable row level security;

-- Written only by the functions above.
create policy stage_assignments_select_owner on public.stage_assignments
  for select to authenticated
  using ((select private.is_owner()));
create policy stage_assignments_select_employee on public.stage_assignments
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

-- The owner keeps the list; an employee reads what is switched on.
create policy note_phrases_select_owner on public.note_phrases
  for select to authenticated
  using ((select private.is_owner()));
create policy note_phrases_select_employee on public.note_phrases
  for select to authenticated
  using (is_active and (select private.has_role('employee')));
create policy note_phrases_insert_owner on public.note_phrases
  for insert to authenticated
  with check ((select private.is_owner()));
create policy note_phrases_update_owner on public.note_phrases
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- ---------------------------------------------------------------------------------------
-- 8. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table public.stage_assignments, public.note_phrases
from public, anon, authenticated, service_role;
grant select on table public.stage_assignments, public.note_phrases to authenticated;
grant insert (body) on table public.note_phrases to authenticated;
grant update (body, is_active) on table public.note_phrases to authenticated;

revoke execute on function
  private.is_active_employee(uuid),
  private.profile_name(uuid),
  private.notify_about_job(uuid, text, uuid, jsonb),
  private.record_assignment(uuid, uuid, public.stage_assignment_kind, uuid, uuid, text),
  private.stage_reason(text),
  private.lock_job_of_stage(uuid)
from public, anon, authenticated, service_role;

revoke execute on function
  public.take_stage(uuid),
  public.take_over_stage(uuid, text),
  public.complete_stage(uuid, text, uuid, uuid),
  public.reassign_stage(uuid, uuid, text),
  public.production_staff(),
  public.job_names(uuid[]),
  public.my_activity(integer)
from public, anon, authenticated, service_role;

grant execute on function
  public.take_stage(uuid),
  public.take_over_stage(uuid, text),
  public.complete_stage(uuid, text, uuid, uuid),
  public.reassign_stage(uuid, uuid, text),
  public.production_staff(),
  public.job_names(uuid[]),
  public.my_activity(integer)
to authenticated;
