-- Phase 5 functions: taking a stage, completing it with a note, handing the next one over,
-- taking a stage over from a colleague, the owner assigning and reassigning, and the names
-- and activity an employee may read.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(175);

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

-- "1.Priprema:completed > 2.Izrada:available > 3.Kontrola:pending"
create function tests.flow(p_label text) returns text
language sql stable security definer
as $$
  select string_agg(s.sequence || '.' || s.name || ':' || s.status, ' > ' order by s.sequence)
  from public.job_stages s
  where s.job_id = tests.id(p_label)
$$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events where job_id = tests.id(p_label) and type = p_type
$$;

-- One entry of a kind. Everything in this file happens in one transaction, so all entries
-- carry the same time: an entry is found by its kind and by what it holds.
create function tests.event(p_label text, p_type text, p_details jsonb default null)
returns public.job_events
language sql stable security definer
as $$
  select e from public.job_events e
  where e.job_id = tests.id(p_label)
    and e.type = p_type
    and (p_details is null or e.details = p_details)
  limit 1
$$;

create function tests.assignments(p_label text, p_kind public.stage_assignment_kind default null)
returns bigint
language sql stable security definer
as $$
  select count(*) from public.stage_assignments a
  where a.job_id = tests.id(p_label) and (p_kind is null or a.kind = p_kind)
$$;

-- The one assignment of a kind on a stage.
create function tests.assignment(
  p_label text,
  p_sequence integer,
  p_kind public.stage_assignment_kind
) returns public.stage_assignments
language sql stable security definer
as $$
  select a from public.stage_assignments a
  where a.stage_id = (tests.stage(p_label, p_sequence)).id and a.kind = p_kind
  limit 1
$$;

create function tests.notified(p_label text, p_type text, p_recipient uuid) returns bigint
language sql stable security definer
as $$
  select count(*) from public.notifications
  where job_id = tests.id(p_label) and type = p_type and recipient_id = p_recipient
$$;

create function tests.notification(p_label text, p_type text, p_recipient uuid) returns jsonb
language sql stable security definer
as $$
  select payload from public.notifications
  where job_id = tests.id(p_label) and type = p_type and recipient_id = p_recipient
  limit 1
$$;

create function tests.audited(p_action text) returns bigint
language sql stable security definer
as $$ select count(*) from public.audit_log where action = p_action $$;

-- a1 owner, a2 Ana and a3 Boris (employees), a7 an employee whose account was switched
-- off, a4 a dentist, a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set role = 'employee', status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a7';
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a4';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);

insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Tri faze', true),
  ('00000000-0000-0000-0000-0000000000f2', 'S odobrenjem u sredini', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Kontrola', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 2, 'Odobrenje', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f2', 3, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', v.template::uuid, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('j1', '00000000-0000-0000-0000-0000000000f1'),
  ('approval', '00000000-0000-0000-0000-0000000000f2'),
  ('single', '00000000-0000-0000-0000-0000000000f3'),
  ('self', '00000000-0000-0000-0000-0000000000f1'),
  ('owner', '00000000-0000-0000-0000-0000000000f1')
) as v (label, template);

-- Keys the "complete" form would make, one per form.
insert into tests.ids (label, id) values
  ('k1', '00000000-0000-0000-0000-000000000b01'),
  ('k2', '00000000-0000-0000-0000-000000000b02'),
  ('k3', '00000000-0000-0000-0000-000000000b03'),
  ('k4', '00000000-0000-0000-0000-000000000b04'),
  ('k5', '00000000-0000-0000-0000-000000000b05'),
  ('k6', '00000000-0000-0000-0000-000000000b06'),
  ('k7', '00000000-0000-0000-0000-000000000b07'),
  ('k8', '00000000-0000-0000-0000-000000000b08'),
  ('k9', '00000000-0000-0000-0000-000000000b09');

select is(
  tests.flow('j1'), '1.Priprema:available > 2.Izrada:pending > 3.Kontrola:pending',
  'a new job waits with its first stage free'
);

-- ---------------------------------------------------------------------------------------
-- Taking a stage
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  '42501', 'not_allowed', 'the owner does not take a stage (the owner assigns)'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  '42501', 'not_allowed', 'a dentist cannot take a stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  '42501', 'not_allowed', 'an account that was switched off cannot take a stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$select * from public.take_stage('00000000-0000-0000-0000-00000000dead')$$,
  'P0001', 'stage_not_found', 'a stage that does not exist'
);
select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('j1', 2)).id),
  'P0001', 'stage_not_available', 'a stage whose turn has not come cannot be taken'
);
select is(tests.assignments('j1'), 0::bigint, 'a refused take records nothing');

