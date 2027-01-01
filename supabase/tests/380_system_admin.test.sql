-- The system administrator (20270122100000, 20270122110000): made by the server's key
-- alone, signs in in two steps, reads accounts, clinics, dentists and invitations and
-- nothing of a laboratory's work, and manages accounts through the functions the owner
-- uses. Plain SQL only (no psql commands): the file also runs through
-- `npm run test:db:lite`. All data is invented.

begin;

select plan(114);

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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

-- What the tables say, read without any function or policy of the application.
create function tests.account(p_user uuid) returns text
language sql stable security definer
as $$ select role::text || '/' || status::text from public.profiles where id = p_user $$;

create function tests.invitation(p_email text) returns text
language sql stable security definer
as $$
  select string_agg(
    role::text || '/' || case
      when used_at is not null then 'used' when revoked_at is not null then 'revoked' else 'open'
    end, ', ' order by created_at, role::text)
  from public.invitations where email = p_email
$$;

create function tests.clinic(p_name text) returns uuid
language sql stable security definer
as $$ select id from public.clinics where name = p_name $$;

-- An id the test wants to name later.
create table tests.notes (label text primary key, id uuid not null);
create function tests.note(p_label text) returns uuid
language sql stable security definer set search_path = ''
as $$ select n.id from tests.notes n where n.label = p_label $$;

create function tests.invitation_id(p_email text) returns uuid
language sql stable security definer
as $$ select id from public.invitations where email = p_email and revoked_at is null and used_at is null $$;

-- a1 the owner, a2 an employee, a3 a dentist of clinic c1, a4 a login that waits for
-- approval, b1 and b2 the two administrators, b4 the demo's visitor. b3 is the login of
-- the owner who is invited below: it is made when the invitation is accepted.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}', '{"onboarding": "setup"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Test"}', '{"onboarding": "setup"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'doktor@lab.test', '{"full_name": "Doktor Test"}', '{"onboarding": "setup"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'ceka@lab.test', '{"full_name": "Doktor Ceka", "clinic_name": "Ordinacija Nova"}', '{}'),
  ('00000000-0000-0000-0000-0000000000b1', 'admin@lab.test', '{"full_name": "Administrator Test"}', '{"onboarding": "setup"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'admin2@lab.test', '{"full_name": "Drugi Administrator"}', '{"onboarding": "setup"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'gost@lab.test', '{"full_name": "Gost Test"}', '{"onboarding": "setup"}');

select tests.login_role('service_role');
select public.bootstrap_owner('00000000-0000-0000-0000-0000000000a1');
select public.make_demo_viewer('00000000-0000-0000-0000-0000000000b4');
reset role;
update public.profiles set role = 'employee', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.clinics (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija Test');
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a3';
insert into public.dentists (clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000c1', 'Doktor Test', '00000000-0000-0000-0000-0000000000a3');
insert into public.work_types (name) values ('Krunica');

-- ---------------------------------------------------------------------------------------
-- Who can make an administrator
-- ---------------------------------------------------------------------------------------

select is(
  (select array_agg(e.enumlabel::text order by e.enumsortorder)
   from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'user_role'),
  array['owner', 'employee', 'dentist', 'accountant', 'admin'],
  'the roles: the four of a laboratory and the administrator'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'an owner cannot make an administrator'
);
select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'nor can a login make itself one'
);
select tests.login_role('anon');
select throws_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'nor a visitor who is not signed in'
);

select tests.login_role('service_role');
select lives_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b1')$$,
  'the server''s key makes an administrator'
);
select lives_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b2')$$,
  'and a second one: there may be more than one'
);
select throws_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000a2')$$,
  'P0001', 'profile_not_found', 'an account that is in use cannot be turned into one'
);
select throws_ok(
  $$select public.bootstrap_admin('00000000-0000-0000-0000-0000000000b1')$$,
  'P0001', 'profile_not_found', 'nor made one twice'
);
reset role;

select is(tests.account('00000000-0000-0000-0000-0000000000b1'), 'admin/active', 'the account is an active administrator');
select is(tests.account('00000000-0000-0000-0000-0000000000a2'), 'employee/active', 'the employee is still an employee');
select is(
  (select count(*) from public.audit_log a
   where a.action = 'admin.created' and a.entity_id = '00000000-0000-0000-0000-0000000000b1'),
  1::bigint, 'the audit log says an administrator was made'
);

