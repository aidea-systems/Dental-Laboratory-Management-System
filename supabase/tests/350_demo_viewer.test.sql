-- The view-only owner of the demo (20270118100000): made by the server's key alone, reads
-- what an owner reads, and every change of its requests is refused because the Data API's
-- first call makes the request read-only. Plain SQL only (no psql commands): the file also
-- runs through `npm run test:db:lite`. All data is invented.
--
-- The last part makes this file's own transaction read-only, as a request of the viewer
-- is: nothing after it can write, so it stays last.

begin;

select plan(32);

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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

-- A session that has typed the password and nothing else (`aal1`).
create function tests.password_only(p_user uuid) returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal1')::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

-- What the table says about an account, read without any function of the application.
create function tests.profile_of(p_user uuid) returns text
language sql stable security definer
as $$
  select p.role || '/' || p.status || '/' || p.view_only
  from public.profiles p where p.id = p_user
$$;

-- a1 owner, a2 employee, a7 the login that becomes the viewer, a8 a pending login.
insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', 'x', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', 'x', '{"full_name": "Zaposlenik Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'gost@lab.test', 'x', '{"full_name": "Gost Demo"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'ceka@lab.test', 'x', '{"full_name": "Čeka Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A');

-- ---------------------------------------------------------------------------------------
-- Who can make a view-only account
-- ---------------------------------------------------------------------------------------

select is(
  tests.profile_of('00000000-0000-0000-0000-0000000000a1'), 'owner/active/false',
  'an account is not view-only unless made so'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$update public.profiles set view_only = true where id = '00000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'the owner cannot mark an account view-only'
);
select throws_ok(
  $$select public.make_demo_viewer('00000000-0000-0000-0000-0000000000a7')$$,
  '42501', null, 'nor call the function that does'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$update public.profiles set view_only = true where id = '00000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'nobody marks the own account view-only'
);
select tests.login_role('anon');
select throws_ok(
  $$select public.make_demo_viewer('00000000-0000-0000-0000-0000000000a7')$$,
  '42501', null, 'a visitor cannot make one'
);

select tests.login_role('service_role');
select lives_ok(
  $$select public.make_demo_viewer('00000000-0000-0000-0000-0000000000a7')$$,
  'the server''s key makes a login that was just made the view-only owner'
);
select is(
  tests.profile_of('00000000-0000-0000-0000-0000000000a7'), 'owner/active/true',
  'an owner, in use, view-only'
);
select throws_ok(
  $$select public.make_demo_viewer('00000000-0000-0000-0000-0000000000a2')$$,
  'P0001', 'profile_not_found', 'an account that is in use cannot be turned into one'
);
select is(
  tests.profile_of('00000000-0000-0000-0000-0000000000a2'), 'employee/active/false',
  'and stays what it was'
);

reset role;
select throws_ok(
  $$update public.profiles set view_only = true where id = '00000000-0000-0000-0000-0000000000a2'$$,
  '23514', null, 'only an owner''s account can be view-only'
);

-- ---------------------------------------------------------------------------------------
-- What the viewer is
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(
  (select count(*) from public.clinics), 1::bigint, 'the viewer reads what an owner reads'
);
select is(
  (select count(*) from public.profiles), 4::bigint, 'every account included'
);

-- The second step is not asked of the viewer: one login that everybody shares has no
-- device anybody could hold, and its requests change nothing (the last part of this
-- file). It is asked of every other owner.
reset role;
select ok(private.second_step_required(), 'the second step is switched on');
select tests.password_only('00000000-0000-0000-0000-0000000000a7');
select is(
  private.active_role(), 'owner'::public.user_role,
  'the viewer with the password alone reads as an owner'
);
select is(
  (select count(*) from public.clinics), 1::bigint, 'and reads what an owner reads'
);
select tests.password_only('00000000-0000-0000-0000-0000000000a1');
select is(private.active_role(), null, 'the owner with the password alone has no role');
select is((select count(*) from public.clinics), 0::bigint, 'and reads nothing');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select string_agg(s.full_name, ', ' order by s.full_name) from public.production_staff() s),
  'Vlasnik Test, Zaposlenik Test',
  'the viewer is not one of the people a stage can be given to'
);

-- The login everybody shares keeps its password and its address.
reset role;
select throws_ok(
  $$update auth.users set encrypted_password = 'y' where id = '00000000-0000-0000-0000-0000000000a7'$$,
  'P0001', 'view_only_account', 'the password of the viewer cannot be changed'
);
select throws_ok(
  $$update auth.users set email = 'netko@lab.test' where id = '00000000-0000-0000-0000-0000000000a7'$$,
  'P0001', 'view_only_account', 'nor its address'
);
select lives_ok(
  $$update auth.users set updated_at = now() where id = '00000000-0000-0000-0000-0000000000a7'$$,
  'signing in still writes what it writes'
);
select lives_ok(
  $$update auth.users set encrypted_password = 'y' where id = '00000000-0000-0000-0000-0000000000a2'$$,
  'and everybody else changes a password as before'
);

select is(
  (select count(*) from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'view\_only\_no\_%' and permissive = 'RESTRICTIVE'),
  3::bigint, 'stored files: a restrictive policy for adding, changing and deleting'
);

-- ---------------------------------------------------------------------------------------
-- The Data API's first call
-- ---------------------------------------------------------------------------------------

-- For everybody else it changes nothing.
select tests.login_role('anon');
select lives_ok($$select public.before_request()$$, 'a visitor''s request passes');
select tests.login_role('service_role');
select lives_ok($$select public.before_request()$$, 'the server''s request passes');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.before_request();
select lives_ok(
  $$insert into public.clinics (name) values ('Ordinacija Nova')$$,
  'the owner''s request can write after it'
);
select is(public.request_is_read_only(), false, 'and is told so');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select throws_ok(
  $$select public.request_is_read_only()$$, '42501', null,
  'an account that is not in use is not answered'
);

-- For the viewer it makes the request read-only. LAST: this transaction is one now.
select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select public.before_request();
select is(public.request_is_read_only(), true, 'the viewer''s request is read-only');
select throws_ok(
  $$insert into public.clinics (name) values ('Ordinacija Gosta')$$,
  '25006', null, 'the viewer cannot add a row an owner may add'
);
select throws_ok(
  $$select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', false)$$,
  '25006', null, 'nor change anything through a function of the owner'
);
select is(
  (select count(*) from public.clinics), 2::bigint, 'and still reads'
);

select * from finish();
rollback;