select results_eq(
  format('select taken, assignee_name from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  $$values (true, null::text)$$,
  'Ana takes the free stage'
);
select is((tests.stage('j1', 1)).status, 'in_progress'::public.stage_status, 'the stage is in progress');
select is(
  (tests.stage('j1', 1)).assignee_id, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'it is assigned to Ana'
);
select isnt((tests.stage('j1', 1)).started_at, null, 'the start is recorded');
select is(tests.assignments('j1', 'taken'), 1::bigint, 'the assignment history has one entry');
select is(
  (tests.assignment('j1', 1, 'taken')).to_profile_id, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the entry says who took it'
);
select is((tests.assignment('j1', 1, 'taken')).from_profile_id, null, 'it was nobody''s before');
select is(
  (tests.assignment('j1', 1, 'taken')).created_by, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the entry says who made the change'
);
select is(
  (tests.event('j1', 'stage.taken')).details, '{"stage": "Priprema"}'::jsonb,
  'the history names the stage'
);
select is((tests.event('j1', 'stage.taken')).visible_to_employees, true, 'employees see the entry');
select is((tests.event('j1', 'stage.taken')).visible_to_dentist, false, 'the clinic does not');
select cmp_ok(tests.audited('stage.taken'), '>=', 1::bigint, 'the audit log names the action');

select results_eq(
  format('select taken, assignee_name from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  $$values (true, null::text)$$,
  'a second tap by Ana changes nothing and is not an error'
);
select is(tests.assignments('j1', 'taken'), 1::bigint, 'still one entry in the assignment history');
select is(tests.events('j1', 'stage.taken'), 1::bigint, 'still one entry in the history');

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select results_eq(
  format('select taken, assignee_name from public.take_stage(%L)', (tests.stage('j1', 1)).id),
  $$values (false, 'Ana Test'::text)$$,
  'Boris arrives second: he is told who has the stage'
);
select is(
  (tests.stage('j1', 1)).assignee_id, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the stage stays Ana''s'
);
select is(tests.assignments('j1'), 1::bigint, 'the loser leaves no trace in the assignment history');

-- ---------------------------------------------------------------------------------------
-- Completing a stage
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Napravljeno', tests.id('k1')
  ),
  'P0001', 'stage_not_yours', 'Boris cannot complete Ana''s stage'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 2)).id, 'Napravljeno', tests.id('k1')
  ),
  'P0001', 'stage_not_in_progress', 'a stage nobody has started cannot be completed'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Napravljeno', tests.id('k1')
  ),
  '42501', 'not_allowed', 'a dentist cannot complete a stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  format('select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('j1', 1)).id, '   ', tests.id('k1')),
  'P0001', 'note_required', 'a note is required'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, repeat('a', 4001), tests.id('k1')
  ),
  'P0001', 'note_too_long', 'a note longer than 4000 characters is refused'
);
select throws_ok(
  format('select public.complete_stage(%L, %L, null, p_materials => jsonb_build_array())', (tests.stage('j1', 1)).id, 'Napravljeno'),
  'P0001', 'value_required', 'a request without its key is refused'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Napravljeno', tests.id('k1'), '00000000-0000-0000-0000-0000000000a7'
  ),
  'P0001', 'assignee_not_found', 'the next stage cannot go to an account that was switched off'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Napravljeno', tests.id('k1'), '00000000-0000-0000-0000-0000000000a4'
  ),
  'P0001', 'assignee_not_found', 'nor to somebody who is not an employee'
);
select is(
  tests.flow('j1'), '1.Priprema:in_progress > 2.Izrada:pending > 3.Kontrola:pending',
  'a refused completion leaves the stages as they were'
);
select is((tests.stage('j1', 1)).note, null, 'and saves no note');

