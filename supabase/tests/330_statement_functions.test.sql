-- The obračun (20270116100000): the jobs of one patient of one dentist put together, an
-- invoice made from some of them, the rest paid without one, and what closes it. The story
-- is the owner's own: "Patient Ivan has 3 Posao … dentist says okay i will pay in Cash for
-- 1 job and for 2 i want invoice". Plain SQL only (no psql commands): the file also runs
-- through `npm run test:db:lite`. All data is invented.

begin;

select plan(117);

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

create function tests.ids_of(p_labels text[]) returns uuid[]
language sql stable
as $$ select array_agg(tests.id(x)) from unnest(p_labels) x $$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

create function tests.year() returns text
language sql stable
as $$ select to_char(tests.today(), 'YYYY') $$;

-- The code a call fails with, or null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end
$$;

-- The details of the error a call fails with.
create function tests.details(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v_detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail::jsonb;
end
$$;

create function tests.create_sql(p_jobs text[], p_key text default null) returns text
language sql stable
as $$
  select format(
    'select public.create_statement(%L::uuid[], %L)',
    tests.ids_of(p_jobs), coalesce(md5(p_key)::uuid, gen_random_uuid())
  )
$$;

-- Makes the obračun and remembers it under its key.
create function tests.make(p_key text, p_jobs text[]) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_statement(tests.ids_of(p_jobs), md5(p_key)::uuid);
  insert into tests.ids (label, id) values (p_key, v_id) on conflict (label) do nothing;
  return v_id;
end
$$;

create function tests.invoice_sql(p_statement text, p_jobs text[]) returns text
language sql stable
as $$
  select format(
    'select public.create_invoice(%L, %L::uuid[], %L)',
    tests.id(p_statement), tests.ids_of(p_jobs), gen_random_uuid()
  )
$$;

-- What the tables themselves say, read without any function of the application.
create function tests.count(p_table text) returns bigint
language plpgsql stable security definer
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
end
$$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
$$;

-- The jobs that are on an obračun now, by their labels.
create function tests.on_it(p_statement text) returns text
language sql stable security definer
as $$
  select coalesce(string_agg(i.label, ', ' order by i.label), '')
  from public.statement_jobs sj
  join tests.ids i on i.id = sj.job_id
  where sj.statement_id = tests.id(p_statement) and sj.removed_at is null
$$;

-- The jobs of clinic A offered for an obračun, by their labels.
create function tests.offered() returns text
language sql
as $$
  select coalesce(string_agg(i.label, ', ' order by i.label), '')
  from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
  join tests.ids i on i.id = c.job_id
$$;

-- The owner's row of an obračun: jobs / open / payable / invoiceable.
create function tests.row_of(p_statement text, p_scope text default 'all') returns text
language sql
as $$
  select format('%s/%s/%s/%s', s.job_count, s.open_count, s.payable_count, s.invoiceable_count)
  from public.owner_statements(p_scope) s
  where s.statement_id = tests.id(p_statement)
$$;

-- One job of an obračun as the owner sees it: price / paid / invoice number.
create function tests.line(p_statement text, p_job text) returns text
language sql
as $$
  select format('%s/%s/%s', d.price, d.paid, coalesce(d.invoice_number, '-'))
  from public.statement_detail(tests.id(p_statement)) d
  where d.job_id = tests.id(p_job)
$$;

-- The bytes of an invoice have arrived in Storage.
create function tests.arrive(p_label text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by, jsonb_build_object('size', 20480)
  from public.invoices i
  where i.id = tests.id(p_label)
$$;

-- Cash for one job of clinic A, written on the obračun's number.
create function tests.pay(p_job text, p_amount numeric, p_number text) returns uuid
language sql
as $$
  select public.record_payment(
    '00000000-0000-0000-0000-0000000000c1', p_amount, 'cash', tests.today(),
    jsonb_build_array(jsonb_build_object('job_id', tests.id(p_job), 'amount', p_amount)),
    gen_random_uuid(), p_invoice_number => p_number
  )
$$;

-- a1 owner, a4 the dentist of clinic A, a5 the dentist of clinic B.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');

insert into public.clinics (id, name, address, oib, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', 'Izmišljena 1, Zagreb', '12345678901', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', null, null, true);
-- d1 and d3 work in clinic A (d3 has no account), d2 in clinic B.
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor Treći',
   null);
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Udlaga', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- A job the owner makes: for a dentist, a work type and an invented patient; `p_done`
-- finishes it.
create function tests.job(
  p_label text,
  p_patient text,
  p_done boolean default true,
  p_dentist text default 'd1',
  p_work_type text default 'e1'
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
    ('00000000-0000-0000-0000-0000000000' || p_work_type)::uuid,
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

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- A crown costs clinic A 100 and clinic B 100; a splint has no price.
select public.save_clinic_prices(
  c.id,
  jsonb_build_array(
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e1', 'price', '100')
  )
)
from public.clinics c;

-- Ivan has five jobs with Doktor A: four finished, one (i4) still in production.
select tests.job('i1', 'Ivan Probni');
select tests.job('i2', 'Ivan Probni');
select tests.job('i3', ' IVAN  probni ');
select tests.job('i4', 'Ivan Probni', false);
select tests.job('i5', 'Ivan Probni');
-- Marko, another patient of the same dentist.
select tests.job('m1', 'Marko Drugi');
select tests.job('m2', 'Marko Drugi');
-- Ivan again, with another dentist of the same clinic; and a job of clinic B.
select tests.job('x1', 'Ivan Probni', true, 'd3');
select tests.job('jb', 'Ivan Probni', true, 'd2');
-- A job without a price, one paid in full already, one that was cancelled, and one whose
-- patient was deleted after the retention period.
select tests.job('np', 'Ivan Probni', true, 'd1', 'e2');
select tests.job('paid', 'Ivan Probni');
select public.record_payment(
  '00000000-0000-0000-0000-0000000000c1', 100, 'bank_transfer', tests.today(),
  jsonb_build_array(jsonb_build_object('job_id', tests.id('paid'), 'amount', 100)),
  gen_random_uuid()
);
select tests.job('closed', 'Ivan Probni', false);
-- Petra, of clinic B: one job, still in production.
select tests.job('pb', 'Petra Probna', false, 'd2');
select tests.job('nobody', 'Ivan Probni');
-- An inquiry of clinic A.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'inquiry', public.submit_inquiry(
  '00000000-0000-0000-0000-0000000000e1', 'Upit', p_patient_name => 'Ivan Probni'
);

reset role;
update public.jobs set closed_reason = 'cancelled', closed_at = now() where id = tests.id('closed');
-- What the deletion after the retention period leaves: no name and no reference.
set local session_replication_role = replica;
update public.job_patient_data set patient_name = null, patient_reference = null
  where job_id = tests.id('nobody');
set local session_replication_role = origin;
create table tests.marks as
  select (select count(*) from public.notifications) as notifications;
grant select on tests.marks to authenticated;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Which jobs can go on an obračun, and what is refused
-- ---------------------------------------------------------------------------------------

select is(
  tests.offered(), 'i1, i2, i3, i4, i5, m1, m2, nobody, np, x1',
  'offered: finished jobs and jobs in production of the clinic; not an inquiry, a cancelled job, a job paid in full or a job of another clinic'
);
select is(
  (select row(c.job_status, c.price, c.paid, c.patient_name, c.dentist_name)::text
   from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
   where c.job_id = tests.id('i4')),
  row('started', 100.00, 0.00, 'Ivan Probni', 'Doktor A')::text,
  'a job in production is offered with its price, patient and dentist'
);
select is(
  (select count(distinct c.patient_key)
   from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
   where c.job_id in (tests.id('i1'), tests.id('i3'))),
  1::bigint, 'the same name in other letters and spaces is the same patient'
);
select is(
  (select row(c.price is null, c.patient_key is null)::text
   from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
   where c.job_id = tests.id('np')),
  row(true, false)::text, 'a job without a price is listed, so the screen can say what it lacks'
);
select is(
  (select c.patient_key from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
   where c.job_id = tests.id('nobody')),
  null, 'and so is a job whose patient is not known any more'
);

select is(
  tests.code(format('select public.create_statement(%L::uuid[], null)', tests.ids_of(array['i1']))),
  'value_required', 'the form''s key is required'
);
select is(
  tests.code(format('select public.create_statement(%L::uuid[], %L)', array[]::uuid[], gen_random_uuid())),
  'statement_jobs_invalid', 'an obračun needs a job'
);
select is(
  tests.code(tests.create_sql(array['i1', 'i1'])), 'statement_jobs_invalid',
  'a job is on it once'
);
select is(
  tests.code(format(
    'select public.create_statement(%L::uuid[], %L)',
    array[tests.id('i1'), gen_random_uuid()], gen_random_uuid()
  )),
  'job_not_found', 'every job must exist'
);
select is(
  tests.code(tests.create_sql(array['i1', 'x1'])), 'statement_one_dentist',
  'jobs of two dentists of one clinic are refused: an obračun has one dentist'
);
select is(
  tests.code(tests.create_sql(array['i1', 'jb'])), 'statement_one_dentist',
  'and so are jobs of two clinics'
);
select is(
  tests.code(tests.create_sql(array['i1', 'm1'])), 'statement_one_patient',
  'jobs of two patients are refused: an obračun has one patient'
);
select is(
  tests.code(tests.create_sql(array['i1', 'np'])), 'job_has_no_price',
  'a job without a price is refused'
);
select is(
  tests.details(tests.create_sql(array['i1', 'np'])) ->> 'number',
  (select j.number from public.jobs j where j.id = tests.id('np')),
  'and the refusal names it'
);
select is(
  tests.code(tests.create_sql(array['inquiry'])), 'job_not_for_statement',
  'an inquiry is not a job yet'
);
select is(
  tests.code(tests.create_sql(array['closed'])), 'job_not_for_statement',
  'a cancelled job is refused'
);
select is(
  tests.code(tests.create_sql(array['nobody'])), 'job_no_patient',
  'a job whose patient is not known is refused'
);
select is(
  tests.code(tests.create_sql(array['paid'])), 'job_paid_in_full',
  'a job paid in full has nothing left to settle'
);
select is(
  tests.count('statements') + tests.count('statement_jobs'), 0::bigint,
  'a refused obračun leaves nothing behind'
);

-- ---------------------------------------------------------------------------------------
-- Ivan's obračun: three jobs, one of them still in production
-- ---------------------------------------------------------------------------------------

select isnt(tests.make('ivan', array['i2', 'i1', 'i4']), null, 'the owner makes an obračun of three jobs');
select is(
  (select row(s.number, s.clinic_id, s.dentist_id, s.created_by, s.cancelled_at)::text
   from public.statements s where s.id = tests.id('ivan')),
  row('O-1/' || tests.year(), '00000000-0000-0000-0000-0000000000c1'::uuid,
      '00000000-0000-0000-0000-0000000000d1'::uuid,
      '00000000-0000-0000-0000-0000000000a1'::uuid, null::timestamptz)::text,
  'it has the first number of the year (the refused tries used none), the clinic and the dentist of its jobs'
);
select is(tests.on_it('ivan'), 'i1, i2, i4', 'its jobs are on it, the one in production too');
select is(
  tests.events('i1', 'finance.statement_added') + tests.events('i2', 'finance.statement_added')
    + tests.events('i4', 'finance.statement_added'),
  3::bigint, 'the history of each job says that it was put on an obračun'
);
select is(
  tests.make('ivan', array['i2', 'i1', 'i4']), tests.id('ivan'),
  'the same form sent twice makes one obračun'
);
select is(tests.count('statements'), 1::bigint, 'only one');
select is(tests.offered(), 'i3, i5, m1, m2, nobody, np, x1', 'its jobs are no longer offered');
select is(
  tests.code(tests.create_sql(array['i1', 'i3'])), 'job_on_statement',
  'a job is on one obračun at a time'
);
select is(
  (select row(s.number, s.clinic_name, s.dentist_name, s.patient_name, s.cancelled, s.created_on)::text
   from public.owner_statements() s where s.statement_id = tests.id('ivan')),
  row('O-1/' || tests.year(), 'Ordinacija A', 'Doktor A', 'Ivan Probni', false, tests.today())::text,
  'the owner''s list names the clinic, the dentist and the patient'
);
select is(
  tests.row_of('ivan', 'open'), '3/3/3/3',
  'three jobs, all open and payable; an invoice can be made for each, the one in production too'
);
select is(
  tests.code($$select * from public.owner_statements('sve')$$), 'value_required',
  'a scope that does not exist is refused'
);
select is(tests.line('ivan', 'i4'), '100.00/0.00/-', 'a job of it: its price, nothing paid, no invoice');
select is(
  (select count(*) from public.statement_detail(tests.id('ivan')) d where d.patient_name = 'Ivan Probni'),
  3::bigint, 'the owner is told whose each job is'
);

-- More jobs of the same patient and dentist.
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), tests.ids_of(array['i3', 'i5'])
  )),
  null, 'the owner adds two more jobs of the patient'
);
select is(tests.on_it('ivan'), 'i1, i2, i3, i4, i5', 'they are on it');
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), tests.ids_of(array['m1'])
  )),
  'statement_one_patient', 'a job of another patient is not added'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), tests.ids_of(array['x1'])
  )),
  'statement_one_dentist', 'nor the patient''s job with another dentist'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), tests.ids_of(array['i1'])
  )),
  'job_on_statement', 'nor a job that is on it already'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), array[]::uuid[]
  )),
  'statement_jobs_invalid', 'nor nothing'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', gen_random_uuid(), tests.ids_of(array['m1'])
  )),
  'statement_not_found', 'and the obračun must exist'
);

