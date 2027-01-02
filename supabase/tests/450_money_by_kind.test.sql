-- Money by kind of work (20270208100000; the owner, 2027-01-02, about an obračun whose one
-- job has three kinds: "it should have 3 lines … dentist says okay create invoice for
-- allon4 and allon5 but allon6 i will pay in cash").
--
-- The story: Ivan Primjer of clinic A has ONE job with three kinds of work, priced 3000,
-- 2500 and 2200 (7700), and a second job of one kind (120). Both go on one obračun, which
-- has a line per kind of the first job and one line for the second. The doctor pays the
-- third kind in cash; the owner records it for that kind. "Izradi R1" then takes what is
-- neither paid nor invoiced: the first two kinds and the other job. The invoice, the
-- clinic's purchase order and the declaration hold those and not the kind paid in cash,
-- and what the invoice "has been paid" does not count the cash.
--
-- Beside the story: parts named one by one, a job on two invoices, a payment that names
-- no kind, a reversal, what cannot change afterwards, and that the parts of a job always
-- add up to the job.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(40);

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

-- An obračun's lines as the owner's screen gets them: "label=amount/paid@invoice".
create function tests.lines(p_statement text) returns text
language sql stable
as $$
  select string_agg(
    d.work_type || '=' || coalesce(d.price::text, '-') || '/' || d.paid::text
      || case when d.invoice_number is null then '' else '@R' end
      || case when d.work_type_id is null then '' else '*' end,
    '; '
  )
  from public.statement_detail(tests.id(p_statement)) d
$$;

-- One allocation of a payment, with the kind it pays when one is named.
create function tests.pays(p_job text, p_amount text, p_kind text default null) returns jsonb
language sql stable
as $$
  select jsonb_strip_nulls(
    jsonb_build_object(
      'job_id', tests.id(p_job), 'amount', p_amount,
      'work_type_id', case when p_kind is null then null else tests.u(p_kind) end
    )
  )
$$;

-- One part for an invoice.
create function tests.part(p_job text, p_kind text default null) returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'job_id', tests.id(p_job),
    'work_type_id', case when p_kind is null then null else tests.u(p_kind) end
  )
$$;

-- What was paid for a job, straight from the table, and the sum of its parts' amounts
-- and payments as the obračun shows them: "paid price | parts paid parts amount".
create function tests.agrees(p_job text, p_statement text) returns text
language sql stable security definer
as $$
  select
    (select coalesce(sum(a.amount), 0)::numeric(12, 2)::text
     from public.payment_allocations a where a.job_id = tests.id(p_job))
    || ' ' || (select f.price::text from public.job_financials f where f.job_id = tests.id(p_job))
    || ' | ' || (select sum(l.paid)::numeric(12, 2)::text || ' ' || sum(l.price)::text
                 from private.statement_lines(array[tests.id(p_statement)]) l
                 where l.job_id = tests.id(p_job))
$$;

create function tests.pay(p_amount numeric, p_rows jsonb) returns uuid
language sql
as $$
  select public.record_payment(
    tests.u('c1'), p_amount, 'cash', current_date, p_rows, gen_random_uuid(),
    p_invoice_pending => true
  )
$$;

-- a1 the owner, a4 clinic A's doctor.
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  (tests.u('a4'), 'doktor.a@lab.test', '{"full_name": "Doktor A"}');
update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set status = 'active' where id = tests.u('a4');

insert into public.clinics (id, name, is_active, kind) values
  (tests.u('c1'), 'Ordinacija A d.o.o.', true, 'clinic');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  (tests.u('d1'), tests.u('c1'), 'Doktor A', tests.u('a4'));
insert into public.work_types (id, name, is_active) values
  (tests.u('e1'), 'Rad jedan', true),
  (tests.u('e2'), 'Rad dva', true),
  (tests.u('e3'), 'Rad tri', true);
