-- Phase 7 functions: the two threads, the approval of a prototype, and corrections during
-- production, during a prototype review and after completion (BUILD_PHASES 4.4). Plain SQL
-- only (no psql commands): the file also runs through `npm run test:db:lite`. All data is
-- invented.

begin;

select plan(147);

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
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.job(p_label text) returns public.jobs
language sql stable security definer
as $$ select j from public.jobs j where j.id = tests.id(p_label) $$;

-- A stage of a job by its position; of the newest round unless a round is named.
create function tests.stage(p_label text, p_sequence integer, p_round integer default null)
returns public.job_stages
language sql stable security definer
as $$
  select s from public.job_stages s
  where s.job_id = tests.id(p_label)
    and s.sequence = p_sequence
    and (p_round is null or s.round = p_round)
  order by s.round desc
  limit 1
$$;

create function tests.stage_id(p_label text, p_sequence integer, p_round integer default null)
returns uuid
language sql stable security definer
as $$ select (tests.stage(p_label, p_sequence, p_round)).id $$;

-- The states of a job's stages, in order: "1/1 completed, 1/2 paused ..." (round/position).
create function tests.stages(p_label text) returns text
language sql stable security definer
as $$
  select string_agg(s.round || '/' || s.sequence || ' ' || s.status, ', '
                    order by s.round, s.sequence)
  from public.job_stages s
  where s.job_id = tests.id(p_label)
$$;

create function tests.request(p_label text) returns public.correction_requests
language sql stable security definer
as $$ select c from public.correction_requests c where c.id = tests.id(p_label) $$;

create function tests.review(p_label text, p_round integer) returns public.prototype_reviews
language sql stable security definer
as $$
  select r from public.prototype_reviews r
  where r.job_id = tests.id(p_label) and r.round = p_round
$$;

-- How many notifications of a kind a person has about a job.
create function tests.notices(p_recipient uuid, p_type text, p_label text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.notifications n
  where n.recipient_id = p_recipient and n.type = p_type and n.job_id = tests.id(p_label)
$$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
$$;

-- The code a statement fails with ('' when it does not fail).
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

-- a1 owner, a2 Ana and a3 Boris (employees), a4 the dentist of the jobs, a6 a colleague
-- in the same clinic.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'doktor.a2@lab.test', '{"full_name": "Doktor A2"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a6');

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor A2',
   '00000000-0000-0000-0000-0000000000a6');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'S probom', true),
  ('00000000-0000-0000-0000-0000000000f2', 'Proba na kraju', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Proba', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 2, 'Proba', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', v.template::uuid,
  p_patient_name => 'Pacijent Izmisljeni'
)
from (values
  ('talk', '00000000-0000-0000-0000-0000000000f3'),
  ('proto', '00000000-0000-0000-0000-0000000000f1'),
  ('behalf', '00000000-0000-0000-0000-0000000000f2'),
  ('prod', '00000000-0000-0000-0000-0000000000f1'),
  ('back', '00000000-0000-0000-0000-0000000000f1'),
  ('review', '00000000-0000-0000-0000-0000000000f1'),
  ('after', '00000000-0000-0000-0000-0000000000f3'),
  ('two', '00000000-0000-0000-0000-0000000000f3'),
  ('files', '00000000-0000-0000-0000-0000000000f3')
) as v (label, template);

-- An inquiry that nobody has accepted yet.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'inquiry', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Upit', p_patient_name => $p$Pacijent Test$p$);

-- ---------------------------------------------------------------------------------------
-- The two threads (SRS 10)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('talk', 1));

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    'select public.send_external_comment(%L, %L)', tests.id('talk'),
    E'  Pacijent Izmisljeni dolazi u petak.\nJavite se.  '
  ),
  'the owner writes to the clinic'
);
select is(
  (select array[body, from_laboratory::text, author_id::text]
   from public.external_comments where job_id = tests.id('talk')),
  array[E'Pacijent Izmisljeni dolazi u petak.\nJavite se.', 'true',
        '00000000-0000-0000-0000-0000000000a1'],
  'the message is stored trimmed, as the laboratory''s, with its author'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'laboratory_comment', 'talk'), 1::bigint,
  'the dentist of the job is notified'
);
select is(
  (select count(*) from public.notifications where payload::text ilike '%Pacijent%'),
  0::bigint, 'the notification does not carry the text, which can name a patient'
);
select is(
  (select count(*) from public.internal_comments where job_id = tests.id('talk')), 0::bigint,
  'nothing was written to the internal thread'
);
select is(
  tests.failure(format('select public.send_external_comment(%L, %L)', tests.id('talk'), '   ')),
  'message_required', 'an empty message is refused'
);
select is(
  tests.failure(
    format('select public.send_external_comment(%L, %L)', tests.id('talk'), repeat('a', 4001))
  ),
  'message_too_long', 'and one longer than 4000 characters'
);
select is(
  tests.failure(format('select public.send_external_comment(%L, %L)', tests.id('inquiry'), 'Upit')),
  'job_not_open', 'an inquiry has no thread yet'
);
select is(
  tests.failure(format('select public.send_internal_comment(%L, %L)', tests.id('inquiry'), 'Upit')),
  'job_not_open', 'nor an internal one'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select unread_count from public.external_conversations() where job_id = tests.id('talk')),
  1::bigint, 'the dentist has one unread message in "Poruke"'
);
select lives_ok(
  format('select public.mark_external_comments_read(%L)', tests.id('talk')),
  'the dentist opens the conversation'
);
select is(
  (select unread_count from public.external_conversations() where job_id = tests.id('talk')),
  0::bigint, 'nothing is unread any more'
);
select lives_ok(
  format('select public.send_external_comment(%L, %L)', tests.id('talk'), 'Dolazimo u petak.'),
  'the dentist answers'
);
select is(
  (select array[last_body, last_from_laboratory::text, unread_count::text]
   from public.external_conversations() where job_id = tests.id('talk')),
  array['Dolazimo u petak.', 'false', '0'],
  'the conversation shows the last message; one''s own message is never unread'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'clinic_comment', 'talk'), 1::bigint,
  'the owner is notified of the answer'
);

