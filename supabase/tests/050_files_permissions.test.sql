-- Phase 3 permissions: the two file tables and the objects in Storage, for every role and
-- account status. Plain SQL only (no psql commands): the file also runs through
-- `npm run test:db:lite`. All data is invented.
--
-- The rows of storage.objects are read and written here exactly as the Storage API does it:
-- as the signed-in user, with only the policies deciding.

begin;

select plan(102);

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

-- How many stored objects of the bucket the caller can see: what listing would return.
create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'clinic-files' $$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- Starts an upload as the caller and remembers the version (label) and the file (label_file).
create function tests.start(
  p_label text, p_job uuid, p_category public.file_category, p_name text, p_file uuid default null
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

create function tests.path(p_label text) returns text
language sql stable security definer
as $$ select storage_path from public.job_file_versions where id = tests.id(p_label) $$;

-- The bytes arrive: what Storage records when an upload is complete.
create function tests.store(p_label text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('clinic-files', tests.path(p_label), '{"size": 1000, "mimetype": "model/stl"}')
$$;

-- Tries to write an object as the caller, the way an upload does.
create function tests.put(p_path text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('clinic-files', p_path, (select auth.uid()), '{"size": 5}')
$$;

-- Tries to delete or to replace a stored object as the caller. Gives the number of objects
-- affected; a refusal outright counts as none (Supabase refuses a direct delete).
create function tests.removed(p_path text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  with gone as (
    delete from storage.objects where bucket_id = 'clinic-files' and name = p_path returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
exception when others then
  return 0;
end
$$;

create function tests.replaced(p_path text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  with changed as (
    update storage.objects set metadata = '{"size": 1}'
    where bucket_id = 'clinic-files' and name = p_path
    returning 1
  )
  select count(*) into v_count from changed;
  return v_count;
exception when others then
  return 0;
end
$$;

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

insert into public.work_types (id, name) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica');
insert into public.production_templates (id, name) values
  ('00000000-0000-0000-0000-0000000000f1', 'Krunica - predlozak');
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic, v.dentist,
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('job_a', '00000000-0000-0000-0000-0000000000c1'::uuid, '00000000-0000-0000-0000-0000000000d1'::uuid),
  ('job_b', '00000000-0000-0000-0000-0000000000c2'::uuid, '00000000-0000-0000-0000-0000000000d2'::uuid)
) as v (label, clinic, dentist);

-- Clinic A: an STL the owner keeps private; an STL shared with the clinic that has two
-- finished versions and a third still uploading; a shared photograph; and an attachment
-- whose first upload has only just started. Clinic B: one shared photograph.
select tests.start('a_private', tests.id('job_a'), 'stl', 'privatni_model.stl');
select tests.start('a_shared_v1', tests.id('job_a'), 'stl', 'model_pacijent_tajni.stl');
select tests.start('a_photo', tests.id('job_a'), 'photo', 'fotografija.jpg');
select tests.start('b_photo', tests.id('job_b'), 'photo', 'fotografija_b.jpg');

select tests.store('a_private');
select tests.store('a_shared_v1');
select tests.store('a_photo');
select tests.store('b_photo');
select public.finish_file_upload(tests.id('a_private'));
select public.finish_file_upload(tests.id('a_shared_v1'));
select public.finish_file_upload(tests.id('a_photo'));
select public.finish_file_upload(tests.id('b_photo'));

select tests.start('a_shared_v2', tests.id('job_a'), 'stl', 'model_v2.stl', tests.id('a_shared_v1_file'));
select tests.store('a_shared_v2');
select public.finish_file_upload(tests.id('a_shared_v2'));
select tests.start('a_shared_v3', tests.id('job_a'), 'stl', 'model_v3.stl', tests.id('a_shared_v1_file'));
select tests.start('a_pending', tests.id('job_a'), 'attachment', 'nalaz.pdf');

select public.set_file_shared(tests.id('a_shared_v1_file'), true);
select public.set_file_shared(tests.id('a_photo_file'), true);
select public.set_file_shared(tests.id('b_photo_file'), true);

reset role;

-- Bytes that no record points at (for example left behind by a fault).
insert into storage.objects (bucket_id, name, metadata)
values ('clinic-files', 'bez-zapisa/bez-zapisa/bez-zapisa', '{"size": 3}');

-- ---------------------------------------------------------------------------------------
-- Not signed in: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok('select count(*) from public.job_files', '42501', null, 'anon: job_files denied');
select throws_ok(
  'select count(*) from public.job_file_versions', '42501', null, 'anon: job_file_versions denied'
);
select is(tests.objects(), 0::bigint, 'anon: sees no stored object');
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'anon: cannot store an object'
);
select throws_ok(
  format('select tests.put(%L)', tests.path('a_pending')), '42501', null,
  'anon: cannot store an object even where an upload is expected'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job_a'), 'stl', 'a.stl'),
  '42501', null, 'anon: cannot start an upload'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('a_pending')),
  '42501', null, 'anon: cannot finish an upload'
);
select throws_ok(
  format('select public.set_file_shared(%L, true)', tests.id('a_private_file')),
  '42501', null, 'anon: cannot share a file'
);

-- ---------------------------------------------------------------------------------------
-- Owner: reads everything, writes only through the functions
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(tests.visible('job_files'), 5::bigint, 'owner: every file');
select is(tests.visible('job_file_versions'), 7::bigint, 'owner: every version, unfinished ones too');
select is(tests.objects(), 5::bigint, 'owner: every stored object that belongs to a file');
select is(
  (select count(*) from storage.objects where name = 'bez-zapisa/bez-zapisa/bez-zapisa'),
  0::bigint, 'owner: an object without a record is out of reach'
);

select throws_ok(
  format(
    'insert into public.job_files (job_id, clinic_id, category, name) values (%L, %L, %L, %L)',
    tests.id('job_a'), '00000000-0000-0000-0000-0000000000c1', 'stl', 'a.stl'
  ),
  '42501', null, 'owner: cannot insert a file row directly'
);
select throws_ok(
  format('update public.job_files set visibility = %L where id = %L', 'clinic', tests.id('a_private_file')),
  '42501', null, 'owner: cannot share by a direct write'
);
select throws_ok(
  format('delete from public.job_files where id = %L', tests.id('a_private_file')),
  '42501', null, 'owner: cannot delete a file row'
);
select throws_ok(
  format('update public.job_file_versions set is_final = true where id = %L', tests.id('a_private')),
  '42501', null, 'owner: cannot mark a version final by a direct write'
);
select throws_ok(
  format('update public.job_file_versions set storage_path = %L where id = %L', 'x', tests.id('a_private')),
  '42501', null, 'owner: cannot point a version at another object'
);
select throws_ok(
  format('delete from public.job_file_versions where id = %L', tests.id('a_private')),
  '42501', null, 'owner: cannot delete a version'
);

select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'owner: cannot store an object where no upload was started'
);
select lives_ok(
  format('select tests.put(%L)', tests.path('a_pending')),
  'owner: stores the object of an upload they started'
);
select is(tests.replaced(tests.path('a_private')), 0::bigint, 'owner: cannot replace a stored object');
select is(tests.removed(tests.path('a_private')), 0::bigint, 'owner: cannot delete a stored object');
select is(tests.objects(), 6::bigint, 'owner: nothing was replaced or deleted');

-- ---------------------------------------------------------------------------------------
-- Employee: no clinic file, by any route (SRS 7.7), even knowing ids and paths
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select is(tests.visible('job_files'), 0::bigint, 'employee: no file');
select is(tests.visible('job_file_versions'), 0::bigint, 'employee: no version');
select is(
  (select count(*) from public.job_files where id = tests.id('a_photo_file')),
  0::bigint, 'employee: no file by its id'
);
select is(
  (select count(*) from public.job_file_versions where id = tests.id('a_photo')),
  0::bigint, 'employee: no version by its id'
);
select is(tests.objects(), 0::bigint, 'employee: sees no stored object');
select is(
  (select count(*) from storage.objects where name = tests.path('a_photo')),
  0::bigint, 'employee: no stored object by its exact path'
);
select is(
  (select count(*) from storage.objects
   where name like '00000000-0000-0000-0000-0000000000c1/%'),
  0::bigint, 'employee: nothing under the folder of a clinic'
);
select is(
  (select count(*) from public.jobs j
   left join public.job_files f on f.job_id = j.id
   where j.id = tests.id('job_a') and f.id is not null),
  0::bigint, 'employee: sees the job, and no file joined to it'
);
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'employee: cannot store an object'
);
select throws_ok(
  format('select tests.put(%L)', tests.path('a_shared_v3')), '42501', null,
  'employee: cannot store an object in place of the upload of someone else'
);
select is(tests.removed(tests.path('a_photo')), 0::bigint, 'employee: cannot delete a stored object');
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job_a'), 'attachment', 'a.pdf'),
  '42501', 'not_allowed', 'employee: cannot start an upload'
);
select throws_ok(
  format('select public.finish_file_upload(%L)', tests.id('a_shared_v3')),
  '42501', 'not_allowed', 'employee: cannot finish an upload'
);
select throws_ok(
  format('select public.cancel_file_upload(%L)', tests.id('a_shared_v3')),
  '42501', 'not_allowed', 'employee: cannot cancel an upload'
);
select throws_ok(
  format('select public.set_file_shared(%L, false)', tests.id('a_photo_file')),
  '42501', 'not_allowed', 'employee: cannot change sharing'
);
select throws_ok(
  format('select public.set_final_version(%L, true)', tests.id('a_shared_v1')),
  '42501', 'not_allowed', 'employee: cannot mark a final version'
);
select throws_ok(
  format('update public.job_files set visibility = %L where id = %L', 'clinic', tests.id('a_private_file')),
  '42501', null, 'employee: cannot write to job_files'
);