-- ---------------------------------------------------------------------------------------
-- Two steps, like an owner
-- ---------------------------------------------------------------------------------------

select ok(private.second_step_required(), 'the second step is switched on');
select tests.password_only('00000000-0000-0000-0000-0000000000b1');
select is(private.active_role(), null, 'the administrator with the password alone has no role');
select is((select count(*) from public.clinics), 0::bigint, 'and reads no clinic');
select is((select count(*) from public.profiles), 1::bigint, 'and no account but the own');
select throws_ok(
  $$select public.create_invitation('netko@lab.test', 'employee', 'Netko Test', repeat('1', 64))$$,
  '42501', null, 'and invites nobody'
);
select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select is(private.active_role(), 'admin'::public.user_role, 'after the second step: an administrator');
select ok(private.is_admin(), 'is_admin');
select ok(not private.is_owner(), 'and not an owner');

-- ---------------------------------------------------------------------------------------
-- What the administrator reads
-- ---------------------------------------------------------------------------------------

select is((select count(*) from public.profiles), 7::bigint, 'every account');
select is((select count(*) from public.clinics), 1::bigint, 'every clinic');
select is((select count(*) from public.dentists), 1::bigint, 'every dentist');
select is((select count(*) from public.work_types), 0::bigint, 'no kind of work');
select is((select count(*) from public.settings), 0::bigint, 'no setting of the laboratory');
select is((select count(*) from public.audit_log), 0::bigint, 'nothing of the audit log');
select is((select count(*) from public.jobs), 0::bigint, 'no job');
select throws_ok($$select * from public.owner_jobs()$$, '42501', null, 'the owner''s list of jobs refuses');
select throws_ok($$select * from public.owner_dashboard()$$, '42501', null, 'and the dashboard');
select throws_ok($$select * from public.finance_overview()$$, '42501', null, 'and the finances');
select is(
  (select count(*) from public.production_staff()), 0::bigint,
  'and the list of the laboratory''s people is empty for it'
);

-- A clinic can be added, so that a dentist's account has somewhere to belong; changing
-- one stays the owner's.
select lives_ok(
  $$insert into public.clinics (name) values ('Ordinacija Nova')$$,
  'the administrator adds a clinic'
);
with changed as (
  update public.clinics set name = 'Drugo ime' where id = '00000000-0000-0000-0000-0000000000c1' returning 1
)
select is((select count(*) from changed), 0::bigint, 'and changes none');
select throws_ok(
  $$insert into public.work_types (name) values ('Most')$$,
  '42501', null, 'and adds nothing to the laboratory''s catalogue'
);

-- An owner does not see the administrators: they are nobody of the laboratory.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*) from public.profiles where role = 'admin'), 0::bigint,
  'the owner reads no administrator'
);
select is((select count(*) from public.profiles), 5::bigint, 'and everybody else as before');
select is((select count(*) from public.clinics), 2::bigint, 'the clinic the administrator added is the owner''s to read');

