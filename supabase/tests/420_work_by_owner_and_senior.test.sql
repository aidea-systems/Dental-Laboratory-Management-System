-- Three things of 2027-01-01, as one story (20270203100000, 20270204100000, 20270205100000):
--
--   * a job is known by its patient: the owner's lists name the patient, and an employee
--     is given the name (and nothing else of the patient) for the jobs in production and
--     for those a stage of which that employee completed;
--   * the owner works as well: takes a free stage, completes it, and moves a colleague's
--     stage to themself;
--   * an employee the owner gave the right to ("Može kreirati poslove") creates jobs as
--     the owner does, and does nothing else of the owner's.
--
-- The story: the laboratory has Ana and Boris, a clinic A and a clinic B. The owner makes
-- a job for each clinic. Boris reads both patients' names and no other thing of a patient;
-- clinic A's doctor reads the own one; the accountant none. The owner takes the first
-- stage of B's job and completes it, then moves the second one from Boris to themself.
-- Boris finishes A's job: he still reads its patient's name, Ana does not. Boris cannot
-- create a job; the owner gives Ana the right, and she can; then the owner invites a new
-- senior employee with the right, who has it from the first sign-in.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(58);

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

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- Read with the rights of the test itself, whoever is signed in at the moment.
create function tests.job(p_label text) returns public.jobs
language sql stable security definer
as $$ select j from public.jobs j where j.id = tests.id(p_label) $$;

create function tests.stage(p_label text, p_sequence integer) returns public.job_stages
language sql stable security definer
as $$
  select s from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
$$;

create function tests.assignments(p_label text, p_kind public.stage_assignment_kind)
returns bigint
language sql stable security definer
as $$
  select count(*) from public.stage_assignments a
  where a.job_id = tests.id(p_label) and a.kind = p_kind
$$;

create function tests.notified(p_label text, p_type text, p_recipient uuid) returns bigint
language sql stable security definer
as $$
  select count(*) from public.notifications
  where job_id = tests.id(p_label) and type = p_type and recipient_id = p_recipient
$$;

create function tests.can_create(p_profile uuid) returns boolean
language sql stable security definer
as $$ select p.can_create_jobs from public.profiles p where p.id = p_profile $$;

create function tests.audited(p_action text) returns bigint
language sql stable security definer
as $$ select count(*) from public.audit_log where action = p_action $$;

create function tests.created_by(p_job uuid) returns uuid
language sql stable security definer
as $$
  select e.actor_id from public.job_events e where e.job_id = p_job and e.type = 'job.created'
$$;

create function tests.patient_of(p_job uuid) returns text
language sql stable security definer
as $$ select p.patient_name from public.job_patient_data p where p.job_id = p_job $$;

