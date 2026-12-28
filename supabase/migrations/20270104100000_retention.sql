-- Phase 10: retention.
--
-- BUILD_PHASES Phase 10: "Retention settings per category, notice before expiry,
-- controlled deletion with confirmation. No default periods until confirmed."
-- SRS 22.4: configurable retention policies, retention metadata, notifications before
-- deadlines, controlled deletion where legally permitted. "Do not hardcode unverified
-- retention periods."  Q7 (open): "No automatic deletion".
--
-- What this migration decides:
--
--   * A period is a number of years per category, typed by the owner. It starts as "none":
--     nothing expires and nothing can be deleted until the owner has entered a period.
--   * The clock of a job starts on the day it was closed for good: finished, delivered or
--     closed (cancelled, rejected), whichever is the latest. An open job never expires.
--   * Nothing is ever deleted by itself. A job whose period has passed is listed; the
--     owner deletes one job at a time and types the job's number to confirm.
--   * Two categories can be deleted, the two that hold a patient: the patient's data of a
--     job, and the files of a job (scans, photographs, the laboratory's own files). The
--     job itself, its stages, its materials and LOTs, its history, its messages and its
--     invoices stay: traceability and bookkeeping need them, and how long they must be
--     kept is a question for the laboratory's adviser (Q7).
--   * The audit log keeps whole rows, so it holds the patient's name and the names of
--     files. A deletion removes exactly those values from the log's old entries and keeps
--     the entries: who did what and when stays on record.
--   * The bytes of a file are removed through the Storage API by the owner's own session
--     (Supabase: deleting a row of storage.objects with SQL leaves the bytes behind). The
--     one policy for deleting an object allows it only for a file this migration's
--     function has marked as deleted.

-- ---------------------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------------------

create type public.retention_category as enum ('patient_data', 'job_files');

create table public.retention_settings (
  id uuid primary key default gen_random_uuid(),
  category public.retention_category not null unique,
  -- Null: no period has been entered. Nothing of this category expires.
  years integer constraint retention_settings_years_range check (years between 1 and 100),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

comment on table public.retention_settings is
  'How many years each category is kept after a job is closed. No period until the owner enters one.';

insert into public.retention_settings (category) values ('patient_data'), ('job_files');

alter table public.retention_settings enable row level security;

create policy retention_settings_select_owner on public.retention_settings
  for select to authenticated
  using ((select private.is_owner()));

create trigger retention_settings_audit
  after insert or update or delete on public.retention_settings
  for each row execute function private.audit_row_change();

revoke all on table public.retention_settings from public, anon, authenticated;
grant select on table public.retention_settings to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. A deleted file keeps its record and loses everything else
-- ---------------------------------------------------------------------------------------

alter table public.job_files add column purged_at timestamptz;
alter table public.job_file_versions add column purged_at timestamptz;
alter table public.internal_files add column purged_at timestamptz;

comment on column public.job_file_versions.purged_at is
  'When the file was deleted after its retention period. The record stays, without a name.';

-- Nobody reads the record of a deleted file: not in a list, not for a download link, not
-- in an export. A restrictive policy is added to whatever the role's own policy allows.
create policy job_files_not_purged on public.job_files
  as restrictive for select to authenticated
  using (purged_at is null);
create policy job_file_versions_not_purged on public.job_file_versions
  as restrictive for select to authenticated
  using (purged_at is null);
create policy internal_files_not_purged on public.internal_files
  as restrictive for select to authenticated
  using (purged_at is null);

-- Reading the bytes: as before, and never a deleted file for a dentist or an employee.
-- The owner still reads the object, because Storage deletes only what the caller may read.
create or replace function private.can_read_object(p_bucket text, p_name text) returns boolean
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
          and v.purged_at is null
          and f.visibility = 'clinic'
          and f.clinic_id = private.current_clinic_id()
        )
      )
  )
$$;

create or replace function private.can_read_internal_file(p_bucket text, p_name text)
returns boolean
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
          and f.purged_at is null
          and private.has_role('employee')
          and private.job_in_production(f.job_id)
        )
      )
  )
$$;

-- The one way an object leaves Storage: the owner, and only an object whose record says
-- that it was deleted after its period.
create function private.can_remove_object(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() and (
    exists (
      select 1 from public.job_file_versions v
      where v.bucket = p_bucket and v.storage_path = p_name and v.purged_at is not null
    )
    or exists (
      select 1 from public.internal_files f
      where f.bucket = p_bucket and f.storage_path = p_name and f.purged_at is not null
    )
  )
$$;

create policy retention_delete_purged on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('clinic-files', 'internal-files')
    and private.can_remove_object(bucket_id, name)
  );

-- ---------------------------------------------------------------------------------------
-- 3. The audit log: values can be taken out of old entries, entries cannot
-- ---------------------------------------------------------------------------------------

