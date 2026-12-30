-- Phase 14 functions: the month's salaries saved as a whole, the list of "Zaposlenici",
-- and the monthly result compared with two months calculated by hand (BUILD_PHASES
-- Phase 14: "A month calculated by hand gives the same result"). Plain SQL only (no psql
-- commands): the file also runs through `npm run test:db:lite`. All data is invented.
--
-- The two months are this month and the one before it, whatever today is: nothing here
-- is a fixed date. A file runs in one transaction, so what must have happened last month
-- is moved there by the test (a payment, a cost and an uploaded invoice carry their own
-- dates; a use of material is moved with the table's guard switched off).

begin;

select plan(63);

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

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- This month and the month before it, as first days.
create function tests.m0() returns date
language sql stable
as $$ select date_trunc('month', tests.today())::date $$;

create function tests.m1() returns date
language sql stable
as $$ select (tests.m0() - interval '1 month')::date $$;

-- save_salary_month for a month with a list, as text to run.
create function tests.save_sql(p_month date, p_rows text) returns text
language sql stable
as $$ select format('select public.save_salary_month(%L, %L)', p_month, p_rows) $$;

-- One row of the list, as the form sends it.
create function tests.row(
  p_employee text,
  p_amount text default null,
  p_hours text default null,
  p_paid text default null,
  p_note text default null
) returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'employee_id', '00000000-0000-0000-0000-0000000000' || p_employee,
    'amount', p_amount, 'working_hours', p_hours, 'paid_out', p_paid, 'note', p_note
  )
$$;

-- What the table itself says about an employee and a month.
create function tests.record(p_employee text, p_month date) returns text
language sql stable security definer
as $$
  select format('%s|%s|%s|%s', s.amount, s.working_hours, s.paid_out, s.note)
  from public.salary_records s
  where s.employee_id = ('00000000-0000-0000-0000-0000000000' || p_employee)::uuid
    and s.month = p_month
$$;

