-- A clinic's purchase order is made from a job, before the invoice (20270209100000; the
-- owner, 2027-01-02: "Dentist should have 'Kreiraj narudžbenicu' when he goes to Poslovi
-- and presses on Posao. He should be able to select items ... Then owner creates R1 for
-- items matching narudžbenica and 'unesi uplatu' for jobs that are not in narudzbenica ...
-- izjava should check if there are any Narudžbenica created and take narudzbenica number").
--
-- The story: Ivan Primjer of clinic A has ONE job with three kinds of work (3000, 2500 and
-- 2200). The doctor orders the first two with one purchase order; an order for the third
-- is made and taken back. The owner puts the job on an obračun, whose lines say which
-- order holds them, records cash for the third kind and makes the invoice for the two
-- that were ordered. The declaration's "radni nalog" is that order's number, and its place
-- is the laboratory's city. With nothing left to invoice or pay, the job is among the
-- clinic's finished jobs.
--
-- Beside the story: who may do what, a job priced as one figure with two orders, what an
-- order keeps a job from, an order that cannot be taken back any more, and a table that
-- changes in one way only.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(53);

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

create function tests.year() returns text
language sql stable
as $$ select to_char((now() at time zone 'Europe/Zagreb')::date, 'YYYY') $$;

-- "N-3/2027".
create function tests.n(p_number integer) returns text
language sql stable
as $$ select 'N-' || p_number || '/' || tests.year() $$;

create function tests.k(p_short text) returns jsonb
language sql immutable
as $$ select jsonb_build_object('work_type_id', tests.u(p_short)) $$;

-- "select public.create_job_order(job, kinds)", for tests.code.
create function tests.order_sql(p_job text, variadic p_kinds text[]) returns text
language sql stable
as $$
  select format(
    'select public.create_job_order(%L, %L)', tests.id(p_job),
    (select array_agg(tests.u(x)) from unnest(p_kinds) x)
  )
$$;

create function tests.make_order(p_job text, variadic p_kinds text[]) returns uuid
language sql
as $$
  select public.create_job_order(
    tests.id(p_job), (select array_agg(tests.u(x)) from unnest(p_kinds) x)
  )
$$;

-- A job's orders as its page lists them: "number[x] items; ...".
create function tests.orders(p_job text) returns text
language sql stable
as $$
  select string_agg(
    o.number || case when o.cancelled then 'x' else '' end || ' ' || o.items,
    '; ' order by o.number
  )
  from public.job_orders(tests.id(p_job)) o
$$;

-- An obračun's lines with the orders that hold them: "kind@orders; ...".
create function tests.lines(p_statement text) returns text
language sql stable
as $$
  select string_agg(d.work_type || '@' || coalesce(d.order_numbers, '-'), '; ')
  from public.statement_detail(tests.id(p_statement)) d
$$;

create function tests.part(p_job text, p_kind text) returns jsonb
language sql stable
as $$ select jsonb_build_object('job_id', tests.id(p_job), 'work_type_id', tests.u(p_kind)) $$;

-- Which of the three jobs are among the clinic's finished ones.
create function tests.settled() returns text
language sql stable
as $$
  select coalesce(string_agg(i.label, ' ' order by i.label), '-')
  from public.clinic_settled_jobs() s
  join tests.ids i on i.id = s
$$;