-- a1 the owner, a2 Ana and a3 Boris (employees), a4 clinic A's doctor, a5 clinic B's,
-- a8 the accountant, a9 the senior employee who is invited at the end.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Dvije faze', true),
  ('00000000-0000-0000-0000-0000000000f2', 'Prazan', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic::uuid, v.dentist::uuid, '00000000-0000-0000-0000-0000000000e1',
  '00000000-0000-0000-0000-0000000000f1', p_patient_name => v.patient,
  p_patient_reference => 'Karton 7', p_case_description => 'Opis slučaja'
)
from (values
  ('a', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', 'Zoran Zadnji'),
  ('b', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2', 'Ana Prva')
) as v (label, clinic, dentist, patient);

insert into tests.ids (label, id) values
  ('k1', '00000000-0000-0000-0000-000000000b01'),
  ('k2', '00000000-0000-0000-0000-000000000b02'),
  ('k3', '00000000-0000-0000-0000-000000000b03'),
  ('k4', '00000000-0000-0000-0000-000000000b04');

-- ---------------------------------------------------------------------------------------
-- A job is known by its patient
-- ---------------------------------------------------------------------------------------

select is(
  (select array_agg(o.patient_name order by o.patient_name)
   from public.owner_jobs() o where o.id in (tests.id('a'), tests.id('b'))),
  array['Ana Prva', 'Zoran Zadnji'],
  'the owner''s list names the patient of each job'
);
select is(
  (select array_agg(o.patient_name order by o.position)
   from public.owner_jobs(p_sort => 'patient') with ordinality as o (
     id, number, status, priority, deadline, received_date, completed_at, archived_at,
     closed_reason, needs_info, current_stage_name, stage_key, stage_status, stage_sequence,
     assignee_id, assignee_name, clinic_id, clinic_name, dentist_name, work_type_name,
     delivery_status, delivery_method, total, patient_name, position
   )
   where o.id in (tests.id('a'), tests.id('b'))),
  array['Ana Prva', 'Zoran Zadnji'],
  'and can be put in the order of the patients'' names'
);
select is(
  (select array_agg(o.patient_name order by o.position)
   from public.owner_jobs(p_sort => 'patient', p_descending => true) with ordinality as o (
     id, number, status, priority, deadline, received_date, completed_at, archived_at,
     closed_reason, needs_info, current_stage_name, stage_key, stage_status, stage_sequence,
     assignee_id, assignee_name, clinic_id, clinic_name, dentist_name, work_type_name,
     delivery_status, delivery_method, total, patient_name, position
   )
   where o.id in (tests.id('a'), tests.id('b'))),
  array['Zoran Zadnji', 'Ana Prva'],
  'in either direction'
);
select is(
  (select count(*) from public.job_patient_names(array[tests.id('a'), tests.id('b')])),
  2::bigint, 'the owner is given the patient''s name of every job asked for'
);

-- Boris, an employee: the names of the jobs in production, and nothing else of a patient.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  (select array_agg(n.patient_name order by n.patient_name)
   from public.job_patient_names(array[tests.id('a'), tests.id('b')]) n),
  array['Ana Prva', 'Zoran Zadnji'],
  'an employee is given the patient''s name of the jobs in production'
);
select is(
  (select n.patient_name
   from public.job_patient_names(p_job_numbers => array[(tests.job('a')).number]) n),
  'Zoran Zadnji', 'also by the job''s number'
);
select is(
  (select count(*) from public.job_patient_data), 0::bigint,
  'and still reads no row of the patient''s data: no reference, no case'
);
select is(
  (select count(*) from public.job_patient_names(array['00000000-0000-0000-0000-00000000dead']::uuid[])),
  0::bigint, 'a job that does not exist has no name'
);
select is(
  (select count(*) from public.job_patient_names()), 0::bigint, 'and asking for nothing gives nothing'
);

-- Clinic A's doctor: the own clinic's job.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select array_agg(n.patient_name)
   from public.job_patient_names(array[tests.id('a'), tests.id('b')]) n),
  array['Zoran Zadnji'], 'a doctor is given the names of the own clinic''s jobs only'
);
select is(
  (select count(*)
   from public.job_patient_names(p_job_numbers => array[(tests.job('b')).number])),
  0::bigint, 'not another clinic''s, by number either'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  (select count(*) from public.job_patient_names(array[tests.id('a'), tests.id('b')])),
  0::bigint, 'the accountant is given no patient''s name'
);

-- ---------------------------------------------------------------------------------------
-- The owner works as well
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select taken from public.take_stage((tests.stage('b', 1)).id)), true,
  'the owner takes a free stage'
);
select is(
  (tests.stage('b', 1)).status::text || ':' || (tests.stage('b', 1)).assignee_id::text,
  'in_progress:00000000-0000-0000-0000-0000000000a1', 'the stage is the owner''s, in work'
);
select is(tests.assignments('b', 'taken'), 1::bigint, 'the taking is on record');
select is(
  (select taken from public.take_stage((tests.stage('b', 1)).id)), true,
  'a second press changes nothing'
);
select is(tests.assignments('b', 'taken'), 1::bigint, 'and records nothing more');