-- Taking a job off, and putting it back.
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('ivan'), tests.id('i5'))),
  null, 'the owner takes a job off'
);
select is(tests.on_it('ivan'), 'i1, i2, i3, i4', 'it is no longer on it');
select is(
  (select count(*) from public.statement_jobs sj
   where sj.job_id = tests.id('i5') and sj.removed_at is not null
     and sj.removed_by = '00000000-0000-0000-0000-0000000000a1'),
  1::bigint, 'its row stays, with when and who'
);
select is(tests.events('i5', 'finance.statement_removed'), 1::bigint, 'and the job''s history says so');
select is(tests.offered(), 'i5, m1, m2, nobody, np, x1', 'the job is offered again');
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('ivan'), tests.id('i5'))),
  'job_not_on_statement', 'a job that is not on it cannot be taken off'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('ivan'), tests.ids_of(array['i5'])
  )),
  null, 'and it can be put back'
);
select is(tests.row_of('ivan'), '5/5/5/5', 'five jobs now, an invoice can be made for each');

-- ---------------------------------------------------------------------------------------
-- "For 2 I want an invoice": an R1 from two of its jobs
-- ---------------------------------------------------------------------------------------

select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');

select is(
  tests.code(tests.invoice_sql('ivan', array['i1', 'm1'])), 'job_not_on_statement',
  'no invoice for a job that is not on the obračun'
);
insert into tests.ids
select 'r1', public.create_invoice(tests.id('ivan'), tests.ids_of(array['i1', 'i2']), gen_random_uuid());
select is(
  (select row(i.kind, i.source, i.number, i.amount, i.statement_id, i.clinic_name)::text
   from public.invoices i where i.id = tests.id('r1')),
  row('r1', 'created', '1/' || tests.year(), 200.00, tests.id('ivan'), 'Ordinacija A')::text,
  'the owner makes an invoice for two of the jobs: an R1 of 200, which says where it came from'
);
select is(
  (select count(*) from public.invoice_items it
   where it.invoice_id = tests.id('r1') and it.job_id in (tests.id('i1'), tests.id('i2'))),
  2::bigint, 'its lines are the two jobs'
);
select is(tests.on_it('ivan'), 'i1, i2, i3, i4, i5', 'the jobs stay on the obračun');
select is(
  tests.line('ivan', 'i1'), '100.00/0.00/1/' || tests.year(),
  'the obračun shows which invoice a job is on'
);
select is(tests.row_of('ivan', 'open'), '5/3/3/3', 'three jobs are left open; an invoice can be made for each');
select is(
  tests.code(tests.invoice_sql('ivan', array['i1'])), 'job_already_invoiced',
  'a job on an invoice cannot go on another'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('ivan'), tests.id('i1'))),
  'statement_job_invoiced', 'a job on an invoice is not taken off the obračun'
);
select is(
  tests.details(format('select public.remove_statement_job(%L, %L)', tests.id('ivan'), tests.id('i1')))
    ->> 'number',
  (select j.number from public.jobs j where j.id = tests.id('i1')),
  'and the refusal names it'
);
select is(
  tests.code(format('select public.cancel_statement(%L)', tests.id('ivan'))), 'statement_in_use',
  'an obračun something was made of is not cancelled'
);

