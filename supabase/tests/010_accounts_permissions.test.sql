-- Phase 1 permissions: every table, for every role and every account status.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(144);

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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

create function tests.visible(p_table text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
end
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'racunovodstvo@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'odbijen@lab.test', '{"full_name": "Doktor Odbijen"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'bivsi@lab.test', '{"full_name": "Bivsi Zaposlenik"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'doktor.c@lab.test', '{"full_name": "Doktor C"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a3';
update public.profiles set status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a4',
    '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a9'
  );
update public.profiles set status = 'rejected'
  where id = '00000000-0000-0000-0000-0000000000a7';
update public.profiles set role = 'employee', status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A'),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B');

insert into public.dentists (id, clinic_id, full_name, profile_id, is_active) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4', true),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c1', 'Doktor bez racuna',
   null, true),
  -- An active login whose dentist record was deactivated: has left the clinic.
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000c1', 'Doktor C',
   '00000000-0000-0000-0000-0000000000a9', false),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5', true);

insert into public.invitations (email, role, full_name, token_hash, expires_at, created_by, laboratory_id) values
  ('novi@lab.test', 'employee', 'Novi Zaposlenik', repeat('a', 64), now() + interval '7 days',
   '00000000-0000-0000-0000-0000000000a1', (select private.only_laboratory()));

insert into public.notifications (recipient_id, type)
select id, 'test_notice' from public.profiles;

insert into public.counters (key, laboratory_id, value)
values ('test', (select private.only_laboratory()), 1);

