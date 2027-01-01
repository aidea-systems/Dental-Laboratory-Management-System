-- Phase 10: "The owner cannot reach any data without the second factor."
--
-- The rule is one line in private.active_role(). This file tries it from the side of the
-- person: the same owner account with three kinds of session (second step passed, password
-- only, a token that says nothing about it), and the other roles, who are not asked.
-- 900_permission_audit goes through every table, function and bucket with the same
-- "password only" owner.

-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(37);

-- The owner's second step has a switch (on again since 20270121100000_second_step_on.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

-- A session of this person at this level; null leaves the claim out of the token.
create function tests.session(p_user uuid, p_aal text) returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    case when p_aal is null
      then json_build_object('sub', p_user, 'role', 'authenticated')
      else json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)
    end::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

-- How many rows of a table the caller reads; -1 when the table is closed to them.
create function tests.reads(p_table text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
exception when insufficient_privilege then
  return -1;
end
$$;

-- The SQLSTATE a statement ends with, or 'ok'.
create function tests.outcome(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end
$$;

-- Invented accounts: the owner (a1), an employee (a2), a dentist (a4), the accountant (a8).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor Proba"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racuni Proba"}');
update public.profiles set role = 'owner', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'accountant', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija Proba');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1',
   'Doktor Proba', '00000000-0000-0000-0000-0000000000a4');
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a4';
insert into public.work_types (id, name) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica proba');

-- ---------------------------------------------------------------------------------------
-- The owner, second step passed: the owner.
-- ---------------------------------------------------------------------------------------
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal2');
select is(private.active_role(), 'owner'::public.user_role, 'second step passed: the caller is the owner');
select ok(private.is_owner(), 'second step passed: is_owner');
select is(tests.reads('profiles'), 4::bigint, 'second step passed: reads every account');
select is(tests.reads('clinics'), 1::bigint, 'second step passed: reads the clinics');
select is(
  tests.outcome($$select public.save_template(p_name => 'Predložak proba', p_stages => '[{"name": "Izrada"}]'::jsonb)$$),
  'ok', 'second step passed: a function of the owner runs'
);
select is(tests.reads('production_templates'), 1::bigint, 'second step passed: reads the template');

-- ---------------------------------------------------------------------------------------
-- The same account with the password alone: nobody.
-- ---------------------------------------------------------------------------------------
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(private.active_role(), null, 'password only: the caller has no role');
select ok(not private.is_owner(), 'password only: not the owner');
select ok(not private.is_active(), 'password only: not an active account either');
select is(tests.reads('profiles'), 1::bigint, 'password only: reads one account');
select is(
  (select role::text || '/' || status::text from public.profiles),
  'owner/active',
  'password only: that account is the caller''s own, so the application knows to ask for the code'
);
select is(tests.reads('clinics'), 0::bigint, 'password only: no clinic');
select is(tests.reads('dentists'), 0::bigint, 'password only: no dentist');
select is(tests.reads('work_types'), 0::bigint, 'password only: no type of work');
select is(tests.reads('production_templates'), 0::bigint, 'password only: no template');
select is(tests.reads('settings'), 0::bigint, 'password only: no setting');
select is(tests.reads('audit_log'), 0::bigint, 'password only: no audit log');
select is(
  tests.outcome($$select public.save_template(p_name => 'Drugi predložak', p_stages => '[{"name": "Izrada"}]'::jsonb)$$),
  '42501', 'password only: a function of the owner refuses'
);
select is(
  tests.outcome($$select public.owner_dashboard()$$),
  '42501', 'password only: the dashboard refuses'
);
select is(
  tests.outcome($$insert into public.clinics (name) values ('Ordinacija Uljez')$$),
  '42501', 'password only: no clinic can be added'
);
update public.profiles set full_name = 'Promijenjeno' where id = (select auth.uid());
reset role;
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
  'Vlasnik Proba',
  'password only: not even the caller''s own name can be changed'
);

-- A token that says nothing about the level, or something unknown, is not a second step.
select tests.session('00000000-0000-0000-0000-0000000000a1', null);
select is(private.active_role(), null, 'no level in the token: no role');
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal3');
select is(private.active_role(), null, 'an unknown level: no role');
select tests.session('00000000-0000-0000-0000-0000000000a1', 'AAL2');
select is(private.active_role(), null, 'the level is compared exactly');

-- ---------------------------------------------------------------------------------------
-- The employee and the accountant are not asked for a second step, and gain nothing by
-- one. The people of a clinic are asked (20270202100000): the last part of this file.
-- ---------------------------------------------------------------------------------------
select tests.session('00000000-0000-0000-0000-0000000000a2', 'aal1');
select is(private.active_role(), 'employee'::public.user_role, 'an employee with the password only is an employee');
select tests.session('00000000-0000-0000-0000-0000000000a8', 'aal1');
select is(private.active_role(), 'accountant'::public.user_role, 'the accountant with the password only is the accountant');
select tests.session('00000000-0000-0000-0000-0000000000a2', 'aal2');
select is(private.active_role(), 'employee'::public.user_role, 'a second step does not make an employee more than an employee');
select ok(not private.is_owner(), 'and certainly not the owner');

-- ---------------------------------------------------------------------------------------
-- A dentist signs in in two steps as well: the password alone gives no role, no clinic
-- and no dentist record, so nothing of the clinic is read and no function answers.
-- ---------------------------------------------------------------------------------------
select tests.session('00000000-0000-0000-0000-0000000000a4', 'aal1');
select is(private.active_role(), null, 'a dentist with the password only has no role');
select is(private.current_clinic_id(), null, 'and no clinic');
select is(tests.reads('clinics'), 0::bigint, 'reads no clinic');
select is(tests.reads('dentists'), 0::bigint, 'and no dentist');
select is(tests.reads('profiles'), 1::bigint, 'only the own account');
select throws_ok(
  $$select public.my_connection_code()$$, '42501', 'not_allowed',
  'and the clinic''s code is not read'
);
select tests.session('00000000-0000-0000-0000-0000000000a4', 'aal2');
select is(private.active_role(), 'dentist'::public.user_role, 'with the second step: a dentist');
select isnt(private.current_clinic_id(), null, 'with a clinic');
select is(tests.reads('clinics'), 1::bigint, 'who reads the own clinic');

reset role;
select * from finish();
rollback;