-- ---------------------------------------------------------------------------------------
-- Accountant: nothing
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(tests.visible('job_files'), 0::bigint, 'accountant: no file');
select is(tests.visible('job_file_versions'), 0::bigint, 'accountant: no version');
select is(tests.objects(), 0::bigint, 'accountant: sees no stored object');
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'accountant: cannot store an object'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job_a'), 'attachment', 'a.pdf'),
  '42501', 'not_allowed', 'accountant: cannot start an upload'
);
select throws_ok(
  format('select public.set_file_shared(%L, true)', tests.id('a_private_file')),
  '42501', 'not_allowed', 'accountant: cannot change sharing'
);

-- ---------------------------------------------------------------------------------------
-- Dentist of clinic A: the shared files of clinic A, finished uploads only
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is(tests.visible('job_files'), 2::bigint, 'dentist A: the two shared files of the clinic');
select is(
  (select count(*) from public.job_files where clinic_id <> '00000000-0000-0000-0000-0000000000c1'),
  0::bigint, 'dentist A: no file of another clinic'
);
select is(
  (select count(*) from public.job_files where id = tests.id('a_private_file')),
  0::bigint, 'dentist A: not the file the owner keeps private'
);
select is(
  tests.visible('job_file_versions'), 3::bigint,
  'dentist A: the finished versions of shared files, not the one still uploading'
);
select is(
  (select count(*) from public.job_file_versions where id = tests.id('a_private')),
  0::bigint, 'dentist A: no version of the private file by its id'
);
select is(
  (select count(*) from public.job_file_versions where id = tests.id('a_shared_v3')),
  0::bigint, 'dentist A: not the version that is still uploading'
);
select is(tests.objects(), 3::bigint, 'dentist A: the stored objects of those three versions');
select is(
  (select count(*) from storage.objects where name = tests.path('a_private')),
  0::bigint, 'dentist A: not the object of the private file, by its exact path'
);
select is(
  (select count(*) from storage.objects where name = tests.path('b_photo')),
  0::bigint, 'dentist A: not an object of clinic B, by its exact path'
);
select is(
  (select count(*) from storage.objects
   where name like '00000000-0000-0000-0000-0000000000c2/%'),
  0::bigint, 'dentist A: nothing under the folder of clinic B'
);
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'dentist A: cannot store an object in the folder of the own clinic'
);
select throws_ok(
  format('select tests.put(%L)', tests.path('a_shared_v3')), '42501', null,
  'dentist A: cannot store an object in place of the upload of the owner'
);
select is(tests.replaced(tests.path('a_photo')), 0::bigint, 'dentist A: cannot replace an object they can read');
select is(tests.removed(tests.path('a_photo')), 0::bigint, 'dentist A: cannot delete an object they can read');
select is(tests.objects(), 3::bigint, 'dentist A: nothing was replaced or deleted');
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job_a'), 'photo', 'a.jpg'),
  'P0001', 'inquiry_not_open',
  'dentist A: cannot add a file to a job in production (only to an open inquiry, see 070)'
);
select throws_ok(
  format('select public.set_file_shared(%L, true)', tests.id('a_private_file')),
  '42501', 'not_allowed', 'dentist A: cannot share a file with themselves'
);
select throws_ok(
  format('select public.set_final_version(%L, true)', tests.id('a_shared_v1')),
  '42501', 'not_allowed', 'dentist A: cannot mark a final version'
);
select throws_ok(
  format('update public.job_files set visibility = %L where id = %L', 'clinic', tests.id('a_private_file')),
  '42501', null, 'dentist A: cannot write to job_files'
);

