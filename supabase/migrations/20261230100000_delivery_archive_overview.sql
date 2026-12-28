-- Phase 8: completion, delivery, archive, the owner's overview and search.
-- SRS 13, 15.4, 16.1, 16.3, 17, 21. BUILD_PHASES Phase 8, 4.1, 4.2, 4.4 (point 4), D10, D12,
-- D18, D22.
--
-- What this adds:
--   * deliveries            how a finished job leaves the laboratory: the method, where it
--                           stands, and who confirmed the delivery and when. One record is
--                           the current one; a correction accepted on a finished job starts
--                           a new record and the old one stays (BUILD_PHASES 4.4).
--   * deadline_notices      which deadline warnings a job has already had, so the owner is
--                           told once that a deadline is near and once that it has passed.
--   * set_delivery_status, mark_delivered, archive_job, restore_job (owner).
--   * run_deadline_check    the daily check; set_deadline_warning_days changes how many
--                           days before the deadline the warning comes (2 by default).
--   * owner_jobs            the owner's list: filters, sorting, pages, and a search over the
--                           fields of SRS 21.1 that ignores diacritics and case.
--   * owner_dashboard       the numbers of SRS 16.1. No amount of money (BUILD_PHASES 3.4).
--
-- Who reads what: `deliveries` is read by the owner and by the dentists of the job's
-- clinic; employees never see a finished job. `deadline_notices` is read by nobody.

-- ---------------------------------------------------------------------------------------
-- 1. Types and tables
-- ---------------------------------------------------------------------------------------

-- SRS 13: the dentist collects, the owner delivers personally, or a courier takes it.
create type public.delivery_method as enum ('collection', 'owner_delivery', 'courier');

-- SRS 13.1, in the order a job passes through them.
create type public.delivery_status as enum (
  'waiting', 'completed', 'ready_for_collection', 'out_for_delivery', 'delivered'
);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  clinic_id uuid not null references public.clinics (id),
  -- Not known until the owner chooses it; required before the job is marked as delivered.
  method public.delivery_method,
  status public.delivery_status not null default 'waiting',
  -- One current record per job. Earlier ones are kept as they were (BUILD_PHASES 4.4).
  is_current boolean not null default true,
  -- SRS 13.2: the date and time of the delivery and the user who confirmed it.
  delivered_at timestamptz,
  confirmed_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint deliveries_job_in_clinic
    foreign key (job_id, clinic_id) references public.jobs (id, clinic_id),
  constraint deliveries_delivered_has_time check ((status = 'delivered') = (delivered_at is not null)),
  constraint deliveries_delivered_has_person
    check ((status = 'delivered') = (confirmed_by is not null)),
  constraint deliveries_delivered_has_method check (status <> 'delivered' or method is not null)
);
create unique index deliveries_current_key on public.deliveries (job_id) where is_current;
create index deliveries_job_idx on public.deliveries (job_id, created_at);
create index deliveries_clinic_idx on public.deliveries (clinic_id);

comment on table public.deliveries is
  'How a finished job leaves the laboratory (SRS 13). Changed only by set_delivery_status and mark_delivered.';

-- One row per job and kind of warning. Removed when the job''s deadline changes, so the
-- check starts again for the new date (BUILD_PHASES Phase 8).
create table public.deadline_notices (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  kind text not null constraint deadline_notices_kind check (kind in ('approaching', 'overdue')),
  deadline date not null,
  created_at timestamptz not null default now(),
  constraint deadline_notices_once unique (job_id, kind)
);

comment on table public.deadline_notices is
  'Deadline warnings already sent: one per job and kind. Written only by run_deadline_check.';

-- SRS 15.4: how many days before the deadline the owner is warned. Adjustable.
insert into public.settings (key, value) values ('deadline_warning_days', '2'::jsonb);

-- What the lists and the daily check look for.
create index jobs_open_deadline_idx on public.jobs (deadline)
  where status in ('started', 'correction') and archived_at is null and closed_at is null
    and deadline is not null;
create index jobs_completed_idx on public.jobs (completed_at) where status = 'done';
create index jobs_archived_idx on public.jobs (archived_at) where archived_at is not null;
create index job_events_recent_idx on public.job_events (created_at desc);