-- ---------------------------------------------------------------------------------------
-- "I will pay in cash for 1 job": a payment without an invoice
-- ---------------------------------------------------------------------------------------

select isnt(
  tests.pay('i3', 60, 'O-1/' || tests.year()), null,
  'the owner records 60 in cash for a job that stays on the obračun'
);
select is(tests.line('ivan', 'i3'), '100.00/60.00/-', 'the obračun shows what is paid of it');
select is(tests.row_of('ivan', 'open'), '5/3/3/2', 'the job is still open; no invoice can be made for it any more');
select is(
  tests.code(tests.invoice_sql('ivan', array['i3'])), 'job_already_paid',
  'a job something was paid of gets no invoice'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('ivan'), tests.id('i3'))),
  'statement_job_paid', 'and is not taken off'
);
select isnt(tests.pay('i3', 40, 'O-1/' || tests.year()), null, 'the rest is paid');
select is(tests.row_of('ivan', 'open'), '5/2/2/2', 'the job is settled: two are left');

-- A job in production can be paid for as well.
select isnt(tests.pay('i4', 100, 'O-1/' || tests.year()), null, 'the job in production is paid in cash');
select is(tests.row_of('ivan', 'open'), '5/1/1/1', 'one job is left');

-- A second invoice from the same obračun.
insert into tests.ids
select 'r2', public.create_invoice(tests.id('ivan'), tests.ids_of(array['i5']), gen_random_uuid());
select is(
  (select row(i.number, i.amount, i.statement_id)::text from public.invoices i where i.id = tests.id('r2')),
  row('2/' || tests.year(), 100.00, tests.id('ivan'))::text,
  'a second invoice is made from the same obračun, for the job that was left'
);
select is(
  tests.row_of('ivan', 'open'), null,
  'every job is on an invoice or paid: the obračun is finished and leaves the list of open ones'
);
select is(tests.row_of('ivan', 'all'), '5/0/0/0', 'it stays on the list of all');
select is(
  (select count(*) from pg_attribute a
   where a.attrelid = 'public.statements'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname in ('status', 'closed_at', 'finished_at', 'paid')),
  0::bigint, 'that it is finished is stored nowhere'
);

