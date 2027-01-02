-- Several kinds of work on one job (20270207100000; the owner, 2027-01-02: "1 patient can
-- need multiple vrsta radova … all that items should be on 1 job").
--
-- The story: Ivan Primjer of clinic A needs an implant, three ceramic crowns and a
-- denture. The owner registers ONE job with the three kinds. The clinic's list prices
-- them 500, 120 each and 300, so the job costs 1160. The owner then agrees other amounts
-- kind by kind (500, 300, 300: 1100). An employee does the first stage for the implant
-- with zirconia, the second for the crowns with ceramics, and the third for the whole job
-- with wax. Two more jobs of Ivan's go on the same obračun: one of a single kind, and one
-- of two kinds whose price is one figure. The invoice prints a line per kind where the
-- price is known kind by kind and one line otherwise; the declaration has a row per kind,
-- each with the materials of the stages done for it and for the whole job.
--
-- Beside the story: what a list may hold, who reads the kinds of a job, a doctor's
-- inquiry with several kinds, a trusted employee's job, and a kind of another laboratory.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(64);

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

create function tests.u(p_short text) returns uuid
language sql immutable
as $$ select ('00000000-0000-0000-0000-0000000000' || p_short)::uuid $$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- The code a statement fails with; null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return case when sqlstate = '42501' then '42501' else sqlerrm end;
end
$$;

-- One entry of a list of kinds, and of a list of amounts.
create function tests.k(p_short text, p_quantity integer default null) returns jsonb
language sql immutable
as $$
  select jsonb_strip_nulls(
    jsonb_build_object('work_type_id', tests.u(p_short), 'quantity', p_quantity)
  )
$$;

create function tests.amount(p_short text, p_amount text) returns jsonb
language sql immutable
as $$ select jsonb_build_object('work_type_id', tests.u(p_short), 'amount', p_amount) $$;

-- Read with the rights of the test itself, whoever is signed in at the moment.
create function tests.kinds_of(p_job text) returns text
language sql stable security definer
as $$
  select string_agg(
    right(k.work_type_id::text, 2) || ':' || k.quantity, ' ' order by k.position
  )
  from public.job_work_types k where k.job_id = tests.id(p_job)
$$;

create function tests.first_kind(p_job text) returns uuid
language sql stable security definer
as $$ select j.work_type_id from public.jobs j where j.id = tests.id(p_job) $$;

create function tests.stage_of(p_job text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_job) and s.sequence = p_sequence
$$;

create function tests.stage_kind(p_job text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.work_type_id from public.job_stages s
  where s.job_id = tests.id(p_job) and s.sequence = p_sequence
$$;

create function tests.lot(p_number text) returns uuid
language sql stable security definer
as $$ select l.id from public.material_lots l where l.lot_number = p_number $$;

-- The PDF of an invoice arrives in Storage, as the owner's browser sends it.
create function tests.arrive(p_invoice text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by,
         jsonb_build_object('size', 1, 'mimetype', 'application/pdf')
  from public.invoices i where i.id = tests.id(p_invoice)
$$;

create function tests.changes_of(p_job text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_job) and e.type = 'job.updated'
    and e.details -> 'fields' ? 'work_type'
$$;

-- The price of a job as the owner's screen gets it: "price source list".
create function tests.priced(p_job text) returns text
language sql stable
as $$
  select concat_ws(' ', coalesce(f.price::text, '-'), coalesce(f.price_source::text, '-'),
                   coalesce(f.list_price::text, '-'))
  from public.job_finance(tests.id(p_job)) f
$$;

-- The owner's price form: "name×quantity=amount/list" per kind.
create function tests.lines_of(p_job text) returns text
language sql stable
as $$
  select string_agg(
    l.name || '×' || l.quantity || '=' || coalesce(l.amount::text, '-') || '/'
      || coalesce(l.list_amount::text, '-'),
    '; '
  )
  from public.job_price_lines(tests.id(p_job)) l
$$;

-- a1 the owner, a2 an employee, a3 an employee the owner trusts with new jobs, a4 clinic
-- A's doctor, a5 clinic B's doctor, a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  (tests.u('a2'), 'ana@lab.test', '{"full_name": "Ana Test"}'),
  (tests.u('a3'), 'senior@lab.test', '{"full_name": "Senior Test"}'),
  (tests.u('a4'), 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  (tests.u('a5'), 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  (tests.u('a8'), 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');

update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a2');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a3');
update public.profiles set status = 'active' where id = tests.u('a4');
update public.profiles set status = 'active' where id = tests.u('a5');
update public.profiles set role = 'accountant', status = 'active' where id = tests.u('a8');

insert into public.clinics (id, name, is_active, kind) values
  (tests.u('c1'), 'Ordinacija A d.o.o.', true, 'clinic'),
  (tests.u('c2'), 'Ordinacija B d.o.o.', true, 'clinic');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  (tests.u('d1'), tests.u('c1'), 'Doktor A', tests.u('a4')),
  (tests.u('d2'), tests.u('c2'), 'Doktor B', tests.u('a5'));
-- e4 has no price on the clinic's list; e5 is no longer offered.
insert into public.work_types (id, name, is_active) values
  (tests.u('e1'), 'Implantat', true),
  (tests.u('e2'), 'Keramička krunica', true),
  (tests.u('e3'), 'Proteza', true),
  (tests.u('e4'), 'Udlaga', true),
  (tests.u('e5'), 'Stari rad', false);
insert into public.production_templates (id, name, is_active) values
  (tests.u('f1'), 'Tri faze', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  (tests.u('f1'), 1, 'Modelacija', 'production'),
  (tests.u('f1'), 2, 'Keramika', 'production'),
  (tests.u('f1'), 3, 'Završna obrada', 'production');

-- Another laboratory with a kind of work of its own (e9), added last: everything above
-- is the first laboratory's.
insert into public.laboratories (id, name) values (tests.u('b0'), 'Laboratorij Drugi');
insert into public.work_types (id, name, is_active, laboratory_id) values
  (tests.u('e9'), 'Tuđi rad', true, tests.u('b0'));

select tests.login_as(tests.u('a1'));

select public.set_job_creation(tests.u('a3'), true);
select public.save_clinic_prices(
  tests.u('c1'),
  jsonb_build_array(
    jsonb_build_object('work_type_id', tests.u('e1'), 'price', '500'),
    jsonb_build_object('work_type_id', tests.u('e2'), 'price', '120'),
    jsonb_build_object('work_type_id', tests.u('e3'), 'price', '300')
  )
);
insert into tests.ids (label, id) values
  ('zr', public.create_material('Cirkonij', 'g')),
  ('ker', public.create_material('Keramika', 'g')),
  ('vosak', public.create_material('Vosak', 'g'));
select public.receive_material(tests.id('zr'), 'ZR-100', 100, null, 'Dobavljač Jedan', 2, current_date - 1);
select public.receive_material(tests.id('ker'), 'KER-7', 100, null, 'Dobavljač Jedan', 3, current_date - 1);
select public.receive_material(tests.id('vosak'), 'V-1', 100, null, 'Dobavljač Jedan', 1, current_date - 1);
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');

-- ---------------------------------------------------------------------------------------
-- 1. One job, several kinds
-- ---------------------------------------------------------------------------------------

-- Ivan's job: an implant, three crowns and a denture (a kind without a quantity is one).
insert into tests.ids (label, id)
select 'big', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1', 1), tests.k('e2', 3), tests.k('e3'))
);

select is(
  tests.kinds_of('big'), 'e1:1 e2:3 e3:1',
  'a job is created with its kinds in the order they were chosen, each with its quantity'
);
select is(
  tests.first_kind('big'), tests.u('e1'),
  'the job''s own column keeps the first kind, for whatever still reads one'
);
select is(
  (select o.work_type_name from public.owner_jobs() o where o.id = tests.id('big')),
  'Implantat, Keramička krunica × 3, Proteza',
  'the owner''s list names every kind, and a quantity where it is more than one'
);
select is(
  (select count(*) from public.owner_jobs(p_work_type_id => tests.u('e3')) o
   where o.id = tests.id('big')),
  1::bigint, 'the filter by kind of work finds a job by any of its kinds'
);
select is(
  (select count(*) from public.owner_jobs(p_query => 'proteza') o where o.id = tests.id('big')),
  1::bigint, 'and so does the search'
);
select is(
  tests.priced('big'), '1160.00 price_list 1160.00',
  'the job is priced from the clinic''s list: each kind''s price times its quantity, added up'
);
select is(
  tests.lines_of('big'),
  'Implantat×1=500.00/500.00; Keramička krunica×3=360.00/360.00; Proteza×1=300.00/300.00',
  'and the owner reads the price kind by kind'
);

-- A job the old way, with no list at all.
insert into tests.ids (label, id)
select 'single', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e2'), tests.u('f1'), p_patient_name => 'Ivan Primjer'
);
select is(
  tests.kinds_of('single') || ' / ' || tests.priced('single'),
  'e2:1 / 120.00 price_list 120.00',
  'a job created without a list has its one kind, once, and the price it always had'
);

-- A kind the clinic's list does not price leaves the whole job without a price.
insert into tests.ids (label, id)
select 'unpriced', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Mara Druga',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e4', 2))
);
select is(
  tests.priced('unpriced') || ' / ' || tests.lines_of('unpriced'),
  '- - - / Implantat×1=-/500.00; Udlaga×2=-/-',
  'a job with a kind the list does not price has no price: never a sum of what is known'
);
select is(
  (select count(*) from public.jobs_without_price() j where j.job_id = tests.id('unpriced')),
  1::bigint, 'and it is among the jobs without a price'
);

select is(
  array[
    -- The list starts with another kind than the call names.
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e2'), tests.k('e1')))),
    -- A kind twice.
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e1', 2)))),
    -- No pieces, and a thousand.
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1', 0)))),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1', 1000)))),
    -- Not a list, an empty one, one that names nothing, and one of twenty-one.
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer', '{}'::jsonb)),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer', '[]'::jsonb)),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      '[{"work_type_id": "krunica"}]'::jsonb)),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      (select jsonb_agg(jsonb_build_object('work_type_id', gen_random_uuid()))
       from generate_series(1, 21))))
  ],
  array_fill('work_types_invalid'::text, array[8]),
  'a list is one to twenty kinds, none twice, from 1 to 999 pieces each, and starts with the kind the call names'
);
select is(
  array[
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1'), tests.k('e5')))),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1'), tests.k('e9')))),
    tests.code(format(
      'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
      tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
      jsonb_build_array(tests.k('e1'), jsonb_build_object('work_type_id', gen_random_uuid()))))
  ],
  array_fill('work_type_not_found'::text, array[3]),
  'a kind that is no longer offered, another laboratory''s kind and one that does not exist are "not found", also further down the list'
);
select is(
  (select count(*) from public.jobs j where j.clinic_id = tests.u('c1')),
  3::bigint, 'and none of the refused calls left a job behind'
);

