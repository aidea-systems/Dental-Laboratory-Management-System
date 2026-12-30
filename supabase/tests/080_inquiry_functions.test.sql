-- Phase 4 functions: sending, correcting, accepting and rejecting an inquiry, asking for
-- information and answering, and a dentist's uploads to an open inquiry.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(149);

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

create function tests.patient(p_label text) returns public.job_patient_data
language sql stable security definer
as $$ select p from public.job_patient_data p where p.job_id = tests.id(p_label) $$;

create function tests.instruction(p_label text) returns text
language sql stable security definer
as $$ select i.instruction from public.job_lab_instructions i where i.job_id = tests.id(p_label) $$;

create function tests.stages(p_label text) returns bigint
language sql stable security definer
as $$ select count(*) from public.job_stages where job_id = tests.id(p_label) $$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events where job_id = tests.id(p_label) and type = p_type
$$;

-- One entry of a kind. Everything in this file happens in one transaction, so all entries
-- carry the same time and "the last one" means nothing here: an entry is found by its kind
-- and, where there are several, by what it holds.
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

create function tests.messages(p_label text, p_kind public.inquiry_message_kind) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_inquiry_messages
  where job_id = tests.id(p_label) and kind = p_kind
$$;

create function tests.notified(p_label text, p_type text, p_recipient uuid) returns bigint
language sql stable security definer
as $$
  select count(*) from public.notifications
  where job_id = tests.id(p_label) and type = p_type and recipient_id = p_recipient
$$;

create function tests.counter() returns bigint
language sql stable security definer
as $$ select value from public.counters where key = 'job' $$;

create function tests.file(p_label text) returns public.job_files
language sql stable security definer
as $$ select f from public.job_files f where f.id = tests.id(p_label) $$;

create function tests.version(p_label text) returns public.job_file_versions
language sql stable security definer
as $$ select v from public.job_file_versions v where v.id = tests.id(p_label) $$;

-- Starts an upload as the caller and remembers the version (label) and the file (label_file).
create function tests.start(
  p_label text,
  p_job uuid,
  p_category public.file_category,
  p_name text,
  p_file uuid default null
) returns void
language plpgsql
as $$
declare
  v_started record;
begin
  select * into v_started
  from public.start_file_upload(p_job, p_category, p_name, 1000, null, null, p_file);
  insert into tests.ids values (p_label, v_started.version_id);
  insert into tests.ids values (p_label || '_file', v_started.parent_file_id)
  on conflict (label) do nothing;
end
$$;

-- The bytes arrive: what Storage records when an upload is complete.
create function tests.store(p_label text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, metadata)
  select v.bucket, v.storage_path, '{"size": 1000, "mimetype": "model/stl"}'::jsonb
  from public.job_file_versions v
  where v.id = tests.id(p_label)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'vlasnica@lab.test', '{"full_name": "Druga Vlasnica"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.a2@lab.test', '{"full_name": "Doktorica A2"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'doktor.z@lab.test', '{"full_name": "Doktor Z"}');

update public.profiles set role = 'owner', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2');
update public.profiles set status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a4',
    '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a6'
  );

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c9', 'Zatvorena ordinacija', false);

insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', 'Doktorica A2',
   '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000d9', '00000000-0000-0000-0000-0000000000c9', 'Doktor Z',
   '00000000-0000-0000-0000-0000000000a6');

insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Most', true),
  ('00000000-0000-0000-0000-0000000000e9', 'Ukinuta vrsta', false);

insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Krunica - predlozak', true),
  ('00000000-0000-0000-0000-0000000000f2', 'S odobrenjem na pocetku', true),
  ('00000000-0000-0000-0000-0000000000f8', 'Prazan predlozak', true),
  ('00000000-0000-0000-0000-0000000000f9', 'Ukinuti predlozak', false);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Dizajn', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 1, 'Odobrenje', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f2', 2, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f9', 1, 'Priprema', 'production');