-- An invoice that is cancelled gives its jobs back to the obračun.
select tests.arrive('r1');
select public.finish_invoice(tests.id('r1'));
select public.void_invoice(tests.id('r1'), 'Krivi iznos.');
select is(tests.row_of('ivan', 'open'), '5/2/2/2', 'the two jobs of a cancelled invoice are open again');
select is(tests.line('ivan', 'i1'), '100.00/0.00/-', 'and on no invoice');
insert into tests.ids
select 'r3', public.create_invoice(tests.id('ivan'), tests.ids_of(array['i1']), gen_random_uuid());
select is(
  (select i.number from public.invoices i where i.id = tests.id('r3')), '3/' || tests.year(),
  'a new invoice is made for one of them, with the next number'
);
select is(tests.row_of('ivan', 'open'), '5/1/1/1', 'the other waits');

-- ---------------------------------------------------------------------------------------
-- Cancelling an obračun, and its last job
-- ---------------------------------------------------------------------------------------

select isnt(tests.make('marko', array['m1', 'm2']), null, 'a second obračun, for another patient');
select is(
  (select s.number from public.statements s where s.id = tests.id('marko')), 'O-2/' || tests.year(),
  'has the second number'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('marko'), tests.id('m2'))),
  null, 'one of its two jobs is taken off'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('marko'), tests.id('m1'))),
  'statement_last_job', 'the last job is not taken off: the obračun is cancelled instead'
);
select is(
  tests.code(format('select public.cancel_statement(%L)', tests.id('marko'))), null,
  'the owner cancels an obračun nothing was made of'
);
select is(
  (select row(s.cancelled_at is not null, s.cancelled_by, s.number)::text
   from public.statements s where s.id = tests.id('marko')),
  row(true, '00000000-0000-0000-0000-0000000000a1'::uuid, 'O-2/' || tests.year())::text,
  'it stays, marked, with who, and keeps its number'
);
select is(tests.on_it('marko'), '', 'no job is on it any more');
select is(tests.events('m1', 'finance.statement_removed'), 1::bigint, 'the history of its job says so');
select is(tests.offered(), 'm1, m2, nobody, np, x1', 'its jobs are free again');
select is(
  tests.code(format('select public.cancel_statement(%L)', tests.id('marko'))), null,
  'cancelling it again changes nothing and is no error'
);
select is(tests.events('m1', 'finance.statement_removed'), 1::bigint, 'and writes nothing');
select is(
  tests.code(format('select public.cancel_statement(%L)', gen_random_uuid())), 'statement_not_found',
  'an obračun that does not exist cannot be cancelled'
);
select is(
  tests.code(format(
    'select public.add_statement_jobs(%L, %L::uuid[])', tests.id('marko'), tests.ids_of(array['m1'])
  )),
  'statement_not_found', 'nothing is added to a cancelled obračun'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('marko'), tests.id('m1'))),
  'statement_not_found', 'nothing is taken off it'
);
select is(
  tests.code(tests.invoice_sql('marko', array['m1'])), 'statement_not_found',
  'and no invoice is made from it'
);
select is(tests.row_of('marko', 'open'), null, 'a cancelled obračun is not among the open ones');
select is(
  (select s.cancelled::text || ' ' || s.job_count || ' ' || coalesce(s.patient_name, '-')
   from public.owner_statements('all') s where s.statement_id = tests.id('marko')),
  'true 0 Marko Drugi', 'among all it is shown as cancelled, still with whose it was'
);
select isnt(tests.make('marko again', array['m1', 'm2']), null, 'the jobs go on a new obračun');
select is(
  (select s.number from public.statements s where s.id = tests.id('marko again')),
  'O-3/' || tests.year(), 'with the next number: a cancelled one is not used again'
);
select is(
  (select string_agg(s.number, ', ' order by s.number) from public.owner_statements('open') s),
  format('O-1/%s, O-3/%s', tests.year(), tests.year()),
  'the open ones: Ivan''s, which has a job left, and Marko''s new one'
);
select is(
  (select count(*) from public.owner_statements('all', '00000000-0000-0000-0000-0000000000c2')),
  0::bigint, 'narrowed to a clinic the list holds that clinic''s only: the other clinic has none'
);
select is(
  (select count(*) from public.owner_statements('all', s.clinic_id)),
  (select count(*) from public.owner_statements('all')),
  'and every obračun of this test is the first clinic''s'
) from public.statements s where s.id = tests.id('ivan');