-- ---------------------------------------------------------------------------------------
-- 2. Who reads the kinds of a job, and that nobody writes them directly
-- ---------------------------------------------------------------------------------------

insert into tests.ids (label, id)
select 'b_job', public.create_job(
  tests.u('c2'), tests.u('d2'), tests.u('e3'), tests.u('f1'), p_patient_name => 'Pero Treći'
);

select is(
  (select count(*) from public.job_work_types),
  7::bigint, 'the owner reads the kinds of every job of the laboratory'
);
select is(
  array[
    tests.code(format(
      'insert into public.job_work_types (job_id, work_type_id, position) values (%L, %L, 9)',
      tests.id('big'), tests.u('e4'))),
    tests.code(format(
      'update public.job_work_types set quantity = 9 where job_id = %L', tests.id('big'))),
    tests.code(format('delete from public.job_work_types where job_id = %L', tests.id('big')))
  ],
  array_fill('42501'::text, array[3]),
  'nobody, the owner included, writes the kinds of a job past the functions'
);

select tests.login_as(tests.u('a2'));
select is(
  (select count(*) from public.job_work_types k where k.job_id = tests.id('big')),
  3::bigint, 'an employee reads the kinds of a job in production'
);
select is(
  tests.code(format(
    'select public.create_job(%L, %L, %L, %L, p_patient_name => %L, p_work_types => %L)',
    tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e2')))),
  '42501', 'an employee without the right creates no job, with a list or without'
);

select tests.login_as(tests.u('a3'));
insert into tests.ids (label, id)
select 'seniors', public.create_job(
  tests.u('c2'), tests.u('d2'), tests.u('e3'), tests.u('f1'),
  p_patient_name => 'Pero Treći',
  p_work_types => jsonb_build_array(tests.k('e3'), tests.k('e2', 4))
);
select is(
  tests.kinds_of('seniors'), 'e3:1 e2:4',
  'an employee the owner trusts with new jobs creates one with several kinds'
);

select tests.login_as(tests.u('a4'));
select is(
  (select count(*) from public.job_work_types),
  6::bigint, 'a doctor reads the kinds of the clinic''s own jobs'
);
select is(
  (select count(*) from public.job_work_types k
   where k.job_id in (tests.id('b_job'), tests.id('seniors'))),
  0::bigint, 'and none of another clinic''s'
);

select tests.login_as(tests.u('a8'));
select is(
  tests.code('select count(*) from public.job_work_types'), null,
  'the accountant may ask the table'
);
select is(
  (select count(*) from public.job_work_types), 0::bigint, 'and reads nothing in it'
);

-- ---------------------------------------------------------------------------------------
-- 3. A doctor's inquiry with several kinds
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a4'));
insert into tests.ids (label, id)
select 'inquiry', public.submit_inquiry(
  tests.u('e2'), p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e2', 2), tests.k('e3'))
);
select is(
  tests.kinds_of('inquiry'), 'e2:2 e3:1', 'a doctor sends an inquiry for several kinds of work'
);
select is(
  array[
    tests.code(format(
      'select public.submit_inquiry(%L, p_patient_name => %L, p_work_types => %L)',
      tests.u('e2'), 'Ivan Primjer', jsonb_build_array(tests.k('e2'), tests.k('e9')))),
    tests.code(format(
      'select public.submit_inquiry(%L, p_patient_name => %L, p_work_types => %L)',
      tests.u('e2'), 'Ivan Primjer', jsonb_build_array(tests.k('e2'), tests.k('e5'))))
  ],
  array_fill('work_type_not_found'::text, array[2]),
  'every kind of an inquiry is one the laboratory of its first kind offers today'
);
select is(
  tests.code(format(
    'select public.submit_inquiry(%L, p_patient_name => %L, p_work_types => %L)',
    tests.u('e2'), 'Ivan Primjer', jsonb_build_array(tests.k('e3'), tests.k('e2')))),
  'work_types_invalid', 'and its list starts with the kind the inquiry names'
);

select public.update_inquiry(
  tests.id('inquiry'), tests.u('e3'), p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e3'), tests.k('e1', 2))
);
select is(
  tests.kinds_of('inquiry') || ' / ' || right(tests.first_kind('inquiry')::text, 2),
  'e3:1 e1:2 / e3',
  'while the inquiry is open the doctor changes its kinds: one taken off, one added, another first'
);

select tests.login_as(tests.u('a2'));
select is(
  (select count(*) from public.job_work_types k where k.job_id = tests.id('inquiry')),
  0::bigint, 'an employee reads nothing of an inquiry, its kinds included'
);

select tests.login_as(tests.u('a1'));
select public.accept_inquiry(tests.id('inquiry'), tests.u('f1'));
select is(
  tests.priced('inquiry') || ' / ' || tests.lines_of('inquiry'),
  '1300.00 price_list 1300.00 / Proteza×1=300.00/300.00; Implantat×2=1000.00/1000.00',
  'an accepted inquiry is priced from the list with all its kinds'
);

-- ---------------------------------------------------------------------------------------
-- 4. The owner changes the kinds and the price
-- ---------------------------------------------------------------------------------------

-- A fourth kind is added on "Uredi posao".
select public.update_job(
  tests.id('big'), tests.u('d1'), tests.u('e1'), p_priority => 'normal',
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2', 3), tests.k('e3'), tests.k('e4'))
);
select is(
  tests.kinds_of('big') || ' / ' || tests.changes_of('big'),
  'e1:1 e2:3 e3:1 e4:1 / 1',
  'the owner adds a kind to a job, and the history says that the kind of work changed'
);
select is(
  tests.priced('big') || ' / ' || tests.lines_of('big'),
  '1160.00 price_list - / Implantat×1=-/500.00; Keramička krunica×3=-/360.00; Proteza×1=-/300.00; Udlaga×1=-/-',
  'nothing copies the list to a job later: the price stays, but it is no longer known kind by kind'
);
select public.update_job(
  tests.id('big'), tests.u('d1'), tests.u('e1'), p_priority => 'normal',
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2', 3), tests.k('e3'), tests.k('e4'))
);
select is(
  tests.changes_of('big'), 1::bigint, 'the same list again changes nothing and writes no history'
);
select is(
  tests.code(format(
    'select public.update_job(%L, %L, %L, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e1'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e9')))),
  'work_type_not_found', 'a kind of another laboratory cannot be added to a job either'
);
-- The fourth kind is taken off again.
select public.update_job(
  tests.id('big'), tests.u('d1'), tests.u('e1'), p_priority => 'normal',
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2', 3), tests.k('e3'))
);
select is(
  tests.kinds_of('big') || ' / ' || tests.lines_of('big'),
  'e1:1 e2:3 e3:1 / Implantat×1=500.00/500.00; Keramička krunica×3=360.00/360.00; Proteza×1=300.00/300.00',
  'with the kinds the amounts were written for, the price is known kind by kind again'
);

-- "Promijeni cijenu": an amount per kind, in any order.
select public.set_job_price_lines(
  tests.id('big'),
  jsonb_build_array(
    tests.amount('e3', '300'), tests.amount('e1', '500'), tests.amount('e2', '300.00')
  )
);
select is(
  tests.priced('big') || ' / ' || tests.lines_of('big'),
  '1100.00 manual 1160.00 / Implantat×1=500.00/500.00; Keramička krunica×3=300.00/360.00; Proteza×1=300.00/300.00',
  'the owner types an amount per kind: the job''s price is their sum, and the list is still shown beside'
);
select is(
  array[
    -- A kind is missing; a kind the job does not have; a kind twice; not a list.
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '500'), tests.amount('e2', '300')))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '500'), tests.amount('e2', '300'),
        tests.amount('e3', '300'), tests.amount('e4', '10')))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '500'), tests.amount('e2', '300'),
        tests.amount('e2', '300')))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'), '{}'::jsonb)),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', 'pet'), tests.amount('e2', '300'),
        tests.amount('e3', '300'))))
  ],
  array_fill('price_lines_invalid'::text, array[5]),
  'the amounts are for exactly the kinds of the job: every one of them, once, and nothing else'
);
select is(
  array[
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '-1'), tests.amount('e2', '300'),
        tests.amount('e3', '300')))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '500.005'), tests.amount('e2', '300'),
        tests.amount('e3', '300'))))
  ],
  array_fill('price_invalid'::text, array[2]),
  'an amount is money: not negative, two decimals at most'
);
select is(
  tests.code(format('select public.set_job_price_lines(%L, %L)', gen_random_uuid(),
    jsonb_build_array(tests.amount('e1', '1')))),
  'job_not_found', 'a job that does not exist is "not found"'
);
select is(
  tests.priced('big'), '1100.00 manual 1160.00', 'and none of the refused calls changed the price'
);