create trigger deliveries_touch before update on public.deliveries
  for each row execute function private.touch_updated_at();
create trigger deliveries_created_by before insert on public.deliveries
  for each row execute function private.stamp_created_by();
create trigger deliveries_audit after insert or update or delete on public.deliveries
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 2. Text without diacritics (SRS 21.1: "Zivkovic" finds "Živković")
-- ---------------------------------------------------------------------------------------

-- The letters that carry a mark, in both cases, and the plain letter for each of them, in
-- the same order. Listing both cases keeps the result independent of the database's locale.
create function private.fold_from() returns text
language sql immutable parallel safe set search_path = ''
as $$
  select 'čćđšžČĆĐŠŽ' || 'áàâäãåÁÀÂÄÃÅ' || 'éèêëÉÈÊË' || 'íìîïÍÌÎÏ' || 'óòôöõőÓÒÔÖÕŐ'
    || 'úùûüűÚÙÛÜŰ' || 'ñÑ' || 'ýÿÝ' || 'łŁ'
$$;

create function private.fold_to() returns text
language sql immutable parallel safe set search_path = ''
as $$
  select 'ccdszccdsz' || 'aaaaaaaaaaaa' || 'eeeeeeee' || 'iiiiiiii' || 'oooooooooooo'
    || 'uuuuuuuuuu' || 'nn' || 'yyy' || 'll'
$$;