-- ---------------------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select public.create_invitation('novi.vlasnik@lab.test', 'owner', 'Novi Vlasnik', repeat('1', 64))$$,
  'P0001', 'laboratory_required',
  'the administrator belongs to no laboratory, so its invitation of a laboratory''s person says which'
);
select throws_ok(
  format(
    $$select public.create_invitation('novi.vlasnik@lab.test', 'owner', 'Novi Vlasnik', repeat('1', 64), p_laboratory_id => %L)$$,
    '00000000-0000-0000-0000-00000000dead'
  ),
  'P0001', 'laboratory_not_found', 'a laboratory that exists'
);
select lives_ok(
  format(
    $$select public.create_invitation('novi.vlasnik@lab.test', 'owner', 'Novi Vlasnik', repeat('1', 64), p_laboratory_id => %L)$$,
    (select private.only_laboratory())
  ),
  'the administrator invites an owner'
);
select lives_ok(
  format(
    $$select public.create_invitation('radnik@lab.test', 'employee', 'Radnik Test', repeat('2', 64), p_laboratory_id => %L)$$,
    (select private.only_laboratory())
  ),
  'and an employee'
);
select throws_ok(
  format(
    $$select public.create_invitation('zubar@lab.test', 'dentist', 'Zubar Test', repeat('3', 64), p_clinic_id => %L, p_laboratory_id => %L)$$,
    tests.clinic('Ordinacija Nova'), (select private.only_laboratory())
  ),
  'P0001', 'laboratory_not_allowed', 'a dentist is invited into a clinic, never into a laboratory'
);
select lives_ok(
  format(
    $$select public.create_invitation('zubar@lab.test', 'dentist', 'Zubar Test', repeat('3', 64), p_clinic_id => %L)$$,
    tests.clinic('Ordinacija Nova')
  ),
  'and a dentist of the clinic it added'
);
select throws_ok(
  $$select public.create_invitation('sef@lab.test', 'admin', 'Sef Test', repeat('4', 64))$$,
  'P0001', 'role_not_allowed', 'nobody is invited as an administrator'
);
select is((select count(*) from public.invitations), 3::bigint, 'the administrator reads every invitation');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.create_invitation('sef@lab.test', 'owner', 'Sef Test', repeat('4', 64))$$,
  'P0001', 'role_not_allowed', 'an owner still cannot invite an owner'
);
select throws_ok(
  format(
    $$select public.create_invitation('netko@lab.test', 'employee', 'Netko Test', repeat('4', 64), p_laboratory_id => %L)$$,
    (select private.only_laboratory())
  ),
  'P0001', 'laboratory_not_allowed',
  'an owner invites into the own laboratory and names none, not even the own'
);
select is(
  (select count(*) from public.invitations), 2::bigint,
  'the owner reads the invitations but the one that makes an owner'
);
select throws_ok(
  format($$select public.renew_invitation(%L, repeat('5', 64))$$, tests.invitation_id('novi.vlasnik@lab.test')),
  'P0001', 'invitation_closed', 'an owner cannot get a new link to an owner''s invitation'
);
select throws_ok(
  format($$select public.revoke_invitation(%L)$$, tests.invitation_id('novi.vlasnik@lab.test')),
  'P0001', 'invitation_closed', 'nor take it back'
);
select throws_ok(
  $$select public.create_invitation('novi.vlasnik@lab.test', 'employee', 'Novi Vlasnik', repeat('6', 64))$$,
  'P0001', 'email_taken', 'nor replace it with an invitation of its own'
);
select is(tests.invitation('novi.vlasnik@lab.test'), 'owner/open', 'the owner''s invitation still stands');
select lives_ok(
  format($$select public.revoke_invitation(%L)$$, tests.invitation_id('radnik@lab.test')),
  'an owner takes back an invitation the administrator made for an employee'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok(
  format($$select public.renew_invitation(%L, repeat('7', 64))$$, tests.invitation_id('novi.vlasnik@lab.test')),
  'the administrator gets a new link to the owner''s invitation'
);

-- The invited owner accepts: the login is made, and the server's key turns it into the
-- invited account, as the application does it.
reset role;
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000b3', 'novi.vlasnik@lab.test', '{"full_name": "Novi Vlasnik"}', '{"onboarding": "invitation"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('7', 64), '00000000-0000-0000-0000-0000000000b3'),
  'owner'::public.user_role, 'the invitation makes an owner'
);
reset role;
select is(tests.account('00000000-0000-0000-0000-0000000000b3'), 'owner/active', 'who is active at once');
select tests.password_only('00000000-0000-0000-0000-0000000000b3');
select is(private.active_role(), null, 'and has no role before the second step, like every owner');

-- The administrator is told that the invitation was accepted: the one kind of
-- notification it gets, and its own to read like everybody's.
select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select results_eq(
  $$select type, payload ->> 'full_name' from public.notifications$$,
  $$values ('invitation_accepted', 'Novi Vlasnik')$$,
  'the administrator is told that its invitation was accepted, and reads no other notification'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*) from public.notifications where type = 'invitation_accepted'
     and payload ->> 'full_name' = 'Novi Vlasnik'),
  0::bigint, 'the owner of the laboratory is not told about it'
);

-- ---------------------------------------------------------------------------------------
-- Deactivating and reactivating
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000a2', false)$$,
  'the administrator deactivates an employee'
);
select lives_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000a2', true)$$,
  'and reactivates'
);
select lives_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b3', false)$$,
  'and deactivates an owner'
);
select is(tests.account('00000000-0000-0000-0000-0000000000b3'), 'owner/deactivated', 'who is deactivated');
select lives_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b3', true)$$,
  'and reactivates the owner'
);
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b1', false)$$,
  'P0001', 'cannot_change_self', 'not the own account'
);
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b2', false)$$,
  'P0001', 'cannot_change_admin', 'not another administrator'
);
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b4', false)$$,
  'P0001', 'profile_not_found', 'not the demo''s visitor'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b1', false)$$,
  'P0001', 'profile_not_found', 'an owner cannot deactivate an administrator: there is none to see'
);
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000b3', false)$$,
  'P0001', 'cannot_change_owner', 'nor another owner, as before'
);
select lives_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000a2', false)$$,
  'an owner still deactivates an employee'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(
  $$select public.set_user_active('00000000-0000-0000-0000-0000000000a3', false)$$,
  '42501', null, 'and nobody else deactivates anybody'
);

