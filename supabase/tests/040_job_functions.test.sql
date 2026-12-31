-- Phase 2 behaviour: templates, job creation, numbering, stage editing, job changes.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(94);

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

-- The stages of a template or a job, in order, as one line of text.
create function tests.template_stages(p_template uuid) returns text
language sql stable
as $$
  select string_agg(s.name || ':' || s.kind, ' > ' order by s.sequence)
  from public.template_stages s where s.template_id = p_template
$$;

create function tests.job_stages(p_job uuid) returns text
language sql stable
as $$
  select string_agg(s.sequence || '.' || s.name || ':' || s.status, ' > ' order by s.round, s.sequence)
  from public.job_stages s where s.job_id = p_job
$$;

-- The number the next job will get. Nobody signed in can read the counter, so this runs
-- with the rights of the test's own database user.
create function tests.next_number() returns text
language sql stable security definer
set search_path = ''
as $$ select private.job_number(c.value + 1) from public.counters c where c.key = 'job' $$;

create table tests.expected (label text primary key, value text);
grant all on tests.expected to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true),
  ('00000000-0000-0000-0000-0000000000c3', 'Ordinacija Zatvorena', false);

insert into public.dentists (id, clinic_id, full_name, is_active) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A', true),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B', true),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor A Bivsi', false),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000c1', 'Doktor A Drugi', true),
  ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000c3', 'Doktor Zatvorene', true);

insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Stara vrsta rada', false),
  ('00000000-0000-0000-0000-0000000000e3', 'Most', true);

-- A template that could not be made through the editor: no stages at all.
insert into public.production_templates (id, name) values
  ('00000000-0000-0000-0000-0000000000f9', 'Prazan predlozak');

-- ---------------------------------------------------------------------------------------
-- Job numbers
-- ---------------------------------------------------------------------------------------

select is(private.job_number(1), 'JOB-0001', 'numbering: four digits');
select is(private.job_number(9999), 'JOB-9999', 'numbering: the last four-digit number');
select is(private.job_number(10000), 'JOB-10000', 'numbering: grows past 9999 without being cut');
select throws_ok(
  $$ select private.next_counter('nema_takvog', private.only_laboratory()) $$,
  'P0001', 'counter_missing', 'numbering: an unknown series is an error, not a silent start'
);

-- ---------------------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select 'crown', public.save_template(
  null, '  Krunica  ', '  Jedna krunica  ',
  '[{"name": " Priprema "}, {"name": "Dizajn", "description": "CAD"},
    {"name": "Izrada", "kind": "production"}, {"name": "Kontrola"}]'
);

select is(
  (select name || '|' || description || '|' || is_active from public.production_templates
   where id = tests.id('crown')),
  'Krunica|Jedna krunica|true',
  'template: created, with name and description trimmed'
);
select is(
  tests.template_stages(tests.id('crown')),
  'Priprema:production > Dizajn:production > Izrada:production > Kontrola:production',
  'template: stages are saved in the order given; a stage is a production stage by default'
);
select is(
  (select description from public.template_stages
   where template_id = tests.id('crown') and sequence = 2),
  'CAD',
  'template: a stage keeps its description'
);

insert into tests.ids (label, id)
select 'allon4', public.save_template(
  null, 'All-on-4', null,
  '[{"name": "Odobrenje prototipa", "kind": "prototype_approval"}, {"name": "Zavrsna izrada"}]'
);
select is(
  tests.template_stages(tests.id('allon4')),
  'Odobrenje prototipa:prototype_approval > Zavrsna izrada:production',
  'template: a stage can be a prototype approval (D14)'
);

