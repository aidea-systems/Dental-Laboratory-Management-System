-- The owner works on jobs as well (the owner, 2027-01-01: "make it so that owner can take
-- posao himself and then finish phase and all that because in most laboratories owners
-- work as well").
--
-- The owner could already complete any stage (complete_stage). What was missing is the
-- taking: a stage was an employee's to take, and the owner could give one to an employee
-- only.
--
--   * take_stage      the owner takes a free stage, as an employee does.
--   * reassign_stage  the owner can name themself: a stage a colleague holds moves to the
--                     owner (with the reason, as every move has), and nobody is sent a
--                     notification about their own doing.
--
-- Nothing else changes: the history, the record of who had a stage and the employees'
-- lists already name whoever holds a stage, and production_staff() already lists the owner.

CREATE OR REPLACE FUNCTION public.take_stage(p_stage_id uuid)
 RETURNS TABLE(taken boolean, assignee_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_stage public.job_stages;
begin
  -- An employee, and the owner, who works in most laboratories as well.
  if not (private.has_role('employee') or private.is_owner()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('stage.taken');

  update private.job_stages s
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
  from private.job_stages s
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
$function$;

CREATE OR REPLACE FUNCTION public.reassign_stage(p_stage_id uuid, p_assignee_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  select * into v_stage from private.job_stages s where s.id = p_stage_id for update;
  if v_stage.status not in ('available', 'in_progress') or v_stage.kind <> 'production' then
    raise exception 'stage_not_assignable';
  end if;
  if p_assignee_id is not distinct from v_stage.assignee_id then
    raise exception 'stage_already_assigned';
  end if;
  -- An employee whose account is in use, or the owner themself.
  if p_assignee_id is not null
     and p_assignee_id <> (select auth.uid())
     and not private.is_active_employee(p_assignee_id) then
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
    update private.job_stages
    set status = 'available', assignee_id = null, started_at = null
    where id = p_stage_id;
  elsif v_stage.assignee_id is null then
    update private.job_stages
    set status = 'in_progress', assignee_id = p_assignee_id, started_at = now()
    where id = p_stage_id;
  else
    update private.job_stages set assignee_id = p_assignee_id where id = p_stage_id;
  end if;

  perform private.record_assignment(
    v_job.id, p_stage_id, v_kind, v_stage.assignee_id, p_assignee_id, v_reason
  );
  perform private.add_job_event(
    v_job.id, 'stage.' || v_kind::text, jsonb_build_object('stage', v_stage.name), true, false
  );
  -- Nobody is told about what they did themselves.
  if p_assignee_id is not null and p_assignee_id <> (select auth.uid()) then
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
$function$;