-- ---------------------------------------------------------------------------------------
-- A login that waits for approval
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$select public.reject_dentist('00000000-0000-0000-0000-0000000000a4')$$,
  'the administrator rejects a login that waits'
);
select lives_ok(
  format(
    $$select public.approve_dentist('00000000-0000-0000-0000-0000000000a4', p_clinic_id => %L)$$,
    tests.clinic('Ordinacija Nova')
  ),
  'and approves it after all, into a clinic'
);
reset role;
select is(tests.account('00000000-0000-0000-0000-0000000000a4'), 'dentist/active', 'the dentist is active');

-- ---------------------------------------------------------------------------------------
-- Laboratories
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.create_laboratory('Laboratorij Drugi', 'vlasnik.drugi@lab.test', 'Vlasnik Drugi', repeat('b', 64))$$,
  '42501', null, 'an owner cannot make a laboratory'
);
select throws_ok(
  format($$select public.rename_laboratory(%L, 'Moj laboratorij')$$, (select private.only_laboratory())),
  '42501', null, 'nor rename one, the own included'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select public.create_laboratory('  ', 'vlasnik.drugi@lab.test', 'Vlasnik Drugi', repeat('b', 64))$$,
  'P0001', 'laboratory_name_required', 'a laboratory has a name'
);
select throws_ok(
  $$select public.create_laboratory('Laboratorij Treći', 'vlasnik@lab.test', 'Vlasnik Test', repeat('b', 64))$$,
  'P0001', 'email_taken', 'an owner who already has an account is refused'
);
select is(
  (select count(*) from public.laboratories), 1::bigint,
  'and the laboratory is not left behind without anybody who could enter it'
);
select lives_ok(
  $$select public.create_laboratory('Laboratorij Drugi', 'vlasnik.drugi@lab.test', 'Vlasnik Drugi', repeat('b', 64))$$,
  'the administrator makes a laboratory and invites its owner, in one step'
);
select is(
  (select count(*) from public.laboratories), 2::bigint, 'the administrator reads both laboratories'
);
select is(
  (select l.name from public.invitations i join public.laboratories l on l.id = i.laboratory_id
   where i.email = 'vlasnik.drugi@lab.test' and i.role = 'owner' and i.used_at is null),
  'Laboratorij Drugi', 'the invitation makes an owner of the new laboratory'
);
select throws_ok(
  $$select public.create_laboratory(' laboratorij DRUGI ', 'netko.drugi@lab.test', 'Netko Drugi', repeat('c', 64))$$,
  'P0001', 'laboratory_name_taken', 'a name is one laboratory''s, whatever its capitals'
);
select lives_ok(
  format(
    $$select public.rename_laboratory(%L, 'Laboratorij Sjever')$$,
    (select l.id from public.laboratories l where l.name = 'Laboratorij Drugi')
  ),
  'the administrator renames a laboratory'
);
select throws_ok(
  format(
    $$select public.rename_laboratory(%L, %L)$$,
    (select l.id from public.laboratories l where l.name = 'Laboratorij Sjever'),
    (select l.name from public.laboratories l where l.name <> 'Laboratorij Sjever')
  ),
  'P0001', 'laboratory_name_taken', 'but not to the name of another'
);
select throws_ok(
  $$select public.rename_laboratory('00000000-0000-0000-0000-00000000dead', 'Nema ga')$$,
  'P0001', 'laboratory_not_found', 'nor one that does not exist'
);

-- What a laboratory starts with: rows of its own, and nothing of anybody's work.
reset role;
insert into tests.notes (label, id)
select 'north', l.id from public.laboratories l where l.name = 'Laboratorij Sjever';
select is(
  (select count(*) from public.counters c where c.laboratory_id = tests.note('north') and c.key = 'job')
  + (select count(*) from public.invoice_settings s where s.laboratory_id = tests.note('north'))
  + (select count(*) from public.retention_settings s where s.laboratory_id = tests.note('north')),
  4::bigint,
  'a new laboratory has its own series of job numbers, details for invoices and two retention periods'
);
select is(
  (select count(*) from public.laboratory_clinics lc where lc.laboratory_id = tests.note('north'))
  + (select count(*) from public.profiles p where p.laboratory_id = tests.note('north'))
  + (select count(*) from public.work_types w where w.laboratory_id = tests.note('north')),
  0::bigint, 'and no clinic, no person and no work type yet'
);