-- ---------------------------------------------------------------------------------------
-- Dentist of clinic B: gets nothing from clinic A
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a5');

select is(tests.visible('job_files'), 1::bigint, 'dentist B: the one shared file of clinic B');
select is(
  (select count(*) from public.job_files where clinic_id = '00000000-0000-0000-0000-0000000000c1'),
  0::bigint, 'dentist B: no file of clinic A'
);
select is(
  (select count(*) from public.job_files where id = tests.id('a_photo_file')),
  0::bigint, 'dentist B: not a shared file of clinic A, by its id'
);
select is(tests.visible('job_file_versions'), 1::bigint, 'dentist B: one version');
select is(
  (select count(*) from public.job_file_versions where id = tests.id('a_photo')),
  0::bigint, 'dentist B: not a version of clinic A, by its id'
);
select is(tests.objects(), 1::bigint, 'dentist B: one stored object');
select is(
  (select count(*) from storage.objects where name = tests.path('a_photo')),
  0::bigint, 'dentist B: not a shared object of clinic A, by its exact path'
);
select is(
  (select count(*) from storage.objects
   where name like '00000000-0000-0000-0000-0000000000c1/%'),
  0::bigint, 'dentist B: nothing under the folder of clinic A'
);

-- ---------------------------------------------------------------------------------------
-- A dentist who left clinic A, a dentist waiting for approval, a deactivated employee
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.visible('job_files'), 0::bigint, 'dentist who left: no file');
select is(tests.visible('job_file_versions'), 0::bigint, 'dentist who left: no version');
select is(tests.objects(), 0::bigint, 'dentist who left: sees no stored object');

