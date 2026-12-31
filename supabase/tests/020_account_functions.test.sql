-- Phase 1 behaviour: sign-up, first owner, approval, invitations, deactivation, audit.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(104);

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

-- ---------------------------------------------------------------------------------------
-- The first owner
-- ---------------------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (
  '00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test',
  '{"full_name": "Vlasnik Test"}', '{"onboarding": "setup"}'
);

select is(
  (select role::text || '/' || status::text from public.profiles
   where id = '00000000-0000-0000-0000-0000000000a1'),
  'dentist/pending',
  'a new login is a pending dentist, also when created by the set-up script'
);

select tests.login_role('service_role');
select lives_ok(
  $$ select public.bootstrap_owner('00000000-0000-0000-0000-0000000000a1') $$,
  'bootstrap_owner: makes the first owner'
);
reset role;

select is(
  (select role::text || '/' || status::text from public.profiles
   where id = '00000000-0000-0000-0000-0000000000a1'),
  'owner/active',
  'bootstrap_owner: the account is an active owner'
);

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (
  '00000000-0000-0000-0000-0000000000a2', 'drugi.vlasnik@lab.test',
  '{"full_name": "Drugi Vlasnik"}', '{"onboarding": "setup"}'
);

select tests.login_role('service_role');
select throws_ok(
  $$ select public.bootstrap_owner('00000000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'owner_exists', 'bootstrap_owner: refuses when an owner already exists'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- Sign-up: whatever the request says, the result is a pending dentist
-- ---------------------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values (
  '00000000-0000-0000-0000-0000000000b1', 'zli@lab.test',
  '{"full_name": "  Zli Korisnik  ", "role": "owner", "status": "active", "phone": "091 123 456",
    "clinic_name": "Ordinacija Osmijeh", "is_owner": true, "app_metadata": {"role": "owner"}}'
);

select is(
  (select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'dentist',
  'sign-up: a role sent in the request is ignored'
);
select is(
  (select status::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'pending',
  'sign-up: a status sent in the request is ignored'
);
select is(
  (select full_name || '|' || phone || '|' || requested_clinic_name || '|' || email
   from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'Zli Korisnik|091 123 456|Ordinacija Osmijeh|zli@lab.test',
  'sign-up: name, phone and the typed clinic name are kept as text'
);
select is(
  (select count(*) from public.dentists where profile_id = '00000000-0000-0000-0000-0000000000b1'),
  0::bigint,
  'sign-up: no clinic is attached'
);
select is(
  (select payload ->> 'full_name' from public.notifications
   where recipient_id = '00000000-0000-0000-0000-0000000000a1' and type = 'dentist_pending'
     and payload ->> 'profile_id' = '00000000-0000-0000-0000-0000000000b1'),
  'Zli Korisnik',
  'sign-up: the owner is told a dentist is waiting'
);
select is(
  (select count(*) from public.notifications
   where type = 'dentist_pending'
     and payload ->> 'profile_id' = '00000000-0000-0000-0000-0000000000a2'),
  0::bigint,
  'sign-up: no "waiting for approval" notice for accounts our own server creates'
);

select lives_ok(
  $$ insert into auth.users (id, email) values
       ('00000000-0000-0000-0000-0000000000b2', 'bez.imena@lab.test') $$,
  'sign-up: works without any details'
);
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-0000000000b2'),
  'bez.imena',
  'sign-up: a missing name falls back to the e-mail name'
);
select lives_ok(
  format(
    $$ insert into auth.users (id, email, raw_user_meta_data) values
         ('00000000-0000-0000-0000-0000000000b3', 'dugo@lab.test', %L) $$,
    json_build_object(
      'full_name', repeat('x', 500), 'phone', repeat('1', 500), 'clinic_name', repeat('y', 500)
    )::text
  ),
  'sign-up: over-long details do not break registration'
);
select is(
  (select char_length(full_name) || '/' || char_length(phone) || '/' || char_length(requested_clinic_name)
   from public.profiles where id = '00000000-0000-0000-0000-0000000000b3'),
  '120/40/160',
  'sign-up: over-long details are cut to length'
);
select lives_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data) values
       ('00000000-0000-0000-0000-0000000000b4', 'cudno@lab.test', '["not", "an", "object"]') $$,
  'sign-up: details that are not an object do not break registration'
);
select is(
  (select role::text || '/' || status::text from public.profiles
   where id = '00000000-0000-0000-0000-0000000000b4'),
  'dentist/pending',
  'sign-up: and the result is still a pending dentist'
);

update auth.users set email = 'zli.novi@lab.test' where id = '00000000-0000-0000-0000-0000000000b1';
select is(
  (select email from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'zli.novi@lab.test',
  'a changed login e-mail is copied to the profile'
);

-- ---------------------------------------------------------------------------------------
-- Approval and rejection
-- ---------------------------------------------------------------------------------------

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true),
  ('00000000-0000-0000-0000-0000000000c3', 'Ordinacija Zatvorena', false);
insert into public.dentists (id, clinic_id, full_name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor bez racuna'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor iz B');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b1') $$,
  'P0001', 'clinic_required', 'approve: a clinic is required'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b1',
       '00000000-0000-0000-0000-0000000000c1', 'I nova', null) $$,
  'P0001', 'clinic_required', 'approve: an existing clinic and a new one cannot both be given'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b1',
       '00000000-0000-0000-0000-0000000000c3', null, null) $$,
  'P0001', 'clinic_not_found', 'approve: a deactivated clinic cannot be used'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b1',
       '00000000-0000-0000-0000-0000000000c1', null, '00000000-0000-0000-0000-0000000000d2') $$,
  'P0001', 'dentist_not_linkable', 'approve: cannot link to a dentist record of another clinic'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000a1', null, 'X', null) $$,
  'P0001', 'profile_not_pending', 'approve: only a waiting dentist can be approved'
);
select is(
  (select status::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'pending',
  'approve: a refused approval changes nothing'
);

-- New clinic, new dentist record.
select lives_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b1', null, ' Ordinacija Osmijeh ', null) $$,
  'approve: with a new clinic'
);
reset role;

