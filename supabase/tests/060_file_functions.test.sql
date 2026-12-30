-- Phase 3 functions: starting, finishing and cancelling an upload, versions and the
-- "final version" mark, sharing, and the tidying of abandoned uploads.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(87);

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

-- Starts an upload as the caller and remembers the version (label) and the file (label_file).
create function tests.start(
  p_label text,
  p_job uuid,
  p_category public.file_category,
  p_name text,
  p_file uuid default null,
  p_description text default null
) returns void
language plpgsql
as $$
declare
  v_started record;
begin
  select * into v_started
  from public.start_file_upload(p_job, p_category, p_name, 1000, 'model/stl', p_description, p_file);
  insert into tests.ids values (p_label, v_started.version_id);
  insert into tests.ids values (p_label || '_file', v_started.parent_file_id)
  on conflict (label) do nothing;
end
$$;

-- The bytes arrive: what Storage records when an upload is complete.
create function tests.store(p_label text, p_size bigint default 1000) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, metadata)
  select v.bucket, v.storage_path, jsonb_build_object('size', p_size, 'mimetype', 'model/stl')
  from public.job_file_versions v
  where v.id = tests.id(p_label)
$$;

create function tests.version(p_label text) returns public.job_file_versions
language sql stable security definer
as $$ select v from public.job_file_versions v where v.id = tests.id(p_label) $$;

create function tests.events(p_job uuid, p_type text) returns bigint
language sql stable security definer
as $$ select count(*) from public.job_events where job_id = p_job and type = p_type $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';

insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A');
insert into public.dentists (id, clinic_id, full_name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A');
insert into public.work_types (id, name) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica');
insert into public.production_templates (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Krunica - predlozak');
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
)
from (values ('job'), ('other_job'), ('archived_job')) as v (label);

reset role;
update public.jobs set status = 'done', completed_at = now(), archived_at = now()
  where id = tests.id('archived_job');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Starting an upload
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', gen_random_uuid(), 'stl', 'a.stl'),
  'P0001', 'job_not_found', 'a job that does not exist is refused'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('archived_job'), 'stl', 'a.stl'),
  'P0001', 'job_archived', 'an archived job takes no more files'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'stl', '   '),
  'P0001', 'file_name_invalid', 'a file needs a name'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'stl', repeat('a', 200) || '.stl'),
  'P0001', 'file_name_invalid', 'a name of more than 200 characters is refused'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'attachment', 'program.exe'),
  'P0001', 'file_type_not_allowed', 'a kind of file that is not on the list is refused'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'attachment', 'bez_nastavka'),
  'P0001', 'file_type_not_allowed', 'a file without an extension is refused'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'stl', 'nalaz.pdf'),
  'P0001', 'file_type_not_allowed', 'only .stl goes among the STL files'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'photo', 'model.stl'),
  'P0001', 'file_type_not_allowed', 'only pictures go among the photographs'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job'), 'attachment', 'slika.jpg.exe'),
  'P0001', 'file_type_not_allowed', 'only the last extension counts'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 0)', tests.id('job'), 'stl', 'a.stl'),
  'P0001', 'file_empty', 'an empty file is refused'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 104857601)', tests.id('job'), 'stl', 'a.stl'),
  'P0001', 'file_too_large', 'one byte over 100 MB is refused'
);
select lives_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 104857600)', tests.id('job'), 'stl', 'tocno_100_mb.stl'),
  'exactly 100 MB is accepted'
);
select is(
  (select count(*) from public.job_files where job_id = tests.id('job')),
  1::bigint, 'a refused upload leaves no record behind'
);

-- The limit is a setting the owner can change without a new version of the application.
reset role;
update public.settings set value = '1'::jsonb where key = 'max_file_size_mb';
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 1048577)', tests.id('job'), 'stl', 'a.stl'),
  'P0001', 'file_too_large', 'the size limit follows the setting'
);
reset role;
update public.settings set value = '100'::jsonb where key = 'max_file_size_mb';
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- A browser on Windows sends the whole path; capitals in the extension are common.
select tests.start('model', tests.id('job'), 'stl', 'C:\fakepath\Model Pacijent.STL', null, '  prvi sken  ');