-- A colleague of the same clinic has read nothing yet.
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(
  (select unread_count from public.external_conversations() where job_id = tests.id('talk')),
  2::bigint, 'a colleague of the clinic has both messages unread: marks are per person'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select unread_count from public.external_conversations() where job_id = tests.id('talk')),
  1::bigint, 'the owner has the dentist''s answer unread'
);
select lives_ok(
  format('select public.send_internal_comment(%L, %L)', tests.id('talk'), 'Pazite na rub.'),
  'the owner writes to the employees'
);
select is(
  (select count(*) from public.external_comments where job_id = tests.id('talk')), 2::bigint,
  'nothing was added to the external thread'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a2', 'internal_comment', 'talk'), 1::bigint,
  'the employee who has the stage is notified'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'internal_comment', 'talk'), 0::bigint,
  'the owner is not notified of the own note'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok(
  format('select public.send_internal_comment(%L, %L)', tests.id('talk'), 'Boris: imam pitanje.'),
  'another employee writes a note'
);
select is(
  array[
    tests.notices('00000000-0000-0000-0000-0000000000a1', 'internal_comment', 'talk'),
    tests.notices('00000000-0000-0000-0000-0000000000a2', 'internal_comment', 'talk'),
    tests.notices('00000000-0000-0000-0000-0000000000a3', 'internal_comment', 'talk')
  ],
  array[1, 2, 0]::bigint[],
  'the owner and the employee who has the stage are notified, the author is not'
);
select is(
  (select array_agg(body order by seq) from public.internal_comments
   where job_id = tests.id('talk')),
  array['Pazite na rub.', 'Boris: imam pitanje.'],
  'the internal thread is in the order it was written'
);

-- An archived job takes no more messages.
reset role;
update public.jobs set archived_at = now() where id = tests.id('talk');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.failure(format('select public.send_external_comment(%L, %L)', tests.id('talk'), 'Kasno')),
  'job_archived', 'an archived job takes no external message'
);
select is(
  tests.failure(
    format(
      $$select public.request_correction(%L, 'Kasno', %L, 'phone')$$,
      tests.id('talk'), gen_random_uuid()
    )
  ),
  'job_archived', 'and no correction (D18: the owner restores it first)'
);

-- ---------------------------------------------------------------------------------------
-- A prototype is approved by the dentist (SRS 9.1, 9.2; scenario 3)
-- ---------------------------------------------------------------------------------------

select is(
  tests.failure(format('select public.mark_prototype_ready(%L)', tests.stage_id('proto', 1))),
  'stage_not_awaiting_owner', 'a production stage cannot be sent for approval'
);
select public.complete_stage(
  tests.stage_id('proto', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select is(tests.stages('proto'), '1/1 completed, 1/2 awaiting_owner, 1/3 pending',
  'after the stage before it, the approval stage waits for the owner');
select is(
  tests.failure(
    format('select public.mark_prototype_ready(%L, %L)', tests.stage_id('proto', 2), repeat('a', 2001))
  ),
  'value_too_long', 'the note to the dentist has a limit'
);
select lives_ok(
  format(
    'select public.mark_prototype_ready(%L, %L)', tests.stage_id('proto', 2), 'Pogledajte boju.'
  ),
  'the owner marks the prototype ready'
);
select is(tests.stages('proto'), '1/1 completed, 1/2 awaiting_dentist, 1/3 pending',
  'the stage now waits for the dentist');
select is(
  (select array[r.round::text, r.result::text, r.note, r.requested_by::text]
   from tests.review('proto', 1) r),
  array['1', 'pending', 'Pogledajte boju.', '00000000-0000-0000-0000-0000000000a1'],
  'a first review is open, with the owner''s note'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'prototype_ready', 'proto'), 1::bigint,
  'the dentist is notified'
);
select is(
  tests.failure(format('select public.mark_prototype_ready(%L)', tests.stage_id('proto', 2))),
  'stage_not_awaiting_owner', 'marking it ready twice is refused'
);
select is(
  tests.failure(
    format(
      'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
      tests.stage_id('proto', 2), 'Napomena', gen_random_uuid()
    )
  ),
  'stage_not_in_progress', 'an approval stage cannot be completed like a production stage'
);
select is(
  tests.failure(
    format('select public.approve_prototype(%L)', (tests.review('proto', 1)).id)
  ),
  'source_required', 'the owner cannot approve without saying how the approval arrived'
);
select is(
  tests.failure(
    format($$select public.approve_prototype(%L, 'portal')$$, (tests.review('proto', 1)).id)
  ),
  'source_required', 'nor pretend the dentist entered it'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select array_agg(type order by type) from public.job_history_for_dentist(tests.id('proto'))
   where type like 'prototype.%'),
  array['prototype.ready'], 'the dentist sees in the history that the prototype is ready'
);
select lives_ok(
  format('select public.approve_prototype(%L)', (tests.review('proto', 1)).id),
  'the dentist approves the prototype'
);
select is(
  (select array[r.result::text, r.source::text, r.decided_by::text, r.dentist_id::text,
                (r.decided_at is not null)::text]
   from tests.review('proto', 1) r),
  array['approved', 'portal', '00000000-0000-0000-0000-0000000000a4',
        '00000000-0000-0000-0000-0000000000d1', 'true'],
  'the review records who approved, when, and that the dentist did it'
);
select is(tests.stages('proto'), '1/1 completed, 1/2 completed, 1/3 available',
  'the approval stage is completed and the next one is free (BUILD_PHASES 4.3)');
