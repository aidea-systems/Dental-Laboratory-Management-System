-- Phase 2 permissions: every table of this phase, for every role and account status.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(132);

-- ---------------------------------------------------------------------------------------
-- Helpers and fixtures (rolled back at the end)
-- ---------------------------------------------------------------------------------------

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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

create function tests.visible(p_table text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
end
$$;

-- Ids of the jobs made below, by label.
create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'racunovodstvo@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'bivsi@lab.test', '{"full_name": "Bivsi Zaposlenik"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'doktor.c@lab.test', '{"full_name": "Doktor C"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a3';
update public.profiles set status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a4',
    '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a8'
  );
update public.profiles set role = 'employee', status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a7';

insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A'),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B');

insert into public.dentists (id, clinic_id, full_name, profile_id, is_active) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4', true),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5', true),
  -- An active login whose dentist record was deactivated: has left the clinic.
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor C',
   '00000000-0000-0000-0000-0000000000a8', false);

insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Stara vrsta rada', false);

insert into public.production_templates (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Krunica - predlozak');
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Kontrola', 'production');

-- Six jobs, made the way the application makes them: by the owner, through create_job.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic, v.dentist,
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
  'Opis posla ' || v.label, 'Uputa za laboratorij ' || v.label, null, null, 'normal',
  'Pacijent Tajni ' || v.label, 'REF-' || v.label, 'Opis slucaja ' || v.label
)
from (values
  ('a_started', '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000d1'::uuid),
  ('b_started', '00000000-0000-0000-0000-0000000000c2'::uuid, '00000000-0000-0000-0000-0000000000d2'::uuid),
  ('a_done', '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000d1'::uuid),
  ('a_archived', '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000d1'::uuid),
  ('b_closed', '00000000-0000-0000-0000-0000000000c2'::uuid, '00000000-0000-0000-0000-0000000000d2'::uuid),
  ('a_inquiry', '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000d1'::uuid)
) as v (label, clinic, dentist);

-- One change employees may know about (priority) and one they may not (the patient).
select public.update_job(
  tests.id('a_started'),
  '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'Opis posla a_started', 'Uputa za laboratorij a_started', null, null, 'urgent',
  'Pacijent Promijenjeni', 'REF-a_started', 'Opis slucaja a_started'
);

reset role;

-- States that later phases reach through their own functions.
update public.jobs set status = 'done', completed_at = now() where id = tests.id('a_done');
update public.jobs set status = 'done', completed_at = now(), archived_at = now()
  where id = tests.id('a_archived');
update public.jobs set closed_reason = 'cancelled', closed_at = now()
  where id = tests.id('b_closed');
update public.jobs set status = 'inquiry' where id = tests.id('a_inquiry');