select is(
  (select status::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'active',
  'approve: the account is active'
);
select is(
  (select c.name || '|' || d.full_name || '|' || d.email
   from public.dentists d join public.clinics c on c.id = d.clinic_id
   where d.profile_id = '00000000-0000-0000-0000-0000000000b1'),
  'Ordinacija Osmijeh|Zli Korisnik|zli.novi@lab.test',
  'approve: the clinic and the dentist record are created and tied to the login'
);
select is(
  (select created_by from public.clinics where name = 'Ordinacija Osmijeh'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'approve: the new clinic is recorded as created by the owner'
);
select is(
  (select count(*) from public.notifications
   where recipient_id = '00000000-0000-0000-0000-0000000000b1' and type = 'account_approved'),
  1::bigint,
  'approve: the dentist is notified'
);
select is(
  (select count(*) from public.audit_log
   where action = 'dentist.approved' and actor_id = '00000000-0000-0000-0000-0000000000a1'),
  4::bigint,
  'approve: clinic, its connection to the laboratory, dentist record and profile are all in the audit log under one action'
);
select is(
  (select (before ->> 'status') || '>' || (after ->> 'status') from public.audit_log
   where action = 'dentist.approved' and entity_type = 'profiles'),
  'pending>active',
  'approve: the audit entry holds the value before and after'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select is(
  (select name from public.clinics),
  'Ordinacija Osmijeh',
  'approve: the dentist now reads their own clinic'
);
reset role;

-- Existing clinic, existing dentist record without a login.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b2',
       '00000000-0000-0000-0000-0000000000c1', null, '00000000-0000-0000-0000-0000000000d1') $$,
  'approve: with an existing clinic and an existing dentist record'
);
select is(
  (select profile_id from public.dentists where id = '00000000-0000-0000-0000-0000000000d1'),
  '00000000-0000-0000-0000-0000000000b2'::uuid,
  'approve: the existing record is tied to the login'
);
select is(
  (select count(*) from public.dentists where clinic_id = '00000000-0000-0000-0000-0000000000c1'),
  1::bigint,
  'approve: no duplicate dentist record is created'
);
select throws_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b3',
       '00000000-0000-0000-0000-0000000000c1', null, '00000000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'dentist_not_linkable', 'approve: a record that already has a login cannot be linked again'
);

