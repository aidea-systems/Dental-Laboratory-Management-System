-- Phase 8 functions: delivery, archive and restore, the deadline check, the owner's list
-- with its search, and the dashboard (SRS 13, 15.4, 16.1, 17, 21; scenario 6). Plain SQL
-- only (no psql commands): the file also runs through `npm run test:db:lite`. All data is
-- invented.

begin;

select plan(121);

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

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- A stage of a job by its position, of the newest round.
create function tests.stage_id(p_label text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
  order by s.round desc
  limit 1
$$;

create function tests.job(p_label text) returns public.jobs
language sql stable security definer
as $$ select j from public.jobs j where j.id = tests.id(p_label) $$;

-- The current delivery record of a job.
create function tests.delivery(p_label text) returns public.deliveries
language sql stable security definer
as $$
  select d from public.deliveries d where d.job_id = tests.id(p_label) and d.is_current
$$;

create function tests.deliveries(p_label text) returns bigint
language sql stable security definer
as $$ select count(*) from public.deliveries d where d.job_id = tests.id(p_label) $$;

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

-- Finishes the stage at a position, as whoever is signed in, without material.
create function tests.finish(p_label text, p_sequence integer) returns void
language sql
as $$
  select public.complete_stage(
    tests.stage_id(p_label, p_sequence), 'Gotovo.', gen_random_uuid(),
    p_materials => jsonb_build_array()
  )
$$;

-- The labels of the jobs a search finds, in the order of the list.
create function tests.found(
  p_query text default null,
  p_scope text default 'all',
  p_sort text default 'number'
) returns text
language sql
as $$
  select coalesce(string_agg(i.label, ', ' order by length(o.number), o.number), '')
  from public.owner_jobs(p_scope => p_scope, p_query => p_query, p_sort => p_sort, p_limit => 500) o
  join tests.ids i on i.id = o.id
$$;

-- a1 owner, a2 Ana (employee), a4 the dentist of clinic A, a5 the dentist of clinic B.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Poliklinika Čuljak', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2',
   'Đurđa Žnidarić', '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Udlaga', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true),
  ('00000000-0000-0000-0000-0000000000f2', 'Dvije faze', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Dvije faze, drugačije napisano', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f2', 2, 'Završna obrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 2, 'ZAVRŠNA   OBRADA', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- Clinic A, one stage each: 'ship', 'courier', 'again', 'declined'.
insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
)
from (values ('ship'), ('courier'), ('again'), ('declined')) as v (label);

-- ---------------------------------------------------------------------------------------
-- Delivery (SRS 13)
-- ---------------------------------------------------------------------------------------

select is(tests.deliveries('ship'), 0::bigint, 'a new job has no delivery record yet');
select lives_ok(
  format($$select public.set_delivery_status(%L, p_method => 'courier')$$, tests.id('ship')),
  'the owner can choose the method while the job is still being made'
);
select is(
  (select array[status::text, method::text] from tests.delivery('ship')),
  array['waiting', 'courier'], 'the record waits for production to finish'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'ready_for_collection')$$, tests.id('ship')
  )),
  'job_not_finished', 'a job that is not finished cannot be made ready for collection'
);
select is(
  tests.failure(format('select public.mark_delivered(%L)', tests.id('ship'))),
  'job_not_finished', 'nor marked as delivered'
);
select is(
  tests.failure(format('select public.archive_job(%L)', tests.id('ship'))),
  'job_not_finished', 'nor archived'
);