-- Its owner accepts.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000b5', 'vlasnik.drugi@lab.test', '{"full_name": "Vlasnik Drugi"}', '{"onboarding": "invitation"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('b', 64), '00000000-0000-0000-0000-0000000000b5'),
  'owner'::public.user_role, 'the invited owner accepts'
);
reset role;
select is(
  (select p.laboratory_id from public.profiles p where p.id = '00000000-0000-0000-0000-0000000000b5'),
  tests.note('north'), 'and is the owner of the new laboratory, not of the first'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b5');
select is(
  (select array[
     (select count(*) from public.profiles),
     (select count(*) from public.laboratories),
     (select count(*) from public.clinics),
     (select count(*) from public.dentists),
     (select count(*) from public.invitations),
     (select count(*) from public.audit_log a where a.laboratory_id is distinct from tests.note('north'))
   ]),
  array[1, 1, 0, 0, 0, 0]::bigint[],
  'the new owner reads the own account and the own laboratory: no other account, no clinic, no dentist, no invitation and no entry of the first laboratory''s audit log'
);
select lives_ok(
  $$select public.create_invitation('radnik.drugi@lab.test', 'employee', 'Radnik Drugi', repeat('d', 64))$$,
  'and invites an employee'
);
reset role;
select is(
  (select i.laboratory_id from public.invitations i where i.email = 'radnik.drugi@lab.test'),
  tests.note('north'), 'into the own laboratory'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select array[
     (select count(*) from public.laboratories),
     (select count(*) from public.profiles p where p.id = '00000000-0000-0000-0000-0000000000b5'),
     (select count(*) from public.invitations i where i.email like '%.drugi@lab.test')
   ]),
  array[1, 0, 0]::bigint[],
  'the first laboratory''s owner reads one laboratory, the own; not the new owner and neither invitation'
);