-- ---------------------------------------------------------------------------------------
-- Not signed in: nothing at all
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select throws_ok('select count(*) from public.profiles', '42501', null, 'anon: profiles denied');
select throws_ok('select count(*) from public.clinics', '42501', null, 'anon: clinics denied');
select throws_ok('select count(*) from public.dentists', '42501', null, 'anon: dentists denied');
select throws_ok('select count(*) from public.invitations', '42501', null, 'anon: invitations denied');
select throws_ok('select count(*) from public.notifications', '42501', null, 'anon: notifications denied');
select throws_ok('select count(*) from public.audit_log', '42501', null, 'anon: audit_log denied');
select throws_ok('select count(*) from public.counters', '42501', null, 'anon: counters denied');
select throws_ok('select count(*) from public.settings', '42501', null, 'anon: settings denied');
select throws_ok(
  $$ insert into public.clinics (name) values ('Ubacena') $$,
  '42501', null, 'anon: cannot insert a clinic'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000a6', null, 'X', null) $$,
  '42501', null, 'anon: cannot call approve_dentist'
);
select throws_ok(
  $$ select public.create_invitation('x@lab.test', 'employee', 'X', repeat('b', 64)) $$,
  '42501', null, 'anon: cannot call create_invitation'
);
select throws_ok(
  $$ select * from public.get_invitation(repeat('a', 64)) $$,
  '42501', null, 'anon: cannot call get_invitation'
);
select throws_ok(
  $$ select public.bootstrap_owner('00000000-0000-0000-0000-0000000000a6') $$,
  '42501', null, 'anon: cannot call bootstrap_owner'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Owner: everything in this phase, except the things nobody may do directly
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(tests.visible('profiles'), 9::bigint, 'owner: all profiles');
select is(tests.visible('clinics'), 2::bigint, 'owner: all clinics');
select is(tests.visible('dentists'), 4::bigint, 'owner: all dentists');
select is(tests.visible('invitations'), 1::bigint, 'owner: invitations');
select is(tests.visible('notifications'), 1::bigint, 'owner: only own notifications');
select cmp_ok(tests.visible('audit_log'), '>', 0::bigint, 'owner: audit log');
select cmp_ok(tests.visible('settings'), '>', 0::bigint, 'owner: settings');
select throws_ok('select count(*) from public.counters', '42501', null, 'owner: counters denied');

select lives_ok(
  $$ insert into public.clinics (name, oib) values ('Ordinacija Nova', '12345678903') $$,
  'owner: can add a clinic'
);
select is(
  (select created_by from public.clinics where name = 'Ordinacija Nova'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'owner: created_by is stamped by the database'
);
select throws_ok(
  $$ insert into public.clinics (name, created_by)
     values ('Ordinacija Kriva', '00000000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'owner: cannot choose created_by'
);
select throws_ok(
  $$ insert into public.clinics (name, oib) values ('Ordinacija Kriva', '123') $$,
  '23514', null, 'owner: OIB must be 11 digits'
);
select isnt_empty(
  $$ update public.clinics set is_active = false
     where id = '00000000-0000-0000-0000-0000000000c2' returning id $$,
  'owner: can deactivate a clinic'
);
select throws_ok(
  $$ delete from public.clinics where id = '00000000-0000-0000-0000-0000000000c2' $$,
  '42501', null, 'owner: cannot delete a clinic'
);

select lives_ok(
  $$ insert into public.dentists (clinic_id, full_name)
     values ('00000000-0000-0000-0000-0000000000c1', 'Doktor Novi') $$,
  'owner: can add a dentist without a login (D13)'
);
select throws_ok(
  $$ insert into public.dentists (clinic_id, full_name, profile_id)
     values ('00000000-0000-0000-0000-0000000000c1', 'Doktor Krivi',
             '00000000-0000-0000-0000-0000000000a6') $$,
  '42501', null, 'owner: cannot tie a login to a clinic with a direct insert'
);
select throws_ok(
  $$ update public.dentists set profile_id = '00000000-0000-0000-0000-0000000000a6'
     where id = '00000000-0000-0000-0000-0000000000d2' $$,
  '42501', null, 'owner: cannot tie a login to a clinic with a direct update'
);
select throws_ok(
  $$ update public.dentists set clinic_id = '00000000-0000-0000-0000-0000000000c2'
     where id = '00000000-0000-0000-0000-0000000000d1' $$,
  '42501', null, 'owner: cannot move a dentist to another clinic with a direct update'
);
select isnt_empty(
  $$ update public.dentists set phone = '091 000 000'
     where id = '00000000-0000-0000-0000-0000000000d2' returning id $$,
  'owner: can edit a dentist'
);
select throws_ok(
  $$ delete from public.dentists where id = '00000000-0000-0000-0000-0000000000d2' $$,
  '42501', null, 'owner: cannot delete a dentist'
);

select throws_ok(
  $$ update public.profiles set role = 'employee'
     where id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', null, 'owner: cannot change own role'
);
select throws_ok(
  $$ update public.profiles set status = 'active'
     where id = '00000000-0000-0000-0000-0000000000a6' $$,
  '42501', null, 'owner: cannot change a status with a direct update'
);
select is_empty(
  $$ update public.profiles set full_name = 'Promijenjen'
     where id = '00000000-0000-0000-0000-0000000000a2' returning id $$,
  'owner: cannot rename somebody else'
);
select isnt_empty(
  $$ update public.profiles set full_name = 'Vlasnik Novi'
     where id = '00000000-0000-0000-0000-0000000000a1' returning id $$,
  'owner: can change own name'
);
select throws_ok(
  $$ delete from public.profiles where id = '00000000-0000-0000-0000-0000000000a6' $$,
  '42501', null, 'owner: cannot delete a profile'
);

select throws_ok(
  $$ insert into public.invitations (email, role, full_name, token_hash, expires_at)
     values ('y@lab.test', 'employee', 'Y', repeat('c', 64), now() + interval '1 day') $$,
  '42501', null, 'owner: cannot insert an invitation directly'
);
select throws_ok(
  $$ update public.invitations set expires_at = now() + interval '10 years' $$,
  '42501', null, 'owner: cannot extend an invitation directly'
);

select throws_ok(
  $$ insert into public.notifications (recipient_id, type)
     values ('00000000-0000-0000-0000-0000000000a2', 'fake_notice') $$,
  '42501', null, 'owner: cannot insert a notification directly'
);
select isnt_empty(
  $$ update public.notifications set read_at = now() returning id $$,
  'owner: can mark own notification read'
);
select throws_ok(
  $$ update public.notifications set type = 'changed' $$,
  '42501', null, 'owner: cannot rewrite a notification'
);

select throws_ok(
  $$ insert into public.audit_log (action, entity_type) values ('fake', 'profiles') $$,
  '42501', null, 'owner: cannot write the audit log'
);
select throws_ok(
  $$ update public.audit_log set action = 'changed' $$,
  '42501', null, 'owner: cannot change the audit log'
);
select throws_ok(
  $$ delete from public.audit_log $$,
  '42501', null, 'owner: cannot delete from the audit log'
);

select isnt_empty(
  $$ update public.settings set value = '14'::jsonb
     where key = 'invitation_valid_days' returning id $$,
  'owner: can change a setting'
);
select throws_ok(
  $$ update public.settings set key = 'other_key' $$,
  '42501', null, 'owner: cannot rename a setting'
);
select throws_ok(
  $$ insert into public.settings (key, value) values ('new_key', '1'::jsonb) $$,
  '42501', null, 'owner: cannot add a setting'
);

select throws_ok(
  $$ select * from public.get_invitation(repeat('a', 64)) $$,
  '42501', null, 'owner: get_invitation is for the server only'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('a', 64), '00000000-0000-0000-0000-0000000000a6') $$,
  '42501', null, 'owner: redeem_invitation is for the server only'
);
select throws_ok(
  $$ select public.bootstrap_owner('00000000-0000-0000-0000-0000000000a6') $$,
  '42501', null, 'owner: bootstrap_owner is for the server only'
);
select throws_ok(
  $$ select private.notify('00000000-0000-0000-0000-0000000000a2', 'fake_notice', '{}'::jsonb) $$,
  '42501', null, 'owner: cannot call the internal notify helper'
);

reset role;
update public.clinics set is_active = true where id = '00000000-0000-0000-0000-0000000000c2';

-- ---------------------------------------------------------------------------------------
-- Employee and accountant: own profile and own notifications, nothing else
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select is(tests.visible('profiles'), 1::bigint, 'employee: only own profile');
select is(tests.visible('clinics'), 0::bigint, 'employee: no clinics');
select is(tests.visible('dentists'), 0::bigint, 'employee: no dentists');
select is(tests.visible('invitations'), 0::bigint, 'employee: no invitations');
select is(tests.visible('notifications'), 1::bigint, 'employee: only own notifications');
select is(tests.visible('audit_log'), 0::bigint, 'employee: no audit log');
select is(tests.visible('settings'), 0::bigint, 'employee: no settings');
select throws_ok('select count(*) from public.counters', '42501', null, 'employee: counters denied');

select throws_ok(
  $$ insert into public.clinics (name) values ('Ubacena') $$,
  '42501', null, 'employee: cannot add a clinic'
);
select is_empty(
  $$ update public.clinics set name = 'Promijenjena' returning id $$,
  'employee: cannot edit a clinic'
);
select throws_ok(
  $$ insert into public.dentists (clinic_id, full_name)
     values ('00000000-0000-0000-0000-0000000000c1', 'Ubacen') $$,
  '42501', null, 'employee: cannot add a dentist'
);
select throws_ok(
  $$ update public.profiles set role = 'owner'
     where id = '00000000-0000-0000-0000-0000000000a2' $$,
  '42501', null, 'employee: cannot change own role'
);
select throws_ok(
  $$ update public.profiles set status = 'active'
     where id = '00000000-0000-0000-0000-0000000000a2' $$,
  '42501', null, 'employee: cannot change own status'
);
select isnt_empty(
  $$ update public.profiles set phone = '098 111 222'
     where id = '00000000-0000-0000-0000-0000000000a2' returning id $$,
  'employee: can change own phone'
);
select is_empty(
  $$ update public.profiles set full_name = 'Promijenjen'
     where id = '00000000-0000-0000-0000-0000000000a1' returning id $$,
  'employee: cannot rename the owner'
);
select is_empty(
  $$ update public.notifications set read_at = now()
     where recipient_id <> '00000000-0000-0000-0000-0000000000a2' returning id $$,
  'employee: cannot touch other people''s notifications'
);
select is_empty(
  $$ update public.settings set value = '99'::jsonb returning id $$,
  'employee: cannot change a setting'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000a6', null, 'X', null) $$,
  '42501', 'not_allowed', 'employee: cannot approve a dentist'
);
select throws_ok(
  $$ select public.reject_dentist('00000000-0000-0000-0000-0000000000a6') $$,
  '42501', 'not_allowed', 'employee: cannot reject a dentist'
);
select throws_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000a3', false) $$,
  '42501', 'not_allowed', 'employee: cannot deactivate a user'
);
select throws_ok(
  $$ select public.create_invitation('x@lab.test', 'employee', 'X', repeat('b', 64)) $$,
  '42501', 'not_allowed', 'employee: cannot invite'
);
select throws_ok(
  $$ select public.renew_invitation(
       (select id from public.invitations limit 1), repeat('b', 64)) $$,
  '42501', 'not_allowed', 'employee: cannot renew an invitation'
);
select throws_ok(
  $$ select public.revoke_invitation('00000000-0000-0000-0000-0000000000a6') $$,
  '42501', 'not_allowed', 'employee: cannot revoke an invitation'
);

reset role;
select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select is(tests.visible('profiles'), 1::bigint, 'accountant: only own profile');
select is(tests.visible('clinics'), 0::bigint, 'accountant: no clinics');
select is(tests.visible('dentists'), 0::bigint, 'accountant: no dentists');
select is(tests.visible('invitations'), 0::bigint, 'accountant: no invitations');
select is(tests.visible('notifications'), 1::bigint, 'accountant: only own notifications');
select is(tests.visible('audit_log'), 0::bigint, 'accountant: no audit log');
select is(tests.visible('settings'), 0::bigint, 'accountant: no settings');
select throws_ok('select count(*) from public.counters', '42501', null, 'accountant: counters denied');
select throws_ok(
  $$ insert into public.clinics (name) values ('Ubacena') $$,
  '42501', null, 'accountant: cannot add a clinic'
);
select throws_ok(
  $$ update public.profiles set role = 'owner'
     where id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', null, 'accountant: cannot change own role'
);
select throws_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000a2', false) $$,
  '42501', 'not_allowed', 'accountant: cannot deactivate a user'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- Dentist: own clinic and its dentists, read only
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select is(tests.visible('profiles'), 1::bigint, 'dentist: only own profile');
select is(tests.visible('clinics'), 1::bigint, 'dentist: one clinic');
select is(
  (select name from public.clinics),
  'Ordinacija A',
  'dentist: and it is their own clinic'
);
-- Three from the fixtures and the one the owner added above.
select is(tests.visible('dentists'), 4::bigint, 'dentist: the dentists of their own clinic');
select is_empty(
  $$ select 1 from public.dentists
     where clinic_id <> '00000000-0000-0000-0000-0000000000c1' $$,
  'dentist: no dentist of another clinic'
);
select is(tests.visible('invitations'), 0::bigint, 'dentist: no invitations');
select is(tests.visible('notifications'), 1::bigint, 'dentist: only own notifications');
select is(tests.visible('audit_log'), 0::bigint, 'dentist: no audit log');
select is(tests.visible('settings'), 0::bigint, 'dentist: no settings');
select throws_ok('select count(*) from public.counters', '42501', null, 'dentist: counters denied');

select is_empty(
  $$ update public.clinics set name = 'Moja ordinacija' returning id $$,
  'dentist: cannot edit their clinic'
);
select throws_ok(
  $$ insert into public.clinics (name) values ('Ubacena') $$,
  '42501', null, 'dentist: cannot add a clinic'
);
select is_empty(
  $$ update public.dentists set full_name = 'Promijenjen' returning id $$,
  'dentist: cannot edit dentist records'
);
select throws_ok(
  $$ update public.dentists set clinic_id = '00000000-0000-0000-0000-0000000000c2'
     where profile_id = '00000000-0000-0000-0000-0000000000a4' $$,
  '42501', null, 'dentist: cannot change own clinic'
);
select throws_ok(
  $$ insert into public.dentists (clinic_id, full_name)
     values ('00000000-0000-0000-0000-0000000000c2', 'Ubacen') $$,
  '42501', null, 'dentist: cannot add a dentist record'
);
select throws_ok(
  $$ update public.profiles set role = 'owner'
     where id = '00000000-0000-0000-0000-0000000000a4' $$,
  '42501', null, 'dentist: cannot change own role'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000a6', null, 'X', null) $$,
  '42501', 'not_allowed', 'dentist: cannot approve a dentist'
);

reset role;
select tests.login_as('00000000-0000-0000-0000-0000000000a5');

select is(
  (select name from public.clinics),
  'Ordinacija B',
  'dentist of another clinic: sees only their own clinic'
);
select is(tests.visible('dentists'), 1::bigint, 'dentist of another clinic: only its dentists');

reset role;
select tests.login_as('00000000-0000-0000-0000-0000000000a9');

select is(tests.visible('profiles'), 1::bigint, 'dentist who left the clinic: own profile');
select is(tests.visible('clinics'), 0::bigint, 'dentist who left the clinic: no clinic');
select is(tests.visible('dentists'), 0::bigint, 'dentist who left the clinic: no dentists');

reset role;

-- ---------------------------------------------------------------------------------------
-- Pending, rejected, deactivated: own profile row and nothing else
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a6');

select is(tests.visible('profiles'), 1::bigint, 'pending: only own profile');
select is(
  (select status::text from public.profiles),
  'pending',
  'pending: can read own status'
);
select is(tests.visible('clinics'), 0::bigint, 'pending: no clinics');
select is(tests.visible('dentists'), 0::bigint, 'pending: no dentists');
select is(tests.visible('invitations'), 0::bigint, 'pending: no invitations');
select is(tests.visible('notifications'), 0::bigint, 'pending: no notifications, not even own');
select is(tests.visible('audit_log'), 0::bigint, 'pending: no audit log');
select is(tests.visible('settings'), 0::bigint, 'pending: no settings');
select throws_ok('select count(*) from public.counters', '42501', null, 'pending: counters denied');
select is_empty(
  $$ update public.profiles set full_name = 'Promijenjen'
     where id = '00000000-0000-0000-0000-0000000000a6' returning id $$,
  'pending: cannot edit own profile'
);
select throws_ok(
  $$ update public.profiles set status = 'active'
     where id = '00000000-0000-0000-0000-0000000000a6' $$,
  '42501', null, 'pending: cannot approve themselves'
);
select throws_ok(
  $$ update public.profiles set role = 'owner'
     where id = '00000000-0000-0000-0000-0000000000a6' $$,
  '42501', null, 'pending: cannot change own role'
);
select throws_ok(
  $$ insert into public.clinics (name) values ('Ubacena') $$,
  '42501', null, 'pending: cannot add a clinic'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000a6', null, 'X', null) $$,
  '42501', 'not_allowed', 'pending: cannot approve themselves through the function'
);
select is_empty(
  $$ update public.notifications set read_at = now() returning id $$,
  'pending: cannot mark notifications'
);

reset role;
select tests.login_as('00000000-0000-0000-0000-0000000000a7');

select is(tests.visible('profiles'), 1::bigint, 'rejected: only own profile');
select is(tests.visible('clinics'), 0::bigint, 'rejected: no clinics');
select is(tests.visible('dentists'), 0::bigint, 'rejected: no dentists');
select is(tests.visible('notifications'), 0::bigint, 'rejected: no notifications');
select is(tests.visible('audit_log'), 0::bigint, 'rejected: no audit log');
select is(tests.visible('settings'), 0::bigint, 'rejected: no settings');
select is(tests.visible('invitations'), 0::bigint, 'rejected: no invitations');
select throws_ok(
  $$ update public.profiles set status = 'active'
     where id = '00000000-0000-0000-0000-0000000000a7' $$,
  '42501', null, 'rejected: cannot change own status'
);

reset role;
select tests.login_as('00000000-0000-0000-0000-0000000000a8');

select is(tests.visible('profiles'), 1::bigint, 'deactivated: only own profile');
select is(tests.visible('clinics'), 0::bigint, 'deactivated: no clinics');
select is(tests.visible('dentists'), 0::bigint, 'deactivated: no dentists');
select is(tests.visible('notifications'), 0::bigint, 'deactivated: no notifications');
select is(tests.visible('audit_log'), 0::bigint, 'deactivated: no audit log');
select is(tests.visible('settings'), 0::bigint, 'deactivated: no settings');
select is(tests.visible('invitations'), 0::bigint, 'deactivated: no invitations');
select is_empty(
  $$ update public.profiles set full_name = 'Promijenjen'
     where id = '00000000-0000-0000-0000-0000000000a8' returning id $$,
  'deactivated: cannot edit own profile'
);
select throws_ok(
  $$ update public.profiles set status = 'active'
     where id = '00000000-0000-0000-0000-0000000000a8' $$,
  '42501', null, 'deactivated: cannot reactivate themselves'
);

reset role;

-- ---------------------------------------------------------------------------------------
-- The audit log cannot be rewritten by anyone, including the database owner
-- ---------------------------------------------------------------------------------------

select throws_ok(
  $$ update public.audit_log set action = 'changed' $$,
  '42501', 'append_only', 'audit log: update is refused even for the table owner'
);
select throws_ok(
  $$ delete from public.audit_log $$,
  '42501', 'append_only', 'audit log: delete is refused even for the table owner'
);
select throws_ok(
  $$ truncate public.audit_log $$,
  '42501', 'append_only', 'audit log: truncate is refused even for the table owner'
);

select * from finish();
rollback;
