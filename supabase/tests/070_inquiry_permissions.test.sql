-- Phase 4 permissions: inquiries, their messages, a dentist's uploads and the history a
-- dentist may read, for every role and account status. Plain SQL only (no psql commands):
-- the file also runs through `npm run test:db:lite`. All data is invented.
--
-- "Employees never see inquiries" (BUILD_PHASES Phase 4, Done when) is checked here table
-- by table.

begin;

select plan(123);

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

-- How many rows of a table the caller sees, optionally of one job.
create function tests.visible(p_table text, p_job uuid default null) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  if p_job is null then
    execute format('select count(*) from public.%I', p_table) into v_count;
  else
    execute format(
      'select count(*) from public.%I where %I = $1', p_table,
      case when p_table = 'jobs' then 'id' else 'job_id' end
    ) into v_count using p_job;
  end if;
  return v_count;
end
$$;

create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'clinic-files' $$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.start(
  p_label text, p_job uuid, p_category public.file_category, p_name text
) returns void
language plpgsql
as $$
declare
  v_started record;
begin
  select * into v_started from public.start_file_upload(p_job, p_category, p_name, 1000);
  insert into tests.ids values (p_label, v_started.version_id);
  insert into tests.ids values (p_label || '_file', v_started.parent_file_id);
end
$$;

create function tests.path(p_label text) returns text
language sql stable security definer
as $$ select storage_path from public.job_file_versions where id = tests.id(p_label) $$;

-- The bytes arrive: what Storage records when an upload is complete.
create function tests.store(p_label text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('clinic-files', tests.path(p_label), '{"size": 1000, "mimetype": "image/jpeg"}')
$$;

-- Tries to write an object as the caller, the way an upload does.
create function tests.put(p_path text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('clinic-files', p_path, (select auth.uid()), '{"size": 5}')
$$;

create function tests.job_status(p_label text) returns public.job_status
language sql stable security definer
as $$ select status from public.jobs where id = tests.id(p_label) $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'racunovodstvo@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'bivsi@lab.test', '{"full_name": "Bivsi Zaposlenik"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'doktor.c@lab.test', '{"full_name": "Doktor C"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'doktor.a2@lab.test', '{"full_name": "Doktorica A2"}');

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
    '00000000-0000-0000-0000-0000000000a8',
    '00000000-0000-0000-0000-0000000000a9'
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
   '00000000-0000-0000-0000-0000000000a8', false),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000c1', 'Doktorica A2',
   '00000000-0000-0000-0000-0000000000a9', true);

insert into public.work_types (id, name) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica');
insert into public.production_templates (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Krunica - predlozak');
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production');

-- Clinic A sends four inquiries: one that waits ("open"), one the laboratory asks about
-- ("asked"), one that is accepted ("accepted") and one that is rejected ("rejected").
-- Clinic B sends one ("b_open").
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids (label, id)
select v.label, public.submit_inquiry(
  '00000000-0000-0000-0000-0000000000e1', 'Opis rada ' || v.label, null,
  'Tajni Pacijent', 'KARTON-1', 'Tajni opis slucaja'
)
from (values ('open'), ('asked'), ('accepted'), ('rejected')) as v (label);

-- A photograph on the open inquiry, and one more upload that has only started.
select tests.start('photo', tests.id('open'), 'photo', 'tajni_pacijent.jpg');
select tests.store('photo');
select public.finish_file_upload(tests.id('photo'));
select tests.start('pending', tests.id('open'), 'photo', 'druga.jpg');

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
insert into tests.ids (label, id)
select 'b_open', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Opis rada B', p_patient_name => $p$Pacijent Test$p$);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.request_inquiry_info(tests.id('asked'), 'Koja boja zuba?');
select public.request_inquiry_info(tests.id('accepted'), 'Koji materijal?');
select public.request_inquiry_info(tests.id('b_open'), 'Pitanje za ordinaciju B');
select public.reject_inquiry(tests.id('rejected'), 'Ne radimo tu vrstu rada.');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select public.answer_inquiry_info(tests.id('accepted'), 'Cirkon, pacijent Tajni.');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.accept_inquiry(
  tests.id('accepted'), '00000000-0000-0000-0000-0000000000f1', null, 'normal', 'Uputa za tehnicare'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Not signed in: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok(
  'select count(*) from public.job_inquiry_messages', '42501', null,
  'anon: job_inquiry_messages denied'
);
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  '42501', null, 'anon: cannot send an inquiry'
);
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('open'), '00000000-0000-0000-0000-0000000000e1'),
  '42501', null, 'anon: cannot correct an inquiry'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('asked'), 'Odgovor'),
  '42501', null, 'anon: cannot answer'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', null, 'anon: cannot accept an inquiry'
);
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('open'), 'Razlog'),
  '42501', null, 'anon: cannot reject an inquiry'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('open'), 'Pitanje'),
  '42501', null, 'anon: cannot ask for information'
);
select throws_ok(
  format('select * from public.job_history_for_dentist(%L)', tests.id('open')),
  '42501', null, 'anon: cannot read a job history'
);

