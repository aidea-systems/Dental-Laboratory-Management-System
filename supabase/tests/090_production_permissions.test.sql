-- Phase 5 permissions: the assignment history, the quick phrases and the production
-- functions, for every role and account status. Plain SQL only (no psql commands): the
-- file also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(86);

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

-- The id of a stage, whoever asks (a role that cannot read stages still has to name one).
create function tests.stage_id(p_label text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
$$;

create function tests.assignments(p_label text) returns bigint
language sql stable security definer
as $$ select count(*) from public.stage_assignments where job_id = tests.id(p_label) $$;

create function tests.phrase(p_label text) returns public.note_phrases
language sql stable security definer
as $$ select p from public.note_phrases p where p.id = tests.id(p_label) $$;

-- Every production function refuses the caller. One row per function: its name and the
-- error it gave ('' when it did not refuse).
create function tests.refusals() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('take_stage', format('select * from public.take_stage(%L)', tests.stage_id('free', 1))),
      ('take_over_stage',
       format('select public.take_over_stage(%L, %L)', tests.stage_id('busy', 1), 'Razlog')),
      ('complete_stage',
       format(
         'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
         tests.stage_id('busy', 1), 'Napomena', gen_random_uuid()
       )),
      ('reassign_stage',
       format(
         'select public.reassign_stage(%L, %L)',
         tests.stage_id('free', 1), '00000000-0000-0000-0000-0000000000a2'
       ))
    ) as c (name, sql)
  loop
    begin
      execute v_call.sql;
      name := v_call.name;
      refused := '';
    exception when others then
      name := v_call.name;
      refused := sqlstate;
    end;
    return next;
  end loop;
end
$$;

-- a1 owner, a2 Ana and a3 Boris (employees), a7 an employee whose account was switched
-- off, a4 a dentist, a8 the accountant, a9 an account still waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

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
  ('00000000-0000-0000-0000-0000000000f1', 'Dvije faze', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');

-- 'free': the first stage waits. 'busy': Ana works on the first stage. 'done': a finished
-- job that Ana made alone.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', v.template::uuid, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('free', '00000000-0000-0000-0000-0000000000f1'),
  ('busy', '00000000-0000-0000-0000-0000000000f1'),
  ('done', '00000000-0000-0000-0000-0000000000f3')
) as v (label, template);

insert into public.note_phrases (body) values ('Sve u redu.'), ('Stara napomena');
update public.note_phrases set is_active = false where body = 'Stara napomena';
insert into tests.ids (label, id)
select case body when 'Sve u redu.' then 'phrase' else 'old phrase' end, id
from public.note_phrases
where body in ('Sve u redu.', 'Stara napomena');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('busy', 1));
select public.take_stage(tests.stage_id('done', 1));
select public.complete_stage(
  tests.stage_id('done', 1), 'Gotovo.', '00000000-0000-0000-0000-000000000b01',
  p_materials => jsonb_build_array()
);

reset role;

select is(tests.assignments('busy'), 1::bigint, 'fixture: the job in production has an assignment');
select is(tests.assignments('done'), 1::bigint, 'fixture: the finished job has one too');

-- ---------------------------------------------------------------------------------------
-- Not signed in: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok(
  'select count(*) from public.stage_assignments', '42501', null,
  'anon: stage_assignments denied'
);
select throws_ok(
  'select count(*) from public.note_phrases', '42501', null, 'anon: note_phrases denied'
);
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'anon: no production function can be called'
);
select throws_ok(
  'select count(*) from public.production_staff()', '42501', null, 'anon: no staff names'
);
select throws_ok(
  format('select count(*) from public.job_names(array[%L]::uuid[])', tests.id('busy')),
  '42501', null, 'anon: no clinic names'
);
select throws_ok(
  'select count(*) from public.my_activity()', '42501', null, 'anon: no activity'
);