-- ---------------------------------------------------------------------------------------
-- Sending an inquiry
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select throws_ok(
  $$select public.submit_inquiry(null, p_patient_name => $p$Pacijent Test$p$)$$,
  'P0001', 'work_type_not_found', 'an inquiry needs a kind of work'
);
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e9', p_patient_name => $p$Pacijent Test$p$)$$,
  'P0001', 'work_type_not_found', 'a kind of work that was switched off is refused'
);
select throws_ok(
  format(
    'select public.submit_inquiry(%L, null, %L, p_patient_name => $p$Pacijent Test$p$)',
    '00000000-0000-0000-0000-0000000000e1', (now() at time zone 'Europe/Zagreb')::date - 1
  ),
  'P0001', 'date_in_past', 'a requested date in the past is refused'
);
select is(tests.counter(), 0::bigint, 'a refused inquiry takes no number');

insert into tests.ids (label, id)
select 'first', public.submit_inquiry(
  '00000000-0000-0000-0000-0000000000e1',
  '  Cirkonska krunica 16  ',
  (now() at time zone 'Europe/Zagreb')::date,
  'Pacijent Izmisljeni',
  'KARTON-7',
  'Bruksizam'
);

select is((tests.job('first')).number, 'JOB-0001', 'the inquiry gets its number when it is sent');
select is((tests.job('first')).status, 'inquiry'::public.job_status, 'the status is UPIT');
select is(
  (tests.job('first')).clinic_id, '00000000-0000-0000-0000-0000000000c1'::uuid,
  'the clinic is the one of the account'
);
select is(
  (tests.job('first')).dentist_id, '00000000-0000-0000-0000-0000000000d1'::uuid,
  'the dentist is the one who sent it'
);
select is((tests.job('first')).description, 'Cirkonska krunica 16', 'the description is trimmed');
select is(
  (tests.job('first')).requested_date, (now() at time zone 'Europe/Zagreb')::date,
  'today is accepted as the requested date'
);
select is(
  (tests.job('first')).deadline, (tests.job('first')).requested_date,
  'the deadline is the requested date until the laboratory sets its own'
);
select is((tests.job('first')).template_id, null, 'no template yet');
select is((tests.job('first')).current_stage_name, null, 'no current stage yet');
select is((tests.job('first')).priority, 'normal'::public.job_priority, 'the usual priority');
select is((tests.job('first')).needs_info, false, 'nothing is asked of the clinic yet');
select is((tests.job('first')).closed_at, null, 'the inquiry is open');
select is(tests.stages('first'), 0::bigint, 'an inquiry has no stages');
select is((tests.patient('first')).patient_name, 'Pacijent Izmisljeni', 'the patient is saved');
select is((tests.patient('first')).case_description, 'Bruksizam', 'the case description is saved');
select is(tests.instruction('first'), null, 'the laboratory instruction is empty');
select is(tests.events('first', 'inquiry.submitted'), 1::bigint, 'the history has one entry');
select is(
  (tests.event('first', 'inquiry.submitted')).visible_to_dentist, true, 'the clinic sees that entry'
);
select is(
  (tests.event('first', 'inquiry.submitted')).visible_to_employees, false, 'employees do not'
);
select is(
  (tests.event('first', 'inquiry.submitted')).actor_id,
  '00000000-0000-0000-0000-0000000000a4'::uuid,
  'the entry names the dentist who sent it'
);
select is(
  tests.notified('first', 'inquiry_new', '00000000-0000-0000-0000-0000000000a1'), 1::bigint,
  'the owner is told about the new inquiry'
);
select is(
  tests.notified('first', 'inquiry_new', '00000000-0000-0000-0000-0000000000a2'), 1::bigint,
  'every owner is told'
);