-- Lower case, with every letter that carries a mark replaced by its plain letter. No
-- extension is needed.
create function private.fold(p_text text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select lower(translate(coalesce(p_text, ''), private.fold_from(), private.fold_to()))
$$;

-- D22: stages are grouped by name, ignoring case and extra spaces. Marks are ignored too,
-- so "Zavrsna obrada" and "Završna  obrada" are one column.
create function private.stage_key(p_name text) returns text
language sql immutable parallel safe set search_path = ''
as $$ select private.fold(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g')) $$;

-- The words of a search as patterns: at most eight, each with the characters that mean
-- something to LIKE made harmless.
create function private.search_patterns(p_query text) returns text[]
language sql immutable set search_path = ''
as $$
  select array_agg(
    '%' || replace(replace(replace(w.word, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    order by w.ord
  )
  from (
    select s.word, s.ord
    from regexp_split_to_table(private.fold(btrim(coalesce(p_query, ''))), '\s+')
      with ordinality as s (word, ord)
    where s.word <> ''
    order by s.ord
    limit 8
  ) w
$$;

-- A search that is a date ("27.12.2026." or "27.12.2026"), or null.
create function private.search_date(p_query text) returns date
language plpgsql immutable set search_path = ''
as $$
declare
  v_parts text[];
begin
  v_parts := regexp_match(
    btrim(coalesce(p_query, '')), '^([0-9]{1,2})\.\s?([0-9]{1,2})\.\s?([0-9]{4})\.?$'
  );
  if v_parts is null then
    return null;
  end if;
  return make_date(v_parts[3]::integer, v_parts[2]::integer, v_parts[1]::integer);
exception
  when others then
    return null;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Delivery follows the job
-- ---------------------------------------------------------------------------------------

-- The current delivery record of a job, made when there is none yet.
create function private.current_delivery(p_job public.jobs) returns public.deliveries
language plpgsql security definer set search_path = ''
as $$
declare
  v_delivery public.deliveries;
begin
  select * into v_delivery
  from public.deliveries d
  where d.job_id = p_job.id and d.is_current
  for update;
  if not found then
    insert into public.deliveries (job_id, clinic_id, status)
    values (
      p_job.id, p_job.clinic_id,
      case when p_job.status = 'done' then 'completed' else 'waiting' end::public.delivery_status
    )
    returning * into v_delivery;
  end if;
  return v_delivery;
end
$$;

-- Runs after every change of a job, whichever function made it:
--   * a new deadline: the warnings start again;
--   * production finished: the delivery is "completed in laboratory" and the dentist is
--     told (SRS 13.1, 15.3);
--   * a correction accepted on a finished job: a new delivery record (BUILD_PHASES 4.4).
create function private.follow_job_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_current public.deliveries;
begin
  if new.deadline is distinct from old.deadline then
    delete from public.deadline_notices n where n.job_id = new.id;
  end if;

  if new.status = 'done' and old.status = 'started' then
    update public.deliveries d
    set status = 'completed'
    where d.job_id = new.id and d.is_current and d.status = 'waiting';
    if not exists (select 1 from public.deliveries d where d.job_id = new.id and d.is_current) then
      insert into public.deliveries (job_id, clinic_id, status)
      values (new.id, new.clinic_id, 'completed');
    end if;
    perform private.notify_job_dentist(
      'job_completed', new.id, jsonb_build_object('number', new.number)
    );
  elsif old.correction_from = 'done' and new.correction_from = 'started' then
    select * into v_current
    from public.deliveries d
    where d.job_id = new.id and d.is_current
    for update;
    if found then
      update public.deliveries d set is_current = false where d.id = v_current.id;
    end if;
    insert into public.deliveries (job_id, clinic_id, method, status)
    values (new.id, new.clinic_id, v_current.method, 'waiting');
  end if;

  return null;
end
$$;

create trigger jobs_follow_change after update on public.jobs
  for each row execute function private.follow_job_change();

-- Jobs finished before this migration get their record now.
insert into public.deliveries (job_id, clinic_id, status)
select j.id, j.clinic_id, 'completed'
from public.jobs j
where j.status = 'done';

-- ---------------------------------------------------------------------------------------
-- 4. Delivery, archive (SRS 13, 21.2; BUILD_PHASES 4.1)
-- ---------------------------------------------------------------------------------------

create function private.lock_job_for_owner(p_job_id uuid) returns public.jobs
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
  return v_job;
end
$$;

-- SRS 13.1: the owner changes the method and the status by hand. "Delivered" is not set
-- here: mark_delivered records who confirmed it and when.
create function public.set_delivery_status(
  p_job_id uuid,
  p_method public.delivery_method default null,
  p_status public.delivery_status default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_delivery public.deliveries;
  v_method public.delivery_method;
  v_status public.delivery_status;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  perform private.check_job_open(v_job);
  if p_method is null and p_status is null then
    raise exception 'delivery_nothing_given';
  end if;
  if p_status = 'delivered' then
    raise exception 'delivery_status_invalid';
  end if;

  perform private.set_audit_action('delivery.changed');
  v_delivery := private.current_delivery(v_job);
  v_method := coalesce(p_method, v_delivery.method);
  v_status := coalesce(p_status, v_delivery.status);

  if p_status is not null then
    -- Until production is finished the status is "waiting" by itself.
    if v_job.status <> 'done' then
      raise exception 'job_not_finished';
    end if;
    if p_status = 'waiting' then
      raise exception 'delivery_status_invalid';
    end if;
    if p_status in ('ready_for_collection', 'out_for_delivery') and v_method is null then
      raise exception 'delivery_method_required';
    end if;
    if (p_status = 'ready_for_collection' and v_method <> 'collection')
       or (p_status = 'out_for_delivery' and v_method = 'collection') then
      raise exception 'delivery_status_invalid';
    end if;
  elsif (v_status = 'ready_for_collection' and v_method <> 'collection')
        or (v_status = 'out_for_delivery' and v_method = 'collection') then
    -- The method changed under a status that belongs to the other method.
    v_status := 'completed';
  end if;

  if v_method is distinct from v_delivery.method or v_status <> v_delivery.status then
    update public.deliveries d
    set method = v_method,
        status = v_status,
        delivered_at = case when v_status = 'delivered' then d.delivered_at end,
        confirmed_by = case when v_status = 'delivered' then d.confirmed_by end
    where d.id = v_delivery.id;
  end if;

  if v_method is distinct from v_delivery.method then
    perform private.add_job_event(
      v_job.id, 'delivery.method_changed', jsonb_build_object('method', v_method), false, false
    );
  end if;
  if v_status <> v_delivery.status then
    perform private.add_job_event(
      v_job.id, 'delivery.status_changed',
      jsonb_build_object('status', v_status, 'from', v_delivery.status),
      false, v_status in ('ready_for_collection', 'out_for_delivery')
    );
    -- SRS 15.3: the dentist is told that the work can be collected, or is on its way.
    if v_status = 'ready_for_collection' then
      perform private.notify_job_dentist(
        'job_ready_for_collection', v_job.id, jsonb_build_object('number', v_job.number)
      );
    elsif v_status = 'out_for_delivery' then
      perform private.notify_job_dentist(
        'job_out_for_delivery', v_job.id, jsonb_build_object('number', v_job.number)
      );
    end if;
  end if;

  perform private.set_audit_action('');
end
$$;

-- SRS 13.2: "Označi kao isporučeno" records the date and time, who confirmed it and how
-- the work left. No signature.
create function public.mark_delivered(
  p_job_id uuid,
  p_method public.delivery_method default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_delivery public.deliveries;
  v_method public.delivery_method;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  perform private.check_job_open(v_job);
  if v_job.status <> 'done' then
    raise exception 'job_not_finished';
  end if;

  perform private.set_audit_action('job.delivered');
  v_delivery := private.current_delivery(v_job);
  if v_delivery.status = 'delivered' then
    raise exception 'already_delivered';
  end if;
  v_method := coalesce(p_method, v_delivery.method);
  if v_method is null then
    raise exception 'delivery_method_required';
  end if;

  update public.deliveries d
  set method = v_method, status = 'delivered', delivered_at = now(),
      confirmed_by = (select auth.uid())
  where d.id = v_delivery.id;

  perform private.add_job_event(
    v_job.id, 'job.delivered', jsonb_build_object('method', v_method), false, true
  );

  perform private.set_audit_action('');
end
$$;

-- SRS 13.3: after delivery a job can be moved to the archive. A rejected or cancelled one
-- can be archived as it is. A job that is still being made, or waits to be delivered, cannot.
create function public.archive_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  if v_job.archived_at is not null then
    raise exception 'job_archived';
  end if;
  if v_job.closed_at is null then
    if v_job.status <> 'done' then
      raise exception 'job_not_finished';
    end if;
    if not exists (
      select 1 from public.deliveries d
      where d.job_id = v_job.id and d.is_current and d.status = 'delivered'
    ) then
      raise exception 'job_not_delivered';
    end if;
  end if;

  perform private.set_audit_action('job.archived');
  update public.jobs set archived_at = now() where id = v_job.id;
  perform private.add_job_event(v_job.id, 'job.archived', '{}'::jsonb, false, false);
  perform private.set_audit_action('');
end
$$;

-- D18: an archived job is restored before anything else can happen to it.
create function public.restore_job(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  if v_job.archived_at is null then
    raise exception 'job_not_archived';
  end if;

  perform private.set_audit_action('job.restored');
  update public.jobs set archived_at = null where id = v_job.id;
  perform private.add_job_event(v_job.id, 'job.restored', '{}'::jsonb, false, false);
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Deadlines (SRS 15.4)
-- ---------------------------------------------------------------------------------------

create function public.set_deadline_warning_days(p_days integer) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_days is null or p_days < 0 or p_days > 30 then
    raise exception 'warning_days_invalid';
  end if;

  perform private.set_audit_action('settings.deadline_warning_changed');
  update public.settings set value = to_jsonb(p_days) where key = 'deadline_warning_days';
  if not found then
    insert into public.settings (key, value) values ('deadline_warning_days', to_jsonb(p_days));
  end if;
  perform private.set_audit_action('');
end
$$;

-- The daily check. A job in production whose deadline is within the warning period gets
-- one "approaching" notice; one whose deadline has passed gets one "overdue" notice. Run
-- as often as you like: a job is never told twice about the same thing, unless its
-- deadline was changed in between. Returns how many notices were new.
create function public.run_deadline_check() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
  v_count integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  with due as (
    select
      j.id, j.number, j.deadline,
      case when j.deadline < v_today then 'overdue' else 'approaching' end as kind
    from public.jobs j
    where j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
      and j.deadline is not null
      and j.deadline <= v_today + v_days
  ),
  fresh as (
    insert into public.deadline_notices (job_id, kind, deadline)
    select d.id, d.kind, d.deadline from due d
    on conflict (job_id, kind) do nothing
    returning job_id, kind
  ),
  told as (
    insert into public.notifications (recipient_id, type, job_id, payload)
    select
      p.id,
      case when f.kind = 'overdue' then 'job_deadline_overdue' else 'job_deadline_approaching' end,
      d.id,
      jsonb_build_object('number', d.number, 'deadline', d.deadline)
    from fresh f
    join due d on d.id = f.job_id
    cross join public.profiles p
    where p.role = 'owner' and p.status = 'active'
    returning 1
  )
  select count(*) into v_count from fresh;

  return v_count;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. The owner's list of jobs (SRS 17, 21.1)
-- ---------------------------------------------------------------------------------------

-- One function behind the table, the boards, the calendar and the search.
--   p_scope      'active' (not archived, not closed, not an inquiry), 'open' (the same with
--                inquiries), 'archived', 'all'
--   p_query      words that must all be found in the job's number, clinic, dentist, type of
--                work, description, patient name and patient reference taken together, or
--                all in the number of a LOT used on the job; or a date, matched against
--                the day received, the deadline and the day completed
--   p_due        'overdue', 'soon' (within the warning period), 'none' (no deadline)
--   p_delivery   'waiting' (finished, not delivered), 'delivered'
--   p_sort       'default' (priority, then the nearest deadline: SRS 14.3) or a column
-- Every row carries the number of rows that match, for the pages.
create function public.owner_jobs(
  p_scope text default 'active',
  p_query text default null,
  p_statuses public.job_status[] default null,
  p_clinic_id uuid default null,
  p_work_type_id uuid default null,
  p_assignee_id uuid default null,
  p_priority public.job_priority default null,
  p_due text default null,
  p_stage_key text default null,
  p_delivery text default null,
  p_completed_from date default null,
  p_deadline_from date default null,
  p_deadline_to date default null,
  p_sort text default 'default',
  p_descending boolean default false,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  number text,
  status public.job_status,
  priority public.job_priority,
  deadline date,
  received_date date,
  completed_at timestamptz,
  archived_at timestamptz,
  closed_reason public.job_closed_reason,
  needs_info boolean,
  current_stage_name text,
  stage_key text,
  stage_status public.stage_status,
  stage_sequence integer,
  assignee_id uuid,
  assignee_name text,
  clinic_id uuid,
  clinic_name text,
  dentist_name text,
  work_type_name text,
  delivery_status public.delivery_status,
  delivery_method public.delivery_method,
  total bigint
)
language plpgsql stable security definer set search_path = ''
as $$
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
      count(*) over ()
    from public.jobs j
    join public.clinics c on c.id = j.clinic_id
    join public.dentists d on d.id = j.dentist_id
    join public.work_types w on w.id = j.work_type_id
    left join public.job_patient_data p on p.job_id = j.id
    left join public.job_stages s
      on s.job_id = j.id
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
    left join public.profiles a on a.id = s.assignee_id
    left join public.deliveries dl on dl.job_id = j.id and dl.is_current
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
          from public.material_lots l
          join public.inventory_transactions t on t.lot_id = l.id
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
$$;

-- ---------------------------------------------------------------------------------------
-- 7. The owner's dashboard (SRS 16.1). Numbers of jobs only: never money (SRS 16.2).
-- ---------------------------------------------------------------------------------------

create function public.owner_dashboard() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
  v_month date := date_trunc('month', private.today())::date;
  v_counts jsonb;
  v_stages jsonb;
  v_people jsonb;
  v_unread bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'active', count(*) filter (where o.in_production),
    'inquiries', count(*) filter (where o.status = 'inquiry' and not o.needs_info),
    'completed_this_month', count(*) filter (
      where o.status = 'done'
        and (o.completed_at at time zone 'Europe/Zagreb')::date >= v_month
    ),
    'overdue', count(*) filter (where o.in_production and o.deadline < v_today),
    'soon', count(*) filter (
      where o.in_production and o.deadline between v_today and v_today + v_days
    ),
    'corrections', count(*) filter (where o.status = 'correction' and not o.archived),
    'to_deliver', count(*) filter (
      where o.status = 'done' and not o.archived and o.delivery is distinct from 'delivered'
    )
  )
  into v_counts
  from (
    select
      j.status, j.needs_info, j.deadline, j.completed_at,
      j.archived_at is not null as archived,
      j.status in ('started', 'correction') and j.archived_at is null as in_production,
      dl.status as delivery
    from public.jobs j
    left join public.deliveries dl on dl.job_id = j.id and dl.is_current
    where j.closed_at is null
      and (j.archived_at is null or j.status = 'done')
  ) o;

  -- D22: jobs in production by the name of their current stage.
  select coalesce(jsonb_agg(
    jsonb_build_object('key', g.key, 'name', g.name, 'count', g.jobs)
    order by g.position, g.name
  ), '[]'::jsonb)
  into v_stages
  from (
    select
      private.stage_key(j.current_stage_name) as key,
      min(j.current_stage_name) as name,
      count(*) as jobs,
      avg(s.sequence) as position
    from public.jobs j
    left join public.job_stages s
      on s.job_id = j.id
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
    where j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
      and j.current_stage_name is not null
    group by 1
  ) g;

  -- Who holds how many stages. Every employee is listed, also with none.
  select coalesce(jsonb_agg(
    jsonb_build_object('id', w.id, 'name', w.full_name, 'count', w.stages)
    order by w.stages desc, w.full_name
  ), '[]'::jsonb)
  into v_people
  from (
    select p.id, p.full_name, count(h.id) as stages
    from public.profiles p
    left join (
      select s.id, s.assignee_id
      from public.job_stages s
      join public.jobs j on j.id = s.job_id
      where s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
        and j.status in ('started', 'correction')
        and j.archived_at is null
        and j.closed_at is null
    ) h on h.assignee_id = p.id
    where p.status = 'active' and p.role in ('employee', 'owner')
    group by p.id, p.full_name, p.role
    having p.role = 'employee' or count(h.id) > 0
  ) w;

  -- Conversations with a clinic that hold something the owner has not read.
  select count(*) into v_unread
  from (
    select c.job_id
    from public.external_comments c
    left join public.comment_reads r
      on r.job_id = c.job_id and r.channel = 'external' and r.profile_id = v_me
    where c.author_id <> v_me and c.seq > coalesce(r.last_seq, 0)
    group by c.job_id
  ) u;

  return v_counts || jsonb_build_object(
    'unread_conversations', v_unread,
    'warning_days', v_days,
    'by_stage', v_stages,
    'workload', v_people
  );
end
$$;

-- ---------------------------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------------------------

alter table public.deliveries enable row level security;
alter table public.deadline_notices enable row level security;

create policy deliveries_select_owner on public.deliveries
  for select to authenticated
  using ((select private.is_owner()));
-- A clinic sees where its own work stands. Employees have no policy: a finished job is
-- not theirs to see (SRS 13.3).
create policy deliveries_select_dentist on public.deliveries
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

-- No policy on deadline_notices: only run_deadline_check reads and writes it.

-- ---------------------------------------------------------------------------------------
-- 9. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table public.deliveries, public.deadline_notices
from public, anon, authenticated, service_role;

grant select on table public.deliveries to authenticated;

revoke execute on function
  private.fold_from(),
  private.fold_to(),
  private.fold(text),
  private.stage_key(text),
  private.search_patterns(text),
  private.search_date(text),
  private.current_delivery(public.jobs),
  private.follow_job_change(),
  private.lock_job_for_owner(uuid)
from public, anon, authenticated, service_role;

revoke execute on function
  public.set_delivery_status(uuid, public.delivery_method, public.delivery_status),
  public.mark_delivered(uuid, public.delivery_method),
  public.archive_job(uuid),
  public.restore_job(uuid),
  public.set_deadline_warning_days(integer),
  public.run_deadline_check(),
  public.owner_jobs(
    text, text, public.job_status[], uuid, uuid, uuid, public.job_priority, text, text, text,
    date, date, date, text, boolean, integer, integer
  ),
  public.owner_dashboard()
from public, anon, authenticated, service_role;

grant execute on function
  public.set_delivery_status(uuid, public.delivery_method, public.delivery_status),
  public.mark_delivered(uuid, public.delivery_method),
  public.archive_job(uuid),
  public.restore_job(uuid),
  public.set_deadline_warning_days(integer),
  public.run_deadline_check(),
  public.owner_jobs(
    text, text, public.job_status[], uuid, uuid, uuid, public.job_priority, text, text, text,
    date, date, date, text, boolean, integer, integer
  ),
  public.owner_dashboard()
to authenticated;
