-- Phase 7 permissions: the two comment threads, the read marks, prototype reviews,
-- correction requests, the owner's instructions, internal files and the bucket
-- `internal-files`, for every role and account status (BUILD_PHASES 4.8). Plain SQL only
-- (no psql commands): the file also runs through `npm run test:db:lite`. All data is
-- invented.

begin;

select plan(93);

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
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.stage_id(p_label text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
  order by s.round desc
  limit 1
$$;

create function tests.file_path(p_label text) returns text
language sql stable security definer
as $$ select storage_path from public.internal_files where id = tests.id(p_label) $$;

-- What a role sees of the seven tables, as counts in a fixed order: external comments,
-- internal comments, read marks, reviews, correction requests, instructions, internal
-- files.
create function tests.visible() returns bigint[]
language sql
as $$
  select array[
    (select count(*) from public.external_comments),
    (select count(*) from public.internal_comments),
    (select count(*) from public.comment_reads),
    (select count(*) from public.prototype_reviews),
    (select count(*) from public.correction_requests),
    (select count(*) from public.correction_instructions),
    (select count(*) from public.internal_files)
  ]
$$;

-- Every function of this phase, called by whoever is signed in. One row per function: its
-- name and how it was refused ('' when it was not). A refusal by a grant or by the
-- function's own role check is '42501'; anything else is the function's own code.
create function tests.refusals() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('send_external_comment',
       format('select public.send_external_comment(%L, %L)', tests.id('live'), 'Poruka')),
      ('send_internal_comment',
       format('select public.send_internal_comment(%L, %L)', tests.id('live'), 'Napomena')),
      ('mark_external_comments_read',
       format('select public.mark_external_comments_read(%L)', tests.id('live'))),
      ('mark_internal_comments_read',
       format('select public.mark_internal_comments_read(%L)', tests.id('live'))),
      ('external_conversations', 'select count(*) from public.external_conversations()'),
      ('mark_prototype_ready',
       format('select public.mark_prototype_ready(%L)', tests.stage_id('waiting', 2))),
      ('approve_prototype',
       format('select public.approve_prototype(%L)', tests.id('review'))),
      ('request_correction',
       format(
         'select public.request_correction(%L, %L, %L)',
         tests.id('live'), 'Prekratko', gen_random_uuid()
       )),
      ('resolve_correction',
       format(
         'select public.resolve_correction(%L, %L, %L)',
         tests.id('open request'), 'decline', 'Ne'
       )),
      ('start_internal_file',
       format(
         'select * from public.start_internal_file(%L, %L, 10)', tests.id('live'), 'skica.pdf'
       )),
      ('finish_internal_file',
       format('select public.finish_internal_file(%L)', tests.id('ready file'))),
      ('cancel_internal_file',
       format('select public.cancel_internal_file(%L)', tests.id('pending file')))
    ) as c (name, sql)
  loop
    begin
      execute v_call.sql;
      name := v_call.name;
      refused := '';
    exception when others then
      name := v_call.name;
      refused := case when sqlstate = '42501' then '42501' else sqlerrm end;
    end;
    return next;
  end loop;
end
$$;

-- The functions that were refused, as one text: "name=code, name=code".
create function tests.refused() returns text
language sql
as $$
  select coalesce(string_agg(name || '=' || refused, ', ' order by name), '')
  from tests.refusals()
  where refused <> ''
$$;

-- How many stored internal files the caller can see: what listing the bucket would return.
create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'internal-files' $$;

create function tests.put(p_path text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('internal-files', p_path, (select auth.uid()), '{"size": 5}')
$$;

-- Tries to change or to remove rows as the caller: how many it changed. A write that Row
-- Level Security does not allow changes nothing and raises nothing; one that a grant does
-- not allow raises, and counts as nothing changed.
create function tests.changed(p_sql text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('with done as (%s returning 1) select count(*) from done', p_sql)
  into v_count;
  return v_count;
exception when others then
  return 0;
end
$$;

-- a1 owner, a2 Ana and a3 Boris (employees), a7 an employee whose account was switched
-- off, a4 and a6 dentists of clinic A, a5 a dentist of clinic B, a8 the accountant, a9 an
-- account still waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'doktor.a2@lab.test', '{"full_name": "Doktor A2"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3',
    '00000000-0000-0000-0000-0000000000a7'
  );
update public.profiles set status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a6'
  );
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor A2',
   '00000000-0000-0000-0000-0000000000a6'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'S probom', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Proba', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');