-- The PDF of an invoice arrives in Storage, as the owner's browser sends it.
create function tests.arrive(p_invoice text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by,
         jsonb_build_object('size', 1, 'mimetype', 'application/pdf')
  from public.invoices i where i.id = tests.id(p_invoice)
$$;

-- a1 the owner, a2 an employee, a8 the accountant, a4 clinic A's doctor, a5 clinic B's.
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  (tests.u('a2'), 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Test"}'),
  (tests.u('a8'), 'racunovodstvo@lab.test', '{"full_name": "Računovodstvo Test"}'),
  (tests.u('a4'), 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  (tests.u('a5'), 'doktor.b@lab.test', '{"full_name": "Doktor B"}');
update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a2');
update public.profiles set role = 'accountant', status = 'active' where id = tests.u('a8');
update public.profiles set status = 'active' where id in (tests.u('a4'), tests.u('a5'));

insert into public.clinics (id, name, address, oib, is_active, kind) values
  (tests.u('c1'), 'Ordinacija A d.o.o.', 'Izmišljena 1, 10000 Zagreb', '12345678903', true, 'clinic'),
  (tests.u('c2'), 'Ordinacija B d.o.o.', null, null, true, 'clinic');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  (tests.u('d1'), tests.u('c1'), 'Doktor A', tests.u('a4')),
  (tests.u('d2'), tests.u('c2'), 'Doktor B', tests.u('a5'));
insert into public.work_types (id, name, is_active) values
  (tests.u('e1'), 'Rad jedan', true),
  (tests.u('e2'), 'Rad dva', true),
  (tests.u('e3'), 'Rad tri', true),
  (tests.u('e4'), 'Rad bez cijene', true);
insert into public.production_templates (id, name, is_active) values
  (tests.u('f1'), 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  (tests.u('f1'), 1, 'Izrada', 'production');

select tests.login_as(tests.u('a1'));
select public.save_clinic_prices(
  tests.u('c1'),
  jsonb_build_array(
    jsonb_build_object('work_type_id', tests.u('e1'), 'price', '3000'),
    jsonb_build_object('work_type_id', tests.u('e2'), 'price', '2500'),
    jsonb_build_object('work_type_id', tests.u('e3'), 'price', '2200')
  )
);
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, 21000 Split', '98765432109');

-- Ivan's job with three kinds, priced kind by kind; a job of two kinds priced as one
-- figure; a job without a price.
insert into tests.ids (label, id)
select 'big', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e3'))
);
insert into tests.ids (label, id)
select 'lump', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_patient_name => 'Ivan Primjer',
  p_work_types => jsonb_build_array(tests.k('e1'), tests.k('e2'))
);
select public.set_job_price(tests.id('lump'), 700);
insert into tests.ids (label, id)
select 'plain', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e4'), tests.u('f1'), p_patient_name => 'Ivan Primjer'
);

-- An inquiry of the doctor's that the laboratory has not accepted.
select tests.login_as(tests.u('a4'));
insert into tests.ids (label, id)
select 'inquiry', public.submit_inquiry(tests.u('e1'), p_patient_name => 'Ivan Primjer');

-- ---------------------------------------------------------------------------------------
-- 1. Who makes an order, and for what
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from pg_proc p where p.proname = 'create_clinic_order'), 0::bigint,
  'nothing makes an order from an invoice any more'
);
select is(tests.orders('big'), null, 'a job starts with no order');

select tests.login_as(tests.u('a1'));
select is(tests.code(tests.order_sql('big', 'e1')), '42501', 'the owner makes no order: it is the clinic''s');
select tests.login_as(tests.u('a2'));
select is(tests.code(tests.order_sql('big', 'e1')), '42501', 'nor an employee');
select tests.login_as(tests.u('a8'));
select is(tests.code(tests.order_sql('big', 'e1')), '42501', 'nor the accountant');
select tests.login_as(tests.u('a5'));
select is(
  tests.code(tests.order_sql('big', 'e1')), 'job_not_found',
  'the doctor of clinic B orders nothing of clinic A''s job'
);

select tests.login_as(tests.u('a4'));
select is(
  tests.code(tests.order_sql('inquiry', 'e1')), 'order_job_not_accepted',
  'there is no order for an inquiry: the laboratory accepts the work first'
);
select is(
  array[
    tests.code(format('select public.create_job_order(%L, %L)', tests.id('big'), '{}'::uuid[])),
    tests.code(tests.order_sql('big', 'e1', 'e4')),
    tests.code(tests.order_sql('big', 'e1', 'e1')),
    tests.code(format('select public.create_job_order(%L, null)', tests.id('big')))
  ],
  array['order_items_invalid', 'order_items_invalid', 'order_items_invalid', 'order_items_invalid'],
  'an order names kinds of work of the job, each once, and at least one'
);

-- The doctor orders the first two kinds.
insert into tests.ids select 'o1', tests.make_order('big', 'e2', 'e1');
select is(tests.orders('big'), tests.n(1) || ' Rad jedan, Rad dva',
  'the order has the first number of the clinic''s series and the kinds in the job''s order');