reset role;
select is(
  (select payload from public.notifications where type = 'inquiry_new' limit 1),
  '{"number": "JOB-0001", "clinic": "Ordinacija A", "dentist": "Doktor A"}'::jsonb,
  'the notification names the job, the clinic and the dentist, and nothing about the patient'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');

insert into tests.ids (label, id)
select 'bare', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', '   ', p_patient_name => $p$Pacijent Test$p$);

select is((tests.job('bare')).number, 'JOB-0002', 'the next inquiry gets the next number');
select is((tests.job('bare')).description, null, 'an empty description is stored as nothing');
select is((tests.job('bare')).requested_date, null, 'a requested date is not required');
select is(
  (tests.patient('bare')).patient_reference, null,
  'of a patient only the name is required'
);
-- A job always has a patient (the owner, 2026-12-30).
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Bez pacijenta')$$,
  'P0001', 'patient_required', 'an inquiry without the name of a patient is refused'
);
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Bez pacijenta', null, '   ')$$,
  'P0001', 'patient_required', 'and so is one whose name is only spaces'
);

-- A dentist whose clinic was switched off.
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  'P0001', 'clinic_inactive', 'a clinic that was switched off sends no inquiries'
);

-- ---------------------------------------------------------------------------------------
-- Correcting an inquiry
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select lives_ok(
  format(
    'select public.update_inquiry(%L, %L, %L, %L, %L, %L, %L)',
    tests.id('first'), '00000000-0000-0000-0000-0000000000e1', 'Cirkonska krunica 16',
    (now() at time zone 'Europe/Zagreb')::date, 'Pacijent Izmisljeni', 'KARTON-7', 'Bruksizam'
  ),
  'saving an inquiry without a change is fine'
);
select is(tests.events('first', 'inquiry.updated'), 0::bigint, 'and leaves no entry in the history');

select lives_ok(
  format(
    'select public.update_inquiry(%L, %L, %L, %L, %L, %L, %L)',
    tests.id('first'), '00000000-0000-0000-0000-0000000000e2', 'Most 14-16',
    (now() at time zone 'Europe/Zagreb')::date + 10, 'Pacijent Izmisljeni', 'KARTON-7', 'Bruksizam'
  ),
  'the dentist corrects the inquiry'
);
select is(
  (tests.job('first')).work_type_id, '00000000-0000-0000-0000-0000000000e2'::uuid,
  'the kind of work is changed'
);
select is((tests.job('first')).description, 'Most 14-16', 'the description is changed');
select is(
  (tests.event('first', 'inquiry.updated')).details,
  '{"fields": ["work_type", "description", "requested_date"]}'::jsonb,
  'the history names what changed, never the values'
);
select is(
  (tests.event('first', 'inquiry.updated')).visible_to_employees, false,
  'employees do not see that entry'
);

select lives_ok(
  format(
    'select public.update_inquiry(%L, %L, %L, %L, %L)',
    tests.id('first'), '00000000-0000-0000-0000-0000000000e2', 'Most 14-16',
    (now() at time zone 'Europe/Zagreb')::date + 10, 'Drugi Izmisljeni'
  ),
  'a field that is left out is emptied'
);
select is((tests.patient('first')).patient_name, 'Drugi Izmisljeni', 'the patient is changed');
select is((tests.patient('first')).patient_reference, null, 'the reference that was left out is gone');
select isnt(
  (tests.event('first', 'inquiry.updated', '{"fields": ["patient"]}')).id, null,
  'a change of patient data is named as such'
);

select throws_ok(
  format(
    'select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('first'), '00000000-0000-0000-0000-0000000000e9'
  ),
  'P0001', 'work_type_not_found', 'a kind of work that was switched off cannot be chosen'
);
select throws_ok(
  format(
    'select public.update_inquiry(%L, %L, null, %L, p_patient_name => $p$Pacijent Test$p$)',
    tests.id('first'), '00000000-0000-0000-0000-0000000000e2',
    (now() at time zone 'Europe/Zagreb')::date - 3
  ),
  'P0001', 'date_in_past', 'a new requested date in the past is refused'
);
select throws_ok(
  format(
    'select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', gen_random_uuid(), '00000000-0000-0000-0000-0000000000e1'
  ),
  'P0001', 'job_not_found', 'an inquiry that does not exist cannot be corrected'
);

