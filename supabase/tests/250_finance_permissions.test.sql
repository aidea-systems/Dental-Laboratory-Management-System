-- Phase 11 permissions (BUILD_PHASES 4.8: "Prices, payments, costs, salaries: owner all,
-- employee NO, dentist no, accountant no"). The five tables of money as every role, direct
-- writes as the owner, and every function as everybody who is not the owner. The dentist
-- here is the dentist of the clinic whose money it is. Plain SQL only (no psql commands):
-- the file also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(86);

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

-- How many rows of a table the caller reads.
create function tests.reads(p_table text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
end
$$;

-- a1 owner, a2 employee, a4 the dentist of clinic A, a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';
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
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- The owner makes one of everything: a price list, a job with its price, a cost, a
-- payment with an allocation and a credit.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.save_clinic_prices(
  '00000000-0000-0000-0000-0000000000c1',
  '[{"work_type_id": "00000000-0000-0000-0000-0000000000e1", "price": "100.00"}]'
);
insert into tests.ids
select 'job', public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', p_patient_name => $p$Pacijent Test$p$
);
insert into tests.ids
select 'cost', public.add_external_cost(tests.id('job'), 'Vanjska usluga', 20);
insert into tests.ids
select 'payment', public.record_payment(
  '00000000-0000-0000-0000-0000000000c1', 80, 'cash', current_date,
  jsonb_build_array(jsonb_build_object('job_id', tests.id('job'), 'amount', '50')),
  gen_random_uuid(), p_invoice_pending => true
);

reset role;
create table tests.tables (name text primary key);
insert into tests.tables values
  ('clinic_prices'), ('job_financials'), ('external_costs'), ('payments'), ('payment_allocations');
grant select on tests.tables to authenticated;

-- Every function of the phase, called with what is really there.
create table tests.calls (fn text primary key, sql text not null);
insert into tests.calls values
  ('save_clinic_prices',
   $$select public.save_clinic_prices('00000000-0000-0000-0000-0000000000c1', '[]')$$),
  ('set_job_price', format('select public.set_job_price(%L, 1)', tests.id('job'))),
  ('add_external_cost', format('select public.add_external_cost(%L, %L, 1)', tests.id('job'), 'x')),
  ('cancel_external_cost',
   format('select public.cancel_external_cost(%L, %L)', tests.id('cost'), 'x')),
  ('record_payment',
   format(
     $c$select public.record_payment('00000000-0000-0000-0000-0000000000c1', 1, 'bank_transfer', current_date, '[]', %L)$c$,
     gen_random_uuid()
   )),
  ('allocate_credit',
   format(
     $c$select public.allocate_credit('00000000-0000-0000-0000-0000000000c1', %L)$c$,
     jsonb_build_array(jsonb_build_object('job_id', tests.id('job'), 'amount', '1'))
   )),
  ('reverse_payment', format('select public.reverse_payment(%L, %L)', tests.id('payment'), 'x')),
  ('set_payment_invoice',
   format('select public.set_payment_invoice(%L, %L)', tests.id('payment'), 'R-1')),
  ('job_finance', format('select * from public.job_finance(%L)', tests.id('job'))),
  ('job_payments', format('select * from public.job_payments(%L)', tests.id('job'))),
  ('clinic_finance',
   $$select * from public.clinic_finance('00000000-0000-0000-0000-0000000000c1')$$),
  ('clinic_open_jobs',
   $$select * from public.clinic_open_jobs('00000000-0000-0000-0000-0000000000c1')$$),
  ('clinic_payments',
   $$select * from public.clinic_payments('00000000-0000-0000-0000-0000000000c1')$$),
  ('finance_overview', 'select * from public.finance_overview()'),
  ('finance_clinics', 'select * from public.finance_clinics()'),
  ('cash_without_invoice', 'select * from public.cash_without_invoice()'),
  ('jobs_without_price', 'select * from public.jobs_without_price()');
grant select on tests.calls to authenticated;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- The owner reads everything and writes nothing directly
-- ---------------------------------------------------------------------------------------

select ok(tests.reads(t.name) > 0, format('the owner reads %s', t.name))
from tests.tables t order by t.name;

select is(
  tests.code(format('insert into public.%I default values', t.name)),
  format('permission denied for table %s', t.name),
  format('the owner cannot insert into %s directly', t.name)
)
from tests.tables t order by t.name;
select is(
  tests.code(format('update public.%I set created_at = now()', t.name)),
  format('permission denied for table %s', t.name),
  format('the owner cannot update %s directly', t.name)
)
from tests.tables t order by t.name;
select is(
  tests.code(format('delete from public.%I', t.name)),
  format('permission denied for table %s', t.name),
  format('the owner cannot delete from %s', t.name)
)
from tests.tables t order by t.name;

-- ---------------------------------------------------------------------------------------
-- Nobody else reads a row or gets past a function
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.reads(t.name), 0::bigint, format('an employee reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('an employee is refused by %s', c.fn))
from tests.calls c order by c.fn;

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.reads(t.name), 0::bigint,
  format('the dentist of the clinic reads nothing of %s', t.name)
)
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('the dentist is refused by %s', c.fn))
from tests.calls c order by c.fn;

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.reads(t.name), 0::bigint, format('the accountant reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('the accountant is refused by %s', c.fn))
from tests.calls c order by c.fn;

select * from finish();
rollback;