select is(
  tests.make_order('big', 'e1', 'e2'), tests.id('o1'), 'the same kinds again give the order that exists'
);
select is(
  tests.code(tests.order_sql('big', 'e2')), 'order_item_taken',
  'a kind of work is on one order'
);
select is(
  tests.code(tests.order_sql('big', 'e2', 'e3')), 'order_item_taken',
  'also when the new order would hold another kind beside it'
);

-- An order for the third kind is made and taken back.
insert into tests.ids select 'o2', tests.make_order('big', 'e3');
select lives_ok(
  format('select public.cancel_job_order(%L)', tests.id('o2')), 'the doctor takes an order back'
);
select lives_ok(
  format('select public.cancel_job_order(%L)', tests.id('o2')), 'a second press changes nothing'
);
select is(
  tests.orders('big'), tests.n(1) || ' Rad jedan, Rad dva; ' || tests.n(2) || 'x Rad tri',
  'the order that was taken back stays on the list, marked, with its number'
);

-- ---------------------------------------------------------------------------------------
-- 2. Who reads a job's orders
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.purchase_orders), 0::bigint,
  'the table of orders is closed to a doctor: the list comes from the function'
);
select is(
  (select row(d ->> 'number', d #>> '{buyer,name}', d #>> '{buyer,oib}', d #>> '{supplier,name}',
              d #>> '{supplier,address}', d ->> 'dentist_name')::text
   from public.job_order_document(tests.id('o1')) d),
  row(tests.n(1), 'Ordinacija A d.o.o.', '12345678903', 'Laboratorij Proba',
      'Nepostojeća 5, 21000 Split', 'Doktor A')::text,
  'the order says who orders and from whom'
);
select is(
  (select string_agg((i ->> 'position') || '. ' || (i ->> 'name') || ' × ' || (i ->> 'quantity'), '; ')
   from jsonb_array_elements(public.job_order_document(tests.id('o1')) -> 'items') i),
  '1. Rad jedan × 1; 2. Rad dva × 1', 'and what is ordered, each kind with its quantity'
);
select ok(
  public.job_order_document(tests.id('o1'))::text !~* 'amount|price|patient|Ivan|lot|material',
  'nothing of an amount, a material or a patient is in it'
);
select is(
  tests.code(format('select public.job_order_document(%L)', tests.id('o2'))), 'order_not_found',
  'an order that was taken back is not drawn'
);

select tests.login_as(tests.u('a1'));
select is(
  tests.orders('big'), tests.n(1) || ' Rad jedan, Rad dva; ' || tests.n(2) || 'x Rad tri',
  'the owner of the job''s laboratory reads the same list'
);
select is(
  public.job_order_document(tests.id('o1')) ->> 'number', tests.n(1),
  'and what the order is drawn from, to download it'
);
select is(
  tests.code(format('select public.cancel_job_order(%L)', tests.id('o1'))), '42501',
  'but does not take a clinic''s order back'
);
select is(
  (select (o.laboratory_id = j.laboratory_id)::text || ' '
          || (select count(*) from public.purchase_orders)
   from public.purchase_orders o join public.jobs j on j.id = o.job_id
   where o.id = tests.id('o1')),
  'true 2', 'an order is the laboratory''s of its job, and the owner reads the table'
);

select tests.login_as(tests.u('a5'));
select is(
  array[
    tests.orders('big'),
    tests.code(format('select public.job_order_document(%L)', tests.id('o1'))),
    tests.code(format('select public.cancel_job_order(%L)', tests.id('o1')))
  ],
  array[null, 'order_not_found', 'order_not_found'],
  'the doctor of clinic B reads no order of clinic A, draws none and takes none back'
);
select tests.login_as(tests.u('a2'));
select is(
  array[
    tests.code(format('select * from public.job_orders(%L)', tests.id('big'))),
    tests.code(format('select public.job_order_document(%L)', tests.id('o1'))),
    (select count(*)::text from public.purchase_orders)
  ],
  array['42501', '42501', '0'], 'an employee reads nothing of an order'
);
select tests.login_as(tests.u('a8'));
select is(
  array[
    tests.code(format('select * from public.job_orders(%L)', tests.id('big'))),
    tests.code(format('select public.job_order_document(%L)', tests.id('o1'))),
    (select count(*)::text from public.purchase_orders)
  ],
  array['42501', '42501', '0'], 'nor does the accountant'
);

-- ---------------------------------------------------------------------------------------
-- 3. A kind on an order stays on the job
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    'select public.update_job(%L, %L, %L, p_description => null, p_lab_instruction => null, p_requested_date => null, p_expected_date => null, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e1'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e3')))),
  'work_type_ordered', 'a kind the clinic ordered is not taken off the job'
);
select lives_ok(
  format(
    'select public.update_job(%L, %L, %L, p_description => null, p_lab_instruction => null, p_requested_date => null, p_expected_date => null, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e1'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e3'), tests.k('e4'))),
  'a kind is still added beside them'
);
select lives_ok(
  format(
    'select public.update_job(%L, %L, %L, p_description => null, p_lab_instruction => null, p_requested_date => null, p_expected_date => null, p_priority => %L, p_patient_name => %L, p_work_types => %L)',
    tests.id('big'), tests.u('d1'), tests.u('e1'), 'normal', 'Ivan Primjer',
    jsonb_build_array(tests.k('e1'), tests.k('e2'), tests.k('e3'))),
  'and a kind of an order that was taken back, or of none, comes off'
);

-- ---------------------------------------------------------------------------------------
-- 4. The obračun says which order holds a line
-- ---------------------------------------------------------------------------------------

-- The job priced as one figure gets an order per kind.
select tests.login_as(tests.u('a4'));
insert into tests.ids select 'o3', tests.make_order('lump', 'e1');
insert into tests.ids select 'o4', tests.make_order('lump', 'e2');
select is(tests.settled(), '-', 'nothing is invoiced or paid yet: the clinic has no finished job');

select tests.login_as(tests.u('a1'));
insert into tests.ids (label, id)
select 'statement', public.create_statement(
  array[tests.id('big'), tests.id('lump')], gen_random_uuid()
);
select is(
  tests.lines('statement'),
  format('Rad jedan@%1$s; Rad dva@%1$s; Rad tri@-; Rad jedan, Rad dva@%2$s, %3$s',
         tests.n(1), tests.n(3), tests.n(4)),
  'a line of a kind names the order that holds the kind; a job that is one line names all its orders'
);
select tests.login_as(tests.u('a4'));
select is(
  (select string_agg(coalesce(s.order_numbers, '-'), '; ') from public.clinic_statements() s),
  format('%1$s; %1$s; -; %2$s, %3$s', tests.n(1), tests.n(3), tests.n(4)),
  'the clinic reads the same on its obračun'
);

-- ---------------------------------------------------------------------------------------
-- 5. Cash for what was not ordered, the invoice for what was
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select public.record_payment(
  tests.u('c1'), 2200, 'cash', current_date,
  jsonb_build_array(
    jsonb_build_object('job_id', tests.id('big'), 'amount', '2200', 'work_type_id', tests.u('e3'))
  ),
  gen_random_uuid(), p_invoice_pending => true
);
insert into tests.ids (label, id)
select 'r1', public.create_invoice(
  tests.id('statement'), array[tests.id('big')], gen_random_uuid(),
  p_parts => jsonb_build_array(tests.part('big', 'e1'), tests.part('big', 'e2'))
);
select tests.arrive('r1');
select public.finish_invoice(tests.id('r1'));

select is(
  public.declaration_document(tests.id('r1')) ->> 'order_number', tests.n(1),
  'the declaration''s "radni nalog" is the number of the order that holds what the invoice holds'
);
select is(
  public.declaration_document(tests.id('r1')) ->> 'place', 'Split',
  'and its place is the city of the laboratory''s address'
);

select tests.login_as(tests.u('a4'));
select is(tests.settled(), 'big',
  'every kind of the job is on an invoice or paid: it is among the clinic''s finished jobs');
select is(
  tests.code(format('select public.cancel_job_order(%L)', tests.id('o1'))), 'order_item_invoiced',
  'an order whose kinds are on an invoice that stands is not taken back'
);
-- The third kind, paid in cash, can still be ordered: an order is the clinic's paper.
insert into tests.ids select 'o5', tests.make_order('big', 'e3');
select tests.login_as(tests.u('a1'));
select is(
  public.declaration_document(tests.id('r1')) ->> 'order_number', tests.n(1),
  'an order for a kind that is not on the invoice is not on its declaration'
);
select tests.login_as(tests.u('a5'));
select is(tests.settled(), '-', 'the doctor of clinic B has none of clinic A''s finished jobs');
select tests.login_as(tests.u('a1'));
select is(
  tests.code('select * from public.clinic_settled_jobs()'), '42501',
  'the list of finished jobs is a clinic''s: the owner does not call it'
);

-- ---------------------------------------------------------------------------------------
-- 6. A job that is one line, with two orders; the place when the invoice names no city
-- ---------------------------------------------------------------------------------------

select public.set_invoice_settings('Laboratorij Proba', 'Ulica bez mjesta 4', '98765432109');
insert into tests.ids (label, id)
select 'r2', public.create_invoice(tests.id('statement'), array[tests.id('lump')], gen_random_uuid());
select is(
  public.declaration_document(tests.id('r2')) ->> 'order_number', tests.n(3) || ', ' || tests.n(4),
  'an invoice for a whole job names every order of the job'
);
select is(
  public.declaration_document(tests.id('r2')) ->> 'place', null,
  'an address without a city gives no place'
);
select public.set_invoice_settings('Laboratorij Proba', 'Nova ulica 1, 31000 Osijek', '98765432109');
select is(
  public.declaration_document(tests.id('r2')) ->> 'place', 'Osijek',
  'until the laboratory''s address names one: then that city is the place'
);
select is(
  (select count(*) from pg_proc p where p.proname = 'save_declaration' and p.pronargs = 3),
  1::bigint, 'the declaration is saved with its number and its day, and no place'
);
select is(public.save_declaration(tests.id('r2'), 5, date '2026-12-24'), 5, 'the owner saves both');
select is(
  (select (d ->> 'number') || ' ' || (d ->> 'issued_on') || ' ' || (d ->> 'place')
   from public.declaration_document(tests.id('r2')) d),
  '5 2026-12-24 Osijek', 'and the sheet says them, with the laboratory''s city'
);

select tests.login_as(tests.u('a4'));
select is(tests.settled(), 'big lump', 'the job that is one line is finished once it is on an invoice');

-- ---------------------------------------------------------------------------------------
-- 7. A cancelled invoice frees the order; the table changes in one way only
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select public.void_invoice(tests.id('r1'), 'Pogrešan račun.');
select tests.login_as(tests.u('a4'));
select is(tests.settled(), 'lump', 'a job whose invoice was cancelled is not finished any more');
select lives_ok(
  format('select public.cancel_job_order(%L)', tests.id('o1')),
  'and its order can be taken back again'
);
insert into tests.ids select 'o6', tests.make_order('big', 'e1');
select is(
  tests.orders('big'),
  format('%sx Rad jedan, Rad dva; %sx Rad tri; %s Rad tri; %s Rad jedan',
         tests.n(1), tests.n(2), tests.n(5), tests.n(6)),
  'its kinds go on a new order, with the next number: a number is never used twice'
);

reset role;
select is(
  array[
    tests.code(format('update public.purchase_orders set number = %L where id = %L', 'N-99/2027', tests.id('o6'))),
    tests.code(format('update public.purchase_orders set items = %L where id = %L', '[]', tests.id('o6'))),
    tests.code(format('update public.purchase_orders set cancelled_at = null, cancelled_by = null where id = %L', tests.id('o1'))),
    tests.code(format('delete from public.purchase_orders where id = %L', tests.id('o6')))
  ],
  array['42501', '42501', '42501', '42501'],
  'an order is never rewritten, brought back or deleted, whoever tries'
);
select is(
  (select string_agg(x.action || ' ' || x.n, ', ' order by x.action)
   from (select a.action, count(*) as n from public.audit_log a
         where a.action like 'order.%' group by a.action) x),
  'order.cancelled 2, order.created 6', 'the audit log says each order made and each taken back'
);
select is(
  (select count(*) from public.purchase_orders o
   where (o.invoice_id is null) = (o.job_id is null)),
  0::bigint, 'every order hangs on a job or on an invoice, never on both or on neither'
);

select * from finish();
rollback;