select throws_ok(
  $$ select public.save_template(null, 'krunica', null, '[{"name": "X"}]') $$,
  'P0001', 'name_taken', 'template: a second template with the same name is refused, whatever its capitals'
);
select throws_ok(
  $$ select public.save_template(null, '   ', null, '[{"name": "X"}]') $$,
  'P0001', 'name_required', 'template: needs a name'
);
select throws_ok(
  $$ select public.save_template(null, 'Bez faza', null, '[]') $$,
  'P0001', 'stages_required', 'template: needs at least one stage'
);
select throws_ok(
  $$ select public.save_template(null, 'Kriva lista', null, '{"name": "X"}') $$,
  'P0001', 'stages_invalid', 'template: the stage list must be a list'
);
select throws_ok(
  $$ select public.save_template(null, 'Faza bez imena', null, '[{"name": "X"}, {"name": "  "}]') $$,
  'P0001', 'stage_name_required', 'template: every stage needs a name'
);
select throws_ok(
  $$ select public.save_template(null, 'Kriva vrsta', null, '[{"name": "X", "kind": "magic"}]') $$,
  'P0001', 'stage_kind_invalid', 'template: an unknown stage kind is refused'
);
select throws_ok(
  format(
    $$ select public.save_template(null, 'Previse faza', null, %L) $$,
    (select jsonb_agg(jsonb_build_object('name', 'Faza ' || n)) from generate_series(1, 51) n)
  ),
  'P0001', 'too_many_stages', 'template: more than 50 stages is refused'
);
select throws_ok(
  $$ select public.save_template('00000000-0000-0000-0000-00000000dead', 'Nepostojeci', null, '[{"name": "X"}]') $$,
  'P0001', 'template_not_found', 'template: saving one that does not exist is an error'
);
select is(
  (select count(*) from public.production_templates),
  3::bigint,
  'template: none of the refused attempts left anything behind'
);

insert into tests.ids (label, id)
select 'crown_copy', public.duplicate_template(tests.id('crown'), 'Krunica (kopija)');
select is(
  tests.template_stages(tests.id('crown_copy')),
  tests.template_stages(tests.id('crown')),
  'template: a duplicate has the same stages'
);
select is(
  (select description from public.production_templates where id = tests.id('crown_copy')),
  'Jedna krunica',
  'template: and the same description'
);
select throws_ok(
  $$ select public.duplicate_template(tests.id('crown'), 'KRUNICA (KOPIJA)') $$,
  'P0001', 'name_taken', 'template: a duplicate needs a free name'
);
select throws_ok(
  $$ select public.duplicate_template('00000000-0000-0000-0000-00000000dead', 'Kopija nicega') $$,
  'P0001', 'template_not_found', 'template: duplicating one that does not exist is an error'
);

select lives_ok(
  $$ select public.save_template(
       tests.id('crown_copy'), 'Krunica brza', null,
       '[{"name": "Izrada"}, {"name": "Priprema"}]') $$,
  'template: an existing one can be renamed and its stages replaced'
);
select is(
  (select name || '|' || coalesce(description, '-') from public.production_templates
   where id = tests.id('crown_copy')) || '|' || tests.template_stages(tests.id('crown_copy')),
  'Krunica brza|-|Izrada:production > Priprema:production',
  'template: stages removed, reordered and the description cleared'
);
select is(
  tests.template_stages(tests.id('crown')),
  'Priprema:production > Dizajn:production > Izrada:production > Kontrola:production',
  'template: changing the duplicate left the original alone'
);

-- ---------------------------------------------------------------------------------------
-- Creating a job (Method B)
-- ---------------------------------------------------------------------------------------

insert into tests.expected values ('first', tests.next_number());

insert into tests.ids (label, id)
select 'job1', public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', tests.id('crown'),
  '  Krunica 16  ', '  Paziti na boju A2  ', '2027-01-20', '2027-01-18', 'high',
  '  Pacijent Probni  ', '  REF-17  ', '  Opis slucaja  '
);