-- ---------------------------------------------------------------------------------------
-- The owner
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(
  (select count(*) from public.stage_assignments where job_id = tests.id('busy')), 1::bigint,
  'owner: reads the assignment history of a job in production'
);
select is(
  (select count(*) from public.stage_assignments where job_id = tests.id('done')), 1::bigint,
  'owner: and of a finished job'
);
select throws_ok(
  format(
    $$insert into public.stage_assignments (job_id, stage_id, kind, to_profile_id)
      values (%L, %L, 'assigned', '00000000-0000-0000-0000-0000000000a3')$$,
    tests.id('free'), tests.stage_id('free', 1)
  ),
  '42501', null, 'owner: cannot write the assignment history by hand'
);
select throws_ok(
  $$update public.stage_assignments set reason = 'Prepravljeno'$$,
  '42501', null, 'owner: cannot change it'
);
select throws_ok(
  'delete from public.stage_assignments', '42501', null, 'owner: cannot delete it'
);

select is(
  (select count(*) from public.note_phrases
   where id in (tests.id('phrase'), tests.id('old phrase'))),
  2::bigint, 'owner: reads every phrase, also the ones out of use'
);
select lives_ok(
  $$insert into public.note_phrases (body) values ('Bez primjedbi.')$$,
  'owner: adds a phrase'
);
select is(
  (select created_by from public.note_phrases where body = 'Bez primjedbi.'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'owner: the phrase says who added it'
);
select throws_ok(
  $$insert into public.note_phrases (body) values ('  bez PRIMJEDBI.  ')$$,
  '23505', null, 'owner: the same phrase twice is refused, whatever the letters'
);
select throws_ok(
  $$insert into public.note_phrases (body) values ('   ')$$,
  '23514', null, 'owner: an empty phrase is refused'
);
select throws_ok(
  format($$insert into public.note_phrases (body) values (%L)$$, repeat('a', 121)),
  '23514', null, 'owner: a phrase longer than 120 characters is refused'
);
select throws_ok(
  $$insert into public.note_phrases (body, created_by)
    values ('Tudja', '00000000-0000-0000-0000-0000000000a2')$$,
  '42501', null, 'owner: cannot name somebody else as the author'
);
select lives_ok(
  format(
    $$update public.note_phrases set body = 'Sve je u redu.', is_active = false where id = %L$$,
    tests.id('phrase')
  ),
  'owner: changes a phrase and takes it out of use'
);
select is((tests.phrase('phrase')).body, 'Sve je u redu.', 'owner: the change is saved');
select lives_ok(
  format($$update public.note_phrases set is_active = true where id = %L$$, tests.id('phrase')),
  'owner: puts it back in use'
);
select throws_ok(
  format(
    $$update public.note_phrases set created_at = now() where id = %L$$, tests.id('phrase')
  ),
  '42501', null, 'owner: cannot change when a phrase was added'
);
select throws_ok(
  format($$delete from public.note_phrases where id = %L$$, tests.id('old phrase')),
  '42501', null, 'owner: a phrase is taken out of use, never deleted'
);
select cmp_ok(
  (select count(*) from public.audit_log where entity_type = 'note_phrases'), '>=', 4::bigint,
  'owner: changes of phrases are in the audit log'
);
select is(
  (select count(*) from public.production_staff()), 4::bigint,
  'owner: gets the laboratory''s people by name'
);
select is(
  (select count(*) from public.job_names(array[tests.id('busy')])), 0::bigint,
  'owner: job_names is for employees (the owner reads clinics directly)'
);

-- ---------------------------------------------------------------------------------------
-- An employee
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(
  (select count(*) from public.stage_assignments where job_id = tests.id('busy')), 1::bigint,
  'employee: reads the assignment history of a job in production'
);
select is(
  (select count(*) from public.stage_assignments where job_id = tests.id('done')), 0::bigint,
  'employee: not of a finished job'
);
select throws_ok(
  format(
    $$insert into public.stage_assignments (job_id, stage_id, kind, to_profile_id)
      values (%L, %L, 'taken', '00000000-0000-0000-0000-0000000000a3')$$,
    tests.id('free'), tests.stage_id('free', 1)
  ),
  '42501', null, 'employee: cannot write the assignment history by hand'
);
select throws_ok(
  $$update public.stage_assignments set reason = 'Prepravljeno'$$,
  '42501', null, 'employee: cannot change it'
);
select throws_ok(
  'delete from public.stage_assignments', '42501', null, 'employee: cannot delete it'
);
select throws_ok(
  format(
    $$update public.job_stages set assignee_id = '00000000-0000-0000-0000-0000000000a3',
        status = 'in_progress' where id = %L$$,
    tests.stage_id('free', 1)
  ),
  '42501', null, 'employee: cannot take a stage by writing to the table'
);

select results_eq(
  format(
    'select body from public.note_phrases where id in (%L, %L)',
    tests.id('phrase'), tests.id('old phrase')
  ),
  $$values ('Sve je u redu.')$$,
  'employee: reads the phrases in use only'
);
select throws_ok(
  $$insert into public.note_phrases (body) values ('Moja fraza')$$,
  '42501', null, 'employee: cannot add a phrase'
);
select lives_ok(
  format($$update public.note_phrases set body = 'Prepravljeno' where id = %L$$, tests.id('phrase')),
  'employee: an attempt to change a phrase finds no row'
);
select is((tests.phrase('phrase')).body, 'Sve je u redu.', 'employee: the phrase is unchanged');
select throws_ok(
  'delete from public.note_phrases', '42501', null, 'employee: cannot delete phrases'
);

select is(
  (select count(*) from public.production_staff()), 4::bigint,
  'employee: gets the laboratory''s people by name'
);
select is(
  (select count(*) from public.profiles where id <> '00000000-0000-0000-0000-0000000000a3'),
  0::bigint, 'employee: still reads no other account'
);
select is(
  (select count(*) from public.job_names(array[tests.id('busy'), tests.id('done')])), 1::bigint,
  'employee: gets clinic names for jobs in production only'
);
select is((select count(*) from public.dentists), 0::bigint, 'employee: still reads no dentists');
select is(
  (select count(*) from public.my_activity()), 0::bigint,
  'employee: a colleague''s completed stages are not in the own activity'
);
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L)',
    tests.stage_id('free', 1), '00000000-0000-0000-0000-0000000000a3'
  ),
  '42501', 'not_allowed', 'employee: cannot assign'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    tests.stage_id('busy', 1), 'Tudje', '00000000-0000-0000-0000-000000000b02'
  ),
  'P0001', 'stage_not_yours', 'employee: cannot complete a colleague''s stage'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select count(*) from public.my_activity()), 1::bigint,
  'employee: the own completed stage is there, though the job is finished'
);
select is(
  (select count(*) from public.jobs where id = tests.id('done')), 0::bigint,
  'employee: the finished job itself cannot be opened'
);

