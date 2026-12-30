-- Phase 10: retention. No period until the owner enters one; a notice before a period
-- ends; deletion by the owner only, one job at a time, with the job's number typed, and
-- only of what holds a patient (the patient's data, the files). Everything else stays.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(64);

-- The owner's second step is switched off for the MVP (20270110100000_second_step_off.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.session(p_user uuid, p_aal text default 'aal2') returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.number(p_label text) returns text
language sql stable security definer
as $$ select j.number from public.jobs j where j.id = tests.id(p_label) $$;

-- The error a statement fails with ('' when it does not fail).
create function tests.failure(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return '';
exception when others then
  return sqlerrm;
end
$$;

-- The labels of the jobs on a category's list, with "!" after one whose period has ended.
create function tests.listed(p_category public.retention_category) returns text
language sql
as $$
  select coalesce(string_agg(i.label || case when r.expired then '!' else '' end, ', ' order by i.label), '')
  from public.retention_jobs(p_category) r
  join tests.ids i on i.id = r.job_id
$$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
$$;

-- How many entries of the audit log hold a text anywhere in their saved rows.
create function tests.audit_holding(p_text text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.audit_log a
  where a.before::text like '%' || p_text || '%' or a.after::text like '%' || p_text || '%'
$$;

-- Removes stored objects as the caller, the way Storage does: how many went.
create function tests.remove_objects(p_names text[]) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  with gone as (
    delete from storage.objects o where o.name = any (p_names) returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
end
$$;

-- Finishes a job of one stage and marks it delivered, as the owner.
create function tests.close(p_label text) returns void
language plpgsql
as $$
begin
  perform public.complete_stage(
    (select s.id from public.job_stages s where s.job_id = tests.id(p_label)),
    'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
  );
  perform public.mark_delivered(tests.id(p_label), 'courier');
end
$$;

-- Moves the closing of a job into the past. Nothing in the application can do this.
create function tests.age(p_label text, p_by interval) returns void
language plpgsql security definer
as $$
begin
  update public.jobs set completed_at = completed_at - p_by where id = tests.id(p_label);
  update public.deliveries set delivered_at = delivered_at - p_by
  where job_id = tests.id(p_label) and is_current;
end
$$;

-- a1 owner, a2 employee, a4 the dentist of the clinic.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';
insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

select tests.session('00000000-0000-0000-0000-0000000000a1');

-- 'old' closed six years ago, 'soon' five years ago less ten days, 'recent' today, and
-- 'open' is still being made. Each has a patient.
insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
  p_patient_name => 'Pacijent ' || v.label, p_patient_reference => 'K-' || v.label,
  p_case_description => 'Opis slučaja ' || v.label
)
from (values ('old'), ('soon'), ('recent'), ('open')) as v (label);

-- Files of 'old' and of 'recent': a scan shared with the clinic and a file of the
-- laboratory's own.
insert into tests.ids (label, id)
select v.label || ' scan', (public.start_file_upload(
  tests.id(v.label), 'stl', 'sken pacijent ' || v.label || '.stl', 2048,
  p_description => 'Sken za ' || v.label
)).version_id
from (values ('old'), ('recent')) as v (label);
insert into tests.ids (label, id)
select v.label || ' note', (public.start_internal_file(
  tests.id(v.label), 'biljeska pacijent ' || v.label || '.pdf', 1024
)).file_id
from (values ('old'), ('recent')) as v (label);

reset role;
insert into storage.objects (bucket_id, name, metadata)
select v.bucket, v.storage_path, '{"size": 2048}'::jsonb
from public.job_file_versions v where v.id in (tests.id('old scan'), tests.id('recent scan'));
insert into storage.objects (bucket_id, name, metadata)
select f.bucket, f.storage_path, '{"size": 1024}'::jsonb
from public.internal_files f where f.id in (tests.id('old note'), tests.id('recent note'));
create table tests.paths as
  select 'old scan' as label, v.storage_path as path
  from public.job_file_versions v where v.id = tests.id('old scan')
  union all
  select 'recent scan', v.storage_path from public.job_file_versions v
  where v.id = tests.id('recent scan')
  union all
  select 'old note', f.storage_path from public.internal_files f where f.id = tests.id('old note')
  union all
  select 'recent note', f.storage_path from public.internal_files f
  where f.id = tests.id('recent note');
grant select on tests.paths to authenticated;

select tests.session('00000000-0000-0000-0000-0000000000a1');
select public.finish_file_upload(tests.id('old scan'));
select public.finish_file_upload(tests.id('recent scan'));
select public.finish_internal_file(tests.id('old note'));
select public.finish_internal_file(tests.id('recent note'));
select public.set_file_shared(
  (select v.file_id from public.job_file_versions v where v.id = tests.id('old scan')), true
);
select tests.close('old');
select tests.close('soon');
select tests.close('recent');
reset role;
select tests.age('old', interval '6 years');
select tests.age('soon', interval '5 years' - interval '10 days');

-- ---------------------------------------------------------------------------------------
-- No period until the owner enters one
-- ---------------------------------------------------------------------------------------

select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(
  (select string_agg(format('%s:%s:%s:%s', category, coalesce(years::text, 'none'), expired_count, soon_count), ' ' order by category)
   from public.retention_overview()),
  'patient_data:none:0:0 job_files:none:0:0',
  'every category starts without a period: nothing expires'
);
select is(tests.listed('patient_data'), '', 'so no job is listed');
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('old')
  )),
  'retention_not_set', 'and nothing can be deleted, however old the job'
);
select is(
  tests.failure(format(
    'select public.delete_expired_job_files(%L, %L)', tests.id('old'), tests.number('old')
  )),
  'retention_not_set', 'neither its files'
);

