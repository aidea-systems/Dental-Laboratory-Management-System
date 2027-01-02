-- A job is known by its patient (the owner, 2027-01-01: "worker in laboratory needs to see
-- patient name, in UI wherever its JOB-XXXX change it to patient name (in dentist, worker,
-- owner and free tier lab").
--
-- Until now the owner's lists named no patient and an employee read none. Both change by
-- the owner's own words. What stays: the accountant reads no patient, an invoice, its lines
-- and its PDF hold none, and a notification and a history entry still store only the job's
-- number (the name is looked up when the sentence is shown, and is never copied).
--
--   * job_patient_names   the patient's name of the jobs asked for, for whoever may know it:
--                         the owner for the laboratory's jobs, a dentist for the own
--                         clinic's, an employee for the jobs in production and for those a
--                         stage of which that employee completed ("Moja aktivnost"). The
--                         name only: never the patient's reference or the case. Employees
--                         still have no policy on job_patient_data.
--   * owner_jobs          returns the patient's name as its last column, and can sort by
--                         it. (The search looked through the patient's name already.)

-- ---------------------------------------------------------------------------------------
-- The patient's name of jobs, by id or by number
-- ---------------------------------------------------------------------------------------
-- By number as well: a few lists name their jobs by number only (the jobs of a payment,
-- an employee's own activity). A number is a laboratory's, so for a dentist, whose clinic
-- can work with several laboratories, the application asks by id.
create function public.job_patient_names(
  p_job_ids uuid[] default null,
  p_job_numbers text[] default null
)
returns table (job_id uuid, job_number text, patient_name text)
language sql
stable security definer
set search_path = ''
as $$
  select j.id, j.number, p.patient_name
  from private.jobs j
  join private.job_patient_data p on p.job_id = j.id
  where (j.id = any (p_job_ids) or j.number = any (p_job_numbers))
    and p.patient_name is not null
    and case (select private.active_role())
      when 'owner' then true
      when 'dentist' then j.clinic_id = (select private.current_clinic_id())
      when 'employee' then
        (j.status in ('started', 'correction') and j.archived_at is null and j.closed_at is null)
        or exists (
          select 1 from private.job_stages s
          where s.job_id = j.id and s.completed_by = (select auth.uid())
        )
      else false
    end
$$;

revoke execute on function public.job_patient_names(uuid[], text[])
from public, anon, authenticated, service_role;
grant execute on function public.job_patient_names(uuid[], text[]) to authenticated;

-- ---------------------------------------------------------------------------------------
-- The owner's lists name the patient
-- ---------------------------------------------------------------------------------------
-- A function cannot be given another column in place: it is dropped and made again, as it
-- stood in 20270124100000_laboratory_reads.sql, with the patient's name at the end and
-- one more order to choose.
drop function public.owner_jobs(
    text, text, public.job_status[], uuid, uuid, uuid, public.job_priority, text, text, text,
    date, date, date, text, boolean, integer, integer
  );

create function public.owner_jobs(p_scope text DEFAULT 'active'::text, p_query text DEFAULT NULL::text, p_statuses public.job_status[] DEFAULT NULL::public.job_status[], p_clinic_id uuid DEFAULT NULL::uuid, p_work_type_id uuid DEFAULT NULL::uuid, p_assignee_id uuid DEFAULT NULL::uuid, p_priority public.job_priority DEFAULT NULL::public.job_priority, p_due text DEFAULT NULL::text, p_stage_key text DEFAULT NULL::text, p_delivery text DEFAULT NULL::text, p_completed_from date DEFAULT NULL::date, p_deadline_from date DEFAULT NULL::date, p_deadline_to date DEFAULT NULL::date, p_sort text DEFAULT 'default'::text, p_descending boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, number text, status public.job_status, priority public.job_priority, deadline date, received_date date, completed_at timestamp with time zone, archived_at timestamp with time zone, closed_reason public.job_closed_reason, needs_info boolean, current_stage_name text, stage_key text, stage_status public.stage_status, stage_sequence integer, assignee_id uuid, assignee_name text, clinic_id uuid, clinic_name text, dentist_name text, work_type_name text, delivery_status public.delivery_status, delivery_method public.delivery_method, total bigint, patient_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_direction text := case when p_descending then 'desc' else 'asc' end;
  -- A name without its marks, for sorting. $19 and $20 are the two lists of letters.
  v_fold constant text := 'lower(translate(%s, $19, $20))';
  -- private.stage_key written out: a function call for each of thousands of rows would
  -- take most of the time of a list.
  v_stage_key constant text :=
    'case when j.current_stage_name is null then '''' else lower(translate('
    || 'regexp_replace(btrim(j.current_stage_name), ''\s+'', '' '', ''g''), $19, $20)) end';
  v_order text;
  v_date date := private.search_date(p_query);
  v_patterns text[] := case
    when private.search_date(p_query) is null then private.search_patterns(p_query)
  end;
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- The column to sort by is chosen from this list and never taken from the caller's text.
  v_order := case coalesce(p_sort, 'default')
    when 'number' then format('length(j.number) %1$s, j.number %1$s', v_direction)
    when 'clinic' then format(v_fold || ' %s', 'c.name', v_direction)
    when 'dentist' then format(v_fold || ' %s', 'd.full_name', v_direction)
    when 'work_type' then format(v_fold || ' %s', 'w.name', v_direction)
    when 'patient' then format(v_fold || ' %s nulls last', 'p.patient_name', v_direction)
    when 'status' then format('j.status %s', v_direction)
    when 'stage' then format(v_fold || ' %s nulls last', 'j.current_stage_name', v_direction)
    when 'assignee' then format(v_fold || ' %s nulls last', 'a.full_name', v_direction)
    when 'deadline' then format('j.deadline %s nulls last', v_direction)
    when 'priority' then format('j.priority %s', v_direction)
    when 'received' then format('j.received_date %s', v_direction)
    when 'completed' then format('j.completed_at %s nulls last', v_direction)
    when 'archived' then format('j.archived_at %s nulls last', v_direction)
    else 'j.priority desc, j.deadline asc nulls last'
  end;

  return query execute format(
    $list$
    select
      j.id, j.number, j.status, j.priority, j.deadline, j.received_date, j.completed_at,
      j.archived_at, j.closed_reason, j.needs_info, j.current_stage_name,
      %2$s, s.status, s.sequence, s.assignee_id,
      a.full_name, j.clinic_id, c.name, d.full_name, w.name, dl.status, dl.method,
      count(*) over (), p.patient_name
    from private.jobs j
    join private.clinics c on c.id = j.clinic_id
    join private.dentists d on d.id = j.dentist_id
    join private.work_types w on w.id = j.work_type_id
    left join private.job_patient_data p on p.job_id = j.id
    left join private.job_stages s
      on s.job_id = j.id
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
    left join private.profiles a on a.id = s.assignee_id
    left join private.deliveries dl on dl.job_id = j.id and dl.is_current
    -- What the search looks through, folded once per job and only when there is a search.
    -- translate() is written out here: a function call per row would take most of the time.
    cross join lateral (
      select case when $16::text[] is not null then lower(translate(
        concat_ws(
          ' ', j.number, c.name, d.full_name, w.name, j.description, p.patient_name,
          p.patient_reference
        ),
        $19, $20
      )) end as haystack
    ) h
    where
      case $1
        when 'active' then
          j.archived_at is null and j.closed_at is null and j.status <> 'inquiry'
        when 'open' then j.archived_at is null and j.closed_at is null
        when 'archived' then j.archived_at is not null
        else true
      end
      and ($2::public.job_status[] is null or j.status = any ($2))
      and ($3::uuid is null or j.clinic_id = $3)
      and ($4::uuid is null or j.work_type_id = $4)
      and ($5::uuid is null or s.assignee_id = $5)
      and ($6::public.job_priority is null or j.priority = $6)
      and case $7
        when 'overdue' then j.status in ('started', 'correction') and j.deadline < $8
        when 'soon' then
          j.status in ('started', 'correction') and j.deadline between $8 and $8 + $9
        when 'none' then j.deadline is null
        else true
      end
      and ($10::text is null or %2$s = $10)
      and case $11
        when 'waiting' then j.status = 'done' and dl.status is distinct from 'delivered'
        when 'delivered' then dl.status = 'delivered'
        else true
      end
      and (
        $12::date is null
        or (j.status = 'done' and (j.completed_at at time zone 'Europe/Zagreb')::date >= $12)
      )
      and ($13::date is null or j.deadline >= $13)
      and ($14::date is null or j.deadline <= $14)
      and (
        $15::date is null
        or j.received_date = $15
        or j.deadline = $15
        or (j.completed_at at time zone 'Europe/Zagreb')::date = $15
      )
      and (
        $16::text[] is null
        or h.haystack like all ($16)
        -- Not tied to the row: the matching LOTs are looked up once for the whole list.
        or j.id in (
          select t.job_id
          from private.material_lots l
          join private.inventory_transactions t on t.lot_id = l.id
          where t.job_id is not null
            and lower(translate(l.lot_number, $19, $20)) like all ($16)
        )
      )
    order by %1$s, j.created_at, j.id
    limit $17 offset $18
    $list$,
    v_order, v_stage_key
  )
  using
    coalesce(p_scope, 'active'), p_statuses, p_clinic_id, p_work_type_id, p_assignee_id,
    p_priority, p_due, v_today, v_days, nullif(p_stage_key, ''), p_delivery, p_completed_from,
    p_deadline_from, p_deadline_to, v_date, v_patterns,
    least(greatest(coalesce(p_limit, 50), 1), 500), greatest(coalesce(p_offset, 0), 0),
    private.fold_from(), private.fold_to();
end
$function$;

revoke execute on function public.owner_jobs(
    text, text, public.job_status[], uuid, uuid, uuid, public.job_priority, text, text, text,
    date, date, date, text, boolean, integer, integer
  )
from public, anon, authenticated, service_role;
grant execute on function public.owner_jobs(
    text, text, public.job_status[], uuid, uuid, uuid, public.job_priority, text, text, text,
    date, date, date, text, boolean, integer, integer
  ) to authenticated;