select is(
  (select array[status::text, current_stage_name] from tests.job('proto')),
  array['started', 'Izrada'], 'the job continues with the next stage'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'prototype_approved', 'proto'), 1::bigint,
  'the owner is notified of the approval'
);
select lives_ok(
  format('select public.approve_prototype(%L)', (tests.review('proto', 1)).id),
  'approving a second time is not an error'
);
select is(
  array[tests.events('proto', 'prototype.approved'),
        tests.notices('00000000-0000-0000-0000-0000000000a1', 'prototype_approved', 'proto')],
  array[1, 1]::bigint[], 'and records nothing twice'
);

-- ---------------------------------------------------------------------------------------
-- The owner records an approval on the dentist's behalf (D15); the approval is the last stage
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.complete_stage(
  tests.stage_id('behalf', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.mark_prototype_ready(tests.stage_id('behalf', 2));
select lives_ok(
  format($$select public.approve_prototype(%L, 'phone')$$, (tests.review('behalf', 1)).id),
  'the owner records an approval given by telephone'
);
select is(
  (select array[r.result::text, r.source::text, r.decided_by::text, r.dentist_id::text]
   from tests.review('behalf', 1) r),
  array['approved', 'phone', '00000000-0000-0000-0000-0000000000a1',
        '00000000-0000-0000-0000-0000000000d1'],
  'it is the dentist''s approval, entered by the owner, with its source'
);
select is(
  (select array[status::text, (completed_at is not null)::text, coalesce(current_stage_name, '-')]
   from tests.job('behalf')),
  array['done', 'true', '-'], 'an approval that is the last stage finishes the job'
);
select is(tests.events('behalf', 'job.completed'), 1::bigint, 'the history says the job is done');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'prototype_approved', 'behalf'), 0::bigint,
  'the owner is not notified of what the owner entered'
);

-- ---------------------------------------------------------------------------------------
-- A correction during production (BUILD_PHASES 4.4; scenario 4; D16)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('prod', 1));

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.failure(
    format('select public.request_correction(%L, %L, %L)', tests.id('prod'), '  ', gen_random_uuid())
  ),
  'message_required', 'a correction needs a description'
);
select is(
  tests.failure(
    format('select public.request_correction(%L, %L, %L)', tests.id('inquiry'), 'Upit', gen_random_uuid())
  ),
  'job_not_open', 'an inquiry cannot be corrected'
);
insert into tests.ids
select 'prod first', public.request_correction(
  tests.id('prod'), 'Pacijent Izmisljeni: boja je presvijetla.',
  '00000000-0000-0000-0000-000000000c01'
);
select is(
  (select array[status::text, correction_from::text] from tests.job('prod')),
  array['correction', 'started'], 'the job becomes KOREKCIJA and remembers what it was'
);
select is(
  (select array[s.status::text, s.paused_from::text, s.assignee_id::text]
   from tests.stage('prod', 1) s),
  array['paused', 'in_progress', '00000000-0000-0000-0000-0000000000a2'],
  'the active stage is paused and stays with its employee (D16)'
);
select is(
  (select array[c.status::text, c.source::text, c.dentist_id::text, c.requested_by::text]
   from tests.request('prod first') c),
  array['open', 'portal', '00000000-0000-0000-0000-0000000000d1',
        '00000000-0000-0000-0000-0000000000a4'],
  'the request is open, entered by the dentist'
);
select is(
  array[tests.notices('00000000-0000-0000-0000-0000000000a1', 'correction_requested', 'prod'),
        tests.notices('00000000-0000-0000-0000-0000000000a2', 'stage_paused', 'prod')],
  array[1, 1]::bigint[], 'the owner and the employee who had the stage are notified'
);
select is(
  (select count(*) from public.notifications where payload::text ilike '%presvijetla%'),
  0::bigint, 'no notification carries the description'
);
reset role;
select is(
  (select count(*) from public.job_events
   where job_id = tests.id('prod') and type = 'correction.requested'
     and visible_to_employees and visible_to_dentist
     and details::text not ilike '%presvijetla%'),
  1::bigint, 'the history says a correction was asked for, never what it says'
);