-- ---------------------------------------------------------------------------------------
-- Owner: reads everything, decides, but is not a dentist
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(tests.visible('jobs'), 5::bigint, 'owner: sees every inquiry and job');
select is(tests.visible('job_inquiry_messages'), 5::bigint, 'owner: sees every message');
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  '42501', 'not_allowed', 'owner: cannot send an inquiry (registers a job instead)'
);
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('open'), '00000000-0000-0000-0000-0000000000e1'),
  '42501', 'not_allowed', 'owner: cannot correct an inquiry as the clinic'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('asked'), 'Odgovor'),
  '42501', 'not_allowed', 'owner: cannot answer in the name of the clinic'
);
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('open'))), 0::bigint,
  'owner: the dentist''s view of the history gives nothing to anyone else'
);
select throws_ok(
  format(
    'insert into public.job_inquiry_messages (job_id, kind, body) values (%L, %L, %L)',
    tests.id('open'), 'info_request', 'Mimo funkcije'
  ),
  '42501', null, 'owner: cannot write a message past the functions'
);
select throws_ok(
  format('update public.job_inquiry_messages set body = %L', 'Promijenjeno'),
  '42501', null, 'owner: cannot change a message'
);
select throws_ok(
  'delete from public.job_inquiry_messages', '42501', null, 'owner: cannot delete a message'
);
select throws_ok(
  format('update public.jobs set needs_info = false where id = %L', tests.id('asked')),
  '42501', null, 'owner: cannot change the waiting mark past the functions'
);

reset role;
select throws_ok(
  'update public.job_inquiry_messages set body = ''Promijenjeno''',
  '42501', 'append_only', 'messages are append-only even for the database owner'
);
select throws_ok(
  'delete from public.job_inquiry_messages',
  '42501', 'append_only', 'and cannot be deleted'
);
select throws_ok(
  format('update public.jobs set needs_info = true where id = %L', tests.id('accepted')),
  '23514', null, 'a job in production cannot be marked as waiting for information'
);