select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, '  Modeli izliveni.  ', tests.id('k1')
  ),
  'Ana completes her stage and leaves the next one free'
);
select is(
  tests.flow('j1'), '1.Priprema:completed > 2.Izrada:available > 3.Kontrola:pending',
  'the stage is completed and the next one is free'
);
select is((tests.stage('j1', 1)).note, 'Modeli izliveni.', 'the note is saved, trimmed');
select isnt((tests.stage('j1', 1)).completed_at, null, 'the completion time is recorded');
select is(
  (tests.stage('j1', 1)).completed_by, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'and who completed it'
);
select is((tests.stage('j1', 2)).assignee_id, null, 'the next stage is nobody''s yet');
select is((tests.stage('j1', 2)).started_at, null, 'and has not started');
select is((tests.job('j1')).current_stage_name, 'Izrada', 'the job shows the new current stage');
select is((tests.job('j1')).status, 'started'::public.job_status, 'the job is still in production');
select is(
  (tests.event('j1', 'stage.completed')).details,
  '{"stage": "Priprema", "next": "Izrada", "handover": "queue"}'::jsonb,
  'the history names the stage and what follows, not the note'
);
select is(
  (tests.event('j1', 'stage.completed')).visible_to_dentist, false,
  'the clinic does not see stage entries'
);
select is(tests.assignments('j1'), 1::bigint, 'a stage left free adds nothing to the assignments');

select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Modeli izliveni.', tests.id('k1')
  ),
  'the same request arriving again is not an error'
);
select is(tests.events('j1', 'stage.completed'), 1::bigint, 'and completes nothing a second time');
select is(
  tests.flow('j1'), '1.Priprema:completed > 2.Izrada:available > 3.Kontrola:pending',
  'the stages are as the first request left them'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Drugi put', tests.id('k2')
  ),
  'P0001', 'stage_not_in_progress', 'a new request for a completed stage is refused'
);
select is((tests.stage('j1', 1)).note, 'Modeli izliveni.', 'the note is not overwritten');

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('j1', 1)).id, 'Tudji kljuc', tests.id('k1')
  ),
  'P0001', 'stage_not_in_progress', 'somebody else''s key opens nothing'
);

-- Boris takes the second stage and hands the third to Ana.
select results_eq(
  format('select taken from public.take_stage(%L)', (tests.stage('j1', 2)).id),
  $$values (true)$$,
  'Boris takes the second stage'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('j1', 2)).id, 'Krunica izradena.', tests.id('k2'),
    '00000000-0000-0000-0000-0000000000a2'
  ),
  'Boris completes it and hands the next stage to Ana'
);
select is(
  tests.flow('j1'), '1.Priprema:completed > 2.Izrada:completed > 3.Kontrola:in_progress',
  'the next stage is in progress at once (D19)'
);
select is(
  (tests.stage('j1', 3)).assignee_id, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'it is Ana''s'
);
select isnt((tests.stage('j1', 3)).started_at, null, 'it started when it was handed over');
select is(
  (tests.assignment('j1', 3, 'handed_over')).from_profile_id,
  '00000000-0000-0000-0000-0000000000a3'::uuid,
  'the assignment history says who handed it over'
);
select is(
  (tests.assignment('j1', 3, 'handed_over')).to_profile_id,
  '00000000-0000-0000-0000-0000000000a2'::uuid,
  'and to whom'
);
select is(
  tests.notification('j1', 'stage_handed_over', '00000000-0000-0000-0000-0000000000a2'),
  '{"number": "JOB-0001", "stage": "Kontrola", "from": "Boris Test"}'::jsonb,
  'Ana is told: the job, the stage and who handed it over'
);
select is(
  tests.notified('j1', 'stage_handed_over', '00000000-0000-0000-0000-0000000000a3'), 0::bigint,
  'Boris is not told about his own handover'
);
select is(
  (tests.event('j1', 'stage.completed', '{"stage": "Izrada", "next": "Kontrola", "handover": "person"}')).actor_id,
  '00000000-0000-0000-0000-0000000000a3'::uuid,
  'the history says who completed the stage'
);
select is((tests.job('j1')).current_stage_name, 'Kontrola', 'the job shows the third stage');