select tests.finish('ship', 1);
select is(
  (select array[status::text, method::text] from tests.delivery('ship')),
  array['completed', 'courier'],
  'when the last stage is finished the delivery is "completed in laboratory"'
);
select is(tests.deliveries('ship'), 1::bigint, 'and it is still the same record');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'job_completed', 'ship'), 1::bigint,
  'the dentist is told that the job is completed (SRS 15.3)'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'ready_for_collection')$$, tests.id('ship')
  )),
  'delivery_status_invalid', 'a job that goes by courier is not "ready for collection"'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'waiting')$$, tests.id('ship')
  )),
  'delivery_status_invalid', 'a finished job cannot wait for production again'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'delivered')$$, tests.id('ship')
  )),
  'delivery_status_invalid', '"delivered" is set only by mark_delivered'
);
select is(
  tests.failure(format('select public.set_delivery_status(%L)', tests.id('ship'))),
  'delivery_nothing_given', 'a change has to change something'
);
select lives_ok(
  format($$select public.set_delivery_status(%L, p_status => 'out_for_delivery')$$, tests.id('ship')),
  'the owner sends it out'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'job_out_for_delivery', 'ship'), 1::bigint,
  'the dentist is told that the job is on its way'
);
select is(
  (select array[e.visible_to_dentist::text, e.visible_to_employees::text, e.details ->> 'status']
   from public.job_events e
   where e.job_id = tests.id('ship') and e.type = 'delivery.status_changed'),
  array['true', 'false', 'out_for_delivery'], 'the history says so to the clinic'
);
select lives_ok(
  format($$select public.set_delivery_status(%L, p_method => 'collection')$$, tests.id('ship')),
  'the owner changes the method: the dentist will collect it'
);
select is(
  (select array[status::text, method::text] from tests.delivery('ship')),
  array['completed', 'collection'],
  'a status that belonged to the other method falls back to "completed"'
);
select lives_ok(
  format(
    $$select public.set_delivery_status(%L, p_status => 'ready_for_collection')$$, tests.id('ship')
  ),
  'the owner makes it ready for collection'
);
select lives_ok(
  format(
    $$select public.set_delivery_status(%L, p_status => 'ready_for_collection')$$, tests.id('ship')
  ),
  'saying the same again is accepted'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'job_ready_for_collection', 'ship'),
  1::bigint, 'and the dentist is told once'
);
select is(
  tests.failure(format('select public.archive_job(%L)', tests.id('ship'))),
  'job_not_delivered', 'a finished job is not archived before it is delivered'
);
select lives_ok(
  format('select public.mark_delivered(%L)', tests.id('ship')), 'the owner marks it as delivered'
);
select is(
  (select array[status::text, method::text, confirmed_by::text, (delivered_at is not null)::text]
   from tests.delivery('ship')),
  array['delivered', 'collection', '00000000-0000-0000-0000-0000000000a1', 'true'],
  'the record holds the method, who confirmed it and when (SRS 13.2)'
);
select is(
  (select array[e.visible_to_dentist::text, e.details ->> 'method']
   from public.job_events e where e.job_id = tests.id('ship') and e.type = 'job.delivered'),
  array['true', 'collection'], 'the history of the job says it was delivered'
);
select is(
  tests.failure(format('select public.mark_delivered(%L)', tests.id('ship'))),
  'already_delivered', 'a delivered job is not delivered twice'
);
select is(
  (select status::text from public.jobs where id = tests.id('ship')), 'done',
  'the job itself stays GOTOVO: there are four statuses (D10)'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select status::text from public.deliveries where job_id = tests.id('ship')), 'delivered',
  'the dentist of the clinic sees where the job stands'
);
select is(
  (select string_agg(h.type, ', ' order by h.type)
   from public.job_history_for_dentist(tests.id('ship')) h
   where h.type like 'delivery.%' or h.type in ('job.delivered', 'job.archived')),
  'delivery.status_changed, delivery.status_changed, job.delivered',
  'the dentist''s history holds the two steps and the delivery, not the change of method'
);

-- A job finished with no method chosen.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.finish('courier', 1);
select is(
  (select array[status::text, coalesce(method::text, 'none')] from tests.delivery('courier')),
  array['completed', 'none'], 'a job finished with no method chosen gets its record then'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'out_for_delivery')$$, tests.id('courier')
  )),
  'delivery_method_required', 'the method comes before a status that depends on it'
);
select is(
  tests.failure(format('select public.mark_delivered(%L)', tests.id('courier'))),
  'delivery_method_required', 'and before the delivery'
);
select lives_ok(
  format($$select public.mark_delivered(%L, 'courier')$$, tests.id('courier')),
  'the method can be given with the delivery'
);
select is(
  (select array[status::text, method::text] from tests.delivery('courier')),
  array['delivered', 'courier'], 'and is recorded'
);
select lives_ok(
  format($$select public.set_delivery_status(%L, p_status => 'completed')$$, tests.id('courier')),
  'a delivery marked by mistake is taken back by hand'
);
select is(
  (select array[status::text, coalesce(delivered_at::text, 'none'), coalesce(confirmed_by::text, 'none')]
   from tests.delivery('courier')),
  array['completed', 'none', 'none'], 'the time and the person go with it'
);
select is(
  (select count(*) from public.audit_log a
   where a.entity_type = 'deliveries' and a.entity_id = (select id from tests.delivery('courier'))),
  3::bigint, 'the audit log keeps every step: made, delivered, taken back'
);
select lives_ok(
  format('select public.mark_delivered(%L)', tests.id('courier')), 'delivered again'
);

