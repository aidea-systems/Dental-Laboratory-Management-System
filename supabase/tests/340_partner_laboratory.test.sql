-- Partner laboratories (20270117100000): a clinic of the kind "laboratory". Its jobs need
-- no patient and go on one obračun whatever patient they name; for a clinic every rule
-- stays as it was. Plain SQL only (no psql commands): the file also runs through
-- `npm run test:db:lite`. All data is invented.

begin;

select plan(31);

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

create function tests.ids_of(p_labels text[]) returns uuid[]
language sql stable
as $$ select array_agg(tests.id(x)) from unnest(p_labels) x $$;

-- What a table says about one row, read without any function of the application.
create function tests.kind_of(p_clinic uuid) returns text
language sql stable security definer
as $$ select c.kind from public.clinics c where c.id = p_clinic $$;

create function tests.patient_of(p_label text) returns text
language sql stable security definer
as $$ select p.patient_name from public.job_patient_data p where p.job_id = tests.id(p_label) $$;

-- A job the owner makes for a dentist, with or without a patient; `p_done` finishes it.
create function tests.job(
  p_label text,
  p_dentist text,
  p_patient text default null,
  p_done boolean default true
) returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_job(
    (select d.clinic_id from public.dentists d
     where d.id = ('00000000-0000-0000-0000-0000000000' || p_dentist)::uuid),
    ('00000000-0000-0000-0000-0000000000' || p_dentist)::uuid,
    '00000000-0000-0000-0000-0000000000e1',
    '00000000-0000-0000-0000-0000000000f1',
    p_patient_name => p_patient
  );
  insert into tests.ids (label, id) values (p_label, v_id);
  if p_done then
    perform public.complete_stage(
      (select s.id from public.job_stages s where s.job_id = v_id and s.sequence = 1),
      'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
    );
  end if;
end
$$;

create function tests.job_sql(p_dentist text, p_patient text) returns text
language sql stable
as $$
  select format(
    'select public.create_job(%L, %L, %L, %L, p_patient_name => %L)',
    (select d.clinic_id from public.dentists d
     where d.id = ('00000000-0000-0000-0000-0000000000' || p_dentist)::uuid),
    ('00000000-0000-0000-0000-0000000000' || p_dentist)::uuid,
    '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient
  )
$$;

-- a1 owner, a4 the dentist of the clinic, a6 the contact person of the laboratory.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'partner@lab.test', '{"full_name": "Kontakt Partner"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a6');

insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Titanska konstrukcija', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- ---------------------------------------------------------------------------------------
-- The kind of a clinic
-- ---------------------------------------------------------------------------------------

-- c1 stays a clinic; c3 becomes the partner laboratory below.
insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A'),
  ('00000000-0000-0000-0000-0000000000c3', 'Laboratorij Partner');
-- d1 in the clinic; d4 (with an account) and d5 (without) in the laboratory.
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000c3', 'Kontakt Partner',
   '00000000-0000-0000-0000-0000000000a6'),
  ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000c3', 'Kontakt Drugi',
   null);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into public.clinics (name) values ('Ordinacija Nova');
select is(
  (select c.kind from public.clinics c where c.name = 'Ordinacija Nova'), 'clinic',
  'a clinic the owner adds is a clinic unless told otherwise'
);
insert into public.clinics (name, kind) values ('Laboratorij Drugi', 'laboratory');
update public.clinics set kind = 'laboratory' where id = '00000000-0000-0000-0000-0000000000c3';
select is(
  (select string_agg(c.name, ', ' order by c.name) from public.clinics c where c.kind = 'laboratory'),
  'Laboratorij Drugi, Laboratorij Partner',
  'the owner adds a partner laboratory, and marks a clinic as one'
);
select throws_ok(
  $$insert into public.clinics (name, kind) values ('Nešto Treće', 'hospital')$$,
  '23514', null, 'a kind that does not exist is refused'
);

select public.save_clinic_prices(
  c.id,
  jsonb_build_array(
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e1', 'price', '100')
  )
)
from public.clinics c;

-- A dentist reads the kind of the own clinic and cannot change it.
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(
  (select c.kind from public.clinics c), 'laboratory',
  'a contact person reads that the own clinic is a laboratory'
);
update public.clinics set kind = 'clinic' where id = '00000000-0000-0000-0000-0000000000c3';
select is(
  tests.kind_of('00000000-0000-0000-0000-0000000000c3'), 'laboratory',
  'and cannot change it'
);

-- ---------------------------------------------------------------------------------------
-- A patient: required for a clinic, optional for a laboratory
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  tests.job_sql('d1', null), 'P0001', 'patient_required',
  'a job of a clinic without a patient is refused, as before'
);
select throws_ok(
  tests.job_sql('d1', '   '), 'P0001', 'patient_required',
  'and one whose patient is only spaces'
);
select lives_ok(
  $$select tests.job('l1', 'd4')$$, 'a job of a partner laboratory needs no patient'
);
select is(tests.patient_of('l1'), null, 'and has none');
select lives_ok(
  $$select tests.job('l2', 'd4', 'Netko Izmišljeni')$$,
  'a job of a partner laboratory may name a patient'
);
select is(tests.patient_of('l2'), 'Netko Izmišljeni', 'and keeps the name');