select is(
  (select number from public.jobs where id = tests.id('job1')),
  (select value from tests.expected where label = 'first'),
  'create: the job gets the next number'
);
select is(
  (select status::text || '|' || priority::text || '|' || description || '|' || current_stage_name
   from public.jobs where id = tests.id('job1')),
  'started|high|Krunica 16|Priprema',
  'create: the job is started at once and names its first stage'
);
select is(
  (select received_date from public.jobs where id = tests.id('job1')),
  (now() at time zone 'Europe/Zagreb')::date,
  'create: received today, by the calendar in Zagreb'
);
select is(
  (select requested_date::text || '|' || expected_date::text || '|' || deadline::text
   from public.jobs where id = tests.id('job1')),
  '2027-01-20|2027-01-18|2027-01-18',
  'create: the deadline is the expected date when there is one (D12)'
);
select is(
  (select created_by from public.jobs where id = tests.id('job1')),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'create: records who created the job'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:available > 2.Dizajn:pending > 3.Izrada:pending > 4.Kontrola:pending',
  'create: the stages are copied and the first one is active immediately'
);
select is(
  (select count(*) from public.job_stages
   where job_id = tests.id('job1') and (assignee_id is not null or started_at is not null)),
  0::bigint,
  'create: nobody is assigned and nothing has started'
);
select is(
  (select patient_name || '|' || patient_reference || '|' || case_description
   from public.job_patient_data where job_id = tests.id('job1')),
  'Pacijent Probni|REF-17|Opis slucaja',
  'create: patient data is stored apart from the job'
);
select is(
  (select instruction from public.job_lab_instructions where job_id = tests.id('job1')),
  'Paziti na boju A2',
  'create: the instruction for the laboratory is stored apart from the job'
);
select is(
  (select type || '|' || visible_to_employees || '|' || visible_to_dentist || '|' || (details ->> 'number')
   from public.job_events where job_id = tests.id('job1')),
  'job.created|true|true|' || (select value from tests.expected where label = 'first'),
  'create: the history starts with "job created"'
);
select is(
  (select actor_id from public.job_events where job_id = tests.id('job1')),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'create: the history names who did it'
);

reset role;
select is(
  (select count(*) from public.audit_log
   where action = 'job.created' and actor_id = '00000000-0000-0000-0000-0000000000a1'
     and entity_type in ('jobs', 'job_patient_data', 'job_lab_instructions', 'job_stages')),
  7::bigint,
  'create: the audit log has the job, its patient data, its instruction and its four stages'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select 'job2', public.create_job(
  '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
  '00000000-0000-0000-0000-0000000000e1', tests.id('allon4'), p_patient_name => $p$Pacijent Test$p$
);
select is(
  (select priority::text || '|' || coalesce(description, '-') || '|' || coalesce(deadline::text, '-')
   from public.jobs where id = tests.id('job2')),
  'normal|-|-',
  'create: only clinic, dentist, work type and template are required'
);
select is(
  tests.job_stages(tests.id('job2')),
  '1.Odobrenje prototipa:awaiting_owner > 2.Zavrsna izrada:pending',
  'create: a first stage that is a prototype approval waits for the owner, not for an employee'
);
select is(
  (select coalesce(patient_name, '-') || coalesce(patient_reference, '-') || coalesce(case_description, '-')
   from public.job_patient_data where job_id = tests.id('job2')),
  'Pacijent Test--',
  'create: of a patient only the name is required'
);

-- Refusals. None of them may use up a number.
insert into tests.expected values ('before_refusals', tests.next_number());

-- A job always has a patient (the owner, 2026-12-30).
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown')) $$,
  'P0001', 'patient_required', 'create: a job without the name of a patient is refused'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), p_patient_name => '   ',
       p_patient_reference => 'K-1') $$,
  'P0001', 'patient_required', 'create: a reference does not stand in for the name'
);