-- One figure for the whole job forgets how it was split; the amounts bring it back.
select public.set_job_price(tests.id('big'), 1000);
select is(
  tests.priced('big') || ' / ' || tests.lines_of('big'),
  '1000.00 manual 1160.00 / Implantat×1=-/500.00; Keramička krunica×3=-/360.00; Proteza×1=-/300.00',
  'a price typed as one figure is one amount for the whole job'
);
select public.set_job_price_lines(
  tests.id('big'),
  jsonb_build_array(tests.amount('e1', '500'), tests.amount('e2', '300'), tests.amount('e3', '300'))
);

-- Money is the owner's alone.
select tests.login_as(tests.u('a2'));
select is(
  array[
    tests.code(format('select * from public.job_price_lines(%L)', tests.id('big'))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '1'), tests.amount('e2', '1'), tests.amount('e3', '1'))))
  ],
  array_fill('42501'::text, array[2]), 'an employee neither reads nor sets the amounts'
);
select tests.login_as(tests.u('a4'));
select is(
  array[
    tests.code(format('select * from public.job_price_lines(%L)', tests.id('big'))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '1'), tests.amount('e2', '1'), tests.amount('e3', '1'))))
  ],
  array_fill('42501'::text, array[2]), 'nor does a doctor'
);
select tests.login_as(tests.u('a8'));
select is(
  array[
    tests.code(format('select * from public.job_price_lines(%L)', tests.id('big'))),
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '1'), tests.amount('e2', '1'), tests.amount('e3', '1'))))
  ],
  array_fill('42501'::text, array[2]), 'nor the accountant'
);