-- Boris sees who has it, as with a colleague.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  (select assignee_name from public.take_stage((tests.stage('b', 1)).id)), 'Vlasnik Test',
  'an employee who asks for the same stage is told the owner has it'
);
select is(
  (select count(*) from public.production_staff() s
   where s.id = '00000000-0000-0000-0000-0000000000a1'),
  1::bigint, 'the owner is among the people an employee''s lists name'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('b', 1)).id, 'Gotovo', tests.id('k1')
  ),
  'the owner completes the stage'
);
select is(
  (tests.stage('b', 1)).completed_by, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'it is completed by the owner'
);
select is((tests.stage('b', 2)).status::text, 'available', 'and the next one is free');

-- Boris takes the second stage; the owner moves it to themself.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  (select taken from public.take_stage((tests.stage('b', 2)).id)), true, 'Boris takes the next one'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('b', 2)).id, '00000000-0000-0000-0000-0000000000a1', 'Boris je na bolovanju'
  ),
  'the owner moves a colleague''s stage to themself, with the reason'
);
select is(
  (tests.stage('b', 2)).assignee_id, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'the stage is the owner''s'
);
select is(
  tests.notified('b', 'stage_assigned', '00000000-0000-0000-0000-0000000000a1'), 0::bigint,
  'nobody is notified about their own doing'
);
select is(
  tests.notified('b', 'stage_reassigned', '00000000-0000-0000-0000-0000000000a3'), 1::bigint,
  'Boris is told that the stage was moved'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('b', 2)).id, '00000000-0000-0000-0000-0000000000a4', 'Razlog'
  ),
  'P0001', 'assignee_not_found', 'a stage is still given to the laboratory''s people only'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('b', 2)).id, '00000000-0000-0000-0000-0000000000a8', 'Razlog'
  ),
  'P0001', 'assignee_not_found', 'not to the accountant either'
);

-- Boris finishes clinic A's job. It leaves his lists; its patient's name stays his to
-- read in "Moja aktivnost", and is not Ana's, who did nothing on it.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select public.take_stage((tests.stage('a', 1)).id);
select public.complete_stage(
  (tests.stage('a', 1)).id, 'Gotovo', tests.id('k2'), p_materials => jsonb_build_array()
);
select public.take_stage((tests.stage('a', 2)).id);
select public.complete_stage(
  (tests.stage('a', 2)).id, 'Gotovo', tests.id('k3'), p_materials => jsonb_build_array()
);
select is((tests.job('a')).status::text, 'done', 'the job is finished');
select is((select count(*) from public.jobs where id = tests.id('a')), 0::bigint, 'an employee reads it no more');
select is(
  (select n.patient_name from public.job_patient_names(array[tests.id('a')]) n),
  'Zoran Zadnji', 'whoever completed a stage of it is still given its patient''s name'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select count(*) from public.job_patient_names(array[tests.id('a')])),
  0::bigint, 'an employee who did nothing on a finished job is not'
);

-- ---------------------------------------------------------------------------------------
-- An employee who can create jobs
-- ---------------------------------------------------------------------------------------

-- Ana has no right yet.
select throws_ok(
  $$select public.create_job(
      '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
      '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
      p_patient_name => 'Pacijent Test')$$,
  '42501', 'not_allowed', 'an employee without the right cannot create a job'
);
select throws_ok(
  'select public.job_form_options()', '42501', 'not_allowed', 'and is not given the form''s lists'
);
select throws_ok(
  $$select public.set_job_creation('00000000-0000-0000-0000-0000000000a2', true)$$,
  '42501', 'not_allowed', 'nobody gives themself the right'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.set_job_creation('00000000-0000-0000-0000-0000000000a4', true)$$,
  'P0001', 'profile_not_found', 'the right is not a doctor''s'
);
select throws_ok(
  $$select public.set_job_creation('00000000-0000-0000-0000-0000000000a8', true)$$,
  'P0001', 'profile_not_found', 'nor the accountant''s'
);
select lives_ok(
  $$select public.set_job_creation('00000000-0000-0000-0000-0000000000a2', true)$$,
  'the owner gives Ana the right'
);
select is(tests.can_create('00000000-0000-0000-0000-0000000000a2'), true, 'Ana has it');
select is(tests.audited('user.job_creation_given'), 1::bigint, 'and the audit log says so');