select is((tests.version('model')).original_name, 'Model Pacijent.STL', 'only the file name is kept, not the folder');
select is((tests.version('model')).extension, 'stl', 'the extension is stored in small letters');
select is((tests.version('model')).description, 'prvi sken', 'the description is trimmed');
select is((tests.version('model')).status, 'pending'::public.file_upload_status, 'a started upload is pending');
select is((tests.version('model')).version, null, 'and has no version number yet');
select is((tests.version('model')).uploaded_by, '00000000-0000-0000-0000-0000000000a1'::uuid, 'the uploader is recorded');
select is(
  (tests.version('model')).storage_path,
  '00000000-0000-0000-0000-0000000000c1/' || tests.id('job') || '/' || tests.id('model'),
  'the object goes under clinic / job / version, ids only'
);
select is(
  (select row(f.category, f.visibility, f.clinic_id, f.name)::text from public.job_files f where f.id = tests.id('model_file')),
  row('stl'::public.file_category, 'private'::public.file_visibility,
      '00000000-0000-0000-0000-0000000000c1'::uuid, 'Model Pacijent.STL')::text,
  'a new file is private, and filed under the job''s clinic'
);

-- ---------------------------------------------------------------------------------------
-- Finishing an upload
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format('select public.finish_file_upload(%L)', gen_random_uuid()),
  'P0001', 'file_not_found', 'an upload that does not exist cannot be finished'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('model')),
  'P0001', 'upload_incomplete', 'an upload cannot be finished before its bytes have arrived'
);
select is((tests.version('model')).status, 'pending'::public.file_upload_status, 'it stays pending');

select tests.store('model', 2048);
select lives_ok(
  format('select public.finish_file_upload(%L)', tests.id('model')),
  'once the bytes are there the upload is finished'
);
select is((tests.version('model')).status, 'ready'::public.file_upload_status, 'the version is ready');
select is((tests.version('model')).version, 1, 'it is version 1');
select is((tests.version('model')).size_bytes, 2048::bigint, 'the size is what Storage received, not what was announced');
select isnt((tests.version('model')).completed_at, null, 'the time of completion is recorded');
select is(tests.events(tests.id('job'), 'file.added'), 1::bigint, 'the job history has one "file added"');
select is(
  (select row(e.actor_id, e.details ->> 'category', e.details ->> 'version',
              e.visible_to_employees, e.visible_to_dentist)::text
   from public.job_events e where e.job_id = tests.id('job') and e.type = 'file.added'),
  row('00000000-0000-0000-0000-0000000000a1'::uuid, 'stl', '1', false, false)::text,
  'the entry names the uploader and the kind of file, and is not shown to employees'
);
select is(
  (select count(*) from public.job_events e
   where e.job_id = tests.id('job') and e.details::text ilike '%pacijent%'),
  0::bigint, 'no file name is written to the job history'
);

select lives_ok(
  format('select public.finish_file_upload(%L)', tests.id('model')),
  'finishing a finished upload again is harmless'
);
select is(tests.events(tests.id('job'), 'file.added'), 1::bigint, 'and adds nothing to the history');

-- ---------------------------------------------------------------------------------------
-- Versions of an STL file
-- ---------------------------------------------------------------------------------------

select tests.start('v_a', tests.id('job'), 'stl', 'model_v2.stl', tests.id('model_file'), 'korekcija ruba');
select tests.start('v_b', tests.id('job'), 'stl', 'model_v3.stl', tests.id('model_file'));
select is(
  (select count(*) from public.job_files where job_id = tests.id('job') and category = 'stl' and name = 'Model Pacijent.STL'),
  1::bigint, 'a new version does not make a new file'
);

-- The second of the two finishes first: numbers follow the order of completion.
select tests.store('v_b');
select public.finish_file_upload(tests.id('v_b'));
select tests.store('v_a');
select public.finish_file_upload(tests.id('v_a'));
select is((tests.version('v_b')).version, 2, 'the upload that finished first is version 2');
select is((tests.version('v_a')).version, 3, 'the one that finished after it is version 3');
select is((tests.version('model')).status, 'ready'::public.file_upload_status, 'version 1 is still there');
select is(tests.events(tests.id('job'), 'file.version_added'), 2::bigint, 'the history has two "new version"');
select is(
  (select f.name from public.job_files f where f.id = tests.id('model_file')),
  'Model Pacijent.STL', 'the file keeps the name it was first given'
);

select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10, null, null, %L)',
         tests.id('other_job'), 'stl', 'a.stl', tests.id('model_file')),
  'P0001', 'file_not_found', 'a version cannot be added through another job'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10, null, null, %L)',
         tests.id('job'), 'stl', 'a.stl', gen_random_uuid()),
  'P0001', 'file_not_found', 'a version cannot be added to a file that does not exist'
);