create function tests.audited(p_action text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.audit_log
  where entity_type = 'salary_records' and action = p_action
$$;

-- The list of "Zaposlenici" for a month, as one text.
create function tests.list(p_month date) returns text
language sql
as $$
  select string_agg(
    format('%s:%s:%s:%s:%s', full_name, is_active, amount, working_hours, paid_out), ' | '
  )
  from public.salary_month(p_month)
$$;

-- One month of the result: invoiced | collected | materials | incomplete | salaries |
-- paid out | external costs.
create function tests.result(p_month date) returns text
language sql
as $$
  select format(
    '%s|%s|%s|%s|%s|%s|%s', r.invoiced, r.collected, r.materials, r.materials_incomplete,
    coalesce(r.salaries::text, '-'), coalesce(r.paid_out::text, '-'), r.external_costs
  )
  from public.monthly_results(extract(year from p_month)::integer) r
  where r.month = p_month
$$;

-- a1 owner, a2 and a3 employees, a4 the dentist of clinic A, a6 an employee who no
-- longer works in the laboratory.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'marko@lab.test', '{"full_name": "Marko Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'iva@lab.test', '{"full_name": "Iva Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set role = 'employee', status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a6';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Most', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- A finished job of clinic A that used these materials: a list of {lot label, quantity}.
create function tests.job(p_label text, p_work_type text, p_used jsonb default '[]') returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_job(
    '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
    ('00000000-0000-0000-0000-0000000000' || p_work_type)::uuid,
    '00000000-0000-0000-0000-0000000000f1',
    -- One invented patient for every job: an invoice is one patient's.
    p_patient_name => 'Ana Probna'
  );
  insert into tests.ids (label, id) values (p_label, v_id);
  perform public.complete_stage(
    (select s.id from public.job_stages s where s.job_id = v_id and s.sequence = 1),
    'Gotovo.', gen_random_uuid(),
    p_materials => (
      select coalesce(jsonb_agg(jsonb_build_object(
        'lot_id', tests.id(u ->> 'lot'), 'quantity', u ->> 'quantity'
      )), '[]'::jsonb)
      from jsonb_array_elements(p_used) u
    )
  );
end
$$;

-- The one use of a LOT on a job.
create function tests.use(p_job text, p_lot text) returns uuid
language sql stable security definer
as $$
  select t.id from public.inventory_transactions t
  where t.job_id = tests.id(p_job) and t.lot_id = tests.id(p_lot) and t.type = 'consumption'
$$;

-- Moves every use of material of a job to a moment.
create function tests.move_use(p_job text, p_when timestamptz) returns void
language plpgsql security definer
as $$
begin
  alter table public.inventory_transactions disable trigger inventory_transactions_append_only;
  update public.inventory_transactions set created_at = p_when where job_id = tests.id(p_job);
  alter table public.inventory_transactions enable trigger inventory_transactions_append_only;
end
$$;

-- An uploaded invoice of clinic A, finished or left waiting for its PDF.
create function tests.upload(p_number text, p_day date, p_amount numeric, p_finish boolean default true)
returns void
language plpgsql
as $$
declare
  v_id uuid;
  v_path text;
begin
  select invoice_id, object_path into v_id, v_path
  from public.start_invoice(
    '00000000-0000-0000-0000-0000000000c1', p_number, p_day, p_amount, 'racun.pdf', 1000
  );
  insert into tests.ids (label, id) values (p_number, v_id);
  if p_finish then
    insert into storage.objects (bucket_id, name, owner, metadata)
    values ('documents', v_path, (select auth.uid()), '{"size": 1000}');
    perform public.finish_invoice(v_id);
  end if;
end
$$;

-- The PDF of an invoice made from jobs arrives and the invoice is finished.
create function tests.arrive(p_label text) returns void
language plpgsql
as $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, (select auth.uid()), '{"size": 20480}'
  from public.invoices i
  where i.id = tests.id(p_label);
  perform public.finish_invoice(tests.id(p_label));
end
$$;

-- A bank transfer of clinic A on a day, allocated to nothing.
create function tests.pay(p_label text, p_amount numeric, p_day date) returns void
language sql
as $$
  insert into tests.ids (label, id)
  select p_label, public.record_payment(
    '00000000-0000-0000-0000-0000000000c1', p_amount, 'bank_transfer', p_day,
    '[]'::jsonb, gen_random_uuid()
  )
$$;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Saving a month (SRS 20.1)
-- ---------------------------------------------------------------------------------------

select is(
  tests.code(tests.save_sql(tests.m0() + 40, '[]')), 'salary_month_invalid',
  'a month that has not begun is refused'
);
select is(
  tests.code('select public.save_salary_month(null, ''[]'')'), 'salary_month_invalid',
  'no month is refused'
);
select is(
  tests.code(tests.save_sql(date '1999-12-01', '[]')), 'salary_month_invalid',
  'a month of another century is refused'
);
select is(
  tests.code(format('select public.save_salary_month(%L, null)', tests.m0())),
  'salary_rows_invalid', 'no list is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), '{"employee_id": "x"}')), 'salary_rows_invalid',
  'a list that is not a list is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), '["x"]')), 'salary_rows_invalid',
  'a row that is not a row is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), '[{"employee_id": "nobody", "amount": "1"}]')),
  'salary_rows_invalid', 'an id that is not an id is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), '[{"amount": "1"}]')),
  'salary_rows_invalid', 'a row without an employee is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', 'puno'))::text)),
  'salary_rows_invalid', 'an amount that is not a number is refused'
);
select is(
  tests.code(tests.save_sql(
    tests.m0(), jsonb_build_array(tests.row('a2', '1'), tests.row('a2', '2'))::text
  )),
  'salary_rows_invalid', 'the same employee twice is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a4', '1'))::text)),
  'salary_employee_invalid', 'a dentist has no salary here'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a1', '1'))::text)),
  'salary_employee_invalid', 'nor has the owner'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('ff', '1'))::text)),
  'salary_employee_invalid', 'nor somebody who does not exist'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', '-1'))::text)),
  'amount_invalid', 'a salary below zero is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', '1.005'))::text)),
  'amount_invalid', 'a salary with three decimals is refused'
);
select is(
  tests.code(tests.save_sql(
    tests.m0(), jsonb_build_array(tests.row('a2', '1', null, '-0.01'))::text
  )),
  'amount_invalid', 'a payment below zero is refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', '1', '745'))::text)),
  'salary_hours_invalid', 'no month has 745 hours'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', '1', '-1'))::text)),
  'salary_hours_invalid', 'hours below zero are refused'
);
select is(
  tests.code(tests.save_sql(tests.m0(), jsonb_build_array(tests.row('a2', '1', '7.25'))::text)),
  'salary_hours_invalid', 'hours have one decimal at most'
);
select is(
  tests.code(tests.save_sql(
    tests.m0(), jsonb_build_array(tests.row('a2', '1', null, null, repeat('n', 501)))::text
  )),
  'value_too_long', 'a note has a limit'
);
select is(
  tests.code(tests.save_sql(
    tests.m0(), jsonb_build_array(tests.row('a2', '1200'), tests.row('a3', '-5'))::text
  )),
  'amount_invalid', 'one wrong row refuses the list'
);
reset role;
select is((select count(*) from public.salary_records), 0::bigint, 'and nothing of it is saved');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- This month: Ana 1,200.00 with 168 hours and 950.50 paid out, Marko 1,000.10 and nothing
-- else. The day of the month does not matter: the 15th is the month.
select is(
  public.save_salary_month(
    tests.m0() + 14,
    jsonb_build_array(
      tests.row('a2', ' 1200.00 ', '168', '950.50', '  Akontacija  '),
      tests.row('a3', '1000.10')
    )
  ),
  2, 'two records are saved'
);
select is(tests.record('a2', tests.m0()), '1200.00|168.0|950.50|Akontacija',
  'what was typed is kept, trimmed, under the first day of the month');