-- ---------------------------------------------------------------------------------------
-- 5. A stage is done for a kind, or for the whole job
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a2'));
select public.take_stage(tests.stage_of('big', 1));
select is(
  array[
    tests.code(format(
      'select public.complete_stage(p_stage_id => %L, p_note => %L, p_request_id => %L, p_materials => %L, p_work_type_id => %L)',
      tests.stage_of('big', 1), 'Gotovo.', gen_random_uuid(), '[]'::jsonb, tests.u('e4'))),
    tests.code(format(
      'select public.complete_stage(p_stage_id => %L, p_note => %L, p_request_id => %L, p_materials => %L, p_work_type_id => %L)',
      tests.stage_of('big', 1), 'Gotovo.', gen_random_uuid(), '[]'::jsonb, tests.u('e9')))
  ],
  array_fill('work_type_not_on_job'::text, array[2]),
  'a stage is completed for a kind the job has, and for no other'
);

-- The first stage for the implant, with zirconia.
select public.complete_stage(
  p_stage_id => tests.stage_of('big', 1), p_note => 'Implantat modeliran.',
  p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('ZR-100'), 'quantity', 2)),
  p_work_type_id => tests.u('e1')
);
select is(
  (select count(*) from public.job_stages s
   where s.job_id = tests.id('big') and s.work_type_id = tests.u('e1')),
  1::bigint, 'the employee reads on the stage which kind it was done for'
);
-- The second for the crowns, with ceramics.
select public.take_stage(tests.stage_of('big', 2));
select public.complete_stage(
  p_stage_id => tests.stage_of('big', 2), p_note => 'Krunice pečene.',
  p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('KER-7'), 'quantity', 1)),
  p_work_type_id => tests.u('e2')
);
-- The third for the whole job, with wax.
select public.take_stage(tests.stage_of('big', 3));
select public.complete_stage(
  p_stage_id => tests.stage_of('big', 3), p_note => 'Sve pregledano.',
  p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('V-1'), 'quantity', 1))
);
select is(
  array[tests.stage_kind('big', 1), tests.stage_kind('big', 2), tests.stage_kind('big', 3)],
  array[tests.u('e1'), tests.u('e2'), null::uuid],
  'each stage keeps the kind it was done for; a stage of the whole job keeps none'
);