select tests.start('photo', tests.id('job'), 'photo', 'osmijeh.jpg');
select tests.store('photo');
select public.finish_file_upload(tests.id('photo'));
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10, null, null, %L)',
         tests.id('job'), 'photo', 'osmijeh_2.jpg', tests.id('photo_file')),
  'P0001', 'file_has_no_versions', 'a photograph has no versions'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10, null, null, %L)',
         tests.id('job'), 'attachment', 'a.pdf', tests.id('model_file')),
  'P0001', 'file_has_no_versions', 'only an STL upload can become a version of an STL file'
);

-- ---------------------------------------------------------------------------------------
-- "Konačna verzija"
-- ---------------------------------------------------------------------------------------

select lives_ok(
  format('select public.set_final_version(%L, true)', tests.id('v_b')),
  'a version can be marked final'
);
select is((tests.version('v_b')).is_final, true, 'version 2 is final');
select lives_ok(
  format('select public.set_final_version(%L, true)', tests.id('v_a')),
  'another version can be marked final instead'
);
select is((tests.version('v_a')).is_final, true, 'version 3 is final');
select is((tests.version('v_b')).is_final, false, 'version 2 no longer is');
select is(
  (select count(*) from public.job_file_versions v where v.file_id = tests.id('model_file') and v.is_final),
  1::bigint, 'only one version of a file is final'
);
select is(tests.events(tests.id('job'), 'file.final_marked'), 2::bigint, 'each marking is in the history');

select public.set_final_version(tests.id('v_a'), true);
select is(tests.events(tests.id('job'), 'file.final_marked'), 2::bigint, 'marking the final version again changes nothing');

select public.set_final_version(tests.id('v_a'), false);
select is(
  (select count(*) from public.job_file_versions v where v.file_id = tests.id('model_file') and v.is_final),
  0::bigint, 'the mark can be taken away'
);
select is(tests.events(tests.id('job'), 'file.final_unmarked'), 1::bigint, 'and that is in the history too');
select is(
  (select count(*) from public.job_file_versions v where v.file_id = tests.id('model_file') and v.status = 'ready'),
  3::bigint, 'all three versions remain, whatever is marked'
);

select throws_ok(
  format('select public.set_final_version(%L, true)', tests.id('photo')),
  'P0001', 'file_has_no_versions', 'a photograph cannot be marked final'
);
select tests.start('v_pending', tests.id('job'), 'stl', 'model_v4.stl', tests.id('model_file'));
select throws_ok(
  format('select public.set_final_version(%L, true)', tests.id('v_pending')),
  'P0001', 'upload_incomplete', 'an unfinished upload cannot be marked final'
);
select throws_ok(
  format('select public.set_final_version(%L, true)', gen_random_uuid()),
  'P0001', 'file_not_found', 'a version that does not exist cannot be marked'
);

-- The rule holds even against a direct write by the database owner.
reset role;
update public.job_file_versions set is_final = true where id = tests.id('v_b');
select throws_ok(
  format('update public.job_file_versions set is_final = true where id = %L', tests.id('v_a')),
  '23505', null, 'the database itself refuses a second final version'
);
select throws_ok(
  format('update public.job_file_versions set is_final = true where id = %L', tests.id('v_pending')),
  '23514', null, 'and a final mark on an unfinished upload'
);
update public.job_file_versions set is_final = false where id = tests.id('v_b');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Giving up an upload
-- ---------------------------------------------------------------------------------------

select is(
  public.cancel_file_upload(tests.id('v_pending')), true,
  'an upload whose bytes have not arrived can be given up'
);
select is(
  (select count(*) from public.job_file_versions v where v.id = tests.id('v_pending')),
  0::bigint, 'its record is gone'
);
select is(
  (select count(*) from public.job_files f where f.id = tests.id('model_file')),
  1::bigint, 'the file with its other versions stays'
);

select tests.start('alone', tests.id('job'), 'attachment', 'nalaz.pdf');
select public.cancel_file_upload(tests.id('alone'));
select is(
  (select count(*) from public.job_files f where f.id = tests.id('alone_file')),
  0::bigint, 'a file whose only upload is given up is removed with it'
);
select is(
  public.cancel_file_upload(tests.id('alone')), true,
  'giving up an upload that is already gone is harmless'
);