-- The last stage.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('j1', 3)).id, 'Gotovo', tests.id('k3'), '00000000-0000-0000-0000-0000000000a3'
  ),
  'P0001', 'handover_not_possible', 'after the last stage there is nothing to hand over'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('j1', 3)).id, 'Gotovo', tests.id('k3')
  ),
  'Ana completes the last stage'
);
select is((tests.job('j1')).status, 'done'::public.job_status, 'the job is GOTOVO');
select isnt((tests.job('j1')).completed_at, null, 'the completion of the job is recorded');
select is((tests.job('j1')).current_stage_name, null, 'no stage is current any more');
select is(
  (tests.event('j1', 'stage.completed', '{"stage": "Kontrola", "next": null, "handover": "none"}')).actor_id,
  '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the last stage has its entry'
);
select is(tests.events('j1', 'job.completed'), 1::bigint, 'the history says the job is done');
select is((tests.event('j1', 'job.completed')).visible_to_dentist, true, 'the clinic sees that entry');
select is(
  (select count(*) from public.jobs where id = tests.id('j1')), 0::bigint,
  'a finished job is out of an employee''s sight'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('j1', 3)).id, 'Gotovo', tests.id('k3')
  ),
  'the request that finished the job, arriving again, is not an error'
);
select is(tests.events('j1', 'job.completed'), 1::bigint, 'and does not finish the job twice');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('j1', 3)).id, 'Opet', tests.id('k4')
  ),
  'P0001', 'job_not_in_production', 'nothing can be completed on a finished job'
);
select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('j1', 3)).id),
  'P0001', 'stage_not_found', 'nor taken'
);

-- A job with one stage is done after it.
select results_eq(
  format('select taken from public.take_stage(%L)', (tests.stage('single', 1)).id),
  $$values (true)$$,
  'Ana takes the only stage of a job'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('single', 1)).id, 'Jedina faza gotova.', tests.id('k4')
  ),
  'and completes it'
);
select is((tests.job('single')).status, 'done'::public.job_status, 'a one-stage job is done at once');

-- Handing the next stage to oneself: "I carry on".
select results_eq(
  format('select taken from public.take_stage(%L)', (tests.stage('self', 1)).id),
  $$values (true)$$,
  'Ana takes the first stage of another job'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('self', 1)).id, 'Nastavljam.', tests.id('k5'), '00000000-0000-0000-0000-0000000000a2'
  ),
  'and keeps the next stage for herself'
);
select is(
  tests.flow('self'), '1.Priprema:completed > 2.Izrada:in_progress > 3.Kontrola:pending',
  'the next stage is hers and in progress'
);
select is(tests.assignments('self', 'taken'), 2::bigint, 'it counts as taking the stage');
select is(tests.assignments('self', 'handed_over'), 0::bigint, 'not as a handover');
select is(
  tests.notified('self', 'stage_handed_over', '00000000-0000-0000-0000-0000000000a2'), 0::bigint,
  'nobody is notified about it'
);

-- ---------------------------------------------------------------------------------------
-- When the next stage is the approval of a prototype (BUILD_PHASES 4.3, D14)
-- ---------------------------------------------------------------------------------------

select results_eq(
  format('select taken from public.take_stage(%L)', (tests.stage('approval', 1)).id),
  $$values (true)$$,
  'Ana takes the stage before an approval'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('approval', 1)).id, 'Prototip izraden.', tests.id('k6'),
    '00000000-0000-0000-0000-0000000000a3'
  ),
  'P0001', 'handover_not_possible', 'an approval cannot be handed to a colleague'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('approval', 1)).id, 'Prototip izraden.', tests.id('k6')
  ),
  'Ana completes the stage before the approval'
);
select is(
  tests.flow('approval'), '1.Priprema:completed > 2.Odobrenje:awaiting_owner > 3.Izrada:pending',
  'the approval waits for the owner'
);
select is((tests.job('approval')).current_stage_name, 'Odobrenje', 'the job shows the approval');
select is(
  (tests.event('approval', 'stage.completed')).details ->> 'handover', 'approval',
  'the history says an approval follows'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok(
  format('select * from public.take_stage(%L)', (tests.stage('approval', 2)).id),
  'P0001', 'stage_not_available', 'an employee cannot take an approval (D14)'
);
select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('approval', 2)).id, 'Razlog'),
  'P0001', 'stage_not_in_progress', 'nor take it over'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('approval', 2)).id, 'Odobreno', tests.id('k7')
  ),
  'P0001', 'stage_not_in_progress', 'the owner does not complete an approval as a production stage'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('approval', 2)).id, '00000000-0000-0000-0000-0000000000a2'
  ),
  'P0001', 'stage_not_assignable', 'nor assign it to an employee'
);