insert into public.production_templates (id, name, is_active) values
  (tests.u('f1'), 'Dvije faze', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  (tests.u('f1'), 1, 'Modelacija', 'production'),
  (tests.u('f1'), 2, 'Završna obrada', 'production');

select tests.login_as(tests.u('a1'));

select public.save_clinic_prices(
  tests.u('c1'),
  jsonb_build_array(
    jsonb_build_object('work_type_id', tests.u('e1'), 'price', '3000'),
    jsonb_build_object('work_type_id', tests.u('e2'), 'price', '2500'),
    jsonb_build_object('work_type_id', tests.u('e3'), 'price', '2200')
  )
);
insert into tests.ids (label, id) values
  ('zr', public.create_material('Cirkonij', 'g')),
  ('ker', public.create_material('Keramika', 'g'));
select public.receive_material(tests.id('zr'), 'ZR-100', 100, null, 'Dobavljač Jedan', 2, current_date - 1);
select public.receive_material(tests.id('ker'), 'KER-7', 100, null, 'Dobavljač Jedan', 3, current_date - 1);
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, 21000 Split', '98765432109');

-- Ivan's job with three kinds (3000 + 2500 + 2200), and his second job of one kind.
insert into tests.ids (label, id)
select 'big', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e3'))
);
insert into tests.ids (label, id)
select 'single', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'), p_patient_name => 'Ivan Primjer'
);
select public.set_job_price(tests.id('single'), 120);

-- The first stage is done for the first kind with zirconia, the second for the third
-- kind with ceramics.
select public.take_stage(tests.stage_of('big', 1));
select public.complete_stage(
  p_stage_id => tests.stage_of('big', 1), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('ZR-100'), 'quantity', 2)),
  p_work_type_id => tests.u('e1')
);
select public.take_stage(tests.stage_of('big', 2));
select public.complete_stage(
  p_stage_id => tests.stage_of('big', 2), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.lot('KER-7'), 'quantity', 1)),
  p_work_type_id => tests.u('e3')
);

insert into tests.ids (label, id)
select 'statement', public.create_statement(
  array[tests.id('big'), tests.id('single')], gen_random_uuid()
);

-- ---------------------------------------------------------------------------------------
-- 1. The obračun has a line per kind
-- ---------------------------------------------------------------------------------------

select is(
  tests.lines('statement'),
  'Rad jedan=3000.00/0.00*; Rad dva=2500.00/0.00*; Rad tri=2200.00/0.00*; Rad jedan=120.00/0.00',
  'a job with three kinds is three lines, each with its amount; a job of one kind is one line'
);
select is(
  (select o.job_count || ' ' || o.open_count || ' ' || o.payable_count || ' ' || o.invoiceable_count
   from public.owner_statements() o where o.statement_id = tests.id('statement')),
  '2 2 2 2', 'the list still counts jobs, not lines'
);

select tests.login_as(tests.u('a4'));
select is(
  (select string_agg(s.work_type || '=' || s.price::text, '; ' order by s.job_number, s.price desc)
   from public.clinic_statements() s),
  'Rad jedan=3000.00; Rad dva=2500.00; Rad tri=2200.00; Rad jedan=120.00',
  'the clinic reads the same lines on its obračun'
);
select is(
  (select count(*) from public.clinic_statements() s where s.work_type_id is not null),
  3::bigint, 'each line of the job with kinds says which kind it is'
);

-- ---------------------------------------------------------------------------------------
-- 2. Cash for one kind
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select is(
  (select string_agg(j.work_type_name || '=' || j.outstanding::text, '; ')
   from public.clinic_open_jobs(tests.u('c1')) j),
  'Rad jedan=3000.00; Rad dva=2500.00; Rad tri=2200.00; Rad jedan=120.00',
  'the form of a payment offers a row per part'
);
select is(
  array[
    tests.code(format('select tests.pay(2300, %L)', jsonb_build_array(tests.pays('big', '2300', 'e3')))),
    tests.code(format('select tests.pay(10, %L)', jsonb_build_array(tests.pays('single', '10', 'e1')))),
    tests.code(format('select tests.pay(20, %L)',
      jsonb_build_array(tests.pays('big', '10', 'e3'), tests.pays('big', '10', 'e3')))),
    tests.code(format('select tests.pay(10, %L)',
      jsonb_build_array(tests.pays('big', '10') || jsonb_build_object('work_type_id', 'x'))))
  ],
  array['allocation_over_outstanding', 'allocation_kind_unknown', 'allocations_invalid',
        'allocations_invalid'],
  'a kind is not paid more than it costs; a job of one part has no kind to name; a part is named once'
);

