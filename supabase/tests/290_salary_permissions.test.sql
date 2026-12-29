-- Phase 14 permissions (BUILD_PHASES 4.8: "Prices, payments, costs, salaries: owner all,
-- employee NO, dentist no, accountant no"; Phase 14: "No other role can reach any of
-- this data through the API"). The table of salaries as every role, direct writes as the
-- owner, and the three functions as everybody who is not the owner. The employee here is
-- the one whose salary it is. Plain SQL only (no psql commands): the file also runs
-- through `npm run test:db:lite`. All data is invented.

begin;

select plan(37);

-- The owner's second step is switched off for the MVP (20270110100000_second_step_off.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.session(p_user uuid, p_aal text default 'aal2') returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

-- The message a statement fails with, or null when it does not fail.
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

-- The first day of this month in Zagreb, as text.
create function tests.month() returns text
language sql stable
as $$ select date_trunc('month', (now() at time zone 'Europe/Zagreb')::date)::date::text $$;

-- a1 owner, a2 the employee whose salary it is, a3 another employee, a4 a dentist,
-- a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'marko@lab.test', '{"full_name": "Marko Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4');

-- Every function of the phase, called with what is really there.
create table tests.calls (fn text primary key, sql text not null);
insert into tests.calls values
  ('salary_month', format('select * from public.salary_month(%L)', tests.month())),
  ('save_salary_month',
   format(
     'select public.save_salary_month(%L, %L)', tests.month(),
     '[{"employee_id": "00000000-0000-0000-0000-0000000000a2", "amount": "1"}]'
   )),
  ('monthly_results',
   format('select * from public.monthly_results(%s)', left(tests.month(), 4)));
grant select on tests.calls to anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- The owner enters, reads, and writes nothing directly
-- ---------------------------------------------------------------------------------------

select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(
  public.save_salary_month(
    tests.month()::date,
    '[{"employee_id": "00000000-0000-0000-0000-0000000000a2",
       "amount": "1200.00", "working_hours": "168", "paid_out": "950.50", "note": "Akontacija"}]'
  ),
  1, 'the owner saves a month'
);
select is(tests.reads('salary_records'), 1::bigint, 'the owner reads the record');
select is(
  (select array[amount::text, working_hours::text, paid_out::text, note]
   from public.salary_month(tests.month()::date)
   where employee_id = '00000000-0000-0000-0000-0000000000a2'),
  array['1200.00', '168.0', '950.50', 'Akontacija'],
  'the owner gets what was typed back'
);
select is(
  (select count(*) from public.monthly_results(left(tests.month(), 4)::integer)), 12::bigint,
  'the owner reads the twelve months of the year'
);

select is(
  tests.code('insert into public.salary_records default values'),
  'permission denied for table salary_records',
  'the owner cannot insert a record directly'
);
select is(
  tests.code('update public.salary_records set amount = 1'),
  'permission denied for table salary_records',
  'the owner cannot update a record directly'
);
select is(
  tests.code('delete from public.salary_records'),
  'permission denied for table salary_records',
  'the owner cannot delete a record directly'
);

reset role;
select is(
  (select count(*) from public.audit_log
   where entity_type = 'salary_records' and action = 'salary.saved'),
  1::bigint, 'the audit log holds the entry, named'
);

-- ---------------------------------------------------------------------------------------
-- Nobody else reads a row or gets past a function
-- ---------------------------------------------------------------------------------------

select tests.session('00000000-0000-0000-0000-0000000000a2');
select is(tests.reads('salary_records'), 0::bigint, 'an employee does not read their own salary');
select is(tests.reads('audit_log'), 0::bigint, 'nor the audit entry about it');
select is(tests.code(c.sql), 'not_allowed', format('the employee is refused by %s', c.fn))
from tests.calls c order by c.fn;
select is(
  tests.code('insert into public.salary_records default values'),
  'permission denied for table salary_records', 'an employee cannot write a record'
);

select tests.session('00000000-0000-0000-0000-0000000000a3');
select is(tests.reads('salary_records'), 0::bigint, 'another employee reads no salary');
select is(tests.code(c.sql), 'not_allowed', format('another employee is refused by %s', c.fn))
from tests.calls c order by c.fn;

select tests.session('00000000-0000-0000-0000-0000000000a4');
select is(tests.reads('salary_records'), 0::bigint, 'a dentist reads no salary');
select is(tests.code(c.sql), 'not_allowed', format('a dentist is refused by %s', c.fn))
from tests.calls c order by c.fn;
select is(
  tests.code('insert into public.salary_records default values'),
  'permission denied for table salary_records', 'a dentist cannot write a record'
);

select tests.session('00000000-0000-0000-0000-0000000000a8');
select is(tests.reads('salary_records'), 0::bigint, 'the accountant reads no salary');
select is(tests.code(c.sql), 'not_allowed', format('the accountant is refused by %s', c.fn))
from tests.calls c order by c.fn;
select is(
  tests.code('insert into public.salary_records default values'),
  'permission denied for table salary_records', 'the accountant cannot write a record'
);

-- The owner with the password only (before the second step) is nobody yet.
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(tests.reads('salary_records'), 0::bigint, 'the owner before the second step reads nothing');
select is(tests.code(c.sql), 'not_allowed', format('and is refused by %s', c.fn))
from tests.calls c order by c.fn;

-- A visitor who is not signed in.
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select is(
  tests.code('select count(*) from public.salary_records'),
  'permission denied for table salary_records', 'a visitor cannot read the table'
);
select is(
  tests.code(c.sql), format('permission denied for function %s', c.fn),
  format('a visitor cannot call %s', c.fn)
)
from tests.calls c order by c.fn;

-- Nothing of what was tried changed the one record.
reset role;
select is(
  (select array[count(*)::text, min(amount)::text] from public.salary_records),
  array['1', '1200.00'], 'after all of that the record is as the owner left it'
);

select * from finish();
rollback;