-- A requested date that has passed in the meantime may stay when something else changes.
reset role;
update public.jobs set requested_date = (now() at time zone 'Europe/Zagreb')::date - 5
  where id = tests.id('bare');
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok(
  format(
    'select public.update_inquiry(%L, %L, %L, %L, p_patient_name => $p$Pacijent Test$p$)',
    tests.id('bare'), '00000000-0000-0000-0000-0000000000e1', 'Dopunjen opis',
    (now() at time zone 'Europe/Zagreb')::date - 5
  ),
  'a colleague of the same clinic corrects the inquiry, and an old date may stay'
);
select is(
  (tests.event('bare', 'inquiry.updated')).actor_id,
  '00000000-0000-0000-0000-0000000000a5'::uuid,
  'the history names the colleague'
);

-- ---------------------------------------------------------------------------------------
-- Asking for information, and answering
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('first'), 'Odgovor'),
  'P0001', 'info_not_requested', 'there is nothing to answer before the laboratory asks'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('first'), '   '),
  'P0001', 'message_required', 'a request for information needs a question'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('first'), repeat('a', 2001)),
  'P0001', 'message_too_long', 'a question of more than 2000 characters is refused'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', gen_random_uuid(), 'Pitanje'),
  'P0001', 'job_not_found', 'an inquiry that does not exist cannot be asked about'
);
select lives_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('first'), '  Koja boja?  '),
  'the owner asks for more information'
);
select is((tests.job('first')).needs_info, true, 'the inquiry waits for the clinic');
select is((tests.job('first')).status, 'inquiry'::public.job_status, 'and stays an inquiry (D11)');
select is(tests.messages('first', 'info_request'), 1::bigint, 'the question is kept');
select is(
  (select body from public.job_inquiry_messages where job_id = tests.id('first')),
  'Koja boja?', 'trimmed'
);
select is(tests.events('first', 'inquiry.info_requested'), 1::bigint, 'the history has the entry');
select is(
  (tests.event('first', 'inquiry.info_requested')).details, '{}'::jsonb,
  'without the text of the question'
);
select is(
  tests.notified('first', 'inquiry_info_requested', '00000000-0000-0000-0000-0000000000a4'),
  1::bigint, 'the dentist of the inquiry is told'
);
select is(
  tests.notified('first', 'inquiry_info_requested', '00000000-0000-0000-0000-0000000000a5'),
  0::bigint, 'a colleague is not'
);

select lives_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('first'), 'I koji materijal?'),
  'a second question can follow the first'
);
select is(tests.messages('first', 'info_request'), 2::bigint, 'both questions are kept');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('first'), ''),
  'P0001', 'message_required', 'an answer needs text'
);
select lives_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('first'), 'Boja A2, cirkon.'),
  'the dentist answers'
);
select is((tests.job('first')).needs_info, false, 'the inquiry is the laboratory''s turn again');
select is(tests.messages('first', 'info_answer'), 1::bigint, 'the answer is kept');
select is(tests.events('first', 'inquiry.info_answered'), 1::bigint, 'the history has the entry');
select is(
  tests.notified('first', 'inquiry_info_answered', '00000000-0000-0000-0000-0000000000a1'),
  1::bigint, 'the owner is told about the answer'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('first'), 'Jos nesto'),
  'P0001', 'info_not_requested', 'a second answer needs a second question'
);

-- ---------------------------------------------------------------------------------------
-- A dentist's files on an open inquiry (D8)
-- ---------------------------------------------------------------------------------------