-- The same request arrives again (a double tap).
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  public.request_correction(
    tests.id('prod'), 'Pacijent Izmisljeni: boja je presvijetla.',
    '00000000-0000-0000-0000-000000000c01'
  ),
  tests.id('prod first'), 'the same request twice gives the same request back'
);
reset role;
select is(
  (select count(*) from public.correction_requests where job_id = tests.id('prod')), 1::bigint,
  'and is recorded once'
);

-- Nobody can work on a paused stage.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.failure(
    format(
      'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
      tests.stage_id('prod', 1), 'Napomena', gen_random_uuid()
    )
  ),
  'stage_not_in_progress', 'the employee cannot complete the paused stage (D16)'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  tests.failure(
    format('select public.take_over_stage(%L, %L)', tests.stage_id('prod', 1), 'Razlog')
  ),
  'stage_not_in_progress', 'a colleague cannot take it over'
);
select is(
  (select count(*) from public.jobs where id = tests.id('prod')), 1::bigint,
  'employees still see the job while it is in correction'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.failure(
    format(
      'select public.reassign_stage(%L, %L, %L)', tests.stage_id('prod', 1),
      '00000000-0000-0000-0000-0000000000a3', 'Razlog'
    )
  ),
  'stage_not_assignable', 'the owner decides about the correction first, not about the stage'
);

-- A second request while the first is open: the owner records one given by telephone.
select is(
  tests.failure(
    format('select public.request_correction(%L, %L, %L)', tests.id('prod'), 'Rub', gen_random_uuid())
  ),
  'source_required', 'the owner must say how the dentist''s request arrived'
);
insert into tests.ids
select 'prod second', public.request_correction(
  tests.id('prod'), 'Rub je predebeo.', gen_random_uuid(), 'phone'
);
select is(
  (select array[c.status::text, c.source::text, c.dentist_id::text, c.requested_by::text]
   from tests.request('prod second') c),
  array['open', 'phone', '00000000-0000-0000-0000-0000000000d1',
        '00000000-0000-0000-0000-0000000000a1'],
  'it is the dentist''s request, entered by the owner, with its source (D15)'
);
select is(
  (select count(*) from public.correction_requests
   where job_id = tests.id('prod') and status = 'open'),
  2::bigint, 'a second request while one is open is not lost'
);
select is(tests.stages('prod'), '1/1 paused, 1/2 pending, 1/3 pending', 'the stage stays paused');

-- The owner declines the first.
select is(
  tests.failure(
    format($$select public.resolve_correction(%L, 'decline', '  ')$$, tests.id('prod first'))
  ),
  'message_required', 'declining needs an explanation for the clinic'
);
select is(
  tests.failure(
    format($$select public.resolve_correction(%L, 'maybe', 'x')$$, tests.id('prod first'))
  ),
  'value_required', 'the decision is to return or to decline'
);
select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'decline', 'Boja odgovara ključu boja.')$$,
    tests.id('prod first')
  ),
  'the owner declines the first request'
);
select is(
  (select array[c.status::text, c.decline_reason, c.resolved_by::text]
   from tests.request('prod first') c),
  array['declined', 'Boja odgovara ključu boja.', '00000000-0000-0000-0000-0000000000a1'],
  'the request is declined, with the explanation'
);
select is(
  (select array[j.status::text, (tests.stage('prod', 1)).status::text] from tests.job('prod') j),
  array['correction', 'paused'],
  'the job stays in correction until every request is handled (4.4, point 3)'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'correction_declined', 'prod'), 1::bigint,
  'the dentist is told'
);
select is(
  tests.failure(
    format($$select public.resolve_correction(%L, 'decline', 'Opet')$$, tests.id('prod first'))
  ),
  'correction_already_resolved', 'a request is handled once'
);