-- ---------------------------------------------------------------------------------------
-- Archive and restore (SRS 13.3, 21.2; D18)
-- ---------------------------------------------------------------------------------------

select lives_ok(
  format('select public.archive_job(%L)', tests.id('courier')), 'a delivered job is archived'
);
select is(
  (select array[(archived_at is not null)::text, status::text] from tests.job('courier')),
  array['true', 'done'], 'it is marked as archived and keeps its status'
);
select is(tests.events('courier', 'job.archived'), 1::bigint, 'the history says so');
select is(
  tests.failure(format('select public.archive_job(%L)', tests.id('courier'))),
  'job_archived', 'an archived job is not archived twice'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_status => 'completed')$$, tests.id('courier')
  )),
  'job_archived', 'its delivery cannot be changed'
);
select is(
  tests.failure(format(
    $$select public.request_correction(%L, 'Rub smeta.', %L, 'phone')$$,
    tests.id('courier'), gen_random_uuid()
  )),
  'job_archived', 'and a correction cannot be asked for until it is restored (D18)'
);
select is(
  (select count(*) from public.job_stages where job_id = tests.id('courier')), 1::bigint,
  'everything of the job is still there'
);
select lives_ok(
  format('select public.restore_job(%L)', tests.id('courier')), 'the owner restores it'
);
select is(
  (select array[(archived_at is null)::text, status::text] from tests.job('courier')),
  array['true', 'done'], 'it is a finished job again'
);
select is(tests.events('courier', 'job.restored'), 1::bigint, 'the history says so');
select is(
  tests.failure(format('select public.restore_job(%L)', tests.id('courier'))),
  'job_not_archived', 'a job that is not archived cannot be restored'
);

-- An inquiry: not archived while open, archived once it is rejected.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'rejected', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Upit jedan', p_patient_name => $p$Pacijent Test$p$);
insert into tests.ids
select 'inquiry', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Upit dva', p_patient_name => $p$Pacijent Test$p$);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.reject_inquiry(tests.id('rejected'), 'Ne radimo taj rad.');
select is(
  tests.failure(format('select public.archive_job(%L)', tests.id('inquiry'))),
  'job_not_finished', 'an open inquiry is not archived'
);
select lives_ok(
  format('select public.archive_job(%L)', tests.id('rejected')),
  'a rejected inquiry is archived as it is'
);
select is(
  tests.failure(format(
    $$select public.set_delivery_status(%L, p_method => 'courier')$$, tests.id('inquiry')
  )),
  'job_not_open', 'an inquiry has no delivery'
);
select is(
  tests.failure(format('select public.archive_job(%L)', gen_random_uuid())),
  'job_not_found', 'a job that does not exist is not found'
);

-- ---------------------------------------------------------------------------------------
-- A correction after delivery (BUILD_PHASES 4.4, point 4; D18)
-- ---------------------------------------------------------------------------------------

select tests.finish('again', 1);
select public.mark_delivered(tests.id('again'), 'collection');
select tests.finish('declined', 1);
select public.mark_delivered(tests.id('declined'), 'owner_delivery');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'again request', public.request_correction(
  tests.id('again'), 'Rub smeta.', gen_random_uuid()
);
insert into tests.ids
select 'declined request', public.request_correction(
  tests.id('declined'), 'Boja je presvijetla.', gen_random_uuid()
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select array[(select status::text from tests.job('again')), d.status::text,
                tests.deliveries('again')::text]
   from tests.delivery('again') d),
  array['correction', 'delivered', '1'],
  'a request alone changes nothing about the delivery'
);
select is(
  tests.failure(format('select public.mark_delivered(%L)', tests.id('again'))),
  'job_not_finished', 'a job in correction is not delivered'
);
select public.resolve_correction(
  tests.id('again request'), 'return',
  p_stage_id => tests.stage_id('again', 1), p_instruction => 'Stanjite rub.'
);
select is(
  (select status::text from tests.job('again')), 'started', 'the job is in production again'
);
select is(tests.deliveries('again'), 2::bigint, 'a new delivery record was started');
select is(
  (select array[status::text, method::text, (delivered_at is not null)::text]
   from public.deliveries where job_id = tests.id('again') and not is_current),
  array['delivered', 'collection', 'true'], 'the old one stays as it was'
);
select is(
  (select array[status::text, method::text] from tests.delivery('again')),
  array['waiting', 'collection'], 'the new one waits for production and keeps the method'
);
select tests.finish('again', 1);
select is(
  (select status::text from tests.delivery('again')), 'completed',
  'when the job is finished again, so is the new record'
);
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a4', 'job_completed', 'again'), 2::bigint,
  'and the dentist is told again'
);
select lives_ok(
  format('select public.mark_delivered(%L)', tests.id('again')), 'it is delivered a second time'
);
select is(
  (select count(*) from public.deliveries
   where job_id = tests.id('again') and status = 'delivered'),
  2::bigint, 'both deliveries are on record'
);