select lives_ok(
  format('select tests.start(%L, %L, %L, %L)', 'scan', tests.id('first'), 'stl', 'gornja.stl'),
  'a dentist starts an upload to the open inquiry of the own clinic'
);
select is((tests.file('scan_file')).from_clinic, true, 'the file is marked as the clinic''s own');
select is(
  (tests.file('scan_file')).visibility, 'clinic'::public.file_visibility,
  'and is visible to the clinic from the start'
);
select is(
  (tests.version('scan')).storage_path,
  '00000000-0000-0000-0000-0000000000c1/' || tests.id('first') || '/' || tests.id('scan'),
  'the path holds ids only'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('scan')),
  'P0001', 'upload_incomplete', 'an upload whose bytes have not arrived cannot be finished'
);
select tests.store('scan');
select lives_ok(
  format('select public.finish_file_upload(%L)', tests.id('scan')),
  'the dentist finishes the upload'
);
select is((tests.version('scan')).version, 1, 'the file has its first version');

select lives_ok(
  format(
    'select tests.start(%L, %L, %L, %L, %L)',
    'scan_v2', tests.id('first'), 'stl', 'gornja_ispravljena.stl', tests.id('scan_file')
  ),
  'the dentist starts a new version of the clinic''s own STL file'
);
select tests.store('scan_v2');
select public.finish_file_upload(tests.id('scan_v2'));
select is((tests.version('scan_v2')).version, 2, 'which becomes version 2');

-- Giving up, and other people's uploads.
select tests.start('given_up', tests.id('first'), 'photo', 'osmijeh.jpg');
select is(public.cancel_file_upload(tests.id('given_up')), true, 'the dentist gives up an upload');
select is(tests.version('given_up') is null, true, 'and it is gone');

select tests.start('mine', tests.id('first'), 'photo', 'profil.jpg');
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('mine')),
  'P0001', 'file_not_found', 'a colleague cannot finish somebody else''s upload'
);
select throws_ok(
  format('select public.cancel_file_upload(%L)', tests.id('mine')),
  'P0001', 'file_not_found', 'nor give it up'
);
select is(
  public.cancel_file_upload(gen_random_uuid()), true,
  'giving up an upload that does not exist is fine'
);

-- The owner's own file on the same inquiry stays the owner's.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.start('lab_scan', tests.id('first'), 'stl', 'laboratorij.stl');
select tests.store('lab_scan');
select public.finish_file_upload(tests.id('lab_scan'));
select is((tests.file('lab_scan_file')).from_clinic, false, 'the owner''s upload is not the clinic''s');
select is(
  (tests.file('lab_scan_file')).visibility, 'private'::public.file_visibility,
  'and is private until shared, as before'
);
select throws_ok(
  format('select public.set_file_shared(%L, false)', tests.id('scan_file')),
  'P0001', 'file_from_clinic', 'the owner cannot hide a clinic''s own file from the clinic'
);
select lives_ok(
  format('select public.set_file_shared(%L, true)', tests.id('scan_file')),
  'sharing a file that is shared already changes nothing'
);
select is(public.cancel_file_upload(tests.id('mine')), true, 'the owner can discard a dentist''s upload');

reset role;
select throws_ok(
  format(
    'update public.job_files set visibility = %L where id = %L', 'private', tests.id('scan_file')
  ),
  '23514', null, 'the database itself refuses a clinic''s file that is not shared'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format(
    'select tests.start(%L, %L, %L, %L, %L)',
    'intruder', tests.id('first'), 'stl', 'tudja.stl', tests.id('lab_scan_file')
  ),
  'P0001', 'file_not_found', 'a dentist cannot add a version to the laboratory''s file'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', gen_random_uuid(), 'stl', 'a.stl'),
  'P0001', 'job_not_found', 'a job that does not exist takes no file'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('first'), 'stl', 'a.exe'),
  'P0001', 'file_type_not_allowed', 'the same kinds of file are refused as for the owner'
);

-- An upload that is still on its way when the inquiry is accepted.
select tests.start('late', tests.id('first'), 'photo', 'zakasnjela.jpg');