-- ---------------------------------------------------------------------------------------
-- Employee: never sees an inquiry
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select is(
  (select count(*) from public.jobs where status = 'inquiry'), 0::bigint,
  'employee: sees no inquiry'
);
select is(tests.visible('jobs', tests.id('open')), 0::bigint, 'employee: not an inquiry that waits');
select is(
  tests.visible('jobs', tests.id('asked')), 0::bigint,
  'employee: not an inquiry the laboratory asked about'
);
select is(tests.visible('jobs', tests.id('rejected')), 0::bigint, 'employee: not a rejected inquiry');
select is(tests.visible('jobs', tests.id('b_open')), 0::bigint, 'employee: not of any clinic');
select is(tests.visible('jobs'), 1::bigint, 'employee: sees the one job that was accepted');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'employee: sees no message of an inquiry');
select is(
  tests.visible('job_inquiry_messages', tests.id('accepted')), 0::bigint,
  'employee: not even of the job that is now in production'
);
select is(tests.visible('job_patient_data'), 0::bigint, 'employee: sees no patient data');
select is(
  tests.visible('job_lab_instructions', tests.id('open')), 0::bigint,
  'employee: sees no instruction row of an inquiry'
);
select is(
  tests.visible('job_lab_instructions', tests.id('accepted')), 1::bigint,
  'employee: sees the instruction of the accepted job'
);
select is(tests.visible('job_events', tests.id('open')), 0::bigint, 'employee: sees no history of an inquiry');
select is(
  (select array_agg(e.type) from public.job_events e where e.job_id = tests.id('accepted')),
  array['inquiry.accepted'],
  'employee: the history of the accepted job starts at its acceptance'
);
select is(tests.visible('job_stages', tests.id('open')), 0::bigint, 'employee: an inquiry has no stages to see');
select is(tests.visible('job_files'), 0::bigint, 'employee: sees no file of an inquiry');
select is(tests.visible('job_file_versions'), 0::bigint, 'employee: nor a version');
select is(tests.objects(), 0::bigint, 'employee: nor a stored object');
select is(tests.visible('notifications'), 0::bigint, 'employee: is told nothing about inquiries');
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('accepted'))), 0::bigint,
  'employee: the dentist''s view of the history gives nothing'
);
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  '42501', 'not_allowed', 'employee: cannot send an inquiry'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', 'not_allowed', 'employee: cannot accept an inquiry'
);
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('open'), 'Razlog'),
  '42501', 'not_allowed', 'employee: cannot reject an inquiry'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('open'), 'Pitanje'),
  '42501', 'not_allowed', 'employee: cannot ask for information'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('asked'), 'Odgovor'),
  '42501', 'not_allowed', 'employee: cannot answer'
);
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('open'), '00000000-0000-0000-0000-0000000000e1'),
  '42501', 'not_allowed', 'employee: cannot correct an inquiry'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('open'), 'photo', 'a.jpg'),
  '42501', 'not_allowed', 'employee: cannot add a file to an inquiry'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('pending')),
  '42501', 'not_allowed', 'employee: cannot finish the upload of a dentist'
);
select throws_ok(
  format('select public.cancel_file_upload(%L)', tests.id('pending')),
  '42501', 'not_allowed', 'employee: cannot discard it either'
);

-- ---------------------------------------------------------------------------------------
-- Accountant: nothing
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(tests.visible('jobs'), 0::bigint, 'accountant: sees no inquiry and no job');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'accountant: sees no message');
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  '42501', 'not_allowed', 'accountant: cannot send an inquiry'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', 'not_allowed', 'accountant: cannot accept an inquiry'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('open'), 'photo', 'a.jpg'),
  '42501', 'not_allowed', 'accountant: cannot add a file'
);

-- ---------------------------------------------------------------------------------------
-- Dentist A: the own clinic, and only that
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is(tests.visible('jobs'), 4::bigint, 'dentist A: sees the four inquiries of the own clinic');
select is(tests.visible('jobs', tests.id('b_open')), 0::bigint, 'dentist A: not the inquiry of clinic B');
select is(tests.visible('job_inquiry_messages'), 4::bigint, 'dentist A: sees the messages of the own clinic');
select is(
  tests.visible('job_inquiry_messages', tests.id('b_open')), 0::bigint,
  'dentist A: not a message of clinic B'
);
select is(
  (select body from public.job_inquiry_messages where job_id = tests.id('rejected')),
  'Ne radimo tu vrstu rada.', 'dentist A: reads why an inquiry was rejected'
);
select is(tests.visible('job_patient_data'), 4::bigint, 'dentist A: sees the patient data of the own clinic');
select is(tests.visible('job_lab_instructions'), 0::bigint, 'dentist A: never the instruction for employees');
select is(tests.visible('job_stages'), 0::bigint, 'dentist A: never the stages (D5)');
select is(tests.visible('job_events'), 0::bigint, 'dentist A: never the history table itself');
select is(
  tests.visible('notifications'), 4::bigint,
  'dentist A: is told about two questions, the rejection and the acceptance'
);