-- ---------------------------------------------------------------------------------------
-- The dentists of the clinic
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select string_agg(distinct s.number, ', ' order by s.number) from public.clinic_statements() s),
  format('O-1/%s, O-3/%s', tests.year(), tests.year()),
  'the dentist sees the clinic''s obračuni that stand, not the cancelled one'
);
select is(
  (select count(*) || ' jobs, ' || sum(s.price) || ' in all, ' || sum(s.paid) || ' paid'
   from public.clinic_statements() s where s.statement_id = tests.id('ivan')),
  '5 jobs, 500.00 in all, 200.00 paid', 'with every job of it, its price and what is paid'
);
select is(
  (select row(s.patient_name, s.dentist_name, s.job_status, s.invoiced, s.invoice_number)::text
   from public.clinic_statements() s where s.job_id = tests.id('i4')),
  row('Ivan Probni', 'Doktor A', 'started', false, null::text)::text,
  'a job in production: whose it is, that it is not finished, and on no invoice'
);
select is(
  (select row(s.invoiced, s.invoice_number)::text
   from public.clinic_statements() s where s.job_id = tests.id('i5')),
  row(true, '2/' || tests.year())::text, 'a job on an invoice names the invoice'
);
select is(
  (select row(s.invoiced, s.invoice_number)::text
   from public.clinic_statements() s where s.job_id = tests.id('i2')),
  row(false, null::text)::text, 'a job of a cancelled invoice is on none'
);
select is(
  (select count(*) from public.statements) + (select count(*) from public.statement_jobs), 0::bigint,
  'the tables themselves stay closed to a dentist'
);
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('i1')) h where h.type like 'finance.%'),
  0::bigint, 'and the history a dentist reads says nothing of an obračun'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', false);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select row(s.invoiced, s.invoice_number)::text
   from public.clinic_statements() s where s.job_id = tests.id('i5')),
  row(true, null::text)::text,
  'while the clinic is not shown its invoices: that a job is on one, not which'
);
select is(
  (select count(*) from public.clinic_statements()), 7::bigint,
  'the obračuni themselves are shown whatever that switch says'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(
  (select count(*) from public.clinic_statements()), 0::bigint,
  'the dentist of another clinic sees none of them'
);

-- ---------------------------------------------------------------------------------------
-- An invoice for a job that is still in production (the owner, 2027-01-01)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids
select 'petra', public.create_statement(tests.ids_of(array['pb']), gen_random_uuid());
select is(
  tests.row_of('petra', 'open'), '1/1/1/1',
  'an obračun whose one job is still in production: an invoice can be made for it'
);
insert into tests.ids
select 'rp', public.create_invoice(tests.id('petra'), tests.ids_of(array['pb']), gen_random_uuid());
select is(
  (select row(i.kind, i.amount, i.clinic_name,
              (select j.status from public.jobs j where j.id = tests.id('pb')))::text
   from public.invoices i where i.id = tests.id('rp')),
  row('r1', 100.00, 'Ordinacija B', 'started')::text,
  'the owner makes an R1 for it, and the job stays in production'
);

-- ---------------------------------------------------------------------------------------
-- What is kept, and what is never written
-- ---------------------------------------------------------------------------------------

reset role;
select is(
  tests.code(format('delete from public.statements where id = %L', tests.id('marko'))),
  'append_only', 'an obračun is never deleted, by anybody'
);
select is(
  tests.code(format('delete from public.statement_jobs where statement_id = %L', tests.id('marko'))),
  'append_only', 'nor a row of its jobs'
);
select is(
  tests.code('truncate public.statements cascade'), 'append_only', 'nor the table emptied'
);
select is(
  (select string_agg(distinct a.action, ', ' order by a.action)
   from public.audit_log a where a.entity_type in ('statements', 'statement_jobs')),
  'statement.cancelled, statement.created, statement.job_removed, statement.jobs_added',
  'the audit log names each step'
);
select is(
  (select count(*) from public.notifications) - (select m.notifications from tests.marks m), 0::bigint,
  'an obračun, an invoice and a payment notify nobody: no notification mentions money'
);
select is(
  (select count(*) from public.job_events e
   where e.type like 'finance.statement%' and e.details::text <> '{}' and e.details is not null),
  0::bigint, 'and the history entries hold no amount and no name'
);
select is(
  (select count(*) from public.job_events e
   where e.type like 'finance.statement%' and e.visible_to_dentist),
  0::bigint, 'and are the owner''s alone'
);

-- The jobs of two patients never meet on one obračun, whatever was tried above.
select is(
  (select count(*) from (
     select sj.statement_id
     from public.statement_jobs sj
     group by sj.statement_id
     having count(distinct private.job_patient_key(sj.job_id)) > 1
   ) x),
  0::bigint, 'no obračun holds the jobs of two patients'
);
select is(
  (select count(*) from (
     select sj.job_id from public.statement_jobs sj
     where sj.removed_at is null group by sj.job_id having count(*) > 1
   ) x),
  0::bigint, 'and no job is on two at once'
);

select * from finish();
rollback;
