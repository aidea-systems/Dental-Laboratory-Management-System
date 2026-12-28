-- Phase 10: the log of backups, and what the owner's alarm reads.
--
-- BUILD_PHASES Phase 10: "Backup log and an alert when a backup fails or is missing."
-- SRS 23.1: "Backup monitoring. Backup success/failure logging."
--
-- The backup itself is a script outside the application (`npm run backup`): it copies
-- the database and every stored file, encrypted, to a place that is not Supabase. When it
-- is done, or when it has failed, it says so here with the server's own key. The
-- application never makes a backup and never reads one; it only shows what was reported,
-- and raises the alarm when the last report is a failure or when no report has come for
-- longer than a day.
--
-- Nothing here holds data of the laboratory: a row is counts, sizes, a label of the
-- destination and, for a failure, one short technical sentence.

-- ---------------------------------------------------------------------------------------
-- 1. The log
-- ---------------------------------------------------------------------------------------

create table public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  status text not null constraint backup_runs_status check (status in ('ok', 'failed')),
  table_count integer constraint backup_runs_table_count check (table_count >= 0),
  row_count bigint constraint backup_runs_row_count check (row_count >= 0),
  file_count integer constraint backup_runs_file_count check (file_count >= 0),
  byte_count bigint constraint backup_runs_byte_count check (byte_count >= 0),
  destination text constraint backup_runs_destination_length
    check (char_length(destination) <= 200),
  error text constraint backup_runs_error_length check (char_length(error) <= 500),
  constraint backup_runs_order check (finished_at >= started_at),
  constraint backup_runs_failure_says_why check (status = 'ok' or error is not null)
);

comment on table public.backup_runs is
  'One row per backup that reported back: when, whether it worked, how much it held. '
  'Written only by record_backup_run (the server''s own key). Append-only.';

create index backup_runs_recent_idx on public.backup_runs (finished_at desc);

alter table public.backup_runs enable row level security;
revoke all on table public.backup_runs from public, anon, authenticated, service_role;
grant select on table public.backup_runs to authenticated;

create policy backup_runs_owner_reads on public.backup_runs
  for select to authenticated using (private.is_owner());

-- A log that could be edited would say whatever the last editor wanted.
create trigger backup_runs_append_only
  before update or delete on public.backup_runs
  for each row execute function private.forbid_change();
create trigger backup_runs_no_truncate
  before truncate on public.backup_runs
  for each statement execute function private.forbid_change();

-- ---------------------------------------------------------------------------------------
-- 2. Reporting a run: the backup script, with the server's own key
-- ---------------------------------------------------------------------------------------

-- How long the laboratory may be without a new backup before that is an alarm of its
-- own. Backups are daily; two hours on top cover a run that starts late.
create function private.backup_max_age() returns interval
language sql immutable set search_path = ''
as $$ select interval '26 hours' $$;

create function public.record_backup_run(
  p_started_at timestamptz,
  p_status text,
  p_table_count integer default null,
  p_row_count bigint default null,
  p_file_count integer default null,
  p_byte_count bigint default null,
  p_destination text default null,
  p_error text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_error text := nullif(btrim(left(coalesce(p_error, ''), 500)), '');
begin
  if p_status not in ('ok', 'failed') then
    raise exception 'backup_status_invalid';
  end if;
  if p_started_at is null or p_started_at > now() + interval '5 minutes' then
    raise exception 'backup_time_invalid';
  end if;

  insert into public.backup_runs (
    started_at, finished_at, status, table_count, row_count, file_count, byte_count,
    destination, error
  )
  values (
    least(p_started_at, now()), now(), p_status, p_table_count, p_row_count, p_file_count,
    p_byte_count, nullif(btrim(left(coalesce(p_destination, ''), 200)), ''),
    case when p_status = 'failed' then coalesce(v_error, 'unknown') else v_error end
  )
  returning id into v_id;

  -- A failure is also said where the owner looks first. The notification says that it
  -- happened; the sentence of the error stays in the log.
  if p_status = 'failed' then
    perform private.notify_owners('backup_failed', '{}'::jsonb);
  end if;

  return v_id;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Where the backups stand: the owner
-- ---------------------------------------------------------------------------------------

-- 'never'   no backup has ever reported back;
-- 'failed'  the last one to report failed;
-- 'missing' the last one worked, but too long ago: something has stopped running;
-- 'ok'      the last one worked and is recent.
create function public.backup_status()
returns table (
  state text,
  last_ok_at timestamptz,
  last_run_at timestamptz,
  last_error text,
  max_age_hours integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_last public.backup_runs;
  v_ok timestamptz;
  v_max interval := private.backup_max_age();
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_last from public.backup_runs r order by r.finished_at desc, r.id limit 1;
  select max(r.finished_at) into v_ok from public.backup_runs r where r.status = 'ok';

  return query select
    case
      when v_last.id is null then 'never'
      when v_last.status = 'failed' then 'failed'
      when v_last.finished_at < now() - v_max then 'missing'
      else 'ok'
    end,
    v_ok,
    v_last.finished_at,
    case when v_last.status = 'failed' then v_last.error end,
    (extract(epoch from v_max) / 3600)::integer;
end
$$;

revoke all on function private.backup_max_age() from public, anon, authenticated, service_role;
revoke all on function
  public.record_backup_run(timestamptz, text, integer, bigint, integer, bigint, text, text),
  public.backup_status()
  from public, anon, authenticated, service_role;
grant execute on function
  public.record_backup_run(timestamptz, text, integer, bigint, integer, bigint, text, text)
  to service_role;
grant execute on function public.backup_status() to authenticated;