select lives_ok(
  $$ select public.reject_dentist('00000000-0000-0000-0000-0000000000b3') $$,
  'reject: a waiting dentist'
);
select is(
  (select status::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b3'),
  'rejected',
  'reject: the account is rejected'
);
select throws_ok(
  $$ select public.reject_dentist('00000000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'profile_not_pending', 'reject: only a waiting dentist can be rejected'
);
select throws_ok(
  $$ select public.reject_dentist('00000000-0000-0000-0000-0000000000b1') $$,
  'P0001', 'profile_not_pending', 'reject: an approved dentist cannot be rejected'
);
select lives_ok(
  $$ select public.approve_dentist('00000000-0000-0000-0000-0000000000b3',
       '00000000-0000-0000-0000-0000000000c2', null, null) $$,
  'approve: a rejection made by mistake can be put right'
);

-- ---------------------------------------------------------------------------------------
-- Deactivation takes effect on the very next statement
-- ---------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000a1', false) $$,
  'P0001', 'cannot_change_self', 'deactivate: the owner cannot deactivate themselves'
);
select throws_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000b4', false) $$,
  'P0001', 'profile_not_active', 'deactivate: a waiting account is rejected, not deactivated'
);
select throws_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-00000000ffff', false) $$,
  'P0001', 'profile_not_found', 'deactivate: unknown account'
);
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select is(
  (select count(*) from public.clinics) + (select count(*) from public.notifications),
  2::bigint,
  'before deactivation: the dentist reads their clinic and their notification'
);
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000b1', false) $$,
  'deactivate: an active user'
);
select lives_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000b1', false) $$,
  'deactivate: repeating it is not an error'
);
reset role;

select is(
  (select count(*) from public.audit_log where action = 'user.deactivated'),
  1::bigint,
  'deactivate: logged once'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select is(
  (select count(*) from public.clinics) + (select count(*) from public.dentists)
    + (select count(*) from public.notifications),
  0::bigint,
  'after deactivation: the same session reads nothing'
);
select is(
  (select status::text from public.profiles),
  'deactivated',
  'after deactivation: only own status is readable'
);
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ select public.set_user_active('00000000-0000-0000-0000-0000000000b1', true) $$,
  'reactivate: a deactivated user'
);
reset role;
select is(
  (select status::text from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
  'active',
  'reactivate: the account is active again'
);

-- ---------------------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------------------

-- The system administrator: every account of a doctor is its to give (20270129100000).
-- An owner invites the laboratory's own people.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (
  '00000000-0000-0000-0000-0000000000ad', 'administrator@lab.test',
  '{"full_name": "Administrator Test"}', '{"onboarding": "setup"}'
);
select tests.login_role('service_role');
select public.bootstrap_admin('00000000-0000-0000-0000-0000000000ad');
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  $$ select public.create_invitation('nije-eposta', 'employee', 'Ana Test', repeat('1', 64)) $$,
  'P0001', 'email_invalid', 'invite: the e-mail must look like one'
);
select throws_ok(
  $$ select public.create_invitation('sef@lab.test', 'owner', 'Novi Vlasnik', repeat('1', 64)) $$,
  'P0001', 'role_not_allowed', 'invite: nobody can be invited as owner'
);
select throws_ok(
  $$ select public.create_invitation('ana@lab.test', 'employee', '   ', repeat('1', 64)) $$,
  'P0001', 'name_required', 'invite: a name is required'
);
select throws_ok(
  $$ select public.create_invitation('ana@lab.test', 'employee', 'Ana Test', 'plain-secret') $$,
  'P0001', 'token_invalid', 'invite: only a hash is accepted, never the secret itself'
);
select throws_ok(
  $$ select public.create_invitation('ZLI.novi@lab.test', 'employee', 'Ana Test', repeat('1', 64)) $$,
  'P0001', 'email_taken', 'invite: an address that already has an account is refused'
);
select throws_ok(
  $$ select public.create_invitation('ana@lab.test', 'employee', 'Ana Test', repeat('1', 64),
       '00000000-0000-0000-0000-0000000000c1') $$,
  'P0001', 'clinic_not_allowed', 'invite: an employee has no clinic'
);
select throws_ok(
  $$ select public.create_invitation('dr@lab.test', 'dentist', 'Doktor Novi', repeat('1', 64),
       '00000000-0000-0000-0000-0000000000c1') $$,
  'P0001', 'dentist_account_by_admin',
  'invite: an owner invites no dentist: that account is the administrator''s to give'
);