-- The owner returns the second to the paused stage.
select is(
  tests.failure(
    format(
      $$select public.resolve_correction(%L, 'return', p_stage_id => %L, p_instruction => ' ')$$,
      tests.id('prod second'), tests.stage_id('prod', 1)
    )
  ),
  'message_required', 'returning needs an instruction for the employees (D3)'
);
select is(
  tests.failure(
    format(
      $$select public.resolve_correction(%L, 'return', p_instruction => 'Stanjite rub.')$$,
      tests.id('prod second')
    )
  ),
  'stage_required', 'and a stage'
);
select is(
  tests.failure(
    format(
      $$select public.resolve_correction(%L, 'return', p_stage_id => %L, p_instruction => 'x')$$,
      tests.id('prod second'), tests.stage_id('back', 1)
    )
  ),
  'stage_not_found', 'of the same job'
);
select is(
  tests.failure(
    format(
      $$select public.resolve_correction(%L, 'return', p_stage_id => %L, p_instruction => 'x',
          p_assignee_id => %L)$$,
      tests.id('prod second'), tests.stage_id('prod', 1), '00000000-0000-0000-0000-0000000000a4'
    )
  ),
  'assignee_not_found', 'given, if to anybody, to an employee'
);
select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'return', p_stage_id => %L,
        p_instruction => 'Stanjite rub na 0,5 mm.')$$,
    tests.id('prod second'), tests.stage_id('prod', 1)
  ),
  'the owner returns the job to the paused stage'
);
select is(
  (select array[status::text, coalesce(correction_from::text, '-'), current_stage_name]
   from tests.job('prod')),
  array['started', '-', 'Priprema'], 'the job is in production again'
);
select is(
  (select array[s.status::text, coalesce(s.paused_from::text, '-'), s.assignee_id::text, s.round::text]
   from tests.stage('prod', 1) s),
  array['in_progress', '-', '00000000-0000-0000-0000-0000000000a2', '1'],
  'the paused stage resumes with the same employee, as the same row'
);
reset role;
select is(
  (select array[i.instruction, i.stage_id::text, i.created_by::text]
   from public.correction_instructions i where i.correction_id = tests.id('prod second')),
  array['Stanjite rub na 0,5 mm.', tests.stage_id('prod', 1)::text,
        '00000000-0000-0000-0000-0000000000a1'],
  'the instruction for the employees is kept with the stage it is for'
);
select is(
  array[tests.notices('00000000-0000-0000-0000-0000000000a2', 'stage_resumed', 'prod'),
        tests.notices('00000000-0000-0000-0000-0000000000a4', 'correction_accepted', 'prod')],
  array[1, 1]::bigint[], 'the employee and the dentist are told'
);
select is(
  (select count(*) from public.job_events
   where job_id = tests.id('prod') and type = 'correction.returned'
     and details ->> 'stage' = 'Priprema' and details::text not ilike '%rub%'),
  1::bigint, 'the history names the stage, not the instruction'
);
select is(
  (select count(*) from public.audit_log
   where entity_type = 'correction_requests' and entity_id = tests.id('prod second')
     and action = 'correction.returned'),
  1::bigint, 'the audit log has the decision'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select lives_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    tests.stage_id('prod', 1), 'Rub stanjen.', gen_random_uuid()
  ),
  'the employee completes the resumed stage'
);

-- ---------------------------------------------------------------------------------------
-- A correction returned to an earlier stage (D17: new rows, a higher round)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.complete_stage(
  tests.stage_id('back', 1), 'Prva napomena.', gen_random_uuid(),
  p_materials => jsonb_build_array()
);
select public.mark_prototype_ready(tests.stage_id('back', 2));
select public.approve_prototype((tests.review('back', 1)).id, 'in_person');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('back', 3));

select tests.login_as('00000000-0000-0000-0000-0000000000a6');
insert into tests.ids
select 'back request', public.request_correction(
  tests.id('back'), 'Krivi oblik.', gen_random_uuid()
);
select is(
  (select c.dentist_id from tests.request('back request') c),
  '00000000-0000-0000-0000-0000000000d3'::uuid,
  'a colleague of the clinic asks: the request is that dentist''s'
);
select is(tests.stages('back'), '1/1 completed, 1/2 completed, 1/3 paused', 'the third stage is paused');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
create temporary table before_return as
select s.id, s.status, s.note, s.completed_at, s.completed_by
from public.job_stages s where s.job_id = tests.id('back') and s.status = 'completed';
grant select on before_return to authenticated;

select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'return', p_stage_id => %L,
        p_instruction => 'Ponovite pripremu.', p_assignee_id => %L)$$,
    tests.id('back request'), tests.stage_id('back', 1), '00000000-0000-0000-0000-0000000000a3'
  ),
  'the owner returns the job to the first stage and gives it to Boris'
);
select is(
  tests.stages('back'),
  '1/1 completed, 1/2 completed, 1/3 superseded, 2/1 in_progress, 2/2 pending, 2/3 pending',
  'finished stages stay, the unfinished one is superseded, new rows run from the chosen stage to the end'
);
reset role;
select is(
  (select count(*) from before_return b
   join public.job_stages s on s.id = b.id
   where s.status = b.status and s.note is not distinct from b.note
     and s.completed_at = b.completed_at and s.completed_by is not distinct from b.completed_by),
  2::bigint, 'the finished stages are exactly as they were (D17)'
);
select is(
  (select array_agg(s.name || ':' || s.kind order by s.sequence)
   from public.job_stages s where s.job_id = tests.id('back') and s.round = 2),
  array['Priprema:production', 'Proba:prototype_approval', 'Izrada:production'],
  'the new rows copy name and kind'
);
select is(
  (select array[s.assignee_id::text, (s.started_at is not null)::text] from tests.stage('back', 1) s),
  array['00000000-0000-0000-0000-0000000000a3', 'true'],
  'the new first stage is with Boris and has started (D19)'
);
select is(
  (select array[a.kind::text, a.to_profile_id::text]
   from public.stage_assignments a where a.stage_id = tests.stage_id('back', 1, 2)),
  array['assigned', '00000000-0000-0000-0000-0000000000a3'],
  'the assignment is in the assignment history'
);
select is(
  array[tests.notices('00000000-0000-0000-0000-0000000000a3', 'stage_assigned', 'back'),
        tests.notices('00000000-0000-0000-0000-0000000000a2', 'stage_superseded', 'back'),
        tests.notices('00000000-0000-0000-0000-0000000000a6', 'correction_accepted', 'back'),
        tests.notices('00000000-0000-0000-0000-0000000000a4', 'correction_accepted', 'back')],
  array[1, 1, 1, 1]::bigint[],
  'Boris, Ana who lost the stage, the dentist who asked and the dentist of the job are told'
);
select is(
  (select array[status::text, current_stage_name] from tests.job('back')),
  array['started', 'Priprema'], 'the job is in production at the chosen stage'
);