select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000d5',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'clinic_not_found', 'create: a deactivated clinic is refused'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d2',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'dentist_not_found', 'create: a dentist of another clinic is refused'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d3',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'dentist_not_found', 'create: a deactivated dentist is refused'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e2', tests.id('crown'), p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'work_type_not_found', 'create: a deactivated work type is refused'
);
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f9', p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'template_empty', 'create: a template without stages is refused'
);
update public.production_templates set is_active = false where id = tests.id('crown_copy');
select throws_ok(
  $$ select public.create_job(
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', tests.id('crown_copy'), p_patient_name => $p$Pacijent Test$p$) $$,
  'P0001', 'template_not_found', 'create: a deactivated template is refused'
);
-- This one fails after the number was taken: the text is longer than the column allows.
select throws_ok(
  format(
    $$ select public.create_job(
         '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
         '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), %L, p_patient_name => $p$Pacijent Test$p$) $$,
    repeat('x', 4001)
  ),
  '23514', null, 'create: a description that is too long is refused'
);
select is(
  tests.next_number(),
  (select value from tests.expected where label = 'before_refusals'),
  'create: a refused job does not use up a number, even when it failed half way'
);

-- Twenty jobs in a row.
insert into tests.expected values ('before_twenty', tests.next_number());
insert into tests.ids (label, id)
select 'bulk' || n, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', tests.id('crown'), p_patient_name => $p$Pacijent Test$p$
)
from generate_series(1, 20) n;

select is(
  (select count(distinct j.number) from public.jobs j join tests.ids i on i.id = j.id
   where i.label like 'bulk%'),
  20::bigint,
  'numbering: twenty jobs get twenty different numbers'
);
select is(
  (select max(substring(j.number from 5)::bigint) - min(substring(j.number from 5)::bigint)
   from public.jobs j join tests.ids i on i.id = j.id where i.label like 'bulk%'),
  19::bigint,
  'numbering: and they are consecutive, with no gap'
);
select is(
  (select min(j.number) from public.jobs j join tests.ids i on i.id = j.id where i.label like 'bulk%'),
  (select value from tests.expected where label = 'before_twenty'),
  'numbering: starting right after the previous job'
);

-- ---------------------------------------------------------------------------------------
-- A template and the jobs made from it do not affect each other
-- ---------------------------------------------------------------------------------------

select lives_ok(
  $$ select public.save_template(
       tests.id('crown'), 'Krunica nova', null,
       '[{"name": "Sasvim druga faza"}]') $$,
  'independence: the template is changed completely'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:available > 2.Dizajn:pending > 3.Izrada:pending > 4.Kontrola:pending',
  'independence: the job made from it earlier keeps its own stages'
);

select lives_ok(
  $$ select public.save_job_stages(
       tests.id('job1'),
       '[{"name": "Kontrola"}, {"name": "Poliranje", "description": "Rucno"},
         {"name": "Odobrenje", "kind": "prototype_approval"}]') $$,
  'job stages: the stages that have not started can be replaced'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:available > 2.Kontrola:pending > 3.Poliranje:pending > 4.Odobrenje:pending',
  'job stages: removed, reordered and added; the active stage is untouched'
);
select is(
  (select kind::text || '|' || coalesce(description, '-') from public.job_stages
   where job_id = tests.id('job1') and sequence = 4),
  'prototype_approval|-',
  'job stages: a new stage can be a prototype approval'
);
select is(
  tests.template_stages(tests.id('crown')),
  'Sasvim druga faza:production',
  'independence: changing the job did not change the template'
);
select is(
  (select current_stage_name from public.jobs where id = tests.id('job1')),
  'Priprema',
  'job stages: the current stage is still the same'
);
select is(
  (select type || '|' || visible_to_employees || '|' || visible_to_dentist || '|' || (details ->> 'pending')
   from public.job_events where job_id = tests.id('job1') and type = 'job.stages_changed'),
  'job.stages_changed|true|false|3',
  'job stages: the change is in the history, for the laboratory only'
);

select lives_ok(
  $$ select public.save_job_stages(tests.id('job1'), '[]') $$,
  'job stages: all remaining stages can be removed'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:available',
  'job stages: the job then ends with its active stage'
);
select lives_ok(
  $$ select public.save_job_stages(tests.id('job1'), '[{"name": "Izrada"}, {"name": "Kontrola"}]') $$,
  'job stages: and stages can be added again'
);

select throws_ok(
  $$ select public.save_job_stages(tests.id('job1'), '[{"name": ""}]') $$,
  'P0001', 'stage_name_required', 'job stages: every stage needs a name'
);
select throws_ok(
  $$ select public.save_job_stages(tests.id('job1'), 'null') $$,
  'P0001', 'stages_invalid', 'job stages: the list must be a list'
);
select throws_ok(
  $$ select public.save_job_stages('00000000-0000-0000-0000-00000000dead', '[]') $$,
  'P0001', 'job_not_found', 'job stages: an unknown job is an error'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:available > 2.Izrada:pending > 3.Kontrola:pending',
  'job stages: a refused change leaves the stages as they were'
);

-- A stage that has started is out of reach of the editor.
reset role;
update public.job_stages set status = 'completed', completed_at = now()
  where job_id = tests.id('job1') and sequence = 1;
-- (A stage in progress has somebody working on it: a constraint since Phase 5.)
update public.job_stages
  set status = 'in_progress', started_at = now(),
      assignee_id = '00000000-0000-0000-0000-0000000000a1'
  where job_id = tests.id('job1') and sequence = 2;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select lives_ok(
  $$ select public.save_job_stages(tests.id('job1'), '[{"name": "Zavrsna kontrola"}]') $$,
  'job stages: editing while the second stage is being worked on'
);
select is(
  tests.job_stages(tests.id('job1')),
  '1.Priprema:completed > 2.Izrada:in_progress > 3.Zavrsna kontrola:pending',
  'job stages: finished and running stages stay; new ones follow them'
);

-- ---------------------------------------------------------------------------------------
-- Changing a job
-- ---------------------------------------------------------------------------------------

select lives_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', 'Most 14-16', 'Nova uputa',
       '2027-02-01', null, 'urgent', 'Pacijent Drugi', null, '   ') $$,
  'update: the owner changes the details of a job'
);
select is(
  (select dentist_id::text || '|' || work_type_id::text || '|' || description || '|' || priority::text
     || '|' || requested_date::text || '|' || coalesce(expected_date::text, '-') || '|' || deadline::text
   from public.jobs where id = tests.id('job1')),
  '00000000-0000-0000-0000-0000000000d4|00000000-0000-0000-0000-0000000000e3|Most 14-16|urgent|2027-02-01|-|2027-02-01',
  'update: saved; without an expected date the deadline is the requested date (D12)'
);
select is(
  (select patient_name || '|' || coalesce(patient_reference, '-') || '|' || coalesce(case_description, '-')
   from public.job_patient_data where job_id = tests.id('job1')),
  'Pacijent Drugi|-|-',
  'update: patient data saved; emptied fields become empty, not blank text'
);
select is(
  (select instruction from public.job_lab_instructions where job_id = tests.id('job1')),
  'Nova uputa',
  'update: lab instruction saved'
);
select is(
  (select (details -> 'fields')::text || '|' || visible_to_employees || '|' || visible_to_dentist
   from public.job_events where job_id = tests.id('job1') and type = 'job.updated'),
  '["dentist", "work_type", "description", "lab_instruction", "requested_date", "expected_date", "priority"]|true|false',
  'update: the history lists what changed, for the laboratory'
);
select is(
  (select visible_to_employees::text || '|' || visible_to_dentist::text || '|' || details::text
   from public.job_events where job_id = tests.id('job1') and type = 'job.patient_updated'),
  'false|false|{}',
  'update: a change of patient data is a separate entry that only the owner sees, without the data'
);
select is(
  (select status::text || '|' || current_stage_name from public.jobs where id = tests.id('job1')),
  'started|Priprema',
  'update: status and stage are not touched'
);