select public.resolve_correction(
  tests.id('declined request'), 'decline', 'Boja odgovara ključu boja.'
);
select is(
  (select array[(select status::text from tests.job('declined')), d.status::text,
                tests.deliveries('declined')::text]
   from tests.delivery('declined') d),
  array['done', 'delivered', '1'],
  'a declined correction leaves the job delivered, with its one record'
);

-- ---------------------------------------------------------------------------------------
-- The deadline check (SRS 15.4)
-- ---------------------------------------------------------------------------------------

-- 'near' is due tomorrow, 'far' in ten days, 'late' was due yesterday, 'finished late' was
-- due yesterday and is finished, 'no date' has no deadline.
insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000f1',
  p_expected_date => tests.today() + v.days, p_patient_name => $p$Pacijent Test$p$
)
from (values ('near', 1), ('far', 10), ('late', 0), ('finished late', 0), ('no date', null))
  as v (label, days);

-- A deadline in the past cannot be typed in, so the two late jobs are moved there.
reset role;
update public.jobs set expected_date = tests.today() - 1
where id in (tests.id('late'), tests.id('finished late'));
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.finish('finished late', 1);

select is(public.run_deadline_check(), 2, 'the check finds the job that is near and the one that is late');
select is(
  (select array[
    tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_approaching', 'near'),
    tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_overdue', 'late'),
    (select count(*) from public.notifications
     where type like 'job_deadline%'
       and job_id in (tests.id('far'), tests.id('finished late'), tests.id('no date')))
  ]),
  array[1, 1, 0]::bigint[],
  'the owner gets one notice for each; none for a far, a finished or an undated job'
);
select is(
  (select payload from public.notifications
   where type = 'job_deadline_overdue' and job_id = tests.id('late')),
  jsonb_build_object(
    'number', (select number from tests.job('late')), 'deadline', tests.today() - 1
  ),
  'the notice names the job and the date, nothing else'
);
select is(public.run_deadline_check(), 0, 'the next run finds nothing new');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_overdue', 'late'), 1::bigint,
  'a late job is not announced every day'
);

-- The owner moves the deadline: the check starts again for that job.
select public.update_job(
  tests.id('near'), '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e2', p_expected_date => tests.today() + 2, p_priority => 'normal', p_patient_name => $p$Pacijent Test$p$
);
select is(public.run_deadline_check(), 1, 'a changed deadline is checked from the start');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_approaching', 'near'),
  2::bigint, 'the owner is warned about the new date'
);
select public.update_job(
  tests.id('near'), '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e2', p_expected_date => tests.today() + 2, p_priority => 'normal',
  p_description => 'Udlaga, gornja', p_patient_name => $p$Pacijent Test$p$
);
select is(public.run_deadline_check(), 0, 'a change that leaves the deadline alone does not');

-- The warning period is adjustable.
select is(
  tests.failure('select public.set_deadline_warning_days(31)'), 'warning_days_invalid',
  'the warning period is 30 days at most'
);
select is(
  tests.failure('select public.set_deadline_warning_days(-1)'), 'warning_days_invalid',
  'and not negative'
);
select lives_ok('select public.set_deadline_warning_days(10)', 'the owner sets it to ten days');
select is(public.run_deadline_check(), 1, 'the job due in ten days is now near');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_approaching', 'far'),
  1::bigint, 'and the owner is told'
);
select public.set_deadline_warning_days(2);