select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(tests.visible('job_files'), 0::bigint, 'pending: no file');
select is(tests.visible('job_file_versions'), 0::bigint, 'pending: no version');
select is(tests.objects(), 0::bigint, 'pending: sees no stored object');
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'pending: cannot store an object'
);
select throws_ok(
  format('select * from public.start_file_upload(%L, %L, %L, 10)', tests.id('job_a'), 'photo', 'a.jpg'),
  '42501', 'not_allowed', 'pending: cannot start an upload'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(tests.visible('job_files'), 0::bigint, 'deactivated: no file');
select is(tests.visible('job_file_versions'), 0::bigint, 'deactivated: no version');
select is(tests.objects(), 0::bigint, 'deactivated: sees no stored object');
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-0000000000c1/x/y')$$, '42501', null,
  'deactivated: cannot store an object'
);

-- ---------------------------------------------------------------------------------------
-- Sharing is what decides, at once and in both directions
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_file_shared(tests.id('a_shared_v1_file'), false);
select public.set_file_shared(tests.id('a_private_file'), true);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from public.job_files where id = tests.id('a_shared_v1_file')),
  0::bigint, 'dentist A: a file that is no longer shared is gone'
);
select is(
  (select count(*) from storage.objects where name = tests.path('a_shared_v1')),
  0::bigint, 'dentist A: and so is its stored object'
);
select is(
  (select count(*) from public.job_files where id = tests.id('a_private_file')),
  1::bigint, 'dentist A: a file that is now shared has appeared'
);
select is(
  (select count(*) from storage.objects where name = tests.path('a_private')),
  1::bigint, 'dentist A: and so has its stored object'
);
select is(tests.objects(), 2::bigint, 'dentist A: two objects in all now');