-- ---------------------------------------------------------------------------------------
-- A dentist
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is((select count(*) from public.stage_assignments), 0::bigint, 'dentist: no assignments');
select is((select count(*) from public.note_phrases), 0::bigint, 'dentist: no phrases');
select throws_ok(
  $$insert into public.note_phrases (body) values ('Od doktora')$$,
  '42501', null, 'dentist: cannot add a phrase'
);
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'dentist: every production function refuses'
);
select is((select count(*) from public.production_staff()), 0::bigint, 'dentist: no staff names');
select is(
  (select count(*) from public.job_names(array[tests.id('busy')])), 0::bigint,
  'dentist: job_names gives nothing'
);
select is((select count(*) from public.my_activity()), 0::bigint, 'dentist: no activity');

-- ---------------------------------------------------------------------------------------
-- The accountant
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');

select is((select count(*) from public.stage_assignments), 0::bigint, 'accountant: no assignments');
select is((select count(*) from public.note_phrases), 0::bigint, 'accountant: no phrases');
select throws_ok(
  $$insert into public.note_phrases (body) values ('Od racunovodstva')$$,
  '42501', null, 'accountant: cannot add a phrase'
);
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'accountant: every production function refuses'
);
select is((select count(*) from public.production_staff()), 0::bigint, 'accountant: no staff names');
select is(
  (select count(*) from public.job_names(array[tests.id('busy')])), 0::bigint,
  'accountant: job_names gives nothing'
);
select is((select count(*) from public.my_activity()), 0::bigint, 'accountant: no activity');

-- ---------------------------------------------------------------------------------------
-- An account that waits for approval
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a9');

select is((select count(*) from public.stage_assignments), 0::bigint, 'pending: no assignments');
select is((select count(*) from public.note_phrases), 0::bigint, 'pending: no phrases');
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'pending: every production function refuses'
);
select is((select count(*) from public.production_staff()), 0::bigint, 'pending: no staff names');
select is((select count(*) from public.my_activity()), 0::bigint, 'pending: no activity');