select tests.job('c1', 'd1', 'Ivan Probni');
select throws_ok(
  format(
    'select public.update_job(%L, %L, %L, p_priority => %L)',
    tests.id('c1'), '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1', 'normal'
  ),
  'P0001', 'patient_required', 'the patient of a clinic''s job cannot be taken off'
);
select lives_ok(
  format(
    'select public.update_job(%L, %L, %L, p_priority => %L)',
    tests.id('l2'), '00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000e1', 'normal'
  ),
  'the patient of a laboratory''s job can'
);
select is(tests.patient_of('l2'), null, 'and is gone');

-- The same for what the people themselves send.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok(
  $$select public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Bez pacijenta')$$,
  'P0001', 'patient_required', 'a dentist''s inquiry without a patient is refused, as before'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a6');
insert into tests.ids (label, id)
select 'q1', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Ispis na titanu');
select is(
  (select j.clinic_id from public.jobs j where j.id = tests.id('q1')),
  '00000000-0000-0000-0000-0000000000c3'::uuid,
  'a contact person sends an inquiry without a patient, for the own laboratory'
);
insert into tests.ids (label, id)
select 'q2', public.submit_inquiry(
  '00000000-0000-0000-0000-0000000000e1', 'S pacijentom', p_patient_name => 'Netko Drugi'
);
select lives_ok(
  format(
    'select public.update_inquiry(%L, %L, %L)',
    tests.id('q2'), '00000000-0000-0000-0000-0000000000e1', 'Bez pacijenta ipak'
  ),
  'and takes the patient off an inquiry'
);
select is(
  (select count(*) from public.jobs), 4::bigint,
  'a contact person reads the jobs of the own laboratory only'
);

-- ---------------------------------------------------------------------------------------
-- An obračun of a partner laboratory
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select tests.job('l3', 'd4', 'Treći Izmišljeni');
select tests.job('l4', 'd4', null, false);
select tests.job('l5', 'd5');
select tests.job('c2', 'd1', 'Ivan Probni');
select tests.job('c3', 'd1', 'Marta Probna');

select is(
  (select string_agg(distinct c.patient_key, ',')
   from public.statement_candidates('00000000-0000-0000-0000-0000000000c3') c),
  'lab', 'every job of a partner laboratory is offered as one group'
);
select is(
  (select count(*) from public.statement_candidates('00000000-0000-0000-0000-0000000000c3')),
  5::bigint, 'with or without a patient'
);

insert into tests.ids (label, id)
select 's1', public.create_statement(tests.ids_of(array['l1', 'l3']), gen_random_uuid());
select is(
  (select count(*) from public.statement_jobs sj where sj.statement_id = tests.id('s1')),
  2::bigint, 'jobs with and without a patient go on one obračun of a partner laboratory'
);
select lives_ok(
  format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('s1'), tests.ids_of(array['l2', 'l4'])
  ),
  'and more of them are added, one still in production'
);
select throws_ok(
  format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('s1'), tests.ids_of(array['l5'])
  ),
  'P0001', 'statement_one_dentist', 'a job of another contact person is not'
);
select throws_ok(
  format(
    'select public.create_statement(%L::uuid[], %L)', tests.ids_of(array['l5', 'c2']),
    gen_random_uuid()
  ),
  'P0001', 'statement_one_dentist', 'nor a laboratory''s job together with a clinic''s'
);

select throws_ok(
  format(
    'select public.create_statement(%L::uuid[], %L)', tests.ids_of(array['c2', 'c3']),
    gen_random_uuid()
  ),
  'P0001', 'statement_one_patient', 'two patients of a clinic stay two obračuni'
);
insert into tests.ids (label, id)
select 's2', public.create_statement(tests.ids_of(array['c1', 'c2']), gen_random_uuid());

select is(
  (select s.clinic_kind || '/' || coalesce(s.patient_name, '-') || '/' || s.job_count
   from public.owner_statements('all') s where s.statement_id = tests.id('s1')),
  'laboratory/-/4', 'the owner''s list names no patient for a partner laboratory'
);
select is(
  (select s.clinic_kind || '/' || coalesce(s.patient_name, '-') || '/' || s.job_count
   from public.owner_statements('all') s where s.statement_id = tests.id('s2')),
  'clinic/Ivan Probni/2', 'and the patient for a clinic'
);

-- The laboratory sees its obračun, as a clinic does.
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(
  (select count(*) from public.clinic_statements()), 4::bigint,
  'a contact person reads the obračun of the own laboratory, a row per job'
);
select is(
  (select sum(d.price) from public.clinic_debt() d), 500::numeric,
  'and what the laboratory owes, per job'
);

-- A laboratory that becomes a clinic follows the clinic's rule from then on.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
update public.clinics set kind = 'clinic' where id = '00000000-0000-0000-0000-0000000000c3';
select throws_ok(
  tests.job_sql('d4', null), 'P0001', 'patient_required',
  'once the owner marks it a clinic, its new jobs need a patient'
);
select is(
  tests.kind_of('00000000-0000-0000-0000-0000000000c3'), 'clinic',
  'the owner changes the kind of a clinic'
);

select * from finish();
rollback;