select is(
  tests.failure($$select public.set_retention_period('patient_data', 0)$$),
  'retention_years_invalid', 'a period is at least one year'
);
select is(
  tests.failure($$select public.set_retention_period('patient_data', 101)$$),
  'retention_years_invalid', 'and a hundred at most'
);
select is(
  tests.failure($$update public.retention_settings set years = 1$$),
  'permission denied for table retention_settings',
  'the owner changes a period through the function only'
);
select lives_ok(
  $$select public.set_retention_period('patient_data', 5)$$, 'the owner enters five years'
);
select is(
  (select count(*) from public.audit_log a
   where a.action = 'retention.period_set'
     and a.actor_id = '00000000-0000-0000-0000-0000000000a1'
     and a.after ->> 'years' = '5'),
  1::bigint, 'which is in the audit log'
);

-- ---------------------------------------------------------------------------------------
-- The notice and the list
-- ---------------------------------------------------------------------------------------

select is(
  tests.listed('patient_data'), 'old!, soon',
  'listed: the job whose period has ended and the one that ends within thirty days; not the recent one, not the open one'
);
select is(
  (select format('%s:%s', expired_count, soon_count) from public.retention_overview()
   where category = 'patient_data'),
  '1:1', 'the overview counts them'
);
select is(
  (select r.expires_on - r.closed_on > 1800 and r.job_number = tests.number('old') and r.clinic_name = 'Ordinacija A'
   from public.retention_jobs('patient_data') r where r.job_id = tests.id('old')),
  true, 'a row says which job, which clinic, when it was closed and when the period ended'
);
select is(tests.listed('job_files'), '', 'a period of one category says nothing about another');

-- ---------------------------------------------------------------------------------------
-- Who may delete, and when
-- ---------------------------------------------------------------------------------------

select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('recent'), tests.number('recent')
  )),
  'retention_not_expired', 'a job whose period has not ended keeps its patient'
);
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('soon'), tests.number('soon')
  )),
  'retention_not_expired', 'also ten days before the end'
);
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('open'), tests.number('open')
  )),
  'retention_not_expired', 'and a job that is still open never expires'
);
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('soon')
  )),
  'confirmation_mismatch', 'the number typed must be the number of this job'
);
select is(
  tests.failure(format('select public.delete_expired_patient_data(%L, %L)', tests.id('old'), '')),
  'confirmation_mismatch', 'and it must be typed'
);

select tests.session('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('old')
  )) || ' / ' || tests.failure(format(
    'select public.delete_expired_job_files(%L, %L)', tests.id('old'), tests.number('old')
  )) || ' / ' || tests.failure($$select public.set_retention_period('job_files', 1)$$)
  || ' / ' || tests.failure($$select * from public.retention_overview()$$)
  || ' / ' || tests.failure($$select * from public.retention_jobs('patient_data')$$),
  'not_allowed / not_allowed / not_allowed / not_allowed / not_allowed',
  'an employee has none of this'
);
select is(
  (select count(*) from public.retention_settings), 0::bigint, 'and does not read the periods'
);
select tests.session('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('old')
  )) || ' / ' || tests.failure(format(
    'select public.delete_expired_job_files(%L, %L)', tests.id('old'), tests.number('old')
  )) || ' / ' || tests.failure($$select public.set_retention_period('job_files', 1)$$),
  'not_allowed / not_allowed / not_allowed', 'nor a dentist, also for the clinic''s own job'
);
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('old')
  )),
  'not_allowed', 'nor the owner before the second step'
);

