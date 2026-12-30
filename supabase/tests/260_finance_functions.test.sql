-- Phase 11 functions: the price list of a clinic, the price of a job, external costs, and
-- payments that are partial, combined, too large and taken back. After every step the
-- total owed must be the prices minus the allocations (the phase's "Done when"). Plain SQL
-- only (no psql commands): the file also runs through `npm run test:db:lite`. All data is
-- invented.

begin;

select plan(111);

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

-- A list of allocations: tests.rows('j1', 40, 'j2', 280).
create function tests.rows(variadic p_pairs text[]) returns jsonb
language sql stable
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('job_id', tests.id(p_pairs[i]), 'amount', p_pairs[i + 1])),
    '[]'::jsonb
  )
  from generate_series(1, coalesce(array_length(p_pairs, 1), 0), 2) as i
$$;

-- record_payment with everything in order except what the test changes.
create function tests.pay(
  p_key text,
  p_amount numeric,
  p_rows jsonb,
  p_method text default 'bank_transfer',
  p_on date default null,
  p_invoice text default null,
  p_pending boolean default null,
  p_clinic uuid default '00000000-0000-0000-0000-0000000000c1'
) returns text
language sql
as $$
  select format(
    'select public.record_payment(%L, %L, %L, %L, %L, %L, %L, %L)',
    p_clinic, p_amount, p_method, coalesce(p_on, tests.today()), p_rows,
    md5(p_key)::uuid, p_invoice, p_pending
  )
$$;

create function tests.payment(p_key text) returns uuid
language sql stable security definer
as $$ select p.id from public.payments p where p.request_key = md5(p_key)::uuid $$;

-- What the tables themselves say, read without any function of the application.
create function tests.paid(p_label text) returns numeric
language sql stable security definer
as $$
  select coalesce(sum(a.amount), 0)
  from public.payment_allocations a
  where a.job_id = tests.id(p_label)
$$;

create function tests.price(p_label text) returns numeric
language sql stable security definer
as $$ select f.price from public.job_financials f where f.job_id = tests.id(p_label) $$;

create function tests.source(p_label text) returns text
language sql stable security definer
as $$ select f.price_source::text from public.job_financials f where f.job_id = tests.id(p_label) $$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
$$;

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

-- "Total owed always equals job values minus allocated payments", for one clinic and for
-- the laboratory, and the credit is what was received and not allocated. The left side
-- is what the application shows, the right side is the tables.
create function tests.books_agree() returns boolean
language sql stable security definer
as $$
  select
    (
      select f.outstanding from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f
    ) = (
      select coalesce(sum(f.price), 0) from public.job_financials f
      where f.clinic_id = '00000000-0000-0000-0000-0000000000c1'
    ) - (
      select coalesce(sum(a.amount), 0)
      from public.payment_allocations a
      join public.jobs j on j.id = a.job_id
      where j.clinic_id = '00000000-0000-0000-0000-0000000000c1'
    )
    and (select o.outstanding from public.finance_overview() o)
      = (select coalesce(sum(f.price), 0) from public.job_financials f)
        - (select coalesce(sum(a.amount), 0) from public.payment_allocations a)
    and (select o.credit from public.finance_overview() o)
      = (select coalesce(sum(p.amount), 0) from public.payments p)
        - (select coalesce(sum(a.amount), 0) from public.payment_allocations a)
    and (select coalesce(sum(c.outstanding), 0) from public.finance_clinics() c)
      = (select o.outstanding from public.finance_overview() o)
$$;