-- ---------------------------------------------------------------------------------------
-- Accepting
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  format('select public.accept_inquiry(%L, %L)', gen_random_uuid(), '00000000-0000-0000-0000-0000000000f1'),
  'P0001', 'job_not_found', 'an inquiry that does not exist cannot be accepted'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('first'), gen_random_uuid()),
  'P0001', 'template_not_found', 'a template that does not exist is refused'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('first'), '00000000-0000-0000-0000-0000000000f9'),
  'P0001', 'template_not_found', 'a template that was switched off is refused'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('first'), '00000000-0000-0000-0000-0000000000f8'),
  'P0001', 'template_empty', 'a template without stages is refused'
);
select is((tests.job('first')).status, 'inquiry'::public.job_status, 'a refused acceptance changes nothing');

-- The laboratory asks once more, then accepts without waiting for the answer.
select public.request_inquiry_info(tests.id('first'), 'Treba li privremeni rad?');
select lives_ok(
  format(
    'select public.accept_inquiry(%L, %L, %L, %L, %L)',
    tests.id('first'), '00000000-0000-0000-0000-0000000000f1',
    (now() at time zone 'Europe/Zagreb')::date + 14, 'urgent', '  Paziti na boju  '
  ),
  'the owner accepts the inquiry'
);
select is((tests.job('first')).status, 'started'::public.job_status, 'the job is ZAPOCETO');
select is((tests.job('first')).number, 'JOB-0001', 'under the number it had as an inquiry');
select is(
  (tests.job('first')).template_id, '00000000-0000-0000-0000-0000000000f1'::uuid,
  'the template is recorded'
);
select is(
  (tests.job('first')).expected_date, (now() at time zone 'Europe/Zagreb')::date + 14,
  'the expected date is saved'
);
select is(
  (tests.job('first')).deadline, (now() at time zone 'Europe/Zagreb')::date + 14,
  'and becomes the deadline (D12)'
);
select is((tests.job('first')).priority, 'urgent'::public.job_priority, 'the priority is saved');
select is((tests.job('first')).needs_info, false, 'an open question no longer holds the job');
select is((tests.job('first')).current_stage_name, 'Priprema', 'the first stage is the current one');
select is(tests.instruction('first'), 'Paziti na boju', 'the instruction for employees is saved');
select is(tests.stages('first'), 3::bigint, 'the stages of the template are copied');
select is(
  (select array_agg(s.status order by s.sequence) from public.job_stages s where s.job_id = tests.id('first')),
  array['available', 'pending', 'pending']::public.stage_status[],
  'the first stage is open, the others wait'
);
select is(tests.events('first', 'inquiry.accepted'), 1::bigint, 'the history has the entry');
select is(
  (tests.event('first', 'inquiry.accepted')).visible_to_employees, true, 'employees see it'
);
select is(
  (tests.event('first', 'inquiry.accepted')).visible_to_dentist, true, 'and so does the clinic'
);
select is(
  tests.notified('first', 'inquiry_accepted', '00000000-0000-0000-0000-0000000000a4'), 1::bigint,
  'the dentist is told'
);

-- "Accepting twice (two tabs) creates one set of stages."
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('first'), '00000000-0000-0000-0000-0000000000f1'),
  'P0001', 'inquiry_already_accepted', 'accepting a second time is refused in plain words'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('first'), '00000000-0000-0000-0000-0000000000f2'),
  'P0001', 'inquiry_already_accepted', 'also with another template'
);
select is(tests.stages('first'), 3::bigint, 'there is still one set of stages');
select is(tests.events('first', 'inquiry.accepted'), 1::bigint, 'and one entry in the history');
select is(
  tests.notified('first', 'inquiry_accepted', '00000000-0000-0000-0000-0000000000a4'), 1::bigint,
  'and one notification'
);
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('first'), 'Ipak ne'),
  'P0001', 'inquiry_already_accepted', 'an accepted inquiry cannot be rejected'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('first'), 'Pitanje'),
  'P0001', 'inquiry_already_accepted', 'nor asked about as an inquiry'
);