-- ---------------------------------------------------------------------------------------
-- Deleting the patient's data of a job
-- ---------------------------------------------------------------------------------------

select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(
  (select patient_name from public.job_patient_data where job_id = tests.id('old')),
  'Pacijent old', 'after every refusal the patient is still there'
);
reset role;
select cmp_ok(tests.audit_holding('Pacijent old'), '>', 0::bigint, 'and in the audit log');

select tests.session('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    'select public.delete_expired_patient_data(%L, %L)',
    tests.id('old'), '  ' || lower(tests.number('old')) || ' '
  ),
  'the owner deletes it, with the number typed (small letters and spaces do not matter)'
);
select is(
  (select row(patient_name, patient_reference, case_description)::text
   from public.job_patient_data where job_id = tests.id('old')),
  '(,,)', 'name, reference and case description are gone'
);
select is(
  (select patient_name from public.job_patient_data where job_id = tests.id('soon')),
  'Pacijent soon', 'another job''s patient is untouched'
);
reset role;
select is(
  tests.audit_holding('Pacijent old') + tests.audit_holding('K-old')
    + tests.audit_holding('Opis slučaja old'),
  0::bigint, 'the audit log no longer holds any of the three values'
);
select cmp_ok(
  (select count(*) from public.audit_log a
   where a.entity_type = 'job_patient_data'
     and a.entity_id = (select d.id from public.job_patient_data d where d.job_id = tests.id('old'))),
  '>=', 2::bigint, 'its entries are all still there'
);
select is(
  (select count(*) from public.audit_log a
   where a.action = 'retention.patient_data_deleted'
     and a.actor_id = '00000000-0000-0000-0000-0000000000a1'),
  1::bigint, 'with a new one: who deleted and when'
);
select is(
  (select row(e.visible_to_employees, e.visible_to_dentist, e.details)::text
   from public.job_events e
   where e.job_id = tests.id('old') and e.type = 'retention.patient_data_deleted'),
  '(f,t,{})', 'the job''s history says so, to the owner and the clinic, with no value'
);
select is(
  (select count(*) from public.job_stages s where s.job_id = tests.id('old') and s.status = 'completed'),
  1::bigint, 'the job and its stages stay'
);

select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(tests.listed('patient_data'), 'soon', 'the job has left the list');
select lives_ok(
  format('select public.delete_expired_patient_data(%L, %L)', tests.id('old'), tests.number('old')),
  'asking a second time is not an error'
);
select is(
  tests.events('old', 'retention.patient_data_deleted'), 1::bigint,
  'and writes nothing a second time'
);

-- ---------------------------------------------------------------------------------------
-- Deleting the files of a job
-- ---------------------------------------------------------------------------------------

select lives_ok($$select public.set_retention_period('job_files', 5)$$, 'a period for files');
select is(tests.listed('job_files'), 'old!', 'the old job''s files are past it; "soon" has no files');
select is(
  tests.remove_objects(array(select path from tests.paths)), 0::bigint,
  'no stored object can be removed while its record stands, not by the owner either'
);
select is(
  (select count(*) from public.delete_expired_job_files(tests.id('old'), tests.number('old'))),
  2::bigint, 'deleting answers with the two objects whose bytes are to be removed'
);
select is(
  (select count(*) from public.job_files f where f.job_id = tests.id('old'))
    + (select count(*) from public.job_file_versions v where v.id = tests.id('old scan'))
    + (select count(*) from public.internal_files f where f.job_id = tests.id('old')),
  0::bigint, 'the owner no longer reads the records'
);
select is(
  (select count(*) from public.job_files f where f.job_id = tests.id('recent'))
    + (select count(*) from public.internal_files f where f.job_id = tests.id('recent')),
  2::bigint, 'and reads another job''s as before'
);
select tests.session('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from public.job_files f where f.job_id = tests.id('old'))
    + (select count(*) from storage.objects o
       where o.name = (select path from tests.paths where label = 'old scan')),
  0::bigint, 'the dentist reads neither the record nor the bytes of the scan that was shared'
);
select is(
  tests.remove_objects(array(select path from tests.paths)), 0::bigint,
  'and can remove nothing from Storage'
);
select tests.session('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.remove_objects(array(select path from tests.paths)), 0::bigint, 'nor an employee'
);

