-- Phase 10: the log of backups and the alarm.
--
-- "A deliberately failed backup triggers the alert": a run that reports a failure makes
-- the state 'failed' and tells the owner; a run that worked too long ago makes it
-- 'missing'. Who may read the log (the owner) and who may write it (the server's own
-- key, through one function; nobody directly, the owner included).

-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(31);

-- The owner's second step is switched off for the MVP (20270110100000_second_step_off.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.login_as(p_user uuid) returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

-- The backup script: the server's own key, no person.
create function tests.as_server() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'service_role', true);
end
$$;

-- The SQLSTATE a statement ends with, or 'ok'.
create function tests.outcome(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end
$$;

-- How many rows a statement changed (a write that Row Level Security hides changes none
-- and raises nothing), or the SQLSTATE.
create function tests.changed(p_sql text) returns text
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute p_sql;
  get diagnostics v_count = row_count;
  return v_count::text;
exception when others then
  return sqlstate;
end
$$;

create function tests.state() returns text
language sql
as $$ select state from public.backup_status() $$;

-- Invented accounts: the owner (a1), an employee (a2), a dentist (a4), the accountant (a8).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor Proba"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racuni Proba"}');
update public.profiles set role = 'owner', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'accountant', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a8';
insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija Proba');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1',
   'Doktor Proba', '00000000-0000-0000-0000-0000000000a4');
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a4';

-- ---------------------------------------------------------------------------------------
-- Nothing has reported yet
-- ---------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.state(), 'never', 'no backup has ever reported: the state says so');
select is((select last_ok_at from public.backup_status()), null, 'and there is no last good one');
select is((select max_age_hours from public.backup_status()), 26, 'a backup may be 26 hours old');

-- ---------------------------------------------------------------------------------------
-- Who may report a run
-- ---------------------------------------------------------------------------------------
select is(
  tests.outcome($$select public.record_backup_run(now(), 'ok')$$), '42501',
  'the owner cannot report a backup: only the script with the server''s key'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.outcome($$select public.record_backup_run(now(), 'ok')$$), '42501',
  'neither can an employee'
);
select is(tests.outcome('select * from public.backup_status()'), '42501', 'an employee is not told where the backups stand');
select is((select count(*) from public.backup_runs), 0::bigint, 'and reads no log');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.outcome('select * from public.backup_status()'), '42501', 'a dentist is not told either');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.outcome('select * from public.backup_status()'), '42501', 'nor the accountant');

-- ---------------------------------------------------------------------------------------
-- A backup that worked
-- ---------------------------------------------------------------------------------------
select tests.as_server();
select is(
  tests.outcome($$select public.record_backup_run(
    now() - interval '3 minutes', 'ok', 41, 1200, 37, 52428800, 'proba: drugi pružatelj'
  )$$),
  'ok', 'the script reports a backup that worked'
);
select is(tests.outcome($$select public.record_backup_run(now(), 'pola')$$), 'P0001', 'a status that is neither is refused');
select is(
  tests.outcome($$select public.record_backup_run(now() + interval '2 hours', 'ok')$$), 'P0001',
  'so is a backup from the future'
);
select is(tests.outcome('select count(*) from public.backup_runs'), '42501', 'the script itself cannot read the log');
select is(
  tests.outcome($$insert into public.backup_runs (started_at, status) values (now(), 'ok')$$), '42501',
  'and cannot write it except through the function'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.state(), 'ok', 'a recent backup that worked: all is well');
select is((select count(*) from public.backup_runs), 1::bigint, 'the owner reads the log');
select is(
  (select row(table_count, row_count, file_count, byte_count, destination, error)::text from public.backup_runs),
  row(41, 1200::bigint, 37, 52428800::bigint, 'proba: drugi pružatelj', null::text)::text,
  'with what the script reported'
);
select is(
  (select count(*) from public.notifications where type = 'backup_failed'), 0::bigint,
  'a backup that worked sends no notification'
);

-- Nobody edits the log, the owner included.
select is(
  tests.outcome($$insert into public.backup_runs (started_at, status) values (now(), 'ok')$$), '42501',
  'the owner cannot add a row'
);
select is(
  tests.changed($$update public.backup_runs set status = 'ok'$$), '42501',
  'or change one'
);
select is(tests.changed('delete from public.backup_runs'), '42501', 'or remove one');

-- ---------------------------------------------------------------------------------------
-- A backup that failed: the alarm
-- ---------------------------------------------------------------------------------------
-- This file is one transaction, so every run in it would finish at the same instant and
-- "the last one" would be whichever id sorts first. The good backup is made an hour
-- older, as it would be in a real log.
reset role;
alter table public.backup_runs disable trigger backup_runs_append_only;
update public.backup_runs
set started_at = started_at - interval '1 hour', finished_at = finished_at - interval '1 hour';
alter table public.backup_runs enable trigger backup_runs_append_only;

select tests.as_server();
select is(
  tests.outcome($$select public.record_backup_run(now(), 'failed', p_error => 'copying to the other provider failed (exit 1)')$$),
  'ok', 'the script reports a failure'
);
select is(
  tests.outcome($$select public.record_backup_run(now(), 'failed')$$), 'ok',
  'a failure with no sentence is still recorded'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.state(), 'failed', 'the last backup failed: the state is the alarm');
select is(
  (select count(*) from public.notifications
   where type = 'backup_failed' and recipient_id = '00000000-0000-0000-0000-0000000000a1'),
  2::bigint, 'and the owner is notified, once per failure'
);
select is(
  (select payload::text from public.notifications where type = 'backup_failed' limit 1), '{}',
  'the notification says that it happened and nothing more'
);
select ok(
  (select last_ok_at from public.backup_status()) is not null,
  'the last good backup is still named, so the owner knows how old the copy is'
);
select is(
  (select count(*) from public.backup_runs where status = 'failed' and error = 'unknown'), 1::bigint,
  'the failure without a sentence says "unknown"'
);

-- ---------------------------------------------------------------------------------------
-- A backup that stopped coming
-- ---------------------------------------------------------------------------------------
-- Rows are append-only, so "a day later" is made by a new log: the rule is read from a
-- table whose last good run is 27 hours old.
reset role;
alter table public.backup_runs disable trigger backup_runs_append_only;
delete from public.backup_runs;
insert into public.backup_runs (started_at, finished_at, status)
values (now() - interval '27 hours 5 minutes', now() - interval '27 hours', 'ok');
alter table public.backup_runs enable trigger backup_runs_append_only;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.state(), 'missing', 'the last backup worked, 27 hours ago: one is missing');

reset role;
alter table public.backup_runs disable trigger backup_runs_append_only;
update public.backup_runs
set started_at = now() - interval '25 hours 5 minutes', finished_at = now() - interval '25 hours';
alter table public.backup_runs enable trigger backup_runs_append_only;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.state(), 'ok', '25 hours ago is still within a day and its margin');

-- ---------------------------------------------------------------------------------------
-- The owner before the second step
-- ---------------------------------------------------------------------------------------
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-0000000000a1', 'role', 'authenticated', 'aal', 'aal1')::text,
  true
);
select is(
  tests.outcome('select * from public.backup_status()') || '/' || (select count(*) from public.backup_runs)::text,
  '42501/0', 'with the password alone the owner is told nothing about backups'
);

select * from finish();
rollback;