select is(tests.record('a3', tests.m0()), '1000.10|||', 'what was not typed stays empty, not zero');
select is(tests.audited('salary.saved'), 2::bigint, 'each record is an audit entry');
reset role;
select is(
  (select array_agg(distinct array[created_by, updated_by]::text) from public.salary_records),
  array['{00000000-0000-0000-0000-0000000000a1,00000000-0000-0000-0000-0000000000a1}'],
  'and the records know who entered them'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(
  public.save_salary_month(
    tests.m0(),
    jsonb_build_array(
      tests.row('a2', '1200', '168.0', '950.5', 'Akontacija'),
      tests.row('a3', '1000.10')
    )
  ),
  0, 'saving the same again changes nothing'
);
select is(tests.audited('salary.saved'), 2::bigint, 'and writes no audit entry');

select is(
  public.save_salary_month(tests.m0(), jsonb_build_array(tests.row('a3', '1000.10', '160'))),
  1, 'one changed row is one change'
);
select is(tests.record('a3', tests.m0()), '1000.10|160.0||', 'the row is replaced as a whole');
select is(tests.record('a2', tests.m0()), '1200.00|168.0|950.50|Akontacija',
  'an employee who is not in the list is left alone');

-- Last month: Ana 1,100.00, Iva (who has left since) 300.00, Marko entered by mistake.
select is(
  public.save_salary_month(
    tests.m1(),
    jsonb_build_array(
      tests.row('a2', '1100', null, '1100'), tests.row('a6', '300'), tests.row('a3', '5')
    )
  ),
  3, 'an earlier month is saved, also for somebody who has left'
);
select is(
  public.save_salary_month(tests.m1(), jsonb_build_array(tests.row('a3'))),
  1, 'a row with nothing in it removes the record'
);
select is(tests.record('a3', tests.m1()), null, 'the record is gone');
select is(tests.audited('salary.removed'), 1::bigint, 'and the removal is in the audit log, named');
select is(
  public.save_salary_month(tests.m1(), jsonb_build_array(tests.row('a3'))),
  0, 'removing what is not there changes nothing'
);

-- ---------------------------------------------------------------------------------------
-- The list of "Zaposlenici"
-- ---------------------------------------------------------------------------------------

select is(
  tests.list(tests.m0()),
  'Ana Test:t:1200.00:168.0:950.50 | Iva Test:f::: | Marko Test:t:1000.10:160.0:',
  'this month: the employees who work here, by name, and who left with a record last month'
);
select is(
  tests.list(tests.m1() + 3),
  'Ana Test:t:1100.00::1100.00 | Iva Test:f:300.00:: | Marko Test:t:::',
  'last month: also who has left but has a record; no owner, no dentist'
);
select is(
  tests.list((tests.m1() - interval '1 month')::date),
  'Ana Test:t::: | Marko Test:t:::',
  'the month before: who has left and has no record there or before is not listed'
);
select is(
  tests.code(format('select * from public.salary_month(%L)', tests.m0() + 40)),
  'salary_month_invalid', 'the list of a month that has not begun is refused'
);

-- ---------------------------------------------------------------------------------------
-- The monthly result, compared with a calculation by hand (SRS 20.4)
-- ---------------------------------------------------------------------------------------

select is(
  tests.code('select * from public.monthly_results(1999)'), 'year_invalid',
  'a year of another century is refused'
);
select is(
  tests.code('select * from public.monthly_results(null)'), 'year_invalid', 'no year is refused'
);
select is(
  (select array[count(*)::text, min(month)::text, max(month)::text,
                sum(invoiced + collected + materials + external_costs)::text,
                count(salaries)::text, count(paid_out)::text,
                bool_or(materials_incomplete)::text]
   from public.monthly_results(2001)),
  array['12', '2001-01-01', '2001-12-01', '0.00', '0', '0', 'false'],
  'a year in which nothing happened: twelve months of zero, and no salary rather than zero'
);
select is(
  tests.result(tests.m0()), '0.00|0.00|0.00|f|2200.10|950.50|0.00',
  'so far this month has salaries only: 1,200.00 + 1,000.10, and 950.50 paid out'
);
select is(
  tests.result(tests.m1()), '0.00|0.00|0.00|f|1400.00|1100.00|0.00',
  'and last month 1,100.00 + 300.00, with 1,100.00 paid out'
);

-- Materials. Zirconium: 100 g bought at 2.50. Ceramics: 100 g at 0.33 and 100 g at 0.34,
-- so 0.335 a gram (D26). Wax: received by an employee, so it has no price.
insert into tests.ids select 'zirconium', public.create_material('Cirkonij', 'g');
insert into tests.ids select 'ceramics', public.create_material('Keramika', 'g');
insert into tests.ids select 'wax', public.create_material('Vosak', 'g');
insert into tests.ids
select 'L1', received_lot_id
from public.receive_material(tests.id('zirconium'), 'Z-1', 100, null, 'Dobavljač', 2.50, tests.today());
insert into tests.ids
select 'L2', received_lot_id
from public.receive_material(tests.id('ceramics'), 'K-1', 100, null, 'Dobavljač', 0.33, tests.today());
select received_lot_id
from public.receive_material(tests.id('ceramics'), 'K-1', 100, null, 'Dobavljač', 0.34, tests.today());
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
insert into tests.ids
select 'L3', received_lot_id from public.receive_material(tests.id('wax'), 'V-1', 100);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select public.save_clinic_prices(
  '00000000-0000-0000-0000-0000000000c1',
  jsonb_build_array(
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e1', 'price', '180'),
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e2', 'price', '540')
  )
);

-- THIS MONTH, by hand.
--
-- Materials used:
--   j1  4 g zirconium                        4 x 2.50  = 10.00
--   j2  2 g zirconium, 3 g ceramics          2 x 2.50  =  5.00;  3 x 0.335 = 1.005 -> 1.01
--   j3  1 g zirconium, taken back            0
--   j4  used late in the evening of the last day of last month by the clock in London,
--       which in Zagreb is already this month: 2 g zirconium   2 x 2.50 = 5.00
--                                                              total     21.01
select tests.job('j1', 'e1', '[{"lot": "L1", "quantity": "4"}]');
select tests.job('j2', 'e2', '[{"lot": "L1", "quantity": "2"}, {"lot": "L2", "quantity": "3"}]');
select tests.job('j3', 'e1', '[{"lot": "L1", "quantity": "1"}]');
select public.reverse_inventory_transaction(tests.use('j3', 'L1'), 'Pogrešan unos.');
select tests.job('j4', 'e1', '[{"lot": "L1", "quantity": "2"}]');
select tests.move_use('j4', (tests.m0()::timestamp at time zone 'UTC') - interval '30 minutes');

select is(
  tests.result(tests.m0()), '0.00|0.00|21.01|f|2200.10|950.50|0.00',
  'materials of this month: 10.00 + 5.00 + 1.01 + 5.00 = 21.01; what was taken back is not there'
);

-- External costs: 20.00 and 35.25 this month, 15.00 cancelled.           total 55.25
select public.add_external_cost(tests.id('j1'), 'Glodanje', 20);
select public.add_external_cost(tests.id('j2'), 'Dostava', 35.25, tests.today());
insert into tests.ids select 'cancelled', public.add_external_cost(tests.id('j2'), 'Greška', 15);
select public.cancel_external_cost(tests.id('cancelled'), 'Unesen dvaput.');

-- Invoiced: an invoice made from j1 and j2 (180.00 + 540.00 = 720.00; its PDF is not
-- stored yet, but it has its number and stands), an uploaded one of 100.50, an uploaded
-- one whose PDF never arrived (999.00, does not count: it is not an invoice yet) and an
-- invoice made from j3 and cancelled (180.00, does not count).            total 820.50
select public.set_invoice_settings('Laboratorij Test', 'Izmišljena 2, Zagreb', '11111111111');
-- An invoice is made from an obračun: one of the three jobs, two invoices from it.
insert into tests.ids
select 'statement', public.create_statement(
  array[tests.id('j1'), tests.id('j2'), tests.id('j3')], gen_random_uuid()
);
insert into tests.ids
select 'made', public.create_invoice(
  tests.id('statement'), array[tests.id('j1'), tests.id('j2')], gen_random_uuid()
);
insert into tests.ids
select 'voided', public.create_invoice(
  tests.id('statement'), array[tests.id('j3')], gen_random_uuid()
);
select tests.arrive('voided');
select public.void_invoice(tests.id('voided'), 'Pogrešan posao.');
select tests.upload('U-1', tests.m0(), 100.50);
select tests.upload('U-2', tests.m0(), 999, false);

-- Collected: 300.00 today, and 50.00 that was taken back (does not count).  total 300.00
select tests.pay('p1', 300, tests.today());
select tests.pay('p2', 50, tests.today());
select public.reverse_payment(tests.id('p2'), 'Uplata nije stigla.');

select is(
  tests.result(tests.m0()), '820.50|300.00|21.01|f|2200.10|950.50|55.25',
  'this month by hand: invoiced 720.00 + 100.50, collected 300.00, materials 21.01, salaries 2,200.10, external 20.00 + 35.25'
);
-- The result the screen shows, by hand:
--   by invoices   820.50 - 21.01 - 2,200.10 - 55.25 = -1,455.86
--   by payments   300.00 - 21.01 - 2,200.10 - 55.25 = -1,976.36
select is(
  (select array[
     (r.invoiced - r.materials - r.salaries - r.external_costs)::text,
     (r.collected - r.materials - r.salaries - r.external_costs)::text]
   from public.monthly_results(extract(year from tests.m0())::integer) r
   where r.month = tests.m0()),
  array['-1455.86', '-1976.36'],
  'and the two results follow: -1,455.86 by invoices, -1,976.36 by payments'
);

-- LAST MONTH, by hand.
--
--   invoiced    an uploaded invoice of the 5th                              250.00
--   collected   a transfer of the 11th                                      120.00
--   materials   j5  6 g ceramics on the 11th          6 x 0.335 = 2.01
--               j6  2 g zirconium on the 11th, taken back today: it belongs to the month
--                   of the use, so the two cancel there and nothing reaches this month
--                                                                             2.01
--   salaries    1,100.00 + 300.00                                         1,400.00
--   external    a cost of the 11th                                           40.00
--   result by invoices   250.00 - 2.01 - 1,400.00 - 40.00 = -1,192.01
select tests.upload('U-3', tests.m1() + 4, 250);
select tests.pay('p3', 120, tests.m1() + 10);
select tests.job('j5', 'e1', '[{"lot": "L2", "quantity": "6"}]');
select tests.job('j6', 'e1', '[{"lot": "L1", "quantity": "2"}]');
select tests.move_use('j5', ((tests.m1() + 10)::timestamp + interval '12 hours') at time zone 'Europe/Zagreb');
select tests.move_use('j6', ((tests.m1() + 10)::timestamp + interval '12 hours') at time zone 'Europe/Zagreb');
select public.reverse_inventory_transaction(tests.use('j6', 'L1'), 'Pogrešan unos.');
select public.add_external_cost(tests.id('j5'), 'Glodanje', 40, tests.m1() + 10);

select is(
  tests.result(tests.m1()), '250.00|120.00|2.01|f|1400.00|1100.00|40.00',
  'last month by hand: invoiced 250.00, collected 120.00, materials 2.01, salaries 1,400.00, external 40.00'
);
select is(
  (select (r.invoiced - r.materials - r.salaries - r.external_costs)::text
   from public.monthly_results(extract(year from tests.m1())::integer) r
   where r.month = tests.m1()),
  '-1192.01', 'and its result by invoices is -1,192.01'
);
select is(
  tests.result(tests.m0()), '820.50|300.00|21.01|f|2200.10|950.50|55.25',
  'none of it moved this month: each cost is in the month it belongs to'
);

-- What the job's own card says agrees with the month (the same rounding).
select is(
  (select sum(c.cost) from public.job_material_costs(tests.id('j2')) c)::text, '6.01',
  'the cost of a job''s materials is the same figure the month counts: 5.00 + 1.01'
);

-- A LOT without a price: the month is marked, and the missing part is not counted as
-- zero in silence (D24). The sum stays what is known.
select tests.job('j7', 'e1', '[{"lot": "L3", "quantity": "5"}, {"lot": "L1", "quantity": "1"}]');
select is(
  tests.result(tests.m0()), '820.50|300.00|23.51|t|2200.10|950.50|55.25',
  'wax has no price: the month is marked incomplete, and holds the 2.50 that is known'
);
select is(
  tests.result(tests.m1()), '250.00|120.00|2.01|f|1400.00|1100.00|40.00',
  'the mark is on that month only'
);
select public.set_lot_cost(tests.id('L3'), 0.10, 'Dobavljač');
select is(
  tests.result(tests.m0()), '820.50|300.00|24.01|f|2200.10|950.50|55.25',
  'once the price is entered (0.10) the month is complete: 23.51 + 0.50'
);

-- Material that was not used on a job (a correction of stock) is no cost of a month.
select public.adjust_stock(tests.id('L1'), 50, 'Inventura.');
select is(
  tests.result(tests.m0()), '820.50|300.00|24.01|f|2200.10|950.50|55.25',
  'a correction of stock changes no month'
);

-- A month with no salary entered has none, which is not the same as zero.
select is(
  public.save_salary_month(
    tests.m1(), jsonb_build_array(tests.row('a2'), tests.row('a6'))
  ),
  2, 'the records of last month are removed'
);
select is(
  tests.result(tests.m1()), '250.00|120.00|2.01|f|-|-|40.00',
  'and last month has no salary, not a salary of zero'
);

-- A salary of zero is a salary, and a record with only a note is a record.
select is(
  public.save_salary_month(
    tests.m1(),
    jsonb_build_array(tests.row('a2', '0'), tests.row('a3', null, null, null, 'Neplaćeni dopust'))
  ),
  2, 'zero and a note alone are both saved'
);
select is(
  tests.result(tests.m1()), '250.00|120.00|2.01|f|0.00|-|40.00',
  'a salary of zero that was typed is zero'
);
select is(tests.record('a3', tests.m1()), '|||Neplaćeni dopust', 'the note alone is kept');

-- The year before last month's year holds nothing of all this.
select is(
  (select sum(invoiced + collected + materials + external_costs)::text
   from public.monthly_results(extract(year from tests.m1())::integer - 1)),
  '0.00', 'another year is another year'
);

select * from finish();
rollback;