-- A job that was near becomes late: one more notice, of the other kind.
reset role;
update public.jobs set expected_date = tests.today() - 3 where id = tests.id('far');
select is(
  (select count(*) from public.deadline_notices where job_id = tests.id('far')), 0::bigint,
  'a new deadline removes what was noted for the old one'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(public.run_deadline_check(), 1, 'the job is late now');
select is(
  tests.notices('00000000-0000-0000-0000-0000000000a1', 'job_deadline_overdue', 'far'), 1::bigint,
  'the owner is told that it is late'
);

-- ---------------------------------------------------------------------------------------
-- The owner's list and the search (SRS 17, 21.1)
-- ---------------------------------------------------------------------------------------

-- Clinic B: 'patient' (urgent, two stages, with a patient and a LOT), 'caps' (the same
-- stages written differently, due in five days).
insert into tests.ids
select 'patient', public.create_job(
  '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f2',
  p_description => 'Most 14-16, cirkonij', p_priority => 'urgent',
  p_patient_name => 'Živković Ana', p_patient_reference => 'KARTON-77'
);
insert into tests.ids
select 'caps', public.create_job(
  '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f3',
  p_expected_date => tests.today() + 5, p_priority => 'high', p_patient_name => $p$Pacijent Test$p$
);

insert into tests.ids select 'material', public.create_material('Cirkonij blok', 'g');
insert into tests.ids
select 'lot', received_lot_id
from public.receive_material(tests.id('material'), 'ŠĆ-2026/14', 100, null, 'Dobavljač Test', 2,
                             current_date - 1);

-- Ana takes the first stage of 'patient', uses the LOT and hands the second to herself.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('patient', 1));
select public.complete_stage(
  tests.stage_id('patient', 1), 'Gotovo.', gen_random_uuid(),
  p_next_assignee_id => '00000000-0000-0000-0000-0000000000a2',
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.id('lot'), 'quantity', 1))
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.finish('caps', 1);

select is(tests.found('zivkovic'), 'patient', '"zivkovic" finds the patient Živković');
select is(tests.found('  ANA   živković '), 'patient', 'words in any order, in any case');
select is(tests.found('zivkovic boris'), '', 'every word has to be found');
select is(tests.found('karton-77'), 'patient', 'the patient reference');
select is(tests.found('most 14'), 'patient', 'the description of the job');
select is(tests.found('culjak'), 'patient, caps', 'the clinic, without its marks');
select is(tests.found('ĐURĐA znidaric'), 'patient, caps', 'the dentist');
select is(tests.found('udlaga'), 'near, far, late, finished late, no date', 'the type of work');
select is(tests.found('sc-2026/14'), 'patient', 'the LOT used on the job');
select is(
  tests.found((select number from tests.job('caps'))), 'caps', 'the number of the job'
);
select is(tests.found('%'), '', 'a percent sign is a character, not "anything"');
select is(tests.found('_'), '', 'and so is an underscore');
select is(
  tests.found(to_char(tests.today() + 5, 'DD.MM.YYYY.')), 'caps', 'a date finds the deadline'
);
select is(
  (select count(*) from public.owner_jobs(
     p_scope => 'all', p_query => to_char(tests.today(), 'FMDD.FMMM.YYYY'), p_limit => 500
   )),
  (select count(*) from public.jobs),
  'and the day a job was received; the last full stop and leading zeros are optional'
);
select is(tests.found('31.02.2026.'), '', 'a date that does not exist finds nothing');

select is(
  tests.found(null, 'active'),
  'ship, courier, again, declined, near, far, late, finished late, no date, patient, caps',
  'the list of jobs leaves out the inquiry and what is archived'
);
select is(tests.found(null, 'open'),
  'ship, courier, again, declined, inquiry, near, far, late, finished late, no date, patient, caps',
  'the boards also hold the open inquiry');
select is(tests.found(null, 'archived'), 'rejected', 'the archive holds what was archived');
select is(tests.found('upit jedan', 'all'), 'rejected', 'a closed job is still found (D10)');