-- ---------------------------------------------------------------------------------------
-- An employee whose account was switched off, and an owner's likewise
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a7');

select is(
  (select count(*) from public.stage_assignments), 0::bigint, 'deactivated employee: no assignments'
);
select is((select count(*) from public.note_phrases), 0::bigint, 'deactivated employee: no phrases');
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'deactivated employee: every production function refuses'
);
select is(
  (select count(*) from public.production_staff()), 0::bigint, 'deactivated employee: no staff names'
);
select is(
  (select count(*) from public.job_names(array[tests.id('busy')])), 0::bigint,
  'deactivated employee: no clinic names'
);

-- Ana's account is switched off while she holds a stage.
reset role;
update public.profiles set status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a2';
select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => jsonb_build_array())',
    tests.stage_id('busy', 1), 'Jos jedna', '00000000-0000-0000-0000-000000000b03'
  ),
  '42501', 'not_allowed', 'switched off while working: cannot complete the stage she held'
);
select is(
  (select count(*) from public.my_activity()), 0::bigint,
  'switched off while working: no activity any more'
);

-- Her stage is still hers on paper: a colleague takes it over, or the owner moves it.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok(
  format(
    'select public.take_over_stage(%L, %L)', tests.stage_id('busy', 1), 'Ana vise ne radi kod nas.'
  ),
  'a colleague takes over the stage of an account that was switched off'
);
select is(
  (select count(*) from public.notifications
   where recipient_id = '00000000-0000-0000-0000-0000000000a2' and type = 'stage_taken_over'),
  0::bigint, 'employee: reads nobody else''s notifications'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  format(
    'select public.reassign_stage(%L, %L, %L)',
    tests.stage_id('busy', 1), '00000000-0000-0000-0000-0000000000a2', 'Natrag Ani'
  ),
  'P0001', 'assignee_not_found', 'owner: cannot give a stage to an account that was switched off'
);

-- ---------------------------------------------------------------------------------------
-- The server's own role
-- ---------------------------------------------------------------------------------------

select tests.login_role('service_role');

select throws_ok(
  'select count(*) from public.stage_assignments', '42501', null,
  'service_role: has no grant on the assignment history'
);
select throws_ok(
  'select count(*) from public.note_phrases', '42501', null,
  'service_role: has no grant on the phrases'
);
select results_eq(
  'select name, refused from tests.refusals()',
  $$values ('take_stage', '42501'), ('take_over_stage', '42501'),
           ('complete_stage', '42501'), ('reassign_stage', '42501')$$,
  'service_role: no production function can be called'
);
select throws_ok(
  'select count(*) from public.production_staff()', '42501', null,
  'service_role: no staff names'
);

-- ---------------------------------------------------------------------------------------
-- Append-only, even for the owner of the tables
-- ---------------------------------------------------------------------------------------

reset role;

select throws_ok(
  $$update public.stage_assignments set reason = 'Prepravljeno'$$,
  '42501', 'append_only', 'assignment history: an update is refused even for the table owner'
);
select throws_ok(
  'delete from public.stage_assignments',
  '42501', 'append_only', 'assignment history: a delete is refused even for the table owner'
);
select throws_ok(
  'truncate public.stage_assignments',
  '42501', 'append_only', 'assignment history: truncate is refused even for the table owner'
);
select throws_ok(
  format(
    $$insert into public.stage_assignments (job_id, stage_id, kind)
      values (%L, %L, 'assigned')$$,
    tests.id('free'), tests.stage_id('free', 1)
  ),
  '23514', null, 'assignment history: an assignment names who got the stage'
);
select throws_ok(
  format(
    $$insert into public.stage_assignments (job_id, stage_id, kind, from_profile_id, to_profile_id)
      values (%L, %L, 'taken_over', '00000000-0000-0000-0000-0000000000a2',
              '00000000-0000-0000-0000-0000000000a3')$$,
    tests.id('free'), tests.stage_id('free', 1)
  ),
  '23514', null, 'assignment history: taking a stage from somebody is always explained'
);

select * from finish();

rollback;