-- ---------------------------------------------------------------------------------------
-- Not signed in: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok('select count(*) from public.work_types', '42501', null, 'anon: work_types denied');
select throws_ok('select count(*) from public.production_templates', '42501', null, 'anon: production_templates denied');
select throws_ok('select count(*) from public.template_stages', '42501', null, 'anon: template_stages denied');
select throws_ok('select count(*) from public.jobs', '42501', null, 'anon: jobs denied');
select throws_ok('select count(*) from public.job_patient_data', '42501', null, 'anon: job_patient_data denied');
select throws_ok('select count(*) from public.job_lab_instructions', '42501', null, 'anon: job_lab_instructions denied');
select throws_ok('select count(*) from public.job_stages', '42501', null, 'anon: job_stages denied');
select throws_ok('select count(*) from public.job_events', '42501', null, 'anon: job_events denied');
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$) $$,
  '42501', null, 'anon: cannot call create_job'
);
select throws_ok(
  $$ select public.save_template(null, 'Ubacen', null, '[{"name": "X"}]') $$,
  '42501', null, 'anon: cannot call save_template'
);
select throws_ok(
  $$ select public.save_job_stages('00000000-0000-0000-0000-0000000000c1', '[]') $$,
  '42501', null, 'anon: cannot call save_job_stages'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Owner: reads everything; writes only through functions
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(tests.visible('work_types'), 2::bigint, 'owner: all work types');
select is(tests.visible('production_templates'), 1::bigint, 'owner: templates');
select is(tests.visible('template_stages'), 3::bigint, 'owner: template stages');
select is(tests.visible('jobs'), 6::bigint, 'owner: all jobs, whatever their state');
select is(tests.visible('job_patient_data'), 6::bigint, 'owner: all patient data');
select is(tests.visible('job_lab_instructions'), 6::bigint, 'owner: all lab instructions');
select is(tests.visible('job_stages'), 18::bigint, 'owner: all stages');
select is(tests.visible('job_events'), 8::bigint, 'owner: the whole history');

select lives_ok(
  $$ insert into public.work_types (name) values ('Most') $$,
  'owner: can add a work type'
);
select lives_ok(
  $$ update public.work_types set name = 'Most na implantatima', is_active = false
     where name = 'Most' $$,
  'owner: can rename and deactivate a work type'
);
select throws_ok(
  $$ delete from public.work_types where name = 'Most na implantatima' $$,
  '42501', null, 'owner: cannot delete a work type, only deactivate it'
);
select lives_ok(
  $$ update public.production_templates set is_active = false
     where id = '00000000-0000-0000-0000-0000000000f1' $$,
  'owner: can switch a template off'
);
select lives_ok(
  $$ update public.production_templates set is_active = true
     where id = '00000000-0000-0000-0000-0000000000f1' $$,
  'owner: and on again'
);
select throws_ok(
  $$ update public.production_templates set name = 'Izravno' $$,
  '42501', null, 'owner: cannot rename a template with a direct write'
);
select throws_ok(
  $$ insert into public.template_stages (template_id, sequence, name)
     values ('00000000-0000-0000-0000-0000000000f1', 9, 'Izravno') $$,
  '42501', null, 'owner: cannot add a template stage with a direct write'
);
select throws_ok(
  $$ insert into public.jobs (number, clinic_id, dentist_id, work_type_id, status)
     values ('JOB-9999', '00000000-0000-0000-0000-0000000000c1',
             '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
             'started') $$,
  '42501', null, 'owner: cannot insert a job with a direct write (no number of their choosing)'
);
select throws_ok(
  $$ update public.jobs set status = 'done' $$,
  '42501', null, 'owner: cannot change a job status with a direct write'
);
select throws_ok(
  $$ update public.jobs set number = 'JOB-0000' $$,
  '42501', null, 'owner: cannot change a job number'
);
select throws_ok(
  $$ delete from public.jobs $$,
  '42501', null, 'owner: cannot delete a job'
);
select throws_ok(
  $$ update public.job_stages set status = 'completed' $$,
  '42501', null, 'owner: cannot change a stage with a direct write'
);
select throws_ok(
  $$ update public.job_patient_data set patient_name = 'Izravno' $$,
  '42501', null, 'owner: cannot change patient data with a direct write'
);
select throws_ok(
  $$ update public.job_lab_instructions set instruction = 'Izravno' $$,
  '42501', null, 'owner: cannot change a lab instruction with a direct write'
);
select throws_ok(
  $$ insert into public.job_events (job_id, type) values (tests.id('a_started'), 'job.fake') $$,
  '42501', null, 'owner: cannot write history directly'
);
select throws_ok(
  $$ delete from public.job_events $$,
  '42501', null, 'owner: cannot delete history'
);
select throws_ok('select count(*) from public.counters', '42501', null, 'owner: counters stay unreadable');

reset role;

-- ---------------------------------------------------------------------------------------
-- Employee: jobs in production, without any patient data
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select is(tests.visible('work_types'), 3::bigint, 'employee: work types (a job names its kind of work)');
select is(tests.visible('production_templates'), 0::bigint, 'employee: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'employee: no template stages');
select is(tests.visible('jobs'), 2::bigint, 'employee: only jobs in production');
select is(
  (select string_agg(i.label, ',' order by i.label)
   from public.jobs j join tests.ids i on i.id = j.id),
  'a_started,b_started',
  'employee: not inquiries, not finished, archived or cancelled jobs'
);
select is(tests.visible('job_patient_data'), 0::bigint, 'employee: NO patient data');
select is(
  (select count(*) from public.job_patient_data where job_id = tests.id('a_started')),
  0::bigint,
  'employee: no patient data even when asking for a job they can see by its id'
);
select is(tests.visible('job_lab_instructions'), 2::bigint, 'employee: lab instructions of jobs in production');
select is(tests.visible('job_stages'), 6::bigint, 'employee: stages of jobs in production');
select is(
  (select count(*) from public.job_stages where job_id = tests.id('a_done')),
  0::bigint,
  'employee: no stages of a finished job'
);
select is(tests.visible('job_events'), 3::bigint, 'employee: only history entries marked for employees');
select is(
  (select string_agg(e.type, ',' order by e.type) from public.job_events e
   where e.job_id = tests.id('a_started')),
  'job.created,job.updated',
  'employee: sees that the job changed, not that patient data changed'
);
select is(
  (select count(*) from public.job_events e
   where e.details::text ~* 'pacijent|REF-|slucaj'),
  0::bigint,
  'employee: nothing in the history they can read carries patient data'
);
select is(tests.visible('audit_log'), 0::bigint, 'employee: no audit log (it holds patient data)');

select throws_ok(
  $$ insert into public.work_types (name) values ('Ubacena vrsta') $$,
  '42501', null, 'employee: cannot add a work type'
);
update public.work_types set name = 'Promijenjena' where id = '00000000-0000-0000-0000-0000000000e1';
update public.production_templates set is_active = false;
select throws_ok(
  $$ update public.jobs set priority = 'urgent' $$,
  '42501', null, 'employee: cannot change a priority'
);
select throws_ok(
  $$ update public.job_stages set status = 'in_progress', assignee_id = '00000000-0000-0000-0000-0000000000a2' $$,
  '42501', null, 'employee: cannot take a stage with a direct write'
);
select throws_ok(
  $$ insert into public.job_events (job_id, type) values (tests.id('a_started'), 'job.fake') $$,
  '42501', null, 'employee: cannot write history'
);
select throws_ok(
  $$ insert into public.job_patient_data (job_id, patient_name) values (tests.id('a_started'), 'X') $$,
  '42501', null, 'employee: cannot write patient data'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$) $$,
  '42501', 'not_allowed', 'employee: cannot create a job'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('a_started'), '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', null, null, null, null, 'urgent', $p$Pacijent Test$p$, null, null) $$,
  '42501', 'not_allowed', 'employee: cannot change a job'
);
select throws_ok(
  $$ select public.save_job_stages(tests.id('a_started'), '[]') $$,
  '42501', 'not_allowed', 'employee: cannot change the stages of a job'
);
select throws_ok(
  $$ select public.save_template(null, 'Ubacen', null, '[{"name": "X"}]') $$,
  '42501', 'not_allowed', 'employee: cannot create a template'
);
select throws_ok(
  $$ select public.duplicate_template('00000000-0000-0000-0000-0000000000f1', 'Kopija') $$,
  '42501', 'not_allowed', 'employee: cannot duplicate a template'
);