-- The single job's first stage, and the first stage of a job of two kinds for its second.
select public.take_stage(tests.stage_of('single', 1));
select public.complete_stage(
  p_stage_id => tests.stage_of('single', 1), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('ZR-100'), 'quantity', 1))
);

select tests.login_as(tests.u('a1'));
insert into tests.ids (label, id)
select 'lump', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e3'))
);
select public.set_job_price(tests.id('lump'), 700);
-- The owner works as well.
select public.take_stage(tests.stage_of('lump', 1));
select public.complete_stage(
  p_stage_id => tests.stage_of('lump', 1), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('KER-7'), 'quantity', 1)),
  p_work_type_id => tests.u('e3')
);

select is(
  tests.code(format(
    'select public.update_job(%L, %L, %L, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e2'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e2', 3), tests.k('e3')))),
  'work_type_used_on_stage', 'a kind a stage was done for cannot be taken off the job'
);
select is(
  tests.kinds_of('big') || ' / ' || right(tests.first_kind('big')::text, 2),
  'e1:1 e2:3 e3:1 / e1', 'and the refused change left the job as it was'
);

-- ---------------------------------------------------------------------------------------
-- 6. The obračun, the invoice and the declaration
-- ---------------------------------------------------------------------------------------

select is(
  (select c.work_type from public.statement_candidates(tests.u('c1')) c
   where c.job_id = tests.id('big')),
  'Implantat, Keramička krunica × 3, Proteza',
  '"Novi obračun" names every kind of a job'
);

insert into tests.ids (label, id)
select 'statement', public.create_statement(
  array[tests.id('big'), tests.id('single'), tests.id('lump')], gen_random_uuid()
);
insert into tests.ids (label, id)
select 'invoice', public.create_invoice(
  tests.id('statement'), array[tests.id('big'), tests.id('single'), tests.id('lump')],
  gen_random_uuid()
);

select results_eq(
  format(
    $$select it.description, it.amount from public.invoice_items it
      where it.invoice_id = %L order by it.position$$, tests.id('invoice')),
  $$values
    ('Implantat, Keramička krunica × 3, Proteza'::text, 1100.00::numeric),
    ('Keramička krunica', 120.00),
    ('Implantat, Proteza', 700.00)$$,
  'an invoice still has one stored line per job, named by all its kinds, with the job''s price'
);
select results_eq(
  format(
    $$select i ->> 'description', (i ->> 'amount')::numeric
      from jsonb_array_elements(public.invoice_document(%L) -> 'items') with ordinality as x (i, n)
      order by x.n$$, tests.id('invoice')),
  $$values
    ('Implantat'::text, 500.00::numeric),
    ('Keramička krunica × 3', 300.00),
    ('Proteza', 300.00),
    ('Keramička krunica', 120.00),
    ('Implantat, Proteza', 700.00)$$,
  'it PRINTS a line per kind where the price is known kind by kind, and one line for a job priced as one figure'
);
select is(
  (select (public.invoice_document(tests.id('invoice')) ->> 'amount')::numeric),
  1920.00::numeric, 'and the printed lines add up to the invoice'
);
select is(
  (select array_agg((i ->> 'position')::integer order by x.n)
   from jsonb_array_elements(public.invoice_document(tests.id('invoice')) -> 'items')
     with ordinality as x (i, n)),
  array[1, 2, 3, 4, 5], 'the printed lines are numbered as they are printed'
);

select results_eq(
  format(
    $$select p ->> 'name',
             coalesce((select string_agg((m ->> 'name') || ' ' || (m ->> 'lot'), ', ' order by y.n)
                       from jsonb_array_elements(p -> 'materials') with ordinality as y (m, n)), '')
      from jsonb_array_elements(public.declaration_document(%L) -> 'products')
        with ordinality as x (p, n)
      order by x.n$$, tests.id('invoice')),
  $$values
    ('Implantat'::text, 'Cirkonij ZR-100, Vosak V-1'::text),
    ('Keramička krunica × 3', 'Keramika KER-7, Vosak V-1'),
    ('Proteza', 'Vosak V-1'),
    ('Keramička krunica', 'Cirkonij ZR-100'),
    ('Implantat', ''),
    ('Proteza', 'Keramika KER-7')$$,
  'the declaration has a row per kind: the materials of the stages done for it, and of the stages done for the whole job'
);

-- The invoice printed how the price splits: it stays.
select is(
  array[
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '600'), tests.amount('e2', '200'),
        tests.amount('e3', '300')))),
    tests.code(format('select public.set_job_price(%L, 1200)', tests.id('big')))
  ],
  array_fill('job_invoiced'::text, array[2]),
  'on an invoice that stands the price cannot change, and neither can how it splits, even with the same sum'
);
select is(
  array[
    tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('big'),
      jsonb_build_array(tests.amount('e1', '500'), tests.amount('e2', '300'),
        tests.amount('e3', '300')))),
    tests.code(format('select public.set_job_price(%L, 1100)', tests.id('big')))
  ],
  array[null::text, null],
  'the same amounts again, or the same price as one figure, are no change'
);
select is(
  tests.lines_of('big'),
  'Implantat×1=500.00/500.00; Keramička krunica×3=300.00/360.00; Proteza×1=300.00/300.00',
  'and the price is still known kind by kind'
);