-- Append-only as before. The one exception: while a deletion of this migration is
-- running, the saved row of an entry may lose values. Who, what, which record and when
-- must be exactly as they were, or the change is refused like any other.
create or replace function private.forbid_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_table_name = 'audit_log' and tg_op = 'UPDATE' then
    if current_setting('app.retention_scrub', true) = 'on' then
      if (to_jsonb(new) - 'before' - 'after') = (to_jsonb(old) - 'before' - 'after') then
        return new;
      end if;
    end if;
  end if;
  raise exception 'append_only'
    using errcode = '42501', detail = format('%I is append-only', tg_table_name);
end
$$;

create function private.scrub_audit(p_table text, p_ids uuid[], p_keys text[]) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_ids is null then
    return;
  end if;
  perform set_config('app.retention_scrub', 'on', true);
  update public.audit_log a
  set before = a.before - p_keys, after = a.after - p_keys
  where a.entity_type = p_table and a.entity_id = any (p_ids);
  perform set_config('app.retention_scrub', '', true);
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. When a job's period ends
-- ---------------------------------------------------------------------------------------

-- A notice is shown this many days before a period ends.
create function private.retention_notice_days() returns integer
language sql immutable set search_path = ''
as $$ select 30 $$;

-- The day a job was closed for good, in the laboratory's time; null while it is open.
create function private.job_closed_on(p_job public.jobs) returns date
language sql stable security definer set search_path = ''
as $$
  select (
    greatest(
      p_job.completed_at,
      p_job.closed_at,
      (select d.delivered_at from public.deliveries d where d.job_id = p_job.id and d.is_current)
    ) at time zone 'Europe/Zagreb'
  )::date
  where p_job.status = 'done' or p_job.closed_at is not null
$$;

-- Whether a job still holds anything of a category. A file counts until its bytes are
-- gone from Storage, so a deletion that was interrupted stays on the list.
create function private.job_holds(p_job_id uuid, p_category public.retention_category)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_category
    when 'patient_data' then exists (
      select 1 from public.job_patient_data d
      where d.job_id = p_job_id
        and (
          d.patient_name is not null
          or d.patient_reference is not null
          or d.case_description is not null
        )
    )
    else exists (
      select 1
      from public.job_file_versions v
      join public.job_files f on f.id = v.file_id
      where f.job_id = p_job_id
        and v.status = 'ready'
        and (
          v.purged_at is null
          or exists (
            select 1 from storage.objects o
            where o.bucket_id = v.bucket and o.name = v.storage_path
          )
        )
    )
    or exists (
      select 1
      from public.internal_files f
      where f.job_id = p_job_id
        and f.status = 'ready'
        and (
          f.purged_at is null
          or exists (
            select 1 from storage.objects o
            where o.bucket_id = f.bucket and o.name = f.storage_path
          )
        )
    )
  end
$$;