select is(
  (select string_agg(i.label, ', ' order by o.position)
   from (
     select j.id, row_number() over () as position from public.owner_jobs(p_limit => 3) j
   ) o
   join tests.ids i on i.id = o.id),
  'patient, caps, far',
  'the default order: urgent, then high, then the nearest deadline (SRS 14.3)'
);
select is(
  (select string_agg(i.label, ', ' order by o.position)
   from (
     select j.id, row_number() over () as position
     from public.owner_jobs(p_sort => 'deadline', p_descending => true, p_limit => 2) j
   ) o
   join tests.ids i on i.id = o.id),
  'caps, near', 'sorted by deadline, the furthest first, jobs without one last'
);
select is(
  (select array[count(*), min(total)] from public.owner_jobs(p_limit => 2, p_offset => 10)),
  array[1, 11]::bigint[], 'a page holds its rows and says how many there are in all'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_statuses => array['started', 'correction']::public.job_status[]) o
   join tests.ids i on i.id = o.id),
  'near, far, late, no date, patient, caps', 'filtered by status'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_clinic_id => '00000000-0000-0000-0000-0000000000c2') o
   join tests.ids i on i.id = o.id),
  'patient, caps', 'by clinic'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_work_type_id => '00000000-0000-0000-0000-0000000000e2',
                          p_priority => 'normal') o
   join tests.ids i on i.id = o.id),
  'near, far, late, finished late, no date', 'by type of work and priority'
);
select is(
  (select string_agg(i.label || ' ' || o.assignee_name, ', ')
   from public.owner_jobs(p_assignee_id => '00000000-0000-0000-0000-0000000000a2') o
   join tests.ids i on i.id = o.id),
  'patient Ana Test', 'by the employee who holds the current stage'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_due => 'overdue') o join tests.ids i on i.id = o.id),
  'far, late', 'late jobs: in production, past the deadline'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_due => 'soon') o join tests.ids i on i.id = o.id),
  'near', 'jobs whose deadline is within the warning period'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_due => 'none', p_work_type_id => '00000000-0000-0000-0000-0000000000e2') o
   join tests.ids i on i.id = o.id),
  'no date', 'jobs without a deadline'
);
select is(
  (select string_agg(i.label || ' ' || o.current_stage_name, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_stage_key => 'zavrsna obrada') o join tests.ids i on i.id = o.id),
  'patient Završna obrada, caps ZAVRŠNA   OBRADA',
  'by stage: the name counts without case, extra spaces and marks (D22)'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_delivery => 'waiting') o join tests.ids i on i.id = o.id),
  'finished late', 'finished jobs that wait to be delivered'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_delivery => 'delivered') o join tests.ids i on i.id = o.id),
  'ship, courier, again, declined', 'delivered jobs'
);
select is(
  (select count(*) from public.owner_jobs(p_completed_from => tests.today())),
  5::bigint, 'jobs finished since a day'
);
select is(
  (select string_agg(i.label, ', ' order by length(o.number), o.number)
   from public.owner_jobs(p_deadline_from => tests.today(), p_deadline_to => tests.today() + 6) o
   join tests.ids i on i.id = o.id),
  'near, caps', 'the calendar: deadlines between two days'
);
select is(
  (select array[o.status::text, o.delivery_status::text, o.delivery_method::text,
                o.clinic_name, o.dentist_name, o.work_type_name]
   from public.owner_jobs(p_query => (select number from tests.job('ship'))) o),
  array['done', 'delivered', 'collection', 'Ordinacija A', 'Doktor A', 'Krunica'],
  'a row carries what the table shows (SRS 17)'
);

-- ---------------------------------------------------------------------------------------
-- The dashboard (SRS 16.1)
-- ---------------------------------------------------------------------------------------

select is(
  (select array[d ->> 'active', d ->> 'inquiries', d ->> 'completed_this_month',
                d ->> 'overdue', d ->> 'soon', d ->> 'corrections', d ->> 'to_deliver',
                d ->> 'warning_days']
   from public.owner_dashboard() d),
  array['6', '1', '5', '2', '1', '0', '1', '2'],
  'active jobs, new inquiries, finished this month, late, near, corrections, to deliver'
);
select is(
  (select jsonb_agg(jsonb_build_array(s ->> 'key', s ->> 'count') order by s ->> 'key')
   from jsonb_array_elements(public.owner_dashboard() -> 'by_stage') s),
  '[["jedina", "4"], ["zavrsna obrada", "2"]]'::jsonb,
  'jobs by stage: two spellings of one name are one row (D22)'
);
select is(
  (select public.owner_dashboard() -> 'workload'),
  jsonb_build_array(jsonb_build_object(
    'id', '00000000-0000-0000-0000-0000000000a2', 'name', 'Ana Test', 'count', 1
  )),
  'the workload lists every employee with the stages they hold'
);

-- An unread message from a clinic.
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select public.send_external_comment(tests.id('patient'), 'Kada će biti gotovo?');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select public.owner_dashboard() ->> 'unread_conversations'), '1',
  'a conversation with something unread is counted'
);
select public.mark_external_comments_read(tests.id('patient'));
select is(
  (select public.owner_dashboard() ->> 'unread_conversations'), '0', 'until the owner reads it'
);
select ok(
  not (public.owner_dashboard()::text ~* 'price|cost|amount|eur|total'),
  'the dashboard holds no amount of money (SRS 16.2)'
);

select * from finish();
rollback;