-- ---------------------------------------------------------------------------------------
-- Taking a stage over from a colleague (SRS 7.5)
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('self', 2)).id, 'Razlog'),
  '42501', 'not_allowed', 'the owner does not take over (the owner reassigns)'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('self', 2)).id, 'Razlog'),
  'P0001', 'stage_already_yours', 'Ana cannot take over her own stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('self', 2)).id, '  '),
  'P0001', 'reason_required', 'taking over needs a reason'
);
select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('self', 2)).id, repeat('a', 501)),
  'P0001', 'reason_too_long', 'a reason longer than 500 characters is refused'
);
select throws_ok(
  format('select public.take_over_stage(%L, %L)', (tests.stage('owner', 1)).id, 'Razlog'),
  'P0001', 'stage_not_in_progress', 'a free stage is taken, not taken over'
);
select throws_ok(
  $$select public.take_over_stage('00000000-0000-0000-0000-00000000dead', 'Razlog')$$,
  'P0001', 'stage_not_found', 'a stage that does not exist'
);

create temporary table started_before on commit drop as
  select (tests.stage('self', 2)).started_at as at;
grant select on started_before to authenticated;

select lives_ok(
  format(
    'select public.take_over_stage(%L, %L)', (tests.stage('self', 2)).id, '  Ana je na bolovanju.  '
  ),
  'Boris takes Ana''s stage over'
);
select is(
  (tests.stage('self', 2)).assignee_id, '00000000-0000-0000-0000-0000000000a3'::uuid,
  'the stage is Boris''s'
);
select is((tests.stage('self', 2)).status, 'in_progress'::public.stage_status, 'still in progress');
select is(
  (tests.stage('self', 2)).started_at, (select at from started_before),
  'its start is unchanged: it says how long the stage is open (D19)'
);
select is(
  (tests.assignment('self', 2, 'taken_over')).from_profile_id,
  '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the assignment history says from whom'
);
select is(
  (tests.assignment('self', 2, 'taken_over')).to_profile_id,
  '00000000-0000-0000-0000-0000000000a3'::uuid,
  'to whom'
);
select is(
  (tests.assignment('self', 2, 'taken_over')).reason, 'Ana je na bolovanju.',
  'and why, trimmed'
);
select isnt((tests.assignment('self', 2, 'taken_over')).created_at, null, 'and when');
select is(
  tests.notification('self', 'stage_taken_over', '00000000-0000-0000-0000-0000000000a2'),
  '{"number": "JOB-0004", "stage": "Izrada", "by": "Boris Test"}'::jsonb,
  'Ana is told who took her stage'
);
select is(tests.events('self', 'stage.taken_over'), 1::bigint, 'the history has the entry');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('self', 2)).id, 'Kasnim', tests.id('k7')
  ),
  'P0001', 'stage_not_yours', 'Ana can no longer complete the stage that was taken from her'
);

-- ---------------------------------------------------------------------------------------
-- The owner assigns, reassigns and releases (SRS 7.5, 7.6)
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a2', 'Razlog'
  ),
  '42501', 'not_allowed', 'an employee cannot assign a stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.reassign_stage('00000000-0000-0000-0000-00000000dead', null)$$,
  'P0001', 'stage_not_found', 'a stage that does not exist'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('owner', 2)).id, '00000000-0000-0000-0000-0000000000a2'
  ),
  'P0001', 'stage_not_assignable', 'a stage whose turn has not come cannot be assigned'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('j1', 3)).id, '00000000-0000-0000-0000-0000000000a2'
  ),
  'P0001', 'job_not_in_production', 'nothing is assigned on a finished job'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a4'
  ),
  'P0001', 'assignee_not_found', 'a stage goes to employees only'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a7'
  ),
  'P0001', 'assignee_not_found', 'and only to an account that is in use'
);
select throws_ok(
  format('select public.reassign_stage(%L, null)', (tests.stage('owner', 1)).id),
  'P0001', 'stage_already_assigned', 'a free stage cannot be freed'
);

select lives_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a2'
  ),
  'the owner gives a free stage to Ana, no reason needed'
);
select is((tests.stage('owner', 1)).status, 'in_progress'::public.stage_status, 'it is in progress');
select is(
  (tests.stage('owner', 1)).assignee_id, '00000000-0000-0000-0000-0000000000a2'::uuid, 'it is Ana''s'
);
select isnt((tests.stage('owner', 1)).started_at, null, 'it started when it was given (D19)');
select is(
  (tests.assignment('owner', 1, 'assigned')).created_by, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'the assignment history says the owner did it'
);
select is((tests.assignment('owner', 1, 'assigned')).reason, null, 'without a reason');
select is(
  tests.notification('owner', 'stage_assigned', '00000000-0000-0000-0000-0000000000a2'),
  '{"number": "JOB-0005", "stage": "Priprema"}'::jsonb,
  'Ana is told about the new stage'
);
select is(tests.events('owner', 'stage.assigned'), 1::bigint, 'the history has the entry');