insert into tests.ids (label, id)
select 'cash', tests.pay(2200, jsonb_build_array(tests.pays('big', '2200', 'e3')));
select is(
  tests.lines('statement'),
  'Rad jedan=3000.00/0.00*; Rad dva=2500.00/0.00*; Rad tri=2200.00/2200.00*; Rad jedan=120.00/0.00',
  'the doctor pays the third kind in cash: that line is paid, the others are not'
);
select is(
  (select a.work_type_id from public.payment_allocations a where a.payment_id = tests.id('cash')),
  tests.u('e3'), 'the payment''s row keeps the kind it paid'
);
select is(tests.agrees('big', 'statement'), '2200.00 7700.00 | 2200.00 7700.00',
  'the lines of a job add up to the job: what it costs and what was paid of it');
select is(
  (select string_agg(j.work_type_name, '; ') from public.clinic_open_jobs(tests.u('c1')) j),
  'Rad jedan; Rad dva; Rad jedan', 'what is paid in full is no longer offered for payment'
);
select is(
  tests.code(format('select public.remove_statement_job(%L, %L)', tests.id('statement'), tests.id('big'))),
  'statement_job_paid', 'a job with a paid kind stays on its obračun'
);

-- ---------------------------------------------------------------------------------------
-- 3. "Izradi R1": what is neither paid nor invoiced
-- ---------------------------------------------------------------------------------------

insert into tests.ids (label, id)
select 'r1', public.create_invoice(
  tests.id('statement'), array[tests.id('big'), tests.id('single')], gen_random_uuid()
);
select results_eq(
  $$select it.description, it.amount from public.invoice_items it
    where it.invoice_id = tests.id('r1') order by it.position$$,
  $$values ('Rad jedan, Rad dva'::text, 5500.00::numeric), ('Rad jedan', 120.00)$$,
  'the invoice has the two kinds that are not paid, and the other job'
);
select is(
  (select i.amount from public.invoices i where i.id = tests.id('r1')), 5620.00::numeric,
  'its amount is theirs: the kind paid in cash is not on it'
);
select results_eq(
  $$select i ->> 'description', (i ->> 'amount')::numeric
    from jsonb_array_elements(public.invoice_document(tests.id('r1')) -> 'items')
      with ordinality as x (i, n)
    order by x.n$$,
  $$values ('Rad jedan'::text, 3000.00::numeric), ('Rad dva', 2500.00), ('Rad jedan', 120.00)$$,
  'it prints a line per kind it covers'
);
select is(
  tests.lines('statement'),
  'Rad jedan=3000.00/0.00@R*; Rad dva=2500.00/0.00@R*; Rad tri=2200.00/2200.00*; Rad jedan=120.00/0.00@R',
  'on the obračun the two kinds are on the invoice and the third is paid, with no invoice'
);
select is(
  (select o.open_count from public.owner_statements('all') o
   where o.statement_id = tests.id('statement')),
  0, 'so the obračun is closed: every line is on an invoice or paid'
);
select is(
  (select s.paid::text || ' ' || s.outstanding::text || ' ' || s.payment_status
   from public.invoice_payment_states(array[tests.id('r1')]) s),
  null, 'an invoice whose PDF has not arrived has no payment state yet'
);
select tests.arrive('r1');
select public.finish_invoice(tests.id('r1'));
select is(
  (select s.paid::text || ' ' || s.outstanding::text || ' ' || s.payment_status
   from public.invoice_payment_states(array[tests.id('r1')]) s),
  '0.00 5620.00 unpaid', 'the cash for the third kind is not a payment of the invoice'
);

-- The invoice is paid kind by kind.
insert into tests.ids (label, id)
select 'bank', public.record_payment(
  tests.u('c1'), 3000, 'bank_transfer', current_date,
  jsonb_build_array(tests.pays('big', '3000', 'e1')), gen_random_uuid()
);
select is(
  (select s.paid::text || ' ' || s.outstanding::text || ' ' || s.payment_status
   from public.invoice_payment_states(array[tests.id('r1')]) s),
  '3000.00 2620.00 partial', 'a payment of a kind on the invoice is a payment of the invoice'
);
select is(tests.agrees('big', 'statement'), '5200.00 7700.00 | 5200.00 7700.00',
  'and the job''s lines still add up to the job');