reset role;
select is(
  (select row(v.original_name, v.description, v.purged_at is not null, f.name, f.purged_at is not null)::text
   from public.job_file_versions v join public.job_files f on f.id = v.file_id
   where v.id = tests.id('old scan')),
  '(deleted,,t,deleted,t)', 'the record of the scan stays, without its name and description'
);
select is(
  (select row(f.original_name, f.purged_at is not null)::text
   from public.internal_files f where f.id = tests.id('old note')),
  '(deleted,t)', 'so does the record of the laboratory''s file'
);
select is(
  tests.audit_holding('pacijent old') + tests.audit_holding('Sken za old'), 0::bigint,
  'the audit log holds no file name and no description of the job any more'
);
select cmp_ok(
  tests.audit_holding('pacijent recent'), '>', 0::bigint, 'and still those of another job'
);
select is(
  (select row(e.visible_to_employees, e.visible_to_dentist, e.details)::text
   from public.job_events e
   where e.job_id = tests.id('old') and e.type = 'retention.files_deleted'),
  '(t,t,{})', 'the job''s history says that the files were deleted'
);

select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.listed('job_files'), 'old!',
  'the job stays on the list while the bytes are still stored'
);
select is(
  tests.remove_objects(array(select path from tests.paths)), 2::bigint,
  'the owner removes exactly the two deleted objects; the recent job''s stay'
);
select is(
  (select count(*) from public.delete_expired_job_files(tests.id('old'), tests.number('old'))),
  0::bigint, 'asking again finds nothing left'
);
select is(tests.events('old', 'retention.files_deleted'), 1::bigint, 'and writes nothing again');
select is(tests.listed('job_files'), '', 'now the job has left the list');
select is(
  tests.failure(format(
    'select public.delete_expired_job_files(%L, %L)', tests.id('recent'), tests.number('recent')
  )),
  'retention_not_expired', 'the recent job''s files cannot be deleted'
);

-- ---------------------------------------------------------------------------------------
-- The audit log is still append-only
-- ---------------------------------------------------------------------------------------

select is(
  tests.failure($$update public.audit_log set after = '{}'$$),
  'permission denied for table audit_log', 'the owner cannot change an entry'
);
reset role;
select is(
  tests.failure($$update public.audit_log set after = '{}' where action = 'retention.period_set'$$),
  'append_only', 'nor can the database''s own administrator, as before'
);
select set_config('app.retention_scrub', 'on', true);
select is(
  tests.failure($$update public.audit_log set action = 'nothing' where action = 'retention.period_set'$$),
  'append_only', 'a deletion can take values out of an entry, never change what the entry says'
);
select is(
  tests.failure($$update public.audit_log set actor_id = null, created_at = now() - interval '1 day' where action = 'retention.period_set'$$),
  'append_only', 'nor who did it and when'
);
select is(
  tests.failure($$delete from public.audit_log where action = 'retention.period_set'$$),
  'append_only', 'nor remove an entry'
);
select set_config('app.retention_scrub', '', true);

-- ---------------------------------------------------------------------------------------
-- Taking a period back
-- ---------------------------------------------------------------------------------------

select tests.session('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$select public.set_retention_period('patient_data')$$, 'the owner removes a period'
);
select is(tests.listed('patient_data'), '', 'and nothing of that category expires any more');
select is(
  tests.failure(format(
    'select public.delete_expired_patient_data(%L, %L)', tests.id('soon'), tests.number('soon')
  )),
  'retention_not_set', 'nor can be deleted'
);
select is(
  -- Policies that let something through. A restrictive one only takes away (the demo's
  -- view-only account, 20270118100000) and is counted in 350_demo_viewer.
  (select count(*) from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and cmd in ('DELETE', 'UPDATE', 'ALL')
     and permissive = 'PERMISSIVE'),
  1::bigint, 'stored objects have one policy for deleting, the one of this phase, and none for replacing'
);

select * from finish();
rollback;