reset role;

select is(
  (select name from public.work_types where id = '00000000-0000-0000-0000-0000000000e1'),
  'Krunica',
  'employee: an attempted rename of a work type changed nothing'
);
select is(
  (select is_active from public.production_templates where id = '00000000-0000-0000-0000-0000000000f1'),
  true,
  'employee: an attempt to switch a template off changed nothing'
);

-- ---------------------------------------------------------------------------------------
-- Accountant: nothing of this phase
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(tests.visible('work_types'), 0::bigint, 'accountant: no work types');
select is(tests.visible('production_templates'), 0::bigint, 'accountant: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'accountant: no template stages');
select is(tests.visible('jobs'), 0::bigint, 'accountant: no jobs');
select is(tests.visible('job_patient_data'), 0::bigint, 'accountant: no patient data');
select is(tests.visible('job_lab_instructions'), 0::bigint, 'accountant: no lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'accountant: no stages');
select is(tests.visible('job_events'), 0::bigint, 'accountant: no history');
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$) $$,
  '42501', 'not_allowed', 'accountant: cannot create a job'
);
select throws_ok(
  $$ insert into public.work_types (name) values ('Ubacena vrsta') $$,
  '42501', null, 'accountant: cannot add a work type'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Dentist of clinic A: their clinic's jobs and patients; nothing internal to the lab
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is(tests.visible('work_types'), 3::bigint, 'dentist A: work types');
select is(tests.visible('production_templates'), 0::bigint, 'dentist A: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'dentist A: no template stages');
select is(tests.visible('jobs'), 4::bigint, 'dentist A: every job of their own clinic');
select is(
  (select string_agg(i.label, ',' order by i.label)
   from public.jobs j join tests.ids i on i.id = j.id),
  'a_archived,a_done,a_inquiry,a_started',
  'dentist A: and none of clinic B'
);
select is(
  (select current_stage_name from public.jobs where id = tests.id('a_started')),
  'Priprema',
  'dentist A: sees the name of the current stage on the job itself (D5)'
);
select is(tests.visible('job_patient_data'), 4::bigint, 'dentist A: patient data of their own clinic');
select is(
  (select count(*) from public.job_patient_data where job_id = tests.id('b_started')),
  0::bigint,
  'dentist A: no patient data of clinic B, even by job id'
);
select is(tests.visible('job_lab_instructions'), 0::bigint, 'dentist A: NO lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'dentist A: never reads stages (D5)');
select is(tests.visible('job_events'), 0::bigint, 'dentist A: no history yet (it arrives with the dentist portal)');

select throws_ok(
  $$ update public.jobs set priority = 'urgent' $$,
  '42501', null, 'dentist A: cannot change a priority'
);
select throws_ok(
  $$ update public.job_patient_data set patient_name = 'X' $$,
  '42501', null, 'dentist A: cannot change patient data with a direct write'
);
select throws_ok(
  $$ insert into public.jobs (number, clinic_id, dentist_id, work_type_id, status)
     values ('JOB-9998', '00000000-0000-0000-0000-0000000000c1',
             '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
             'started') $$,
  '42501', null, 'dentist A: cannot insert a job directly'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$) $$,
  '42501', 'not_allowed', 'dentist A: cannot create a started job (Method B is the owner''s)'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('a_started'), '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', null, null, null, null, 'urgent', $p$Pacijent Test$p$, null, null) $$,
  '42501', 'not_allowed', 'dentist A: cannot change a job'
);
select throws_ok(
  $$ select public.save_job_stages(tests.id('a_started'), '[]') $$,
  '42501', 'not_allowed', 'dentist A: cannot change stages'
);
select throws_ok(
  $$ insert into public.work_types (name) values ('Ubacena vrsta') $$,
  '42501', null, 'dentist A: cannot add a work type'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Dentist of clinic B: gets nothing from clinic A
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a5');

select is(tests.visible('jobs'), 2::bigint, 'dentist B: the jobs of clinic B');
select is(
  (select string_agg(i.label, ',' order by i.label)
   from public.jobs j join tests.ids i on i.id = j.id),
  'b_closed,b_started',
  'dentist B: including a cancelled one, and nothing of clinic A'
);
select is(tests.visible('job_patient_data'), 2::bigint, 'dentist B: patient data of clinic B only');
select is(
  (select count(*) from public.jobs where id = tests.id('a_started')),
  0::bigint,
  'dentist B: a job of clinic A is not there, even by id'
);
select is(tests.visible('job_lab_instructions'), 0::bigint, 'dentist B: no lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'dentist B: no stages');
select is(tests.visible('job_events'), 0::bigint, 'dentist B: no history');
select is(tests.visible('production_templates'), 0::bigint, 'dentist B: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'dentist B: no template stages');

reset role;

-- ---------------------------------------------------------------------------------------
-- A dentist whose record in the clinic was deactivated
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');

select is(tests.visible('jobs'), 0::bigint, 'dentist who left the clinic: no jobs');
select is(tests.visible('job_patient_data'), 0::bigint, 'dentist who left the clinic: no patient data');
select is(tests.visible('job_lab_instructions'), 0::bigint, 'dentist who left the clinic: no lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'dentist who left the clinic: no stages');
select is(tests.visible('job_events'), 0::bigint, 'dentist who left the clinic: no history');
select is(tests.visible('production_templates'), 0::bigint, 'dentist who left the clinic: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'dentist who left the clinic: no template stages');

reset role;

-- ---------------------------------------------------------------------------------------
-- Accounts that are not active: nothing
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a6');

select is(tests.visible('work_types'), 0::bigint, 'pending: no work types');
select is(tests.visible('production_templates'), 0::bigint, 'pending: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'pending: no template stages');
select is(tests.visible('jobs'), 0::bigint, 'pending: no jobs');
select is(tests.visible('job_patient_data'), 0::bigint, 'pending: no patient data');
select is(tests.visible('job_lab_instructions'), 0::bigint, 'pending: no lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'pending: no stages');
select is(tests.visible('job_events'), 0::bigint, 'pending: no history');
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$) $$,
  '42501', 'not_allowed', 'pending: cannot create a job'
);

reset role;

select tests.login_as('00000000-0000-0000-0000-0000000000a7');

select is(tests.visible('work_types'), 0::bigint, 'deactivated employee: no work types');
select is(tests.visible('production_templates'), 0::bigint, 'deactivated employee: no templates');
select is(tests.visible('template_stages'), 0::bigint, 'deactivated employee: no template stages');
select is(tests.visible('jobs'), 0::bigint, 'deactivated employee: no jobs');
select is(tests.visible('job_patient_data'), 0::bigint, 'deactivated employee: no patient data');
select is(tests.visible('job_lab_instructions'), 0::bigint, 'deactivated employee: no lab instructions');
select is(tests.visible('job_stages'), 0::bigint, 'deactivated employee: no stages');
select is(tests.visible('job_events'), 0::bigint, 'deactivated employee: no history');

reset role;

-- A deactivation works at once, on a session that is already open.
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a2';
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.visible('jobs'), 0::bigint, 'employee deactivated a moment ago: no jobs any more');
select is(tests.visible('job_stages'), 0::bigint, 'employee deactivated a moment ago: no stages any more');
reset role;
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a2';

-- ---------------------------------------------------------------------------------------
-- Structure: what makes the rules above hold
-- ---------------------------------------------------------------------------------------

select is_empty(
  $$ select column_name::text from information_schema.columns
     where table_schema = 'public' and table_name in ('jobs', 'job_stages', 'job_events')
       and column_name ~ 'patient|case_description|instruction|price|cost' $$,
  'nothing an employee or a dentist may not see is a column of a table they can read'
);

select throws_ok(
  $$ update public.job_events set type = 'job.rewritten' $$,
  '42501', 'append_only', 'history cannot be rewritten, even by the database owner'
);
select throws_ok(
  $$ delete from public.job_events $$,
  '42501', 'append_only', 'history cannot be deleted, even by the database owner'
);
select throws_ok(
  $$ truncate public.job_events $$,
  '42501', 'append_only', 'history cannot be emptied, even by the database owner'
);

select throws_ok(
  $$ update public.job_stages set status = 'available'
     where job_id = tests.id('a_started') and sequence = 2 $$,
  '23505', null, 'a job cannot have two active stages, whatever code tries it'
);

select throws_ok(
  $$ update public.jobs set dentist_id = '00000000-0000-0000-0000-0000000000d2'
     where id = tests.id('a_started') $$,
  '23503', null, 'a job cannot name a dentist of another clinic, whatever code tries it'
);

-- One exception, which is not a function anybody calls: the Data API itself runs
-- before_request() at the start of every request, a visitor's included
-- (20270118100000_demo_viewer.sql). It does nothing for a visitor.
select set_eq(
  $$ select p.oid::regprocedure::text
     from pg_catalog.pg_proc p
     join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private')
       and has_function_privilege('anon', p.oid, 'execute') $$,
  $$ values ('before_request()') $$,
  'no function of ours can be run without signing in, but the one the Data API runs before every request'
);

select * from finish();
rollback;