-- ---------------------------------------------------------------------------------------
-- 4. The declaration and the purchase order hold what the invoice holds
-- ---------------------------------------------------------------------------------------

select results_eq(
  $$select p ->> 'name',
           coalesce((select string_agg((m ->> 'name') || ' ' || (m ->> 'lot'), ', ' order by y.n)
                     from jsonb_array_elements(p -> 'materials') with ordinality as y (m, n)), '')
    from jsonb_array_elements(public.declaration_document(tests.id('r1')) -> 'products')
      with ordinality as x (p, n)
    order by x.n$$,
  $$values ('Rad jedan'::text, 'Cirkonij ZR-100'::text), ('Rad dva', ''), ('Rad jedan', '')$$,
  'the declaration has the kinds of the invoice with their materials, and nothing of the kind paid in cash'
);
select is(
  (select (d ->> 'place') || ' / ' || (d ->> 'issued_on')
   from public.declaration_document(tests.id('r1')) d),
  'Split / ' || (now() at time zone 'Europe/Zagreb')::date::text,
  'its place is the city of the laboratory''s address and its day is today'
);

reset role;
insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
select i.id, i.clinic_id, private.next_order_number(i.clinic_id, i.issue_date), i.issue_date
from public.invoices i where i.id = tests.id('r1');
select tests.login_as(tests.u('a4'));
select is(
  (select string_agg(i ->> 'description', '; ' order by (i ->> 'position')::integer)
   from jsonb_array_elements(public.clinic_order_document(tests.id('r1')) -> 'items') i),
  'Rad jedan; Rad dva; Rad jedan',
  'a purchase order the clinic made from the invoice (until 2027-01-02) has the same lines'
);
select is(
  (select i.paid::text || ' ' || i.outstanding::text from public.clinic_invoices() i
   where i.invoice_id = tests.id('r1')),
  '3000.00 2620.00', 'and the clinic reads what is paid of the invoice the same way'
);

-- ---------------------------------------------------------------------------------------
-- 5. What cannot change afterwards
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    'select public.update_job(%L, %L, %L, p_description => null, p_lab_instruction => null, p_requested_date => null, p_expected_date => null, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e1'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e2')))),
  'job_kinds_invoiced', 'the kinds of a job on an invoice that stands stay as they are'
);
select is(
  tests.code(format('select public.create_invoice(%L, %L, %L)', tests.id('statement'),
    array[tests.id('big')], gen_random_uuid())),
  'job_already_paid', 'a job with nothing left to invoice is refused: its last kind is paid'
);

-- ---------------------------------------------------------------------------------------
-- 6. Parts named one by one, and a job on two invoices
-- ---------------------------------------------------------------------------------------

insert into tests.ids (label, id)
select 'two', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e3'))
);
select public.set_job_price_lines(
  tests.id('two'),
  jsonb_build_array(tests.amount('e1', '100'), tests.amount('e2', '200'), tests.amount('e3', '300'))
);
insert into tests.ids (label, id)
select 'second', public.create_statement(array[tests.id('two')], gen_random_uuid());

select is(
  array[
    tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
      array[tests.id('two')], gen_random_uuid(), jsonb_build_array(tests.part('single', null)))),
    tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
      array[tests.id('two')], gen_random_uuid(),
      jsonb_build_array(tests.part('two', 'e1'), tests.part('two', 'e1')))),
    tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
      array[tests.id('two')], gen_random_uuid(), jsonb_build_array(tests.part('two', null)))),
    tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
      array[tests.id('two')], gen_random_uuid(), '{}'::jsonb))
  ],
  array['invoice_jobs_invalid', 'invoice_jobs_invalid', 'invoice_parts_changed',
        'invoice_jobs_invalid'],
  'the parts are of the jobs named, each once, and are parts the job has'
);

insert into tests.ids (label, id)
select 'first-kind', public.create_invoice(
  tests.id('second'), array[tests.id('two')], gen_random_uuid(),
  p_parts => jsonb_build_array(tests.part('two', 'e1'))
);
select is(
  tests.lines('second'), 'Rad jedan=100.00/0.00@R*; Rad dva=200.00/0.00*; Rad tri=300.00/0.00*',
  'an invoice for one named kind takes that kind alone'
);
select is(
  tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
    array[tests.id('two')], gen_random_uuid(), jsonb_build_array(tests.part('two', 'e1')))),
  'job_already_invoiced', 'a kind on an invoice cannot go on another'
);