select throws_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a2', 'Razlog'
  ),
  'P0001', 'stage_already_assigned', 'giving a stage to the person who has it changes nothing'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a3'
  ),
  'P0001', 'reason_required', 'taking a stage from somebody needs a reason'
);
select lives_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    (tests.stage('owner', 1)).id, '00000000-0000-0000-0000-0000000000a3', 'Ana radi hitan posao.'
  ),
  'the owner moves the stage from Ana to Boris'
);
select is(
  (tests.stage('owner', 1)).assignee_id, '00000000-0000-0000-0000-0000000000a3'::uuid,
  'it is Boris''s'
);
select is(
  (tests.assignment('owner', 1, 'reassigned')).from_profile_id,
  '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the assignment history says from whom'
);
select is(
  (tests.assignment('owner', 1, 'reassigned')).to_profile_id,
  '00000000-0000-0000-0000-0000000000a3'::uuid,
  'to whom'
);
select is(
  (tests.assignment('owner', 1, 'reassigned')).reason, 'Ana radi hitan posao.', 'and why'
);
select is(
  tests.notified('owner', 'stage_assigned', '00000000-0000-0000-0000-0000000000a3'), 1::bigint,
  'Boris is told he has the stage'
);
select is(
  tests.notification('owner', 'stage_reassigned', '00000000-0000-0000-0000-0000000000a2'),
  '{"number": "JOB-0005", "stage": "Priprema"}'::jsonb,
  'Ana is told she no longer has it'
);

select lives_ok(
  format(
    'select public.reassign_stage(%L, null, %L)', (tests.stage('owner', 1)).id, 'Boris je bolestan.'
  ),
  'the owner puts the stage back among the free ones'
);
select is((tests.stage('owner', 1)).status, 'available'::public.stage_status, 'it is free again');
select is((tests.stage('owner', 1)).assignee_id, null, 'nobody has it');
select is((tests.stage('owner', 1)).started_at, null, 'and it has not started');
select is(
  (tests.assignment('owner', 1, 'released')).from_profile_id,
  '00000000-0000-0000-0000-0000000000a3'::uuid,
  'the assignment history says who had it'
);
select is((tests.assignment('owner', 1, 'released')).to_profile_id, null, 'and that nobody has it now');
select is(
  tests.notified('owner', 'stage_reassigned', '00000000-0000-0000-0000-0000000000a3'), 1::bigint,
  'Boris is told'
);
select is(tests.assignments('owner'), 3::bigint, 'three changes, three entries, none overwritten');

select throws_ok(
  $$update public.stage_assignments set reason = 'Prepravljeno'$$,
  '42501', null, 'the assignment history cannot be changed, not even by the owner'
);
select throws_ok(
  $$delete from public.stage_assignments$$,
  '42501', null, 'nor deleted'
);

-- The owner completes stages too: a free one, and one that is somebody's.
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())', (tests.stage('owner', 2)).id, 'Rano', tests.id('k7')
  ),
  'P0001', 'stage_not_in_progress', 'the owner cannot complete a stage whose turn has not come'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, %L, jsonb_build_array())',
    (tests.stage('owner', 1)).id, 'Odradio vlasnik.', tests.id('k7'),
    '00000000-0000-0000-0000-0000000000a2'
  ),
  'the owner completes a free stage and gives the next one to Ana'
);
select is(
  (tests.stage('owner', 1)).completed_by, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'the stage says the owner completed it'
);
select is((tests.stage('owner', 1)).assignee_id, null, 'it was never assigned to anyone');
select is(
  tests.flow('owner'), '1.Priprema:completed > 2.Izrada:in_progress > 3.Kontrola:pending',
  'the next stage is in progress'
);
select is(
  (tests.assignment('owner', 2, 'assigned')).to_profile_id,
  '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the owner''s handover is an assignment'
);
select is(
  tests.notified('owner', 'stage_assigned', '00000000-0000-0000-0000-0000000000a2'), 2::bigint,
  'Ana is told about it'
);
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    (tests.stage('owner', 2)).id, 'Vlasnik zavrsio umjesto Ane.', tests.id('k8')
  ),
  'the owner completes Ana''s stage for her'
);
select is(
  (tests.stage('owner', 2)).completed_by, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'completed by the owner'
);
select is(
  (tests.stage('owner', 2)).assignee_id, '00000000-0000-0000-0000-0000000000a2'::uuid,
  'it stays recorded whose stage it was'
);