insert into tests.expected
select 'events_before_noop', count(*)::text from public.job_events where job_id = tests.id('job1');
select lives_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', ' Most 14-16 ', 'Nova uputa',
       '2027-02-01', null, 'urgent', 'Pacijent Drugi', '', null) $$,
  'update: saving without a real change is allowed'
);
select is(
  (select count(*)::text from public.job_events where job_id = tests.id('job1')),
  (select value from tests.expected where label = 'events_before_noop'),
  'update: and writes nothing to the history'
);

select throws_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', 'Most 14-16', 'Nova uputa',
       '2027-02-01', null, 'urgent', null, null, null) $$,
  'P0001', 'patient_required', 'update: the name of the patient cannot be taken off a job'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d2',
       '00000000-0000-0000-0000-0000000000e3', null, null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'dentist_not_found', 'update: a dentist of another clinic is refused'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d3',
       '00000000-0000-0000-0000-0000000000e3', null, null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'dentist_not_found', 'update: a deactivated dentist cannot be put on a job'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e2', null, null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'work_type_not_found', 'update: a deactivated work type cannot be put on a job'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', null, null, null, null, null, $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'priority_required', 'update: a job always has a priority'
);
select throws_ok(
  $$ select public.update_job(
       '00000000-0000-0000-0000-00000000dead', '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', null, null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'job_not_found', 'update: an unknown job is an error'
);

-- What a job already uses stays usable on it after being deactivated.
reset role;
update public.work_types set is_active = false where id = '00000000-0000-0000-0000-0000000000e3';
update public.dentists set is_active = false where id = '00000000-0000-0000-0000-0000000000d4';
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ select public.update_job(
       tests.id('job1'), '00000000-0000-0000-0000-0000000000d4',
       '00000000-0000-0000-0000-0000000000e3', 'Most 14-16', 'Nova uputa',
       '2027-02-01', '2027-01-30', 'urgent', 'Pacijent Drugi', null, null) $$,
  'update: a job keeps its dentist and work type after they were deactivated'
);