-- After acceptance the clinic can change nothing more.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format(
    'select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('first'), '00000000-0000-0000-0000-0000000000e1'
  ),
  'P0001', 'inquiry_not_open', 'an accepted inquiry cannot be corrected by the clinic'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('first'), 'Odgovor'),
  'P0001', 'inquiry_not_open', 'nor answered'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('first'), 'photo', 'a.jpg'),
  'P0001', 'inquiry_not_open', 'nor given new files'
);
select tests.store('late');
select lives_ok(
  format('select public.finish_file_upload(%L)', tests.id('late')),
  'an upload that was on its way when the inquiry was accepted is still finished'
);

-- A template whose first stage is an approval.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('bare'), '00000000-0000-0000-0000-0000000000f2'),
  'an inquiry is accepted with only a template'
);
select is((tests.job('bare')).priority, 'normal'::public.job_priority, 'the priority is then the usual one');
select is((tests.job('bare')).expected_date, null, 'and there is no expected date');
select is(
  (select s.status from public.job_stages s where s.job_id = tests.id('bare') and s.sequence = 1),
  'awaiting_owner'::public.stage_status,
  'a first stage that is an approval waits for the owner'
);

-- ---------------------------------------------------------------------------------------
-- Rejecting
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids (label, id)
select 'unwanted', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Rad koji se ne radi', p_patient_name => $p$Pacijent Test$p$);
select tests.start('unwanted_scan', tests.id('unwanted'), 'stl', 'model.stl');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.request_inquiry_info(tests.id('unwanted'), 'Radi li se o implantatu?');
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('unwanted'), '  '),
  'P0001', 'message_required', 'a rejection needs a reason'
);
select lives_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('unwanted'), 'Ne radimo tu vrstu rada.'),
  'the owner rejects the inquiry'
);
select is((tests.job('unwanted')).closed_reason, 'rejected'::public.job_closed_reason, 'the inquiry is closed as rejected');
select isnt((tests.job('unwanted')).closed_at, null, 'with the time it was closed');
select is((tests.job('unwanted')).status, 'inquiry'::public.job_status, 'its status stays UPIT (D10)');
select is((tests.job('unwanted')).number, 'JOB-0003', 'and it keeps its number');
select is((tests.job('unwanted')).needs_info, false, 'nothing is asked of the clinic any more');
select is(tests.stages('unwanted'), 0::bigint, 'a rejected inquiry never gets stages');
select is(tests.messages('unwanted', 'rejection'), 1::bigint, 'the reason is kept');
select is(tests.events('unwanted', 'inquiry.rejected'), 1::bigint, 'the history has the entry');
select is(
  tests.notified('unwanted', 'inquiry_rejected', '00000000-0000-0000-0000-0000000000a4'), 1::bigint,
  'the dentist is told'
);
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('unwanted'), 'Jos jednom'),
  'P0001', 'inquiry_closed', 'a rejected inquiry cannot be rejected again'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('unwanted'), '00000000-0000-0000-0000-0000000000f1'),
  'P0001', 'inquiry_closed', 'nor accepted'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  format(
    'select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('unwanted'), '00000000-0000-0000-0000-0000000000e1'
  ),
  'P0001', 'inquiry_not_open', 'the clinic cannot correct a rejected inquiry'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('unwanted'), 'photo', 'a.jpg'),
  'P0001', 'inquiry_not_open', 'nor add files to it'
);

insert into tests.ids (label, id)
select 'after', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$);
select is((tests.job('after')).number, 'JOB-0004', 'the next inquiry does not reuse a rejected number');

-- A job the owner registered directly is not an inquiry.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids (label, id)
select 'direct', public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('direct'), '00000000-0000-0000-0000-0000000000f1'),
  'P0001', 'inquiry_already_accepted', 'a job in production cannot be accepted as an inquiry'
);
select is(tests.stages('direct'), 3::bigint, 'and keeps its one set of stages');

select * from finish();

rollback;