-- The history, as a function that hides the laboratory's people.
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('accepted'))), 4::bigint,
  'dentist A: the history of the accepted job has its four entries'
);
select is(
  (select h.actor_name from public.job_history_for_dentist(tests.id('accepted')) h
   where h.type = 'inquiry.submitted'),
  'Doktor A', 'dentist A: an entry of the clinic names the dentist'
);
select is(
  (select h.by_laboratory from public.job_history_for_dentist(tests.id('accepted')) h
   where h.type = 'inquiry.submitted'),
  false, 'dentist A: and is not marked as the laboratory''s'
);
select is(
  (select array_agg(distinct h.actor_name) from public.job_history_for_dentist(tests.id('accepted')) h
   where h.type in ('inquiry.info_requested', 'inquiry.accepted')),
  array[null]::text[], 'dentist A: an entry of the laboratory names nobody (D5)'
);
select is(
  (select bool_and(h.by_laboratory) from public.job_history_for_dentist(tests.id('accepted')) h
   where h.type in ('inquiry.info_requested', 'inquiry.accepted')),
  true, 'dentist A: it is marked as the laboratory''s'
);
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('b_open'))), 0::bigint,
  'dentist A: no history of clinic B'
);

-- Files: the clinic's own uploads.
select is(tests.visible('job_files'), 2::bigint, 'dentist A: sees the files the clinic uploaded');
select is(tests.visible('job_file_versions'), 1::bigint, 'dentist A: and the upload that is finished');
select is(tests.objects(), 1::bigint, 'dentist A: can read the stored photograph');
select lives_ok(
  format('select tests.put(%L)', tests.path('pending')),
  'dentist A: can store the object of the own pending upload'
);
select throws_ok(
  format('select tests.put(%L)', '00000000-0000-0000-0000-0000000000c1/' || tests.id('open') || '/' || gen_random_uuid()),
  '42501', null, 'dentist A: cannot store an object nobody recorded'
);

-- What only the owner may do.
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', 'not_allowed', 'dentist A: cannot accept the own inquiry'
);
select throws_ok(
  format('select public.reject_inquiry(%L, %L)', tests.id('open'), 'Razlog'),
  '42501', 'not_allowed', 'dentist A: cannot reject an inquiry'
);
select throws_ok(
  format('select public.request_inquiry_info(%L, %L)', tests.id('open'), 'Pitanje'),
  '42501', 'not_allowed', 'dentist A: cannot ask as the laboratory'
);
select throws_ok(
  format('select public.set_file_shared(%L, false)', tests.id('photo_file')),
  '42501', 'not_allowed', 'dentist A: cannot change who sees a file'
);
select throws_ok(
  format(
    'insert into public.job_inquiry_messages (job_id, kind, body) values (%L, %L, %L)',
    tests.id('open'), 'info_answer', 'Mimo funkcije'
  ),
  '42501', null, 'dentist A: cannot write a message past the functions'
);
select throws_ok(
  format('update public.jobs set status = %L where id = %L', 'started', tests.id('open')),
  '42501', null, 'dentist A: cannot start a job by writing to the table'
);

-- Another clinic's inquiry is as good as not there.
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('b_open'), '00000000-0000-0000-0000-0000000000e1'),
  'P0001', 'job_not_found', 'dentist A: cannot correct the inquiry of clinic B'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('b_open'), 'Odgovor'),
  'P0001', 'job_not_found', 'dentist A: cannot answer for clinic B'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('b_open'), 'photo', 'a.jpg'),
  'P0001', 'job_not_found', 'dentist A: cannot add a file to the inquiry of clinic B'
);
select is(tests.job_status('b_open'), 'inquiry'::public.job_status, 'dentist A: clinic B''s inquiry is untouched');

-- ---------------------------------------------------------------------------------------
-- A colleague of the same clinic (D4)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a9');

select is(tests.visible('jobs'), 4::bigint, 'colleague: sees the inquiries of the clinic');
select is(tests.visible('job_inquiry_messages'), 4::bigint, 'colleague: and their messages');
select is(tests.visible('job_files'), 2::bigint, 'colleague: and the files the clinic uploaded');
select is(
  tests.objects(), 1::bigint,
  'colleague: can read the finished upload, not the one that is still on its way'
);
select is(tests.visible('notifications'), 0::bigint, 'colleague: not the notifications of dentist A');
select lives_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('asked'), 'Boja A3.'),
  'colleague: can answer the laboratory for the clinic'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('pending')),
  'P0001', 'file_not_found', 'colleague: cannot finish the upload dentist A started'
);
select throws_ok(
  format('select tests.put(%L)', tests.path('pending')),
  '42501', null, 'colleague: cannot store an object in place of dentist A''s upload'
);