-- With two laboratories a login nobody invited is no laboratory's: the administrators
-- are told, and they approve it. (Nobody is signed in when the Auth service makes it.)
reset role;
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b6', 'ceka.netko@lab.test', '{"full_name": "Čeka Netko"}');
select set_eq(
  $$select n.recipient_id from public.notifications n
    where n.type = 'dentist_pending'
      and n.payload ->> 'profile_id' = '00000000-0000-0000-0000-0000000000b6'$$,
  $$select p.id from public.profiles p where p.role = 'admin' and p.status = 'active'$$,
  'a login that waits is told to the administrators, and to no owner'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*) from public.profiles p where p.id = '00000000-0000-0000-0000-0000000000b6'),
  0::bigint, 'no owner reads that account'
);
select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$select public.approve_dentist('00000000-0000-0000-0000-0000000000b6', p_new_clinic_name => 'Ordinacija Nečija')$$,
  'the administrator approves it, with a clinic of its own'
);
select is(
  (select count(*) from public.laboratory_clinics lc where lc.clinic_id = tests.clinic('Ordinacija Nečija')),
  0::bigint, 'and that clinic works with no laboratory until it is connected to one'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- A clinic, or a partner laboratory, opened together with its first person (2027-01-01)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$select public.create_clinic('Ordinacija Otvorena', 'clinic', 'doktor.otvoren@lab.test', 'Doktor Otvoren', repeat('e', 64))$$,
  '42501', null, 'an owner cannot open a clinic with a sign-in'
);

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$select public.create_clinic('Ordinacija Otvorena', 'clinic', 'vlasnik@lab.test', 'Vlasnik Test', repeat('e', 64))$$,
  'P0001', 'email_taken', 'a first person who already has an account is refused'
);
select is(
  (select count(*) from public.clinics c where c.name = 'Ordinacija Otvorena'), 0::bigint,
  'and the clinic is not left behind without anybody who could enter it'
);
select throws_ok(
  $$select public.create_clinic('Ordinacija Otvorena', 'ured', 'doktor.otvoren@lab.test', 'Doktor Otvoren', repeat('e', 64))$$,
  '23514', null, 'a kind that does not exist is refused'
);
select throws_ok(
  $$select public.create_clinic('   ', 'clinic', 'doktor.otvoren@lab.test', 'Doktor Otvoren', repeat('e', 64))$$,
  '23514', null, 'and so is a clinic without a name'
);
select lives_ok(
  $$select public.create_clinic(
      ' Ordinacija Otvorena ', 'clinic', 'Doktor.Otvoren@lab.test', 'Doktor Otvoren', repeat('e', 64),
      p_address => 'Izmišljena 9, Zagreb', p_oib => '12345678903', p_email => ' ',
      p_person_phone => '091 000 000'
    )$$,
  'the administrator opens a clinic and invites its first doctor, in one step'
);
select is(
  (select row(c.kind, c.address, c.oib, c.email, c.is_active, c.independent_since is not null)::text
   from public.clinics c where c.name = 'Ordinacija Otvorena'),
  row('clinic', 'Izmišljena 9, Zagreb', '12345678903', null::text, true, true)::text,
  'the clinic has what was typed, trimmed, and with two laboratories it stands on its own'
);
select is(
  (select count(*) from public.laboratory_clinics lc
   where lc.clinic_id = tests.clinic('Ordinacija Otvorena')),
  0::bigint, 'it works with no laboratory until a code connects it'
);
select is(
  (select row(i.role, i.clinic_id = tests.clinic('Ordinacija Otvorena'), i.full_name, i.phone,
              i.laboratory_id, i.dentist_id, i.used_at)::text
   from public.invitations i where i.email = 'doktor.otvoren@lab.test'),
  row('dentist'::public.user_role, true, 'Doktor Otvoren', '091 000 000', null::uuid, null::uuid,
      null::timestamptz)::text,
  'the invitation makes a doctor of that clinic, and names no laboratory'
);
select lives_ok(
  $$select public.create_clinic('Laboratorij Partner', 'laboratory', 'kontakt.partner@lab.test', 'Kontakt Partner', repeat('f', 64))$$,
  'a partner laboratory is opened the same way, with its contact person'
);
select is(
  (select c.kind || '/' || i.role::text
   from public.clinics c join public.invitations i on i.clinic_id = c.id
   where c.name = 'Laboratorij Partner'),
  'laboratory/dentist', 'it is a clinic of the other kind, and its person a dentist''s account'
);

-- The first doctor accepts.
reset role;
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000000b7', 'doktor.otvoren@lab.test', '{"full_name": "Doktor Otvoren"}', '{"onboarding": "invitation"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('e', 64), '00000000-0000-0000-0000-0000000000b7'),
  'dentist'::public.user_role, 'the invited doctor accepts'
);
reset role;
select is(
  (select string_agg(d.full_name || '/' || coalesce(d.profile_id::text, '-'), ', ')
   from public.dentists d where d.clinic_id = tests.clinic('Ordinacija Otvorena')),
  'Doktor Otvoren/00000000-0000-0000-0000-0000000000b7',
  'and is written down as a doctor of the clinic, once, with the sign-in'
);
select tests.login_as('00000000-0000-0000-0000-0000000000b7');
select is(
  (select array[(select count(*) from public.clinics), (select count(*) from public.laboratories)]),
  array[1, 0]::bigint[],
  'the doctor reads the own clinic and, until a code connects them, no laboratory'
);
reset role;

-- What the administrator did is in the audit log, under the administrator's name.
select is(
  (select count(*) from public.audit_log a
   where a.actor_id = '00000000-0000-0000-0000-0000000000b1'
     and a.action in ('invitation.created', 'invitation.renewed', 'user.deactivated',
                      'user.reactivated', 'dentist.rejected', 'dentist.approved',
                      'laboratory.created', 'laboratory.renamed')) > 0,
  true, 'the administrator''s changes are in the audit log'
);

-- The constraint: an invitation never makes an administrator, whoever writes the row.
select throws_ok(
  $$insert into public.invitations (email, role, full_name, token_hash, expires_at)
    values ('x@lab.test', 'admin', 'X', repeat('9', 64), now() + interval '1 day')$$,
  '23514', null, 'the table refuses an invitation for an administrator'
);

-- The functions of the server's key that make accounts: this one and the two before it.
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'bootstrap_admin'
     and (has_function_privilege('authenticated', p.oid, 'execute')
          or has_function_privilege('anon', p.oid, 'execute'))),
  0::bigint, 'bootstrap_admin is not granted to anybody who signs in'
);

select * from finish();
rollback;