select tests.start('arrived', tests.id('job'), 'attachment', 'racun.pdf');
select tests.store('arrived');
select is(
  public.cancel_file_upload(tests.id('arrived')), false,
  'an upload whose bytes have all arrived cannot be given up'
);
select is(
  (tests.version('arrived')).status, 'ready'::public.file_upload_status,
  'it is finished instead, so no bytes are left without a record'
);
select is(public.cancel_file_upload(tests.id('model')), false, 'nor can a finished one be given up');
select is((tests.version('model')).status, 'ready'::public.file_upload_status, 'the finished upload is untouched');

-- ---------------------------------------------------------------------------------------
-- "Podijeli s ordinacijom"
-- ---------------------------------------------------------------------------------------

select lives_ok(
  format('select public.set_file_shared(%L, true)', tests.id('model_file')),
  'a file can be shared with the clinic'
);
select is(
  (select f.visibility from public.job_files f where f.id = tests.id('model_file')),
  'clinic'::public.file_visibility, 'it is now visible to the clinic'
);
select is(tests.events(tests.id('job'), 'file.shared'), 1::bigint, 'sharing is in the history');
select public.set_file_shared(tests.id('model_file'), true);
select is(tests.events(tests.id('job'), 'file.shared'), 1::bigint, 'sharing a shared file again changes nothing');
select public.set_file_shared(tests.id('model_file'), false);
select is(
  (select f.visibility from public.job_files f where f.id = tests.id('model_file')),
  'private'::public.file_visibility, 'sharing can be switched off again'
);
select is(tests.events(tests.id('job'), 'file.unshared'), 1::bigint, 'and that is in the history');
select throws_ok(
  format('select public.set_file_shared(%L, true)', gen_random_uuid()),
  'P0001', 'file_not_found', 'a file that does not exist cannot be shared'
);
select throws_ok(
  format('select public.set_file_shared(%L, null)', tests.id('model_file')),
  'P0001', 'value_required', 'sharing needs a yes or a no'
);

-- ---------------------------------------------------------------------------------------
-- Abandoned uploads are tidied when the next upload starts
-- ---------------------------------------------------------------------------------------

select tests.start('stale_empty', tests.id('other_job'), 'attachment', 'napusteno.pdf');
select tests.start('stale_arrived', tests.id('other_job'), 'stl', 'stiglo.stl');
select tests.start('fresh', tests.id('other_job'), 'photo', 'svjeze.jpg');
select tests.store('stale_arrived', 777);

reset role;
update public.job_file_versions set created_at = now() - interval '25 hours'
  where id in (tests.id('stale_empty'), tests.id('stale_arrived'));
update public.job_file_versions set created_at = now() - interval '23 hours'
  where id = tests.id('fresh');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select tests.start('trigger', tests.id('other_job'), 'photo', 'nova.jpg');

select is(
  (select count(*) from public.job_file_versions v where v.id = tests.id('stale_empty')),
  0::bigint, 'an upload abandoned for more than a day, with no bytes, is removed'
);
select is(
  (select count(*) from public.job_files f where f.id = tests.id('stale_empty_file')),
  0::bigint, 'and so is its empty file'
);
select is(
  (tests.version('stale_arrived')).status, 'ready'::public.file_upload_status,
  'one whose bytes did arrive is completed instead'
);
select is((tests.version('stale_arrived')).size_bytes, 777::bigint, 'with the size Storage received');
select is(
  (tests.version('fresh')).status, 'pending'::public.file_upload_status,
  'an upload younger than a day is left alone'
);
select is(
  (tests.version('trigger')).status, 'pending'::public.file_upload_status,
  'and the upload that has just started is of course pending'
);

-- ---------------------------------------------------------------------------------------
-- The audit log and the list of allowed kinds
-- ---------------------------------------------------------------------------------------

reset role;

select is(
  (select array_agg(distinct a.action order by a.action)
   from public.audit_log a
   where a.action like 'file.%'),
  array['file.final_marked', 'file.final_unmarked', 'file.shared', 'file.unshared',
        'file.upload_discarded', 'file.upload_started', 'file.uploaded'],
  'every change to a file is in the audit log under its own name'
);
select is(
  (select count(*) from unnest(array['stl', 'pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'zip', 'docx'])
     as e where not private.file_extension_allowed('attachment', e)),
  0::bigint, 'attachments take the common formats (SRS 11.3)'
);
select is(
  (select count(*) from unnest(array['exe', 'js', 'html', 'svg', 'bat', 'sh', 'php', ''])
     as e where private.file_extension_allowed('attachment', e)),
  0::bigint, 'and nothing that a browser or a computer could run'
);

select * from finish();

rollback;