-- a1 owner, a4 the dentist of clinic A.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   null);
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Most', true),
  ('00000000-0000-0000-0000-0000000000e3', 'Udlaga', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- A job made by the owner in clinic A (or B) of a work type.
create function tests.job(p_label text, p_work_type text, p_clinic text default 'c1') returns void
language sql
as $$
  insert into tests.ids (label, id)
  select p_label, public.create_job(
    ('00000000-0000-0000-0000-0000000000' || p_clinic)::uuid,
    ('00000000-0000-0000-0000-0000000000d' || right(p_clinic, 1))::uuid,
    ('00000000-0000-0000-0000-0000000000' || p_work_type)::uuid,
    '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
  )
$$;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- The price list (SRS 18.2)
-- ---------------------------------------------------------------------------------------

select is(
  public.save_clinic_prices(
    '00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "100.00"},
      {"work_type_id": "00000000-0000-0000-0000-0000000000e2", "price": "280"},
      {"work_type_id": "00000000-0000-0000-0000-0000000000e3", "price": null}]'
  ),
  2, 'two prices are written; a work type without a price gets no row'
);
select is(
  public.save_clinic_prices(
    '00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "100.00"}]'
  ),
  0, 'saving what is there already writes nothing'
);
select is(
  tests.code($$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c1', '{}')$$),
  'prices_invalid', 'a price list that is not a list'
);
select is(
  tests.code($$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "1.234"}]')$$),
  'prices_invalid', 'a price with a third decimal'
);
select is(
  tests.code($$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "-5"}]')$$),
  'prices_invalid', 'a price below zero'
);
select is(
  tests.code($$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c9', '[]')$$),
  'clinic_not_found', 'a clinic that does not exist'
);
select is(
  tests.code($$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e9", "price": "5"}]')$$),
  'work_type_not_found', 'a work type that does not exist'
);

-- j1 and j3: Krunica, 100. j2: Most, 280. k1: clinic B, which has no list.
select tests.job('j1', 'e1');
select tests.job('j2', 'e2');
select tests.job('j3', 'e1');
select tests.job('k1', 'e1', 'c2');
select tests.job('u1', 'e3');

select is(tests.price('j1'), 100.00, 'a new job takes the price of its clinic and work type');
select is(tests.source('j1'), 'price_list', 'and says that the price came from the list');
select is(tests.price('j2'), 280.00, 'each work type has its own price');
select is(tests.price('k1'), null::numeric, 'a clinic without a list gives no price: never zero');
select is(tests.price('u1'), null::numeric, 'a work type without a price gives none either');
select is(
  (select count(*) from public.jobs_without_price() w where w.job_id in (tests.id('k1'), tests.id('u1'))),
  2::bigint, 'jobs without a price are listed for the owner'
);

select is(
  public.save_clinic_prices(
    '00000000-0000-0000-0000-0000000000c1',
    '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "120.00"}]'
  ),
  1, 'the owner raises a price of the list'
);
select is(tests.price('j1'), 100.00, 'a job that exists keeps the price it had');
select tests.job('j4', 'e1');
select is(tests.price('j4'), 120.00, 'a job made afterwards takes the new price');
select is(
  (select f.list_price from public.job_finance(tests.id('j1')) f), 120.00,
  'the section of the older job shows what the list says today'
);

-- An inquiry has no price until it is accepted.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'inq', public.submit_inquiry('00000000-0000-0000-0000-0000000000e2', 'Most 14-16', p_patient_name => $p$Pacijent Test$p$);
insert into tests.ids
select 'rejected', public.submit_inquiry('00000000-0000-0000-0000-0000000000e2', 'Most 24-26', p_patient_name => $p$Pacijent Test$p$);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(
  (select count(*) from public.job_finance(tests.id('inq')) f where f.price is not null),
  0::bigint, 'an inquiry has no price'
);
select is(
  tests.code(format('select public.set_job_price(%L, 50)', tests.id('inq'))),
  'job_not_accepted', 'and cannot be given one'
);
select public.accept_inquiry(tests.id('inq'), '00000000-0000-0000-0000-0000000000f1');
select public.reject_inquiry(tests.id('rejected'), 'Ne radimo to.');
select is(tests.price('inq'), 280.00, 'an accepted inquiry takes the price of the list');
select is(
  tests.count('job_financials') - 7, 0::bigint,
  'a rejected inquiry never gets a financial record (seven jobs have one)'
);

-- Everything below is money only: it must add no notification to those made so far.
reset role;
create table tests.marks as select tests.count('notifications') as notifications;
grant select on tests.marks to authenticated;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- The price of a job (SRS 18.1)
-- ---------------------------------------------------------------------------------------

select lives_ok(
  format('select public.set_job_price(%L, 150, %L)', tests.id('k1'), tests.today() + 10),
  'the owner enters a price and a due date'
);
select is(tests.price('k1'), 150.00, 'the price is the one entered');
select is(tests.source('k1'), 'manual', 'and is marked as entered by hand');
select is(tests.events('k1', 'finance.price_changed'), 1::bigint, 'the history has an entry');
select lives_ok(
  format('select public.set_job_price(%L, 150, %L)', tests.id('k1'), tests.today() + 10),
  'saving the same again is allowed'
);
select is(tests.events('k1', 'finance.price_changed'), 1::bigint, 'and writes no second entry');
select lives_ok(
  format('select public.set_job_price(%L, 100, %L)', tests.id('j1'), tests.today() + 5),
  'a due date alone can be added'
);
select is(tests.source('j1'), 'price_list', 'the price is still the one of the list');
select is(
  tests.code(format('select public.set_job_price(%L, -1)', tests.id('k1'))),
  'price_invalid', 'a price below zero'
);
select is(
  tests.code(format('select public.set_job_price(%L, 10.005)', tests.id('k1'))),
  'price_invalid', 'a price with a third decimal'
);
select is(
  tests.code(format('select public.set_job_price(%L, 10)', gen_random_uuid())),
  'job_not_found', 'a job that does not exist'
);
select ok(tests.books_agree(), 'before any payment the books agree');

-- ---------------------------------------------------------------------------------------
-- Payments (SRS 18.4, 18.7)
-- ---------------------------------------------------------------------------------------

-- Partial.
select lives_ok(tests.pay('partial', 40, tests.rows('j1', '40')), 'a part of a job is paid');
select is(tests.paid('j1'), 40.00, 'the job has that much paid');
select is(
  (select f.payment_status from public.job_finance(tests.id('j1')) f), 'partial',
  'the status is worked out: partially paid'
);
select is(
  (select f.outstanding from public.job_finance(tests.id('j1')) f), 60.00, 'the rest is owed'
);
select is(
  (select f.payment_status from public.job_finance(tests.id('j2')) f), 'unpaid',
  'a job nothing was paid for is unpaid'
);
select ok(tests.books_agree(), 'after a partial payment the books agree');

-- The same request twice.
select is(
  tests.code(tests.pay('partial', 40, tests.rows('j1', '40'))), null,
  'the same request sent again is not an error'
);
select is(tests.paid('j1'), 40.00, 'and pays nothing twice');
select is(tests.count('payments'), 1::bigint, 'there is one payment');

-- Combined: one payment over two jobs, in cash, with the number of its invoice.
select lives_ok(
  tests.pay('combined', 340, tests.rows('j1', '60', 'j2', '280'), 'cash', p_invoice => 'R-77'),
  'one payment pays two jobs'
);
select is(
  (select f.payment_status from public.job_finance(tests.id('j1')) f), 'paid',
  'the first job is paid'
);
select is(
  (select f.payment_status from public.job_finance(tests.id('j2')) f), 'paid',
  'and the second'
);
select is(
  (select count(*) from public.job_payments(tests.id('j1'))), 2::bigint,
  'the first job lists both payments'
);
select ok(tests.books_agree(), 'after a combined payment the books agree');

-- Excess: what is not allocated stays as the clinic's credit.
select lives_ok(
  tests.pay('excess', 150, tests.rows('j3', '100')), 'a payment larger than what it pays'
);
select is(
  (select f.credit from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f), 50.00,
  'the rest is the credit of the clinic'
);
select is(
  (select p.unallocated from public.clinic_payments('00000000-0000-0000-0000-0000000000c1') p
   where p.payment_id = tests.payment('excess')),
  50.00, 'and the payment shows what it has left'
);
select ok(tests.books_agree(), 'after an excess payment the books agree');

select is(
  tests.code(format(
    'select public.allocate_credit(%L, %L)',
    '00000000-0000-0000-0000-0000000000c1', tests.rows('j4', '60')
  )),
  'credit_not_enough', 'more than the credit cannot be used'
);
select lives_ok(
  format(
    'select public.allocate_credit(%L, %L)',
    '00000000-0000-0000-0000-0000000000c1', tests.rows('j4', '50')
  ),
  'the credit pays a part of another job'
);
select is(tests.paid('j4'), 50.00, 'that job has it');
select is(
  (select f.credit from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f), 0.00,
  'and the credit is used up'
);
select ok(tests.books_agree(), 'after using the credit the books agree');

-- What is refused, and leaves nothing behind.
select is(
  tests.code(tests.pay('over', 100, tests.rows('j4', '100'))),
  'allocation_over_outstanding', 'a job cannot be paid more than it owes'
);
select is(
  tests.details(tests.pay('over', 100, tests.rows('j4', '100'))) ->> 'outstanding', '70.00',
  'the error says how much the job still owes'
);
select is(
  tests.code(tests.pay('thin', 10, tests.rows('j4', '20'))),
  'allocations_over_amount', 'the jobs cannot get more than the payment holds'
);
select is(
  tests.code(tests.pay('other', 10, tests.rows('k1', '10'))),
  'job_not_in_clinic', 'a job of another clinic'
);
select is(
  tests.code(tests.pay('noprice', 10, tests.rows('u1', '10'))),
  'job_has_no_price', 'a job without a price'
);
select is(
  tests.code(tests.pay('zero', 0, '[]')), 'amount_invalid', 'a payment of nothing'
);
select is(
  tests.code(tests.pay('cents', 10.005, '[]')), 'amount_invalid',
  'an amount with a third decimal'
);
select is(
  tests.code(tests.pay('tomorrow', 10, '[]', p_on => tests.today() + 1)),
  'finance_date_in_future', 'a day that has not come yet'
);
select is(
  tests.code(tests.pay('twice', 20, jsonb_build_array(
    jsonb_build_object('job_id', tests.id('j4'), 'amount', '10'),
    jsonb_build_object('job_id', tests.id('j4'), 'amount', '10')
  ))),
  'allocations_invalid', 'the same job twice in one payment'
);
select is(
  tests.code(tests.pay('shape', 20, '{"job_id": 1}')), 'allocations_invalid',
  'allocations that are not a list'
);
select is(
  tests.code(tests.pay('nowhere', 10, '[]', p_clinic => '00000000-0000-0000-0000-0000000000c9')),
  'clinic_not_found', 'a clinic that does not exist'
);
select is(tests.count('payments'), 3::bigint, 'none of the refused payments was recorded');
select is(tests.paid('j4'), 50.00, 'and none paid anything');

-- Cash without an invoice (SRS 18.5).
select is(
  tests.code(tests.pay('cash0', 30, tests.rows('j4', '30'), 'cash')),
  'invoice_choice_required', 'cash must name its invoice or say that none was issued'
);
select is(
  tests.code(tests.pay('cash2', 30, tests.rows('j4', '30'), 'cash', p_invoice => 'R-1',
    p_pending => true)),
  'invoice_choice_required', 'and cannot say both'
);
select lives_ok(
  tests.pay('cash', 30, tests.rows('j4', '30'), 'cash', p_pending => true),
  'cash for which no invoice was issued yet'
);
select is(
  (select count(*) from public.cash_without_invoice() c where c.payment_id = tests.payment('cash')),
  1::bigint, 'it is on the list the owner has to resolve'
);
select is(
  (select o.cash_without_invoice from public.finance_overview() o), 1,
  'and counted in the overview'
);
select is(
  tests.code(format('select public.set_payment_invoice(%L, %L)', tests.payment('excess'), 'R-2')),
  'payment_not_cash', 'a bank transfer does not wait for an invoice'
);
select is(
  tests.code(format('select public.set_payment_invoice(%L, %L)', tests.payment('cash'), '  ')),
  'value_required', 'an empty number'
);
select lives_ok(
  format('select public.set_payment_invoice(%L, %L)', tests.payment('cash'), 'R-78'),
  'the owner enters the number of the invoice'
);
select is(
  (select count(*) from public.cash_without_invoice() c where c.payment_id = tests.payment('cash')),
  0::bigint, 'the payment leaves the list'
);
select ok(tests.books_agree(), 'after a cash payment the books agree');

-- A price cannot go under what was paid.
select is(
  tests.code(format('select public.set_job_price(%L, 50)', tests.id('j1'))),
  'price_below_paid', 'a price below what was paid'
);
select is(
  tests.details(format('select public.set_job_price(%L, 50)', tests.id('j1'))) ->> 'paid',
  '100.00', 'the error says how much was paid'
);
select is(
  tests.code(format('select public.set_job_price(%L)', tests.id('j1'))),
  'price_below_paid', 'a paid job cannot lose its price'
);
select lives_ok(
  format('select public.set_job_price(%L, 130)', tests.id('j1')),
  'a higher price is allowed'
);
select is(
  (select f.payment_status from public.job_finance(tests.id('j1')) f), 'partial',
  'and the job is partially paid again'
);
select ok(tests.books_agree(), 'after a change of price the books agree');

-- Reversal: the payment with the credit that was used on another job.
select is(
  tests.code(format('select public.reverse_payment(%L, %L)', tests.payment('excess'), ' ')),
  'reason_required', 'a reversal needs a reason'
);
insert into tests.ids
select 'reversal', public.reverse_payment(tests.payment('excess'), 'Pogrešno upisana uplata');
select is(tests.paid('j3'), 0.00, 'the job the payment paid is unpaid again');
select is(tests.paid('j4'), 30.00, 'and the job its credit paid keeps only the cash');
select is(
  (select p.reversed from public.clinic_payments('00000000-0000-0000-0000-0000000000c1') p
   where p.payment_id = tests.payment('excess')),
  true, 'the payment stays in the history, marked'
);
select is(tests.count('payments'), 5::bigint, 'the reversal is a row of its own');
select is(
  tests.code(format('select public.reverse_payment(%L, %L)', tests.payment('excess'), 'Opet')),
  'payment_already_reversed', 'a payment is taken back once'
);
select is(
  tests.code(format('select public.reverse_payment(%L, %L)', tests.id('reversal'), 'Opet')),
  'payment_not_found', 'a reversal cannot be reversed'
);
select is(
  (select f.credit from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f), 0.00,
  'no credit is left of a reversed payment'
);
select is(
  (select f.paid from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f), 410.00,
  'the clinic has paid what was not taken back (40 + 340 + 30)'
);
select ok(tests.books_agree(), 'after a reversal the books agree');

-- Overdue (SRS 18.8).
select public.set_job_price(tests.id('j4'), 120, tests.today() - 1);
select is(
  (select f.overdue from public.clinic_finance('00000000-0000-0000-0000-0000000000c1') f), 90.00,
  'what is owed after its due date is overdue'
);
select is(
  (select j.overdue from public.clinic_open_jobs('00000000-0000-0000-0000-0000000000c1') j
   where j.job_id = tests.id('j4')),
  true, 'the job is marked in the list of the clinic'
);
select is(
  (select array_agg(j.job_number order by j.job_number)
   from public.clinic_open_jobs('00000000-0000-0000-0000-0000000000c1') j)
  = (select array_agg(j.number order by j.number) from public.jobs j
     where j.id in (tests.id('j1'), tests.id('j3'), tests.id('j4'), tests.id('inq'))),
  true, 'the list holds the jobs that are not paid in full, and no other'
);

-- ---------------------------------------------------------------------------------------
-- External costs (SRS 20.3)
-- ---------------------------------------------------------------------------------------

insert into tests.ids
select 'cost', public.add_external_cost(tests.id('j1'), ' Glodanje u drugom laboratoriju ', 45.5);
select is(
  (select c.description from public.external_costs c where c.id = tests.id('cost')),
  'Glodanje u drugom laboratoriju', 'a cost is recorded on the job'
);
select is(
  tests.code(format('select public.add_external_cost(%L, %L, 0)', tests.id('j1'), 'Ništa')),
  'amount_invalid', 'a cost of nothing'
);
select is(
  tests.code(format('select public.add_external_cost(%L, %L, 5)', tests.id('j1'), '  ')),
  'value_required', 'a cost without a description'
);
select is(
  tests.code(format(
    'select public.add_external_cost(%L, %L, 5, %L)', tests.id('j1'), 'Sutra', tests.today() + 1
  )),
  'finance_date_in_future', 'a cost of a day that has not come yet'
);
select is(
  tests.code(format('select public.cancel_external_cost(%L, %L)', tests.id('cost'), '')),
  'reason_required', 'cancelling needs a reason'
);
select lives_ok(
  format('select public.cancel_external_cost(%L, %L)', tests.id('cost'), 'Upisano dvaput'),
  'the owner cancels the cost'
);
select is(
  tests.code(format('select public.cancel_external_cost(%L, %L)', tests.id('cost'), 'Opet')),
  'cost_already_cancelled', 'once'
);
select is(tests.count('external_costs'), 1::bigint, 'a cancelled cost stays in the table');

-- ---------------------------------------------------------------------------------------
-- What must never happen
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.job_events e
   where e.type like 'finance.%'
     and (e.details <> '{}'::jsonb or e.visible_to_employees or e.visible_to_dentist)),
  0::bigint, 'no entry of the history holds an amount, and none is shown to anybody else'
);
select is(
  tests.count('notifications'), (select m.notifications from tests.marks m),
  'money makes no notification'
);

reset role;
select throws_ok(
  $$update public.payment_allocations set amount = 1$$, '42501', 'append_only',
  'an allocation is never changed'
);
select throws_ok(
  $$update public.payments set amount = 1 where kind = 'payment'$$, '42501', 'append_only',
  'the amount of a payment is never changed'
);
select throws_ok(
  $$delete from public.payments$$, '42501', 'append_only', 'a payment is never deleted'
);

select * from finish();
rollback;