-- The jobs whose period has ended or ends within the notice, soonest first. No patient
-- and no file name: a number, a clinic and two dates.
create function public.retention_jobs(p_category public.retention_category)
returns table (
  job_id uuid,
  job_number text,
  clinic_name text,
  closed_on date,
  expires_on date,
  expired boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_years integer;
  v_today date := private.today();
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select s.years into v_years from public.retention_settings s where s.category = p_category;
  if v_years is null then
    return;
  end if;

  return query
  select x.id, x.number, x.clinic, x.closed, x.expires, x.expires <= v_today
  from (
    select j.id, j.number, c.name as clinic, private.job_closed_on(j) as closed,
      (private.job_closed_on(j) + make_interval(years => v_years))::date as expires
    from public.jobs j
    join public.clinics c on c.id = j.clinic_id
    where j.status = 'done' or j.closed_at is not null
  ) x
  where x.expires <= v_today + private.retention_notice_days()
    and private.job_holds(x.id, p_category)
  order by x.expires, x.number
  limit 500;
end
$$;

-- Each category with its period and how many jobs wait: for the settings page and for
-- the notice on the owner's first page.
create function public.retention_overview()
returns table (
  category public.retention_category,
  years integer,
  expired_count bigint,
  soon_count bigint
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  select s.category, s.years, coalesce(n.expired, 0), coalesce(n.soon, 0)
  from public.retention_settings s
  left join lateral (
    select count(*) filter (where r.expired) as expired,
      count(*) filter (where not r.expired) as soon
    from public.retention_jobs(s.category) r
  ) n on true
  order by s.category;
end
$$;

create function public.set_retention_period(
  p_category public.retention_category,
  p_years integer default null
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_category is null then
    raise exception 'value_required';
  end if;
  if p_years is not null and (p_years < 1 or p_years > 100) then
    raise exception 'retention_years_invalid';
  end if;

  perform private.set_audit_action('retention.period_set');
  update public.retention_settings s
  set years = p_years, updated_at = now(), updated_by = (select auth.uid())
  where s.category = p_category;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Controlled deletion
-- ---------------------------------------------------------------------------------------

-- The questions every deletion answers first: the owner, a period that was entered and
-- has passed for this job, and the job's number typed by the person.
create function private.retention_check(
  p_job_id uuid,
  p_category public.retention_category,
  p_confirm text
) returns public.jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_years integer;
  v_closed date;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  select s.years into v_years from public.retention_settings s where s.category = p_category;
  if v_years is null then
    raise exception 'retention_not_set';
  end if;
  v_closed := private.job_closed_on(v_job);
  if v_closed is null
     or (v_closed + make_interval(years => v_years))::date > private.today() then
    raise exception 'retention_not_expired';
  end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> v_job.number then
    raise exception 'confirmation_mismatch';
  end if;
  return v_job;
end
$$;

-- The patient's name, reference and case description of one job. Asking twice is not an
-- error: the second time there is nothing left to delete.
create function public.delete_expired_patient_data(p_job_id uuid, p_confirm text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_ids uuid[];
begin
  v_job := private.retention_check(p_job_id, 'patient_data', p_confirm);
  if not private.job_holds(v_job.id, 'patient_data') then
    return;
  end if;

  perform private.set_audit_action('retention.patient_data_deleted');
  with emptied as (
    update public.job_patient_data d
    set patient_name = null, patient_reference = null, case_description = null
    where d.job_id = v_job.id
    returning d.id
  )
  select array_agg(e.id) into v_ids from emptied e;
  perform private.set_audit_action('');

  perform private.scrub_audit(
    'job_patient_data', v_ids, array['patient_name', 'patient_reference', 'case_description']
  );
  perform private.add_job_event(
    v_job.id, 'retention.patient_data_deleted', '{}'::jsonb, false, true
  );
end
$$;

-- The files of one job: the records lose their names and are hidden, and the answer is
-- the list of objects whose bytes the caller must now remove from Storage. Asking again
-- gives whatever is still stored, so an interrupted deletion can be finished.
create function public.delete_expired_job_files(p_job_id uuid, p_confirm text)
returns table (bucket text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_versions uuid[];
  v_files uuid[];
  v_internal uuid[];
begin
  v_job := private.retention_check(p_job_id, 'job_files', p_confirm);

  perform private.set_audit_action('retention.files_deleted');
  with gone as (
    update public.job_file_versions v
    set purged_at = now(), original_name = 'deleted', description = null
    from public.job_files f
    where f.id = v.file_id and f.job_id = v_job.id
      and v.status = 'ready' and v.purged_at is null
    returning v.id
  )
  select array_agg(g.id) into v_versions from gone g;

  with gone as (
    update public.job_files f
    set purged_at = now(), name = 'deleted'
    where f.job_id = v_job.id and f.purged_at is null
      and exists (
        select 1 from public.job_file_versions v
        where v.file_id = f.id and v.purged_at is not null
      )
    returning f.id
  )
  select array_agg(g.id) into v_files from gone g;

  with gone as (
    update public.internal_files f
    set purged_at = now(), original_name = 'deleted'
    where f.job_id = v_job.id and f.status = 'ready' and f.purged_at is null
    returning f.id
  )
  select array_agg(g.id) into v_internal from gone g;
  perform private.set_audit_action('');

  perform private.scrub_audit('job_file_versions', v_versions, array['original_name', 'description']);
  perform private.scrub_audit('job_files', v_files, array['name']);
  perform private.scrub_audit('internal_files', v_internal, array['original_name']);
  if v_versions is not null or v_internal is not null then
    perform private.add_job_event(v_job.id, 'retention.files_deleted', '{}'::jsonb, true, true);
  end if;

  return query
  select v.bucket, v.storage_path
  from public.job_file_versions v
  join public.job_files f on f.id = v.file_id
  where f.job_id = v_job.id and v.purged_at is not null
    and exists (
      select 1 from storage.objects o where o.bucket_id = v.bucket and o.name = v.storage_path
    )
  union all
  select f.bucket, f.storage_path
  from public.internal_files f
  where f.job_id = v_job.id and f.purged_at is not null
    and exists (
      select 1 from storage.objects o where o.bucket_id = f.bucket and o.name = f.storage_path
    );
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on function
  private.can_remove_object(text, text),
  private.scrub_audit(text, uuid[], text[]),
  private.retention_notice_days(),
  private.job_closed_on(public.jobs),
  private.job_holds(uuid, public.retention_category),
  private.retention_check(uuid, public.retention_category, text)
from public, anon, authenticated, service_role;

-- The one a policy calls.
grant execute on function private.can_remove_object(text, text) to authenticated;

revoke all on function
  public.retention_jobs(public.retention_category),
  public.retention_overview(),
  public.set_retention_period(public.retention_category, integer),
  public.delete_expired_patient_data(uuid, text),
  public.delete_expired_job_files(uuid, text)
from public, anon, authenticated, service_role;

grant execute on function
  public.retention_jobs(public.retention_category),
  public.retention_overview(),
  public.set_retention_period(public.retention_category, integer),
  public.delete_expired_patient_data(uuid, text),
  public.delete_expired_job_files(uuid, text)
to authenticated;