-- Jobs that are finished, archived or cancelled.
reset role;
update public.jobs set status = 'done', completed_at = now() where id = tests.id('bulk1');
update public.jobs set status = 'done', completed_at = now(), archived_at = now()
  where id = tests.id('bulk2');
update public.jobs set closed_reason = 'cancelled', closed_at = now() where id = tests.id('bulk3');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  $$ select public.save_job_stages(tests.id('bulk1'), '[{"name": "X"}]') $$,
  'P0001', 'job_not_editable', 'job stages: a finished job has no stages left to edit'
);
select throws_ok(
  $$ select public.save_job_stages(tests.id('bulk3'), '[{"name": "X"}]') $$,
  'P0001', 'job_not_editable', 'job stages: nor has a cancelled one'
);
select lives_ok(
  $$ select public.update_job(
       tests.id('bulk1'), '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', 'Ispravak opisa', null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'update: the details of a finished job can still be corrected'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('bulk2'), '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', 'X', null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'job_closed', 'update: an archived job is not changed'
);
select throws_ok(
  $$ select public.update_job(
       tests.id('bulk3'), '00000000-0000-0000-0000-0000000000d1',
       '00000000-0000-0000-0000-0000000000e1', 'X', null, null, null, 'normal', $p$Pacijent Test$p$, null, null) $$,
  'P0001', 'job_closed', 'update: a cancelled job is not changed'
);

-- ---------------------------------------------------------------------------------------
-- Default order of a job list (SRS 14.3)
-- ---------------------------------------------------------------------------------------

select public.update_job(
  tests.id('bulk4'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P1', null, '2027-03-10', null, 'urgent', $p$Pacijent Test$p$, null, null);
select public.update_job(
  tests.id('bulk5'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P2', null, null, null, 'urgent', $p$Pacijent Test$p$, null, null);
select public.update_job(
  tests.id('bulk6'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P3', null, '2027-03-05', null, 'urgent', $p$Pacijent Test$p$, null, null);
select public.update_job(
  tests.id('bulk7'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P4', null, '2027-03-01', null, 'high', $p$Pacijent Test$p$, null, null);
select public.update_job(
  tests.id('bulk8'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P5', null, '2027-02-01', '2027-03-20', 'normal', $p$Pacijent Test$p$, null, null);
select public.update_job(
  tests.id('bulk9'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
  'P6', null, '2027-03-15', null, 'normal', $p$Pacijent Test$p$, null, null);

select is(
  (select string_agg(j.description, ' ' order by j.priority desc, j.deadline asc nulls last, j.created_at)
   from public.jobs j join tests.ids i on i.id = j.id
   where i.label in ('bulk4', 'bulk5', 'bulk6', 'bulk7', 'bulk8', 'bulk9')),
  'P3 P1 P2 P4 P6 P5',
  'order: urgent, then high, then normal; nearest deadline first; no deadline last in its priority'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- The same rules for everyone, enforced by the tables themselves
-- ---------------------------------------------------------------------------------------

select throws_ok(
  $$ insert into public.jobs (number, clinic_id, dentist_id, work_type_id, status)
     values ('POSAO-1', '00000000-0000-0000-0000-0000000000c1',
             '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1',
             'started') $$,
  '23514', null, 'a job number always has the form JOB-0001'
);
select throws_ok(
  $$ update public.jobs set closed_at = now() where id = tests.id('bulk10') $$,
  '23514', null, 'a job cannot be closed without a reason'
);
select throws_ok(
  $$ insert into public.work_types (name) values ('KRUNICA') $$,
  '23505', null, 'two work types cannot share a name, whatever their capitals'
);

select * from finish();
rollback;