select tests.login_as('00000000-0000-0000-0000-0000000000ad');
select throws_ok(
  $$ select public.create_invitation('dr@lab.test', 'dentist', 'Doktor Novi', repeat('1', 64)) $$,
  'P0001', 'clinic_required', 'invite: a dentist needs a clinic'
);
select throws_ok(
  $$ select public.create_invitation('dr@lab.test', 'dentist', 'Doktor Novi', repeat('1', 64),
       '00000000-0000-0000-0000-0000000000c3') $$,
  'P0001', 'clinic_not_found', 'invite: not into a deactivated clinic'
);
select throws_ok(
  $$ select public.create_invitation('dr@lab.test', 'dentist', 'Doktor Novi', repeat('1', 64),
       '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d2') $$,
  'P0001', 'dentist_not_linkable', 'invite: the dentist record must belong to the chosen clinic'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select lives_ok(
  $$ select public.create_invitation(' Ana@Lab.Test ', 'employee', ' Ana Test ', repeat('1', 64)) $$,
  'invite: an employee'
);
select is(
  (select email || '|' || full_name || '|' || role::text from public.invitations
   where token_hash = repeat('1', 64)),
  'ana@lab.test|Ana Test|employee',
  'invite: the address is stored in lower case and trimmed'
);
select ok(
  (select expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour'
   from public.invitations where token_hash = repeat('1', 64)),
  'invite: valid for the configured seven days'
);
select is(
  (select created_by from public.invitations where token_hash = repeat('1', 64)),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'invite: recorded as created by the owner'
);

select lives_ok(
  $$ select public.create_invitation('ana@lab.test', 'employee', 'Ana Test', repeat('2', 64)) $$,
  'invite: a second invitation for the same address'
);
select isnt(
  (select revoked_at from public.invitations where token_hash = repeat('1', 64)),
  null,
  'invite: the earlier invitation for that address is closed'
);
reset role;

select is(
  (select count(*) from public.audit_log
   where entity_type = 'invitations' and (before ? 'token_hash' or after ? 'token_hash')),
  0::bigint,
  'invite: the token hash is not copied into the audit log'
);

-- What the invitation page reads, with the server's key.
select tests.login_role('service_role');
select is(
  (select state from public.get_invitation(repeat('2', 64))),
  'valid',
  'get_invitation: an open invitation'
);
select is(
  (select state from public.get_invitation(repeat('1', 64))),
  'revoked',
  'get_invitation: a closed invitation'
);
select is_empty(
  $$ select * from public.get_invitation(repeat('9', 64)) $$,
  'get_invitation: an unknown token gives nothing'
);
reset role;

-- Accepting: the server creates the login, then redeems the token.
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'ana@lab.test', '{"onboarding": "invitation"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'netko.drugi@lab.test', '{"onboarding": "invitation"}');

select tests.login_role('service_role');
select throws_ok(
  $$ select public.redeem_invitation(repeat('1', 64), '00000000-0000-0000-0000-0000000000e1') $$,
  'P0001', 'invitation_invalid', 'redeem: a closed invitation cannot be used'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('9', 64), '00000000-0000-0000-0000-0000000000e1') $$,
  'P0001', 'invitation_invalid', 'redeem: an unknown token cannot be used'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('2', 64), '00000000-0000-0000-0000-0000000000e2') $$,
  'P0001', 'invitation_mismatch', 'redeem: the login must have the invited e-mail address'
);
select is(
  (select used_at from public.invitations where token_hash = repeat('2', 64)),
  null,
  'redeem: a refused attempt does not use up the invitation'
);
select is(
  (select public.redeem_invitation(repeat('2', 64), '00000000-0000-0000-0000-0000000000e1',
     'Ana Testić', '098 765 432'))::text,
  'employee',
  'redeem: returns the role of the new account'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('2', 64), '00000000-0000-0000-0000-0000000000e1') $$,
  'P0001', 'invitation_invalid', 'redeem: an invitation works once'
);
select is(
  (select state from public.get_invitation(repeat('2', 64))),
  'used',
  'get_invitation: a used invitation'
);
reset role;