-- ---------------------------------------------------------------------------------------
-- Names and activity
-- ---------------------------------------------------------------------------------------

select results_eq(
  $$select job_number, stage_name, note from public.my_activity() order by job_number, stage_name$$,
  $$values
    ('JOB-0005', 'Izrada', 'Vlasnik zavrsio umjesto Ane.'),
    ('JOB-0005', 'Priprema', 'Odradio vlasnik.')$$,
  'the owner''s activity: what the owner completed'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select results_eq(
  $$select job_number, stage_name, note from public.my_activity() order by job_number, stage_name$$,
  $$values
    ('JOB-0001', 'Kontrola', 'Gotovo'),
    ('JOB-0001', 'Priprema', 'Modeli izliveni.'),
    ('JOB-0002', 'Priprema', 'Prototip izraden.'),
    ('JOB-0003', 'Jedina', 'Jedina faza gotova.'),
    ('JOB-0004', 'Priprema', 'Nastavljam.')$$,
  'Ana''s activity: her own completed stages, also of finished jobs, with her notes'
);
select is(
  (select count(*) from public.my_activity(2)), 2::bigint, 'the activity can be cut short'
);
select is(
  (select count(*) from public.my_activity() where note like 'Vlasnik%'), 0::bigint,
  'a stage the owner completed for her is not her activity'
);

select results_eq(
  $$select full_name, role::text, is_active from public.production_staff() order by full_name$$,
  $$values
    ('Ana Test', 'employee', true),
    ('Boris Test', 'employee', true),
    ('Cvita Test', 'employee', false),
    ('Vlasnik Test', 'owner', true)$$,
  'an employee gets the names of the laboratory''s people, and of nobody else'
);

select results_eq(
  format(
    'select job_id, clinic_name, dentist_name from public.job_names(array[%L, %L]::uuid[])',
    tests.id('self'), tests.id('j1')
  ),
  format($$values (%L::uuid, 'Ordinacija A', 'Doktor A')$$, tests.id('self')),
  'an employee gets clinic and dentist by name, for jobs in production only'
);
select is(
  (select count(*) from public.clinics), 0::bigint,
  'the list of clinics itself stays closed to an employee'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select results_eq(
  $$select job_number, stage_name from public.my_activity()$$,
  $$values ('JOB-0001', 'Izrada')$$,
  'Boris''s activity holds only his own stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is((select count(*) from public.production_staff()), 0::bigint, 'a dentist gets no staff names');
select is(
  (select count(*) from public.job_names(array[tests.id('self')])), 0::bigint,
  'job_names is for employees'
);
select is((select count(*) from public.my_activity()), 0::bigint, 'a dentist has no activity');

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  (select count(*) from public.production_staff()), 0::bigint, 'the accountant gets no staff names'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(
  (select count(*) from public.production_staff()), 0::bigint,
  'an account that was switched off gets no staff names'
);
select is(
  (select count(*) from public.my_activity()), 0::bigint, 'nor its former activity'
);

-- ---------------------------------------------------------------------------------------
-- What the database itself refuses
-- ---------------------------------------------------------------------------------------

reset role;

select throws_ok(
  format(
    $$update public.job_stages set status = 'in_progress' where id = %L$$,
    (tests.stage('owner', 3)).id
  ),
  '23514', null, 'a stage cannot be in progress without somebody working on it'
);
select throws_ok(
  format(
    $$update public.job_stages set assignee_id = '00000000-0000-0000-0000-0000000000a2' where id = %L$$,
    (tests.stage('owner', 3)).id
  ),
  '23514', null, 'a stage whose turn has not come cannot have an assignee'
);
select throws_ok(
  format(
    $$update public.job_stages set status = 'completed' where id = %L$$,
    (tests.stage('owner', 3)).id
  ),
  '23514', null, 'a completed stage has its completion time'
);
select throws_ok(
  format(
    $$update public.job_stages set completion_key = %L where id = %L$$,
    tests.id('k1'), (tests.stage('owner', 3)).id
  ),
  '23505', null, 'one key completes one stage'
);

select * from finish();
rollback;