-- Clinic A: 'live' (Ana works on the first stage), 'proto' (its prototype waits for the
-- dentist), 'waiting' (its prototype waits for the owner), 'done' (finished).
-- Clinic B: 'other' (in production, with an open correction request).
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic::uuid, v.dentist::uuid, '00000000-0000-0000-0000-0000000000e1', v.template::uuid, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('live', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f1'),
  ('proto', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f1'),
  ('waiting', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f1'),
  ('done', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f3'),
  ('other', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000f1')
) as v (label, clinic, dentist, template);

select public.complete_stage(
  tests.stage_id('proto', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.complete_stage(
  tests.stage_id('waiting', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.complete_stage(
  tests.stage_id('done', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
insert into tests.ids
select 'review', public.mark_prototype_ready(tests.stage_id('proto', 2), 'Pogledajte boju.');

-- The threads. The owner writes to both sides of 'live' and 'done', and to clinic B.
select public.send_external_comment(tests.id('live'), 'Laboratorij: kada dolazite?');
select public.send_internal_comment(tests.id('live'), 'Vlasnik: pazite na rub.');
select public.send_external_comment(tests.id('done'), 'Laboratorij: rad je gotov.');
select public.send_internal_comment(tests.id('done'), 'Vlasnik: dobro odrađeno.');
select public.send_external_comment(tests.id('other'), 'Laboratorij: poruka ordinaciji B.');

-- Two internal files: one that arrived on 'live', one on 'done'.
insert into tests.ids select 'ready file', file_id
  from public.start_internal_file(tests.id('live'), 'skica.pdf', 1000);
insert into tests.ids select 'done file', file_id
  from public.start_internal_file(tests.id('done'), 'zavrsna.pdf', 1000);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('live', 1));
select public.send_internal_comment(tests.id('live'), 'Ana: rub je tanak.');
-- Ana's upload that has not arrived yet.
insert into tests.ids select 'pending file', file_id
  from public.start_internal_file(tests.id('live'), 'u-tijeku.pdf', 1000);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select public.send_external_comment(tests.id('live'), 'Doktor A: u petak.');
-- A correction on 'live': the owner returns it to the paused stage, with an instruction.
insert into tests.ids
select 'returned request', public.request_correction(
  tests.id('live'), 'Boja je presvijetla.', gen_random_uuid()
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
insert into tests.ids
select 'open request', public.request_correction(
  tests.id('other'), 'Ordinacija B: rub smeta.', gen_random_uuid()
);

reset role;

insert into storage.objects (bucket_id, name, metadata) values
  ('internal-files', tests.file_path('ready file'), '{"size": 1000}'),
  ('internal-files', tests.file_path('done file'), '{"size": 1000}'),
  -- An object no record points at.
  ('internal-files', '00000000-0000-0000-0000-00000000dead/00000000-0000-0000-0000-00000000beef',
   '{"size": 3}');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.finish_internal_file(tests.id('ready file'));
select public.finish_internal_file(tests.id('done file'));
select public.resolve_correction(
  tests.id('returned request'), 'return',
  p_stage_id => tests.stage_id('live', 1), p_instruction => 'Vlasnik: stavite tamniju nijansu.'
);
reset role;

select is(
  (select array[
    (select count(*) from public.external_comments),
    (select count(*) from public.internal_comments),
    (select count(*) from public.prototype_reviews),
    (select count(*) from public.correction_requests),
    (select count(*) from public.correction_instructions),
    (select count(*) from public.internal_files)
  ]),
  array[4, 3, 1, 2, 1, 3]::bigint[],
  'fixture: four external and three internal comments, a review, two requests, an instruction, three files'
);
select is(
  (select status::text from public.jobs where id = tests.id('live')), 'started',
  'fixture: the job whose correction was returned is in production again'
);
select is(
  (select status::text from public.jobs where id = tests.id('other')), 'correction',
  'fixture: the job with an open request is in correction'
);

-- ---------------------------------------------------------------------------------------
-- Not signed in, and the service role: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok('select count(*) from public.external_comments', '42501', null,
  'anon: external_comments denied');
select throws_ok('select count(*) from public.internal_comments', '42501', null,
  'anon: internal_comments denied');
select throws_ok('select count(*) from public.comment_reads', '42501', null,
  'anon: comment_reads denied');
select throws_ok('select count(*) from public.prototype_reviews', '42501', null,
  'anon: prototype_reviews denied');
select throws_ok('select count(*) from public.correction_requests', '42501', null,
  'anon: correction_requests denied');
select throws_ok('select count(*) from public.correction_instructions', '42501', null,
  'anon: correction_instructions denied');
select throws_ok('select count(*) from public.internal_files', '42501', null,
  'anon: internal_files denied');
select is(
  (select count(*) from tests.refusals() where refused = '42501'), 12::bigint,
  'anon: none of the twelve functions can be called'
);
select is(tests.objects(), 0::bigint, 'anon: sees no stored internal file');
select throws_ok(
  format('select tests.put(%L)', tests.file_path('pending file')), '42501', null,
  'anon: cannot store a file'
);

select tests.login_role('service_role');
select throws_ok('select count(*) from public.internal_comments', '42501', null,
  'service role: the tables are not granted to it');
select is(
  (select count(*) from tests.refusals() where refused = '42501'), 12::bigint,
  'service role: nor the functions'
);

-- ---------------------------------------------------------------------------------------
-- The owner: reads everything, writes nothing by hand
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(tests.visible(), array[4, 3, 5, 1, 2, 1, 3]::bigint[],
  'owner: reads every comment, review, request, instruction and file, and the own read marks');
select is(
  (select count(*) from public.comment_reads
   where profile_id <> '00000000-0000-0000-0000-0000000000a1'),
  0::bigint, 'owner: not the read marks of other people'
);
select throws_ok(
  format(
    $$insert into public.external_comments (job_id, clinic_id, body, from_laboratory, author_id)
      values (%L, '00000000-0000-0000-0000-0000000000c1', 'Rukom', true,
              '00000000-0000-0000-0000-0000000000a1')$$,
    tests.id('live')
  ),
  '42501', null, 'owner: cannot write an external comment by hand'
);
select throws_ok(
  format(
    $$insert into public.internal_comments (job_id, body, author_id)
      values (%L, 'Rukom', '00000000-0000-0000-0000-0000000000a1')$$,
    tests.id('live')
  ),
  '42501', null, 'owner: nor an internal one'
);
select is(tests.changed($$update public.external_comments set body = 'Prepravljeno'$$), 0::bigint,
  'owner: cannot change an external comment');
select is(tests.changed('delete from public.internal_comments'), 0::bigint,
  'owner: cannot delete an internal comment');
select is(
  tests.changed($$update public.prototype_reviews set result = 'approved'$$), 0::bigint,
  'owner: cannot approve a prototype by writing to the table'
);
select is(
  tests.changed($$update public.correction_requests set status = 'declined', decline_reason = 'x'$$),
  0::bigint, 'owner: cannot resolve a correction by writing to the table'
);
select is(
  tests.changed($$update public.correction_instructions set instruction = 'Druga'$$), 0::bigint,
  'owner: cannot change an instruction'
);
select is(tests.changed('delete from public.internal_files'), 0::bigint,
  'owner: cannot delete an internal file');
select is(
  tests.changed(
    format($$update public.job_stages set status = 'available', paused_from = null where job_id = %L$$,
      tests.id('other'))
  ),
  0::bigint, 'owner: cannot resume a paused stage by writing to the table'
);
select is(
  tests.changed(
    format($$update public.jobs set status = 'started', correction_from = null where id = %L$$,
      tests.id('other'))
  ),
  0::bigint, 'owner: cannot take a job out of correction by writing to the table'
);
select is(
  tests.changed($$update public.comment_reads set last_seq = 0$$), 0::bigint,
  'owner: cannot change a read mark by hand'
);
select is(
  (select count(*) from public.external_conversations()), 3::bigint,
  'owner: every job with an external thread is a conversation'
);
select is(
  (select unread_count from public.external_conversations() where job_id = tests.id('live')),
  1::bigint, 'owner: the dentist''s message on it is unread'
);
select is(tests.objects(), 2::bigint,
  'owner: sees the stored files that have a record, not the one without');
select throws_ok(
  format('select tests.put(%L)', tests.file_path('pending file')), '42501', null,
  'owner: cannot store bytes for somebody else''s upload'
);
select is(
  tests.changed(
    format($$update storage.objects set metadata = '{"size": 1}' where name = %L$$,
      tests.file_path('ready file'))
  ),
  0::bigint, 'owner: cannot replace a stored internal file'
);
select is(
  tests.changed(format('delete from storage.objects where name = %L', tests.file_path('ready file'))),
  0::bigint, 'owner: cannot delete one'
);
select cmp_ok(
  (select count(*) from public.audit_log
   where entity_type in ('prototype_reviews', 'correction_requests', 'correction_instructions')),
  '>=', 5::bigint, 'owner: reviews, requests and instructions are in the audit log'
);

-- ---------------------------------------------------------------------------------------
-- An employee: the internal side of jobs in production, nothing of the external side
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(tests.visible(), array[0, 2, 0, 0, 0, 1, 1]::bigint[],
  'employee: no external comment, review or request; the internal comments, the instruction and the finished file of the job in production');
select is(
  (select count(*) from public.internal_comments where job_id = tests.id('done')), 0::bigint,
  'employee: no internal comment of a finished job'
);
select is(
  (select count(*) from public.internal_files where id = tests.id('pending file')), 0::bigint,
  'employee: not a colleague''s upload that has not arrived'
);
select is(
  (select instruction from public.correction_instructions where job_id = tests.id('live')),
  'Vlasnik: stavite tamniju nijansu.',
  'employee: reads what the owner wants fixed (D3)'
);
select is(
  (select count(*) from public.external_comments where job_id = tests.id('live')), 0::bigint,
  'employee: asking for the external thread of a job in production gives nothing'
);
select is(
  (select count(*) from public.correction_requests where job_id = tests.id('live')), 0::bigint,
  'employee: nor the dentist''s description of the correction'
);
select is(
  (select count(*) from public.external_conversations()), 0::bigint,
  'employee: has no conversations with clinics'
);
select is(
  tests.refused(),
  'approve_prototype=42501, cancel_internal_file=file_not_found, finish_internal_file=file_not_found, '
  || 'mark_external_comments_read=job_not_found, mark_prototype_ready=42501, '
  || 'request_correction=42501, resolve_correction=42501, send_external_comment=42501',
  'employee: may write an internal comment, mark it read and add a file; nothing else'
);
select throws_ok(
  format('select public.send_internal_comment(%L, %L)', tests.id('done'), 'Kasno'),
  'P0001', 'job_not_found', 'employee: no internal comment on a finished job'
);
select throws_ok(
  format('select * from public.start_internal_file(%L, %L, 10)', tests.id('done'), 'a.pdf'),
  'P0001', 'job_not_found', 'employee: no file on a finished job'
);
select throws_ok(
  format(
    $$insert into public.internal_comments (job_id, body, author_id)
      values (%L, 'Rukom', '00000000-0000-0000-0000-0000000000a3')$$,
    tests.id('live')
  ),
  '42501', null, 'employee: cannot write an internal comment by hand'
);
select is(tests.objects(), 1::bigint,
  'employee: can fetch the finished file of the job in production, not the one of the finished job');

-- Ana, whose upload is on its way.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select is(
  (select count(*) from public.internal_files where id = tests.id('pending file')), 1::bigint,
  'employee: sees the own upload that has not arrived'
);
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-00000000dead/00000000-0000-0000-0000-00000000aaaa')$$,
  '42501', null, 'employee: cannot store a file where no upload of hers points'
);
select throws_ok(
  format('select tests.put(%L)', tests.file_path('ready file')), '42501', null,
  'employee: nor over a finished file'
);
select lives_ok(
  format('select tests.put(%L)', tests.file_path('pending file')),
  'employee: stores the bytes of her own pending upload'
);
select lives_ok(
  format('select public.finish_internal_file(%L)', tests.id('pending file')),
  'employee: and confirms it'
);
select is(
  (select count(*) from public.comment_reads), 1::bigint,
  'employee: has one read mark, her own'
);

-- ---------------------------------------------------------------------------------------
-- A dentist: the external side of the own clinic, nothing of the internal side
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is(tests.visible(), array[3, 0, 1, 1, 1, 0, 0]::bigint[],
  'dentist: the external comments, the review and the request of the own clinic; no internal comment, instruction or file');
select is(
  (select count(*) from public.internal_comments where job_id = tests.id('live')), 0::bigint,
  'dentist: asking for the internal thread of the own job gives nothing'
);
select is(
  (select count(*) from public.correction_instructions where job_id = tests.id('live')), 0::bigint,
  'dentist: nor what the owner told the employees'
);
select is(
  (select count(*) from public.external_comments where job_id = tests.id('other')), 0::bigint,
  'dentist: no message of another clinic'
);
select is(
  (select count(*) from public.correction_requests where job_id = tests.id('other')), 0::bigint,
  'dentist: no correction request of another clinic'
);
select is(
  (select count(*) from public.external_conversations()), 2::bigint,
  'dentist: the conversations of the own clinic'
);
select is(
  tests.refused(),
  'cancel_internal_file=file_not_found, finish_internal_file=file_not_found, '
  || 'mark_internal_comments_read=job_not_found, mark_prototype_ready=42501, '
  || 'resolve_correction=42501, send_internal_comment=42501, start_internal_file=42501',
  'dentist: writes to the laboratory, approves, asks for a correction; nothing internal'
);
select throws_ok(
  format('select public.send_external_comment(%L, %L)', tests.id('other'), 'Tudje'),
  'P0001', 'job_not_found', 'dentist: no message on a job of another clinic'
);
select throws_ok(
  format(
    'select public.request_correction(%L, %L, %L)', tests.id('other'), 'Tudje', gen_random_uuid()
  ),
  'P0001', 'job_not_found', 'dentist: no correction on a job of another clinic'
);
select throws_ok(
  format('select public.mark_external_comments_read(%L)', tests.id('other')),
  'P0001', 'job_not_found', 'dentist: no read mark on a job of another clinic'
);
select throws_ok(
  format(
    $$select public.request_correction(%L, %L, %L, 'phone')$$,
    tests.id('done'), 'Kao da je telefonom', gen_random_uuid()
  ),
  '42501', null, 'dentist: cannot claim that a request came by telephone'
);
select throws_ok(
  format(
    $$insert into public.external_comments (job_id, clinic_id, body, from_laboratory, author_id)
      values (%L, '00000000-0000-0000-0000-0000000000c1', 'Kao laboratorij', true,
              '00000000-0000-0000-0000-0000000000a4')$$,
    tests.id('live')
  ),
  '42501', null, 'dentist: cannot write a comment by hand, as the laboratory or otherwise'
);
select is(
  tests.changed($$update public.prototype_reviews set result = 'approved'$$), 0::bigint,
  'dentist: cannot approve by writing to the table'
);
select is(tests.objects(), 0::bigint, 'dentist: sees no stored internal file');
select throws_ok(
  $$select tests.put('00000000-0000-0000-0000-00000000dead/00000000-0000-0000-0000-00000000bbbb')$$,
  '42501', null, 'dentist: cannot store one'
);

-- A colleague of the same clinic sees the same; a dentist of another clinic the other half.
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
-- The first dentist's calls above went through: one more message and one more request.
select is(tests.visible(), array[4, 0, 0, 1, 2, 0, 0]::bigint[],
  'second dentist of the clinic: the same comments, review and requests as the colleague');

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(tests.visible(), array[1, 0, 0, 0, 1, 0, 0]::bigint[],
  'dentist of clinic B: the own message and request, nothing of clinic A');
select throws_ok(
  format('select public.approve_prototype(%L)', tests.id('review')),
  'P0001', 'review_not_found', 'dentist of clinic B: cannot approve a prototype of clinic A'
);
select is(
  (select result::text from public.prototype_reviews where id = tests.id('review')), null,
  'dentist of clinic B: and cannot see it'
);

-- ---------------------------------------------------------------------------------------
-- The accountant, a waiting account, a switched-off account: nothing
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.visible(), array[0, 0, 0, 0, 0, 0, 0]::bigint[], 'accountant: sees nothing');
select is(
  (select count(*) from tests.refusals() where refused <> ''), 11::bigint,
  'accountant: every function refuses (the list of conversations is empty)'
);
select is((select count(*) from public.external_conversations()), 0::bigint,
  'accountant: no conversations');
select is(tests.objects(), 0::bigint, 'accountant: sees no stored internal file');

select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.visible(), array[0, 0, 0, 0, 0, 0, 0]::bigint[], 'waiting account: sees nothing');
select is(
  (select count(*) from tests.refusals() where refused <> ''), 11::bigint,
  'waiting account: every function refuses'
);

reset role;
update public.profiles set status = 'deactivated'
where id in ('00000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a6');

select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(tests.visible(), array[0, 0, 0, 0, 0, 0, 0]::bigint[],
  'switched-off employee: sees nothing');
select is(
  (select count(*) from tests.refusals() where refused <> ''), 11::bigint,
  'switched-off employee: every function refuses'
);
select is(tests.objects(), 0::bigint, 'switched-off employee: sees no stored internal file');

select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(tests.visible(), array[0, 0, 0, 0, 0, 0, 0]::bigint[],
  'switched-off dentist: sees nothing, not even the own read mark');
select is(
  (select count(*) from tests.refusals() where refused <> ''), 11::bigint,
  'switched-off dentist: every function refuses'
);

-- ---------------------------------------------------------------------------------------
-- Standing rules of the tables
-- ---------------------------------------------------------------------------------------

reset role;

select is(
  (select count(*) from pg_tables
   where schemaname = 'public'
     and tablename in (
       'external_comments', 'internal_comments', 'comment_reads', 'prototype_reviews',
       'correction_requests', 'correction_instructions', 'internal_files'
     )
     and rowsecurity),
  7::bigint, 'Row Level Security is on for all seven tables'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'public'
     and tablename in (
       'external_comments', 'internal_comments', 'comment_reads', 'prototype_reviews',
       'correction_requests', 'correction_instructions', 'internal_files'
     )
     -- The wall between laboratories (20270123100000) is restrictive: it only takes away.
     and permissive = 'PERMISSIVE'
     and cmd <> 'SELECT'),
  0::bigint, 'none of them has a policy for writing'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'public' and tablename = 'internal_comments'
     and (qual ilike '%clinic%' or qual ilike '%dentist%')),
  0::bigint, 'no policy of the internal comments mentions a clinic or a dentist'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'public' and tablename = 'external_comments' and qual ilike '%employee%'),
  0::bigint, 'no policy of the external comments mentions an employee'
);
select is(
  (select public from storage.buckets where id = 'internal-files'), false,
  'the bucket for internal files is private'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'internal_files%' and cmd in ('UPDATE', 'DELETE', 'ALL')),
  0::bigint, 'nothing allows changing or deleting a stored internal file'
);
select throws_ok(
  'truncate public.external_comments', '42501', null, 'the external thread cannot be emptied'
);
select throws_ok(
  'truncate public.internal_comments', '42501', null, 'nor the internal one'
);
select throws_ok(
  $$update public.external_comments set body = 'Prepravljeno'$$, '42501', null,
  'a comment cannot be changed even by the database owner'
);
select throws_ok(
  'delete from public.correction_instructions', '42501', null,
  'an instruction cannot be deleted'
);

select * from finish();
rollback;