-- The approval is reached again: a new round of review.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select public.complete_stage(
  tests.stage_id('back', 1), 'Ponovljeno.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select is((tests.stage('back', 2)).status::text, 'awaiting_owner',
  'the approval stage of the new round waits for the owner');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.mark_prototype_ready(tests.stage_id('back', 2));
select is(
  (select array_agg(r.round || ':' || r.result order by r.round)
   from public.prototype_reviews r where r.job_id = tests.id('back')),
  array['1:approved', '2:pending'],
  'a second review is open and the first one is still there (SRS 9.3)'
);

-- ---------------------------------------------------------------------------------------
-- A correction during the review of a prototype (4.4, point 5)
-- ---------------------------------------------------------------------------------------

select public.complete_stage(
  tests.stage_id('review', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.mark_prototype_ready(tests.stage_id('review', 2));

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'review request', public.request_correction(
  tests.id('review'), 'Prototip je prekratak.', gen_random_uuid()
);
select is(
  (select array[r.result::text, r.source::text, r.decided_by::text, r.correction_id::text]
   from tests.review('review', 1) r),
  array['correction_requested', 'portal', '00000000-0000-0000-0000-0000000000a4',
        tests.id('review request')::text],
  'the review is closed as "correction requested" and points at the request'
);
select is(
  (select array[s.status::text, s.paused_from::text] from tests.stage('review', 2) s),
  array['paused', 'awaiting_owner'],
  'the approval stage is paused; when it resumes it waits for the owner again'
);
select is(
  tests.failure(format('select public.approve_prototype(%L)', (tests.review('review', 1)).id)),
  'review_not_pending', 'a review that was closed cannot be approved any more'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.failure(
    format(
      $$select public.resolve_correction(%L, 'return', p_stage_id => %L, p_instruction => 'x',
          p_assignee_id => %L)$$,
      tests.id('review request'), tests.stage_id('review', 2),
      '00000000-0000-0000-0000-0000000000a3'
    )
  ),
  'handover_not_possible', 'an approval stage cannot be given to an employee'
);
select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'return', p_stage_id => %L,
        p_instruction => 'Produžite prototip.')$$,
    tests.id('review request'), tests.stage_id('review', 1)
  ),
  'the owner returns the job to the stage before the approval'
);
select is(
  tests.stages('review'),
  '1/1 completed, 1/2 superseded, 1/3 superseded, 2/1 available, 2/2 pending, 2/3 pending',
  'the approval and what follows are made anew'
);
select public.complete_stage(
  tests.stage_id('review', 1), 'Produženo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.mark_prototype_ready(tests.stage_id('review', 2));
select is(
  (select array_agg(r.round || ':' || r.result order by r.round)
   from public.prototype_reviews r where r.job_id = tests.id('review')),
  array['1:correction_requested', '2:pending'],
  'a new approval round follows when that stage is reached again'
);

-- This time the dentist asks again and the owner declines: the same stage waits for the
-- owner, who sends the prototype once more.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'review second', public.request_correction(
  tests.id('review'), 'Još je prekratak.', gen_random_uuid()
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.resolve_correction(tests.id('review second'), 'decline', 'Dulji ne može biti.');
select is(
  (select array[j.status::text, (tests.stage('review', 2)).status::text] from tests.job('review') j),
  array['started', 'awaiting_owner'],
  'declined: the job is back where it was, and the prototype waits for the owner'
);
select lives_ok(
  format('select public.mark_prototype_ready(%L)', tests.stage_id('review', 2)),
  'the owner sends the same prototype for approval again'
);
select is((tests.review('review', 3)).result::text, 'pending', 'which is a third review');

-- ---------------------------------------------------------------------------------------
-- A correction after completion (D18)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('after', 1));
select public.complete_stage(
  tests.stage_id('after', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select is(
  (select count(*) from public.jobs where id = tests.id('after')), 0::bigint,
  'a finished job is not on an employee''s lists'
);
reset role;
create temporary table done_at as
select completed_at from public.jobs where id = tests.id('after');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'after first', public.request_correction(
  tests.id('after'), 'Nakon predaje: smeta u zagrizu.', gen_random_uuid()
);
select is(
  (select array[status::text, correction_from::text] from tests.job('after')),
  array['correction', 'done'], 'a finished job becomes KOREKCIJA and remembers it was done'
);
select is(tests.stages('after'), '1/1 completed', 'there was no stage to pause');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select count(*) from public.jobs where id = tests.id('after')), 1::bigint,
  'employees see the job again while it is in correction'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.resolve_correction(tests.id('after first'), 'decline', 'Zagriz je provjeren.');
reset role;
select is(
  (select array[j.status::text, (j.completed_at = (select completed_at from done_at))::text]
   from public.jobs j where j.id = tests.id('after')),
  array['done', 'true'],
  'declined: the job is done again, completed when it was completed'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'after second', public.request_correction(
  tests.id('after'), 'I dalje smeta.', gen_random_uuid()
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'return', p_stage_id => %L,
        p_instruction => 'Skinite 0,2 mm u zagrizu.')$$,
    tests.id('after second'), tests.stage_id('after', 1)
  ),
  'the owner returns a finished job to production'
);
select is(tests.stages('after'), '1/1 completed, 2/1 available',
  'the finished stage is not reopened: a new row of the next round is free');
select is(
  (select array[status::text, current_stage_name, (completed_at is null)::text]
   from tests.job('after')),
  array['started', 'Jedina', 'true'], 'the job is in production and no longer counts as completed'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select public.take_stage(tests.stage_id('after', 1));
select public.complete_stage(
  tests.stage_id('after', 1), 'Skinuto.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select is(
  (select array[status::text, (completed_at is not null)::text] from tests.job('after')),
  array['done', 'true'], 'completing the new stage finishes the job again'
);
reset role;
select is(
  (select count(*) from public.correction_requests where job_id = tests.id('after')), 2::bigint,
  'both requests stay in the record'
);

-- ---------------------------------------------------------------------------------------
-- Two open requests: one returned, then one declined
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.complete_stage(
  tests.stage_id('two', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
insert into tests.ids
select 'two first', public.request_correction(tests.id('two'), 'Prva.', gen_random_uuid(), 'email');
insert into tests.ids
select 'two second', public.request_correction(
  tests.id('two'), 'Druga.', gen_random_uuid(), 'in_person'
);
select public.resolve_correction(
  tests.id('two first'), 'return', p_stage_id => tests.stage_id('two', 1),
  p_instruction => 'Prva uputa.', p_assignee_id => '00000000-0000-0000-0000-0000000000a2'
);
select is(
  (select array[j.status::text, j.correction_from::text] from tests.job('two') j),
  array['correction', 'started'],
  'one request returned, one still open: the job stays in correction, and will go to production'
);
select is(
  (select array[s.status::text, s.paused_from::text, s.assignee_id::text, s.round::text]
   from tests.stage('two', 1) s),
  array['paused', 'in_progress', '00000000-0000-0000-0000-0000000000a2', '2'],
  'the new stage waits, paused, with the employee it was given to'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.failure(
    format(
      'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
      tests.stage_id('two', 1), 'Napomena', gen_random_uuid()
    )
  ),
  'stage_not_in_progress', 'and cannot be completed while a request is open'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.resolve_correction(tests.id('two second'), 'decline', 'Druga nije potrebna.');
select is(
  (select array[j.status::text, (tests.stage('two', 1)).status::text] from tests.job('two') j),
  array['started', 'in_progress'],
  'the last request handled: the job goes to production, not back to done'
);
select is(
  array[tests.notices('00000000-0000-0000-0000-0000000000a2', 'stage_assigned', 'two'),
        tests.notices('00000000-0000-0000-0000-0000000000a2', 'stage_resumed', 'two')],
  array[1, 1]::bigint[], 'the employee was told when given the stage, and when it could start'
);

-- ---------------------------------------------------------------------------------------
-- The clinic's files for a correction (SRS 9.3)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.failure(
    format(
      $$select * from public.start_file_upload(%L, 'photo', 'zagriz.jpg', 1000)$$,
      tests.id('files')
    )
  ),
  'inquiry_not_open', 'a dentist cannot add a file to a job that is simply in production'
);
insert into tests.ids
select 'files request', public.request_correction(
  tests.id('files'), 'Fotografija u prilogu.', gen_random_uuid()
);
select lives_ok(
  format(
    $$select * from public.start_file_upload(%L, 'photo', 'zagriz.jpg', 1000)$$,
    tests.id('files')
  ),
  'while a correction is open the clinic adds a photograph'
);
reset role;
select is(
  (select array[f.visibility::text, f.from_clinic::text]
   from public.job_files f where f.job_id = tests.id('files')),
  array['clinic', 'true'], 'it is the clinic''s file, visible to the clinic'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.resolve_correction(tests.id('files request'), 'decline', 'Nije potrebno.');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.failure(
    format(
      $$select * from public.start_file_upload(%L, 'photo', 'jos-jedna.jpg', 1000)$$,
      tests.id('files')
    )
  ),
  'inquiry_not_open', 'once the correction is handled the clinic adds no more'
);

-- ---------------------------------------------------------------------------------------
-- Internal files (SRS 10.2; BUILD_PHASES 4.7)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  tests.failure(
    format($$select * from public.start_internal_file(%L, 'program.exe', 10)$$, tests.id('files'))
  ),
  'file_type_not_allowed', 'a kind of file that is not accepted is refused'
);
select is(
  tests.failure(
    format($$select * from public.start_internal_file(%L, 'prazna.pdf', 0)$$, tests.id('files'))
  ),
  'file_empty', 'and an empty one'
);
select is(
  tests.failure(
    format(
      $$select * from public.start_internal_file(%L, 'velika.pdf', 200000000)$$, tests.id('files')
    )
  ),
  'file_too_large', 'and one over the limit'
);
insert into tests.ids
select 'sketch', file_id
from public.start_internal_file(tests.id('files'), 'C:\slike\Skica ruba.PDF', 1000, 'application/pdf');
reset role;
select is(
  (select array[f.original_name, f.extension, f.status::text, f.uploaded_by::text,
                (f.storage_path = tests.id('files')::text || '/' || f.id::text)::text]
   from public.internal_files f where f.id = tests.id('sketch')),
  array['Skica ruba.PDF', 'pdf', 'pending', '00000000-0000-0000-0000-0000000000a3', 'true'],
  'the upload is recorded: the name without its folder, a path of ids only'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select is(
  tests.failure(format('select public.finish_internal_file(%L)', tests.id('sketch'))),
  'upload_incomplete', 'it cannot be confirmed before the bytes arrive'
);
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'internal-files', f.storage_path, '{"size": 1234}'
from public.internal_files f where f.id = tests.id('sketch');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.failure(format('select public.finish_internal_file(%L)', tests.id('sketch'))),
  'file_not_found', 'a colleague cannot confirm somebody else''s upload'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok(
  format('select public.finish_internal_file(%L)', tests.id('sketch')),
  'the employee confirms the upload'
);
select lives_ok(
  format('select public.finish_internal_file(%L)', tests.id('sketch')),
  'confirming twice is not an error'
);
reset role;
select is(
  (select array[f.status::text, f.size_bytes::text, (f.completed_at is not null)::text]
   from public.internal_files f where f.id = tests.id('sketch')),
  array['ready', '1234', 'true'], 'the file is ready, with the size that arrived'
);
select is(
  (select count(*) from public.job_events
   where job_id = tests.id('files') and type = 'internal_file.added'
     and visible_to_employees and not visible_to_dentist and details = '{}'::jsonb),
  1::bigint, 'the history says a file was added, once, for the laboratory only, without its name'
);

-- Giving up, and what is left behind.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
insert into tests.ids
select 'given up', file_id from public.start_internal_file(tests.id('files'), 'odustao.pdf', 10);
insert into tests.ids
select 'abandoned', file_id from public.start_internal_file(tests.id('files'), 'zaboravljen.pdf', 10);
insert into tests.ids
select 'arrived', file_id from public.start_internal_file(tests.id('files'), 'stigao.pdf', 10);
select lives_ok(
  format('select public.cancel_internal_file(%L)', tests.id('given up')),
  'the employee gives up on an upload'
);
select lives_ok(
  format('select public.cancel_internal_file(%L)', tests.id('sketch')),
  'giving up on a finished file does nothing'
);
reset role;
select is(
  (select array_agg(f.status::text order by f.original_name) from public.internal_files f
   where f.id in (tests.id('given up'), tests.id('sketch'))),
  array['ready'], 'the pending record is gone, the finished file stays'
);
-- Two uploads from the day before yesterday: the bytes of one arrived.
update public.internal_files set created_at = now() - interval '2 days'
where id in (tests.id('abandoned'), tests.id('arrived'));
insert into storage.objects (bucket_id, name, metadata)
select 'internal-files', f.storage_path, '{"size": 10}'
from public.internal_files f where f.id = tests.id('arrived');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.start_internal_file(tests.id('files'), 'nova.pdf', 10);
reset role;
select is(
  (select array[
     (select count(*) from public.internal_files where id = tests.id('abandoned')),
     (select count(*) from public.internal_files where id = tests.id('arrived') and status = 'ready')
   ]),
  array[0, 1]::bigint[],
  'the next upload tidies up: the abandoned record is removed, the one whose bytes arrived is kept'
);

-- ---------------------------------------------------------------------------------------
-- Rules that hold for every job in this file
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.jobs j
   where (j.status = 'correction') <> exists (
     select 1 from public.correction_requests c where c.job_id = j.id and c.status = 'open'
   )),
  0::bigint, 'a job is in correction exactly while it has an open request'
);
select is(
  (select count(*) from public.jobs j
   join public.job_stages s on s.job_id = j.id
   where (j.status = 'correction') <> (s.status = 'paused')
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')),
  0::bigint, 'the active stage of a job is paused exactly while the job is in correction'
);
select is(
  (select count(*) from public.job_stages s
   where (s.status = 'awaiting_dentist') <> exists (
     select 1 from public.prototype_reviews r where r.stage_id = s.id and r.result = 'pending'
   )),
  0::bigint, 'a stage waits for the dentist exactly while it has an open review'
);
select is(
  (select count(*) from public.notifications n
   where n.payload::text ilike '%Izmisljeni%' or n.payload::text ilike '%patient%'),
  0::bigint, 'no notification of this phase names a patient'
);
select is(
  (select count(*) from public.job_events e
   where e.type like any (array['prototype.%', 'correction.%'])
     and e.details::text ilike any (array['%Izmisljeni%', '%presvijetla%', '%uputa%'])),
  0::bigint, 'no history entry carries a description, an instruction or a patient'
);

select * from finish();
rollback;