-- A payment that names no kind is counted towards the kinds in their order: the first
-- is on an invoice and still owes 100, then the second.
insert into tests.ids (label, id)
select 'loose', tests.pay(150, jsonb_build_array(tests.pays('two', '150')));
select is(
  tests.lines('second'), 'Rad jedan=100.00/100.00@R*; Rad dva=200.00/50.00*; Rad tri=300.00/0.00*',
  'a payment for the job as a whole fills its kinds in their order'
);
select is(
  tests.code(format('select public.create_invoice(%L, %L, %L, p_parts => %L)', tests.id('second'),
    array[tests.id('two')], gen_random_uuid(), jsonb_build_array(tests.part('two', 'e2')))),
  'job_already_paid', 'a kind something was paid of gets no invoice'
);
insert into tests.ids (label, id)
select 'third-kind', public.create_invoice(
  tests.id('second'), array[tests.id('two')], gen_random_uuid()
);
select is(
  (select it.description || ' ' || it.amount::text from public.invoice_items it
   where it.invoice_id = tests.id('third-kind')),
  'Rad tri 300.00', 'without a list the invoice takes what is left: the third kind'
);
select is(
  (select count(*) from public.invoice_items it where it.job_id = tests.id('two') and not it.voided),
  2::bigint, 'so one job is on two invoices that stand, each with another kind'
);

-- The payment is taken back: from the job as a whole, as it was paid.
select public.reverse_payment(tests.id('loose'), 'Pogrešna uplata.');
select is(
  tests.lines('second'), 'Rad jedan=100.00/0.00@R*; Rad dva=200.00/0.00*; Rad tri=300.00/0.00@R*',
  'a reversed payment is taken off the lines again'
);
insert into tests.ids (label, id)
select 'named', tests.pay(200, jsonb_build_array(tests.pays('two', '200', 'e2')));
select public.reverse_payment(tests.id('named'), 'Pogrešna uplata.');
select is(
  (select string_agg(a.amount::text, ' ' order by a.amount desc)
   from public.payment_allocations a
   where a.payment_id = tests.id('named') and a.work_type_id = tests.u('e2')),
  '200.00 -200.00', 'a reversal of a payment for a kind is taken back from that kind'
);

-- A kind's amount is never less than what was paid for it.
insert into tests.ids (label, id)
select 'part-paid', tests.pay(150, jsonb_build_array(tests.pays('two', '150', 'e2')));
select tests.arrive('first-kind');
select public.finish_invoice(tests.id('first-kind'));
select tests.arrive('third-kind');
select public.finish_invoice(tests.id('third-kind'));
select public.void_invoice(tests.id('first-kind'), 'Pogrešan račun.');
select public.void_invoice(tests.id('third-kind'), 'Pogrešan račun.');
select is(
  tests.lines('second'), 'Rad jedan=100.00/0.00*; Rad dva=200.00/150.00*; Rad tri=300.00/0.00*',
  'a cancelled invoice frees its kinds'
);
select is(
  tests.code(format('select public.set_job_price_lines(%L, %L)', tests.id('two'),
    jsonb_build_array(tests.amount('e1', '400'), tests.amount('e2', '100'), tests.amount('e3', '300')))),
  'price_below_paid', 'the amount of a kind is not set below what was paid for it'
);

-- The price typed as one figure: the job is one line again, with everything paid for it.
select public.set_job_price(tests.id('two'), 900);
select is(
  tests.lines('second'), 'Rad jedan, Rad dva, Rad tri=900.00/150.00',
  'a job priced as one figure is one line, and a payment for a kind counts for the job'
);
select is(tests.agrees('two', 'second'), '150.00 900.00 | 150.00 900.00',
  'whatever the lines are, they add up to the job');

-- Every line of an obračun belongs to a job of it, in every laboratory's own books.
select is(
  (select count(*) from public.payment_allocations a
   where a.work_type_id is not null
     and not exists (
       select 1 from public.job_work_types k
       where k.job_id = a.job_id and k.work_type_id = a.work_type_id
     )),
  0::bigint, 'no payment names a kind its job does not have'
);

select * from finish();
rollback;