-- Ana: the lists of the form, and a job.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select jsonb_build_array(
     jsonb_array_length(o -> 'clinics'),
     o -> 'clinics' -> 0 ->> 'name',
     o -> 'clinics' -> 0 -> 'dentists' -> 0 ->> 'name',
     jsonb_array_length(o -> 'work_types'),
     -- The template without a stage cannot start a job and is not offered.
     jsonb_array_length(o -> 'templates'),
     o -> 'templates' -> 0 ->> 'stages'
   )
   from public.job_form_options() o),
  jsonb_build_array(2, 'Ordinacija A', 'Doktor A', 1, 1, '2'),
  'she is given the clinics with their doctors, the kinds of work and the templates'
);
select is(
  (select count(*) from public.clinics) + (select count(*) from public.dentists)
    + (select count(*) from public.production_templates)
    + (select count(*) from public.template_stages),
  0::bigint, 'and still reads none of those tables herself'
);
insert into tests.ids (label, id)
select 'ana', public.create_job(
  '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
  p_patient_name => 'Pacijent Anin', p_lab_instruction => 'Pazi na boju'
);
select is(
  (tests.job('ana')).status::text || ':' || (tests.stage('ana', 1)).status::text,
  'started:available', 'her job is started, with its first stage free'
);
select is(tests.created_by(tests.id('ana')), '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the history names her as the one who created it');
select is(tests.patient_of(tests.id('ana')), 'Pacijent Anin', 'the patient is kept');
select is(
  (select count(*) from public.jobs where id = tests.id('ana')), 1::bigint,
  'she reads the job, as every job in production'
);
select throws_ok(
  $$select public.create_job(
      '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
      '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1')$$,
  'P0001', 'patient_required', 'a clinic''s job needs its patient from her too'
);
-- Nothing else of the owner's is hers.
select throws_ok(
  format('select public.set_job_price(%L, 100)', tests.id('ana')),
  '42501', 'not_allowed', 'she sets no price'
);
select throws_ok(
  format('select public.archive_job(%L)', tests.id('ana')),
  '42501', 'not_allowed', 'and archives nothing'
);
select throws_ok(
  $$select public.create_invitation('netko@lab.test', 'employee', 'Netko Test', repeat('c', 64))$$,
  '42501', 'not_allowed', 'and invites nobody'
);

-- The owner takes the right back.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_job_creation('00000000-0000-0000-0000-0000000000a2', false);
select is(tests.audited('user.job_creation_taken'), 1::bigint, 'taking the right back is in the audit log');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  'select public.job_form_options()', '42501', 'not_allowed',
  'without the right Ana creates no job any more'
);

-- The right comes with the invitation.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.create_invitation(
      'racuni2@lab.test', 'accountant', 'Racuni Dva', repeat('d', 64), p_can_create_jobs => true)$$,
  'P0001', 'role_not_allowed', 'the right is offered with an employee''s invitation only'
);
select lives_ok(
  $$select public.create_invitation(
      'senior@lab.test', 'employee', 'Senior Test', repeat('e', 64), p_can_create_jobs => true)$$,
  'the owner invites a senior employee with the right'
);

reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'senior@lab.test', '{"full_name": "Senior Test"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('e', 64), '00000000-0000-0000-0000-0000000000a9')::text,
  'employee', 'the invitation is accepted'
);
select is(
  tests.can_create('00000000-0000-0000-0000-0000000000a9'), true,
  'and the new employee has the right from the first sign-in'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select lives_ok(
  $$select public.create_job(
      '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
      '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
      p_patient_name => 'Pacijent Seniorov')$$,
  'and creates a job'
);

select * from finish();
rollback;