select is(
  (select role::text || '/' || status::text || '/' || full_name || '/' || phone
   from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'),
  'employee/active/Ana Testić/098 765 432',
  'redeem: the account is an active employee with the details typed on the invitation page'
);
select is(
  (select created_by from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'redeem: the account is recorded as created by the owner who invited'
);
select is(
  (select count(*) from public.notifications
   where recipient_id = '00000000-0000-0000-0000-0000000000a1' and type = 'invitation_accepted'),
  1::bigint,
  'redeem: the owner is told the invitation was accepted'
);

-- A dentist invitation tied to an existing record, an expired one, a renewed one: the
-- administrator's. The record is one the laboratory wrote down.
select tests.login_as('00000000-0000-0000-0000-0000000000ad');
select lives_ok(
  $$ select public.create_invitation('dr.b@lab.test', 'dentist', 'Doktor iz B', repeat('3', 64),
       '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2') $$,
  'invite: a dentist, tied to an existing dentist record'
);
select lives_ok(
  $$ select public.create_invitation('dr.novi@lab.test', 'dentist', 'Doktor Novi', repeat('4', 64),
       '00000000-0000-0000-0000-0000000000c1') $$,
  'invite: a dentist without an existing record'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ select public.renew_invitation(
       (select id from public.invitations where token_hash = repeat('4', 64)), repeat('6', 64)) $$,
  'P0001', 'dentist_account_by_admin',
  'renew: an owner gets no new link for a dentist: a new link is a new invitation'
);
select lives_ok(
  $$ select public.create_invitation('kasni@lab.test', 'accountant', 'Kasni Test', repeat('5', 64)) $$,
  'invite: an accountant'
);
select tests.login_as('00000000-0000-0000-0000-0000000000ad');
select lives_ok(
  $$ select public.renew_invitation(
       (select id from public.invitations where token_hash = repeat('4', 64)), repeat('6', 64)) $$,
  'renew: gives the invitation a new token'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ select public.renew_invitation(
       (select id from public.invitations where email = 'ana@lab.test' and used_at is not null),
       repeat('7', 64)) $$,
  'P0001', 'invitation_closed', 'renew: a used invitation cannot be renewed'
);
select lives_ok(
  $$ select public.revoke_invitation(
       (select id from public.invitations where email = 'kasni@lab.test')) $$,
  'revoke: an open invitation'
);
select throws_ok(
  $$ select public.revoke_invitation(
       (select id from public.invitations where email = 'kasni@lab.test')) $$,
  'P0001', 'invitation_closed', 'revoke: only once'
);
reset role;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000e3', 'dr.b@lab.test', '{"onboarding": "invitation"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'dr.novi@lab.test', '{"onboarding": "invitation"}');

select tests.login_role('service_role');
select is(
  (select clinic_name from public.get_invitation(repeat('3', 64))),
  'Ordinacija B',
  'get_invitation: shows the clinic of a dentist invitation'
);
select is(
  (select public.redeem_invitation(repeat('3', 64), '00000000-0000-0000-0000-0000000000e3'))::text,
  'dentist',
  'redeem: a dentist invitation'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('4', 64), '00000000-0000-0000-0000-0000000000e4') $$,
  'P0001', 'invitation_invalid', 'renew: the old link stops working'
);
reset role;

update public.invitations set expires_at = now() - interval '1 minute' where token_hash = repeat('6', 64);

select tests.login_role('service_role');
select is(
  (select state from public.get_invitation(repeat('6', 64))),
  'expired',
  'get_invitation: an expired invitation'
);
select throws_ok(
  $$ select public.redeem_invitation(repeat('6', 64), '00000000-0000-0000-0000-0000000000e4') $$,
  'P0001', 'invitation_invalid', 'redeem: an expired invitation cannot be used'
);
reset role;

update public.invitations set expires_at = now() + interval '1 day' where token_hash = repeat('6', 64);

select tests.login_role('service_role');
select lives_ok(
  $$ select public.redeem_invitation(repeat('6', 64), '00000000-0000-0000-0000-0000000000e4') $$,
  'redeem: the renewed link works'
);
reset role;

select is(
  (select profile_id from public.dentists where id = '00000000-0000-0000-0000-0000000000d2'),
  '00000000-0000-0000-0000-0000000000e3'::uuid,
  'redeem: the existing dentist record is tied to the new login'
);
select is(
  (select c.name || '|' || d.full_name from public.dentists d
   join public.clinics c on c.id = d.clinic_id
   where d.profile_id = '00000000-0000-0000-0000-0000000000e4'),
  'Ordinacija A|Doktor Novi',
  'redeem: a dentist record is created in the invited clinic'
);

select tests.login_as('00000000-0000-0000-0000-0000000000e3');
select is(
  (select name from public.clinics),
  'Ordinacija B',
  'redeem: the invited dentist reads their own clinic and no other'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- The role Supabase Auth itself works as
-- ---------------------------------------------------------------------------------------
-- Auth writes to auth.users as supabase_auth_admin, a role with no rights on our tables.
-- If the sign-up trigger needed any of them, nobody could register, and the fault would
-- only show on a real project. Where the test runner is not allowed to become that role,
-- these checks are skipped (and say so) instead of failing.

create function tests.can_be_auth_admin() returns boolean
language plpgsql
as $$
begin
  perform set_config('role', 'supabase_auth_admin', true);
  perform set_config('role', 'none', true);
  return true;
exception when others then
  return false;
end
$$;

-- Runs one statement as supabase_auth_admin and reports 'ok' or the error text.
create function tests.as_auth_admin(p_sql text) returns text
language plpgsql
as $$
declare
  v_result text := 'ok';
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'supabase_auth_admin', true);
  begin
    execute p_sql;
  exception when others then
    v_result := sqlerrm;
  end;
  perform set_config('role', 'none', true);
  return v_result;
end
$$;

select case when tests.can_be_auth_admin() then
  is(
    tests.as_auth_admin($$
      insert into auth.users (id, email, raw_user_meta_data) values (
        '00000000-0000-0000-0000-0000000000f1', 'preko.autha@lab.test',
        '{"full_name": "Doktor Preko Autha", "clinic_name": "Ordinacija Preko Autha"}'
      )
    $$),
    'ok',
    'auth role: a sign-up written by Supabase Auth itself goes through'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select case when tests.can_be_auth_admin() then
  is(
    (select role::text || '/' || status::text || '/' || full_name from public.profiles
     where id = '00000000-0000-0000-0000-0000000000f1'),
    'dentist/pending/Doktor Preko Autha',
    'auth role: and it made a pending dentist'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select case when tests.can_be_auth_admin() then
  is(
    tests.as_auth_admin($$
      update auth.users set email = 'nova.adresa@lab.test'
      where id = '00000000-0000-0000-0000-0000000000f1'
    $$),
    'ok',
    'auth role: Supabase Auth can change an e-mail address'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select case when tests.can_be_auth_admin() then
  is(
    (select email from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'),
    'nova.adresa@lab.test',
    'auth role: and the new address reaches the profile'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select case when tests.can_be_auth_admin() then
  is(
    tests.as_auth_admin($$
      delete from auth.users where id = '00000000-0000-0000-0000-0000000000f1'
    $$),
    'ok',
    'auth role: Supabase Auth can delete a login (clean-up of a half-made account)'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select case when tests.can_be_auth_admin() then
  is(
    (select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000000f1'),
    0::bigint,
    'auth role: and its profile is gone with it'
  )
else skip('auth role: this runner cannot become supabase_auth_admin', 1) end;

select * from finish();
rollback;