-- A dentist whose login is deactivated in the middle of a session loses everything at once.
reset role;
update public.profiles set status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a4';
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.visible('job_files'), 0::bigint, 'dentist deactivated mid-session: no file');
select is(tests.objects(), 0::bigint, 'dentist deactivated mid-session: no stored object');

-- An upload is tied to the person it was recorded for, and only while they are active.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.start('late_1', tests.id('job_a'), 'attachment', 'nalaz_1.pdf');
select tests.start('late_2', tests.id('job_a'), 'attachment', 'nalaz_2.pdf');
reset role;
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a6';
update public.job_file_versions set uploaded_by = '00000000-0000-0000-0000-0000000000a6'
  where id in (tests.id('late_1'), tests.id('late_2'));

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  format('select tests.put(%L)', tests.path('late_1')), '42501', null,
  'not even the owner stores the object of an upload recorded for someone else'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select lives_ok(
  format('select tests.put(%L)', tests.path('late_1')),
  'an active user stores the object of a pending upload recorded for them'
);
reset role;
update public.profiles set status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a6';
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select throws_ok(
  format('select tests.put(%L)', tests.path('late_2')), '42501', null,
  'the same user, deactivated, can no longer store one'
);

-- ---------------------------------------------------------------------------------------
-- Structure that the rules above depend on
-- ---------------------------------------------------------------------------------------

reset role;

select is(
  (select count(*) from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'clinic_files_%' and cmd in ('UPDATE', 'DELETE', 'ALL')),
  0::bigint, 'no policy lets anyone change or delete a stored object'
);
select is(
  (select public from storage.buckets where id = 'clinic-files'),
  false, 'the bucket is private'
);
select is(
  (select file_size_limit from storage.buckets where id = 'clinic-files'),
  104857600::bigint, 'the bucket refuses files over 100 MB'
);
select is(
  (select count(*) from public.job_file_versions where storage_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  0::bigint, 'a storage path is made of ids only'
);
select is(
  (select count(*) from public.job_file_versions where storage_path ilike '%model%' or storage_path ilike '%tajni%'),
  0::bigint, 'no file name appears in a storage path'
);
select throws_ok(
  format(
    'insert into public.job_files (job_id, clinic_id, category, name) values (%L, %L, %L, %L)',
    tests.id('job_a'), '00000000-0000-0000-0000-0000000000c2', 'stl', 'a.stl'
  ),
  '23503', null, 'a file cannot be filed under a clinic other than that of its job'
);
select is(
  (select count(*) from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('start_file_upload', 'finish_file_upload', 'cancel_file_upload',
                       'set_file_shared', 'set_final_version')
     and has_function_privilege('anon', p.oid, 'execute')),
  0::bigint, 'no file function can be called without signing in'
);

select * from finish();

rollback;
