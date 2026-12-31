-- The owner's second step when its switch is off (20270110100000_second_step_off.sql; it
-- was off for the MVP and is on again since 20270121100000_second_step_on.sql). The switch
-- is turned off here, inside this file's transaction, which is rolled back at the end.
-- Then the password is enough for the owner, as for every other role; accounts that are
-- not active still have no role. 200_second_step tests the rule as it works when on.

-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(15);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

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

-- Invented accounts: the owner (a1), an employee (a2), a second owner account that was
-- deactivated (a3).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'bivsi@lab.test', '{"full_name": "Bivsi Proba"}');
update public.profiles set role = 'owner', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'owner', status = 'deactivated'
where id = '00000000-0000-0000-0000-0000000000a3';
insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija Proba');

select ok(private.second_step_required(), 'the second step is switched on in the database');
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select false $$;
select ok(not private.second_step_required(), 'switched off for this file');

-- The owner with the password alone is the owner.
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(private.active_role(), 'owner'::public.user_role, 'password only: the caller is the owner');
select ok(private.is_owner(), 'password only: is_owner');
select is((select count(*) from public.clinics), 1::bigint, 'password only: reads the clinics');
select is(
  tests.outcome($$select public.save_template(p_name => 'Predložak proba', p_stages => '[{"name": "Izrada"}]'::jsonb)$$),
  'ok', 'password only: a function of the owner runs'
);
select is(tests.outcome($$select public.owner_dashboard()$$), 'ok', 'password only: the dashboard opens');
select tests.session('00000000-0000-0000-0000-0000000000a1', null);
select is(private.active_role(), 'owner'::public.user_role, 'no level in the token: still the owner');
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal2');
select is(private.active_role(), 'owner'::public.user_role, 'a second step passed anyway: the owner');

-- What is not active has no role, as before.
select tests.session('00000000-0000-0000-0000-0000000000a3', 'aal1');
select is(private.active_role(), null, 'a deactivated owner account: no role');
select is((select count(*) from public.clinics), 0::bigint, 'a deactivated owner account: no clinic');

-- The other roles are unchanged.
select tests.session('00000000-0000-0000-0000-0000000000a2', 'aal1');
select is(private.active_role(), 'employee'::public.user_role, 'an employee is an employee');
select ok(not private.is_owner(), 'and not the owner');

-- The switch is what decides: turned on, the password alone gives the owner nothing again.
reset role;
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(private.active_role(), null, 'switched on: password only gives no role');
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal2');
select is(private.active_role(), 'owner'::public.user_role, 'switched on: the second step gives the owner');

reset role;
select * from finish();
rollback;