-- ---------------------------------------------------------------------------------------
-- Dentist B: the other clinic
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a5');

select is(tests.visible('jobs'), 1::bigint, 'dentist B: sees only the own inquiry');
select is(tests.visible('job_inquiry_messages'), 1::bigint, 'dentist B: and the one question about it');
select is(tests.visible('job_patient_data'), 1::bigint, 'dentist B: no patient of clinic A');
select is(tests.visible('job_files'), 0::bigint, 'dentist B: no file of clinic A');
select is(tests.objects(), 0::bigint, 'dentist B: no stored object of clinic A');
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('accepted'))), 0::bigint,
  'dentist B: no history of clinic A'
);
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('open'), '00000000-0000-0000-0000-0000000000e1'),
  'P0001', 'job_not_found', 'dentist B: cannot correct an inquiry of clinic A'
);
select throws_ok(
  format('select public.answer_inquiry_info(%L, %L)', tests.id('asked'), 'Odgovor'),
  'P0001', 'job_not_found', 'dentist B: cannot answer for clinic A'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('open'), 'photo', 'a.jpg'),
  'P0001', 'job_not_found', 'dentist B: cannot add a file to an inquiry of clinic A'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('pending')),
  'P0001', 'file_not_found', 'dentist B: cannot finish an upload of clinic A'
);
select throws_ok(
  format('select public.cancel_file_upload(%L)', tests.id('pending')),
  'P0001', 'file_not_found', 'dentist B: cannot discard an upload of clinic A'
);

-- ---------------------------------------------------------------------------------------
-- A dentist who has left the clinic, a dentist who waits for approval, a deactivated account
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');

select is(tests.visible('jobs'), 0::bigint, 'dentist who left: sees no inquiry');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'dentist who left: sees no message');
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('open'))), 0::bigint,
  'dentist who left: reads no history'
);
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  'P0001', 'clinic_missing', 'dentist who left: cannot send an inquiry'
);
select throws_ok(
  format('select public.update_inquiry(%L, %L, p_patient_name => $p$Pacijent Test$p$)', tests.id('open'), '00000000-0000-0000-0000-0000000000e1'),
  'P0001', 'job_not_found', 'dentist who left: cannot correct an inquiry of the former clinic'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('open'), 'photo', 'a.jpg'),
  'P0001', 'job_not_found', 'dentist who left: cannot add a file'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a6');

select is(tests.visible('jobs'), 0::bigint, 'pending dentist: sees no inquiry');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'pending dentist: sees no message');
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', p_patient_name => $p$Pacijent Test$p$)$$,
  '42501', 'not_allowed', 'pending dentist: cannot send an inquiry before approval'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('open'), 'photo', 'a.jpg'),
  '42501', 'not_allowed', 'pending dentist: cannot add a file'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a7');

select is(tests.visible('jobs'), 0::bigint, 'deactivated account: sees no inquiry');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'deactivated account: sees no message');
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', 'not_allowed', 'deactivated account: cannot accept an inquiry'
);

-- A dentist who is deactivated while an upload is on its way cannot finish it.
reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a4';
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.visible('jobs'), 0::bigint, 'dentist A, deactivated: sees no inquiry any more');
select is(tests.visible('job_inquiry_messages'), 0::bigint, 'dentist A, deactivated: sees no message');
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('pending')),
  '42501', 'not_allowed', 'dentist A, deactivated: cannot finish the own upload'
);
select throws_ok(
  format('select tests.put(%L)', tests.path('pending')),
  '42501', null, 'dentist A, deactivated: cannot store its object'
);

-- ---------------------------------------------------------------------------------------
-- The server's own role
-- ---------------------------------------------------------------------------------------

select tests.login_role('service_role');

select throws_ok(
  'select count(*) from public.job_inquiry_messages', '42501', null,
  'service_role: has no grant on the messages'
);
select throws_ok(
  format('select public.accept_inquiry(%L, %L)', tests.id('open'), '00000000-0000-0000-0000-0000000000f1'),
  '42501', null, 'service_role: cannot accept an inquiry'
);

select * from finish();

rollback;