-- The invoice's PDF arrives.
select tests.arrive('invoice');
select public.finish_invoice(tests.id('invoice'));

-- A purchase order the clinic made from the invoice (as it was done until 2027-01-02)
-- repeats the invoice's lines: a line per kind, too.
reset role;
insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
select i.id, i.clinic_id, private.next_order_number(i.clinic_id, i.issue_date), i.issue_date
from public.invoices i where i.id = tests.id('invoice');
select tests.login_as(tests.u('a4'));
select results_eq(
  format(
    $$select i ->> 'description', (i ->> 'amount')::numeric, i ->> 'job_number',
             (i ->> 'position')::integer
      from jsonb_array_elements(public.clinic_order_document(%L) -> 'items')
        with ordinality as x (i, n)
      order by x.n$$, tests.id('invoice')),
  format(
    $$values
      ('Implantat'::text, 500.00::numeric, %1$L::text, 1),
      ('Keramička krunica × 3', 300.00, %1$L, 2),
      ('Proteza', 300.00, %1$L, 3),
      ('Keramička krunica', 120.00, %2$L, 4),
      ('Implantat, Proteza', 700.00, %3$L, 5)$$,
    (select j.number from public.jobs j where j.id = tests.id('big')),
    (select j.number from public.jobs j where j.id = tests.id('single')),
    (select j.number from public.jobs j where j.id = tests.id('lump'))),
  'the clinic''s purchase order has a line per kind as the invoice prints them, each with its job'
);
select is(
  (select sum((i ->> 'amount')::numeric)
   from jsonb_array_elements(public.clinic_order_document(tests.id('invoice')) -> 'items') i),
  (select (public.clinic_order_document(tests.id('invoice')) ->> 'amount')::numeric),
  'and its lines add up to the order'
);
select is(
  (select jsonb_agg(distinct i ->> 'dentist_name')
   from jsonb_array_elements(public.clinic_order_document(tests.id('invoice')) -> 'items') i),
  '["Doktor A"]'::jsonb, 'every line names the doctor of its job'
);

-- What the clinic reads names every kind, too.
select is(
  (select d.work_type_name || ' / ' || d.price from public.clinic_debt() d
   where d.job_id = tests.id('big')),
  'Implantat, Keramička krunica × 3, Proteza / 1100.00',
  'the clinic''s debt names every kind of a job, with the job''s one price'
);
select is(
  (select s.work_type from public.clinic_statements() s where s.job_id = tests.id('lump')),
  'Implantat, Proteza', 'and so does its obračun'
);
select is(
  tests.code(format('select public.declaration_document(%L)', tests.id('invoice'))),
  '42501', 'the declaration is still the owner''s alone'
);

-- ---------------------------------------------------------------------------------------
-- 7. Every job has a kind
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select is(
  (select count(*) from public.jobs j
   where not exists (select 1 from public.job_work_types k where k.job_id = j.id)),
  0::bigint, 'there is no job without a kind of work'
);
select is(
  (select count(*) from public.jobs j
   where not exists (
     select 1 from public.job_work_types k
     where k.job_id = j.id and k.position = 1 and k.work_type_id = j.work_type_id
   )),
  0::bigint, 'and the first kind of every job is the one its own column keeps'
);

select * from finish();
rollback;
