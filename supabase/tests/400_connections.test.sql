-- Laboratories, part 5 (20270127100000): a clinic and a laboratory find each other by
-- code.
--
-- The story: laboratory A adds a clinic by hand and keeps it (its doctors, their
-- accounts, and its details until the clinic has an account). A doctor of the clinic
-- types laboratory B's code. From then the clinic stands on its own: it works with both,
-- no laboratory gives or closes an account in it, and each laboratory's switch about
-- invoices is its own. Either side ends a connection; what the two did stays, what is new
-- stops. A wrong code gives nothing and is counted.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(96);

-- ---------------------------------------------------------------------------------------
-- Helpers (rolled back at the end)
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

-- Nobody is signed in: the server's own work, or a login being made.
create function tests.nobody() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'none', true);
end
$$;

-- A short id: 'a1' is 00000000-0000-0000-0000-0000000000a1.
create function tests.u(p_short text) returns uuid
language sql immutable
as $$ select ('00000000-0000-0000-0000-0000000000' || p_short)::uuid $$;

-- What a statement fails with; null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end
$$;

-- How many rows a write of the caller's changed; 0 also when it was refused.
create function tests.changed(p_sql text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('with done as (%s returning 1) select count(*) from done', p_sql)
  into v_count;
  return v_count;
exception when others then
  return 0;
end
$$;

-- What the database holds, whoever is signed in: one value, read with the test's own
-- rights. The person signed in stays signed in.
create function tests.peek(p_sql text) returns text
language plpgsql security definer
as $$
declare
  v_value text;
begin
  execute p_sql into v_value;
  return v_value;
end
$$;

-- What connecting answers, as one text.
create function tests.connect(p_code text) returns text
language sql
as $$
  select c.outcome || coalesce(': ' || c.party_name, '') from public.connect_by_code(p_code) c
$$;

-- The code of a laboratory or a clinic, read with the test's own rights.
create function tests.code_of(p_party uuid) returns text
language sql stable security definer
as $$
  select c.code from public.connection_codes c
  where c.laboratory_id = p_party or c.clinic_id = p_party
$$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- Something to remember from one step to a later one.
create table tests.notes (label text primary key, note text);
grant all on tests.notes to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- The people: a1 owner, a2 employee and a3 accountant of laboratory A (the one the
-- migrations leave); b1 owner of laboratory B; a7 the administrator; k1 and k2 doctors of
-- the clinic A adds; n1 the doctor of the clinic the administrator adds; w1 waits.
-- ---------------------------------------------------------------------------------------

insert into tests.ids (label, id) select 'lab_a', l.id from public.laboratories l;

insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Prvi"}'),
  (tests.u('a2'), 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Prvi"}'),
  (tests.u('a3'), 'racunovodstvo@lab.test', '{"full_name": "Računovodstvo Prvo"}'),
  (tests.u('a7'), 'admin@lab.test', '{"full_name": "Administrator Sustava"}'),
  (tests.u('e1'), 'doktor.cuvani@lab.test', '{"full_name": "Doktor Čuvani"}'),
  (tests.u('e2'), 'doktor.samostalni@lab.test', '{"full_name": "Doktor Samostalni"}'),
  (tests.u('e3'), 'ceka@lab.test', '{"full_name": "Čeka Odobrenje"}');

update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a2');
update public.profiles set role = 'accountant', status = 'active' where id = tests.u('a3');
update public.profiles set role = 'admin', status = 'active' where id = tests.u('a7');

insert into public.laboratories (id, name) values (tests.u('b0'), 'Laboratorij Drugi');
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('b1'), 'vlasnik.drugi@lab.test', '{"full_name": "Vlasnik Drugi"}');
update public.profiles set role = 'owner', status = 'active', laboratory_id = tests.u('b0')
  where id = tests.u('b1');

-- ---------------------------------------------------------------------------------------
-- 1. Everybody has a code, and nobody reads the table
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.laboratories l
   where not exists (select 1 from public.connection_codes c where c.laboratory_id = l.id)),
  0::bigint, 'every laboratory has a code, also one that was just added'
);
select is(
  (select count(*) from public.connection_codes c where c.code !~ '^[A-HJ-NP-Z2-9]{8}$'),
  0::bigint, 'a code is eight characters that cannot be mistaken for one another'
);
select is_empty(
  $$select g.grantee::text, g.privilege_type::text
    from information_schema.role_table_grants g
    where g.table_schema = 'public'
      and g.table_name in ('connection_codes', 'connection_attempts')
      and g.grantee in ('anon', 'authenticated', 'public')$$,
  'nobody who signs in has a right to the codes or to the wrong tries'
);
select is(
  (select count(*) from pg_policies p
   where p.schemaname = 'public' and p.tablename in ('connection_codes', 'connection_attempts')),
  0::bigint, 'and neither table has a policy: both are reached through functions only'
);
select is_empty(
  $$select p.privilege_type::text
    from information_schema.column_privileges p
    where p.table_schema = 'public' and p.table_name = 'clinics'
      and p.column_name = 'independent_since'
      and p.grantee in ('anon', 'authenticated', 'public')
      and p.privilege_type <> 'SELECT'$$,
  'nobody writes whether a clinic stands on its own'
);

select tests.login_as(tests.u('a1'));
select is(
  tests.code('select count(*) from public.connection_codes'),
  '42501 permission denied for table connection_codes', 'an owner cannot read the table of codes'
);
select is(
  public.my_connection_code(), tests.code_of(tests.id('lab_a')),
  'an owner reads the own laboratory''s code'
);
select tests.login_as(tests.u('b1'));
select is(
  public.my_connection_code(), tests.code_of(tests.u('b0')),
  'the second owner the second laboratory''s'
);
select isnt(
  public.my_connection_code(), tests.code_of(tests.id('lab_a')), 'which is another code'
);
select tests.login_as(tests.u('a2'));
select is(
  tests.code('select public.my_connection_code()'), '42501 not_allowed', 'an employee has no code'
);
select is(
  tests.code($$select * from public.connect_by_code('ABCDEFGH')$$), '42501 not_allowed',
  'and connects nothing'
);
select tests.login_as(tests.u('a3'));
select is(
  tests.code('select public.replace_connection_code()'), '42501 not_allowed',
  'the accountant replaces no code'
);
select tests.login_as(tests.u('a7'));
select is(
  tests.code('select public.my_connection_code()'), '42501 not_allowed',
  'the administrator belongs to no laboratory and no clinic, and has no code'
);
select tests.login_as(tests.u('e3'));
select is(
  tests.code($$select * from public.connect_by_code('ABCDEFGH')$$), '42501 not_allowed',
  'an account that waits for approval connects nothing'
);

-- ---------------------------------------------------------------------------------------
-- 2. A clinic that a laboratory adds is kept by it
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
insert into public.clinics (name) values ('Ordinacija Čuvana');
insert into public.clinics (name) values ('Ordinacija Samo Prvog');
insert into tests.ids (label, id)
select 'kept', c.id from public.clinics c where c.name = 'Ordinacija Čuvana';
insert into tests.ids (label, id)
select 'only_a', c.id from public.clinics c where c.name = 'Ordinacija Samo Prvog';

select is(
  (select c.independent_since from public.clinics c where c.id = tests.id('kept')), null,
  'a clinic added by a laboratory does not stand on its own'
);
select is(
  (select count(*) from public.laboratory_clinics lc
   where lc.clinic_id = tests.id('kept') and lc.laboratory_id = tests.id('lab_a')
     and lc.disconnected_at is null and lc.shares_invoices),
  1::bigint, 'it works with that laboratory, which shows it its invoices from the start'
);
select isnt(tests.code_of(tests.id('kept')), null, 'and it has a code from its first moment');
select is(
  tests.changed(format(
    $$update public.clinics set name = 'Ordinacija Čuvana 2', phone = '01 234 567' where id = %L$$,
    tests.id('kept'))),
  1::bigint, 'while the clinic has no account, the laboratory that keeps it edits its details'
);
select lives_ok(
  format(
    $$insert into public.dentists (clinic_id, full_name) values (%L, 'Doktor Bez Prijave')$$,
    tests.id('kept')),
  'adds a doctor to it'
);
select is(
  tests.code(format(
    $$select public.create_invitation('doktor.pozvani@lab.test', 'dentist', 'Doktor Pozvani',
        repeat('a', 64), p_clinic_id => %L)$$,
    tests.id('kept'))),
  'P0001 dentist_account_by_admin',
  'and invites none: an account of a doctor is the administrator''s to give'
);

-- An invitation a laboratory made while laboratories still invited doctors (before
-- 20270129100000), written by hand as such a row stands in a database that had one.
select tests.nobody();
insert into public.invitations
  (email, role, full_name, clinic_id, token_hash, expires_at, laboratory_id, created_by)
values (
  'doktor.pozvani@lab.test', 'dentist', 'Doktor Pozvani', tests.id('kept'), repeat('a', 64),
  now() + interval '7 days', tests.id('lab_a'), tests.u('a1')
);

-- The clinic gets an account: its first doctor.
select tests.nobody();
insert into public.dentists (id, clinic_id, full_name, profile_id)
values (tests.u('d1'), tests.id('kept'), 'Doktor Čuvani', tests.u('e1'));
update public.profiles set status = 'active' where id = tests.u('e1');

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    $$update public.clinics set name = 'Ordinacija Preimenovana' where id = %L$$, tests.id('kept'))),
  'P0001 clinic_edits_itself',
  'once somebody of the clinic has an account, its details are no longer the laboratory''s'
);
select is(
  tests.changed(format(
    $$update public.clinics set kind = 'laboratory' where id = %L$$, tests.id('kept')))
  + tests.changed(format(
    $$update public.clinics set kind = 'clinic' where id = %L$$, tests.id('kept'))),
  2::bigint, 'its kind is how the laboratory treats its client, and stays the laboratory''s'
);
select is(
  tests.code(format('select public.set_user_active(%L, false)', tests.u('e1')))
  || tests.code(format('select public.set_user_active(%L, true)', tests.u('e1'))),
  null, 'and the laboratory that keeps a clinic closes and opens its doctors'' accounts'
);
select is(
  tests.code($$select public.update_my_clinic('Laboratorijeva')$$), '42501 not_allowed',
  'an owner has no clinic of its own to edit'
);

select tests.login_as(tests.u('e1'));
select lives_ok(
  $$select public.update_my_clinic('Ordinacija Čuvana', 'Ilica 1, Zagreb', '12345678901',
      'ordinacija@lab.test', '01 111 222')$$,
  'a doctor of the clinic edits the clinic''s details'
);
select is(
  (select c.name || ' | ' || c.address || ' | ' || c.oib || ' | ' || c.email || ' | ' || c.phone
   from public.clinics c),
  'Ordinacija Čuvana | Ilica 1, Zagreb | 12345678901 | ordinacija@lab.test | 01 111 222',
  'and they are saved'
);
select is(
  tests.code($$select public.update_my_clinic('   ')$$), 'P0001 name_required',
  'a clinic keeps a name'
);
select is(
  left(tests.code($$select public.update_my_clinic('Ordinacija Čuvana', p_oib => '123')$$), 5),
  '23514', 'and an OIB of eleven digits'
);
select is(
  public.my_connection_code(), tests.code_of(tests.id('kept')), 'a doctor reads the clinic''s code'
);
select is(
  (select count(*) from public.laboratories), 1::bigint,
  'and of the laboratories only the one the clinic works with'
);

-- ---------------------------------------------------------------------------------------
-- 3. A doctor types the second laboratory's code
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('b1'));
insert into public.work_types (name) values ('Krunica druga');
insert into tests.ids (label, id)
select 'work_b', w.id from public.work_types w where w.name = 'Krunica druga';

select tests.login_as(tests.u('e1'));
select is(
  tests.connect(tests.code_of(tests.id('kept'))), 'code_not_found',
  'a clinic''s code connects no clinic: a doctor types a laboratory''s'
);
select is(
  tests.connect(lower(left(tests.code_of(tests.u('b0')), 4)) || ' - ' || substr(tests.code_of(tests.u('b0')), 5)),
  'connected: Laboratorij Drugi',
  'typing a laboratory''s code connects the clinic with it at once, however the code is written'
);
select is(
  tests.connect(tests.code_of(tests.u('b0'))), 'already_connected: Laboratorij Drugi',
  'a second time changes nothing'
);
select is(
  (select count(*) from public.laboratories), 2::bigint, 'the doctor reads both laboratories now'
);
select is(
  (select count(*) from public.work_types w where w.id = tests.id('work_b')), 1::bigint,
  'and what the second one makes'
);
select lives_ok(
  format(
    'select public.submit_inquiry(%L, p_patient_name => %L)', tests.id('work_b'), 'Iva Primjer'),
  'and orders from it'
);
select is(
  tests.peek($$select j.laboratory_id from public.jobs j where j.status = 'inquiry'$$),
  tests.u('b0')::text, 'the inquiry is the second laboratory''s'
);

-- The clinic reads what both laboratories make. An inquiry stays where it was sent.
select tests.login_as(tests.u('a1'));
insert into public.work_types (name) values ('Krunica prva');
insert into tests.ids (label, id)
select 'work_a', w.id from public.work_types w where w.name = 'Krunica prva';

select tests.login_as(tests.u('e1'));
select is(
  (select count(*) from public.work_types w where w.id in (tests.id('work_a'), tests.id('work_b'))),
  2::bigint, 'the doctor reads the kinds of work of both laboratories'
);
select is(
  tests.code(format(
    'select public.update_inquiry(%L, %L, p_patient_name => %L)',
    tests.peek($$select j.id from public.jobs j where j.status = 'inquiry'$$),
    tests.id('work_a'), 'Iva Primjer')),
  'P0001 work_type_not_found',
  'and cannot move an inquiry to the other laboratory by changing its kind of work'
);
select isnt(
  tests.peek(format(
    'select c.independent_since from public.clinics c where c.id = %L', tests.id('kept'))),
  null, 'a clinic that a code connected stands on its own from then'
);
select is(
  tests.peek($$select count(*) from public.invitations i
               where i.email = 'doktor.pozvani@lab.test' and i.revoked_at is not null$$),
  '1', 'the link a laboratory made into it, and nobody used, stops working'
);
select is(
  tests.peek($$select string_agg(n.recipient_id::text || ' ' || (n.payload ->> 'clinic_name'), ', ')
               from public.notifications n where n.type = 'connection_made'$$),
  tests.u('b1')::text || ' Ordinacija Čuvana',
  'the owner of the laboratory that was connected is told, and nobody else'
);
select is(
  tests.peek($$select count(*) from public.clinics c
               where c.independent_since is null
                 and (select count(*) from public.laboratory_clinics lc where lc.clinic_id = c.id) > 1$$),
  '0', 'a clinic that is kept has one laboratory, always'
);

-- ---------------------------------------------------------------------------------------
-- 4. What no laboratory does in a clinic that stands on its own
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    $$insert into public.dentists (clinic_id, full_name) values (%L, 'Doktor Uljez')$$,
    tests.id('kept'))),
  '42501 new row violates row-level security policy for table "dentists"',
  'the laboratory that kept the clinic adds no doctor to it any more'
);
select is(
  tests.changed(format(
    $$update public.dentists set full_name = 'Drugo Ime' where clinic_id = %L$$, tests.id('kept'))),
  0::bigint, 'changes none'
);
select is(
  tests.code(format(
    $$select public.create_invitation('uljez@lab.test', 'dentist', 'Doktor Uljez',
        repeat('b', 64), p_clinic_id => %L)$$,
    tests.id('kept'))),
  'P0001 dentist_account_by_admin',
  'invites none, here as anywhere: an account of the clinic reads what it has with every laboratory'
);
select is(
  tests.code(format(
    $$select public.renew_invitation(%L, repeat('c', 64))$$,
    (select i.id from public.invitations i where i.email = 'doktor.pozvani@lab.test'))),
  'P0001 dentist_account_by_admin', 'gives the old link no new life'
);
select is(
  tests.code(format('select public.set_user_active(%L, false)', tests.u('e1'))),
  'P0001 clinic_independent', 'closes no account of it'
);
select is(
  tests.changed(format(
    $$update public.clinics set kind = 'laboratory' where id = %L$$, tests.id('kept')))
  + tests.changed(format(
    $$update public.clinics set is_active = false where id = %L$$, tests.id('kept'))),
  0::bigint, 'and changes nothing of the clinic itself'
);
select is(
  (select count(*) from public.clinics c where c.id = tests.id('kept'))
  + (select count(*) from public.dentists d where d.clinic_id = tests.id('kept')),
  3::bigint, 'it still reads the clinic and its doctors: it works with them'
);

select tests.login_as(tests.u('b1'));
select is(
  tests.code(format(
    $$select public.create_invitation('uljez2@lab.test', 'dentist', 'Doktor Uljez',
        repeat('d', 64), p_clinic_id => %L)$$,
    tests.id('kept'))),
  'P0001 dentist_account_by_admin',
  'the laboratory that was connected by code invites nobody either'
);
select is(
  (select count(*) from public.clinics c where c.id = tests.id('kept')), 1::bigint,
  'it reads the clinic now'
);
select is(
  (select count(*) from public.clinics c where c.id = tests.id('only_a')), 0::bigint,
  'and no clinic of the first laboratory that it is not connected with'
);

select tests.login_as(tests.u('a7'));
select lives_ok(
  format(
    $$select public.create_invitation('doktor.novi@lab.test', 'dentist', 'Doktor Novi',
        repeat('e', 64), p_clinic_id => %L)$$,
    tests.id('kept')),
  'the administrator invites a doctor into a clinic that stands on its own'
);
select is(
  tests.code(format('select public.set_user_active(%L, false)', tests.u('e1')))
  || tests.code(format('select public.set_user_active(%L, true)', tests.u('e1'))),
  null, 'and closes and opens its accounts'
);

-- ---------------------------------------------------------------------------------------
-- 5. Each laboratory's switch about invoices is its own
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a1'));
select lives_ok(
  format('select public.set_clinic_invoice_sharing(%L, false)', tests.id('kept')),
  'the first laboratory stops showing the clinic its invoices'
);
select is(
  tests.peek(format(
    $$select string_agg(l.name || ': ' || lc.shares_invoices, ', ' order by l.name)
      from public.laboratory_clinics lc join public.laboratories l on l.id = lc.laboratory_id
      where lc.clinic_id = %L$$, tests.id('kept'))),
  (select l.name from public.laboratories l) || ': false, Laboratorij Drugi: true',
  'which changes nothing about what the second laboratory shows it'
);
select tests.login_as(tests.u('b1'));
select is(
  tests.code(format('select public.set_clinic_invoice_sharing(%L, false)', tests.id('only_a'))),
  'P0001 clinic_not_found', 'a laboratory has no switch for a clinic it does not work with'
);

-- ---------------------------------------------------------------------------------------
-- 6. Parting, and coming back
-- ---------------------------------------------------------------------------------------

-- The second owner reads the own laboratory's connection and not the first one's, so
-- the two ids are looked up with the test's own rights.
select is(
  (select count(*) from public.laboratory_clinics lc where lc.clinic_id = tests.id('kept')),
  1::bigint, 'an owner reads the own laboratory''s connection with a clinic, not another''s'
);
insert into tests.ids (label, id)
select 'link_a', tests.peek(format(
  'select lc.id from public.laboratory_clinics lc where lc.clinic_id = %L and lc.laboratory_id = %L',
  tests.id('kept'), tests.id('lab_a')))::uuid;
insert into tests.ids (label, id)
select 'link_b', tests.peek(format(
  'select lc.id from public.laboratory_clinics lc where lc.clinic_id = %L and lc.laboratory_id = %L',
  tests.id('kept'), tests.u('b0')))::uuid;

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    'select public.create_job(%L, gen_random_uuid(), gen_random_uuid(), gen_random_uuid())',
    tests.id('kept'))),
  'P0001 dentist_not_found',
  'while the two work together, a new job is refused only for what is wrong with it'
);
select is(
  tests.code(format('select public.end_connection(%L)', tests.id('link_b'))),
  'P0001 connection_not_found', 'a laboratory cannot end a clinic''s connection with another'
);
select tests.login_as(tests.u('a2'));
select is(
  tests.code(format('select public.end_connection(%L)', tests.id('link_a'))),
  '42501 not_allowed', 'and an employee ends none'
);

select tests.login_as(tests.u('e1'));
select lives_ok(
  format('select public.end_connection(%L)', tests.id('link_a')),
  'a doctor of the clinic ends the connection with the first laboratory'
);
select is(
  tests.code(format('select public.end_connection(%L)', tests.id('link_a'))),
  'P0001 connection_not_found', 'which is ended once'
);
select is(
  tests.peek($$select string_agg(n.recipient_id::text || ' ' || (n.payload ->> 'clinic_name'), ', ')
               from public.notifications n where n.type = 'connection_ended'$$),
  tests.u('a1')::text || ' Ordinacija Čuvana', 'that laboratory''s owner is told'
);
select is(
  (select count(*) from public.laboratories), 2::bigint,
  'the doctor still reads the laboratory''s name: it is on what they did together'
);

select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    'select public.create_job(%L, gen_random_uuid(), gen_random_uuid(), gen_random_uuid())',
    tests.id('kept'))),
  'P0001 clinic_not_connected', 'no new job is opened for a clinic that left'
);
select is(
  tests.code(format(
    $$select public.create_invitation('kasni@lab.test', 'dentist', 'Doktor Kasni',
        repeat('f', 64), p_clinic_id => %L)$$,
    tests.id('kept'))),
  'P0001 dentist_account_by_admin', 'and no laboratory invites into it, as into any clinic'
);
select is(
  (select count(*) from public.clinics c where c.id = tests.id('kept')), 1::bigint,
  'the laboratory still reads the clinic: what they did together stays'
);
select is(
  tests.connect(tests.code_of(tests.u('b0'))), 'code_not_found',
  'a laboratory''s code connects no laboratory: an owner types a clinic''s'
);
select is(
  tests.connect(tests.code_of(tests.id('kept'))), 'connected: Ordinacija Čuvana',
  'the laboratory types the clinic''s code and the two work together again'
);
select is(
  tests.peek(format(
    $$select count(*) from public.laboratory_clinics lc
      where lc.id = %L and lc.disconnected_at is null and lc.disconnected_by is null$$,
    tests.id('link_a'))),
  '1', 'with the connection they had: one row per pair'
);
select is(
  tests.peek($$select string_agg(n.recipient_id::text || ' ' || (n.payload ->> 'laboratory_name'), ', ')
               from public.notifications n
               where n.type = 'connection_made' and n.payload ? 'laboratory_name'$$),
  tests.u('e1')::text || ' ' || (select l.name from public.laboratories l),
  'the clinic''s doctor is told'
);

select tests.login_as(tests.u('b1'));
select lives_ok(
  format('select public.end_connection(%L)', tests.id('link_b')),
  'a laboratory''s owner ends a connection too'
);
select is(
  tests.peek($$select count(*) from public.notifications n
               where n.type = 'connection_ended' and n.payload ->> 'laboratory_name' = 'Laboratorij Drugi'$$),
  '1', 'and the clinic''s doctor is told'
);
select tests.login_as(tests.u('e1'));
select is(
  tests.code(format(
    'select public.submit_inquiry(%L, p_patient_name => %L)', tests.id('work_b'), 'Iva Primjer')),
  'P0001 work_type_not_found', 'the clinic sends that laboratory no new inquiry'
);
select is(
  (select count(*) from public.jobs j where j.laboratory_id = tests.u('b0')), 1::bigint,
  'and still reads the one it sent before'
);
select isnt(
  tests.peek(format(
    'select c.independent_since from public.clinics c where c.id = %L', tests.id('kept'))),
  null, 'a clinic that stood on its own stays so, whoever it works with'
);

-- A clinic with no account is the laboratory's own record: nobody could bring it back.
select tests.login_as(tests.u('a1'));
insert into public.clinics (name) values ('Ordinacija Bez Računa');
select is(
  tests.code(format(
    'select public.end_connection(%L)',
    tests.peek($$select lc.id from public.laboratory_clinics lc
                 join public.clinics c on c.id = lc.clinic_id
                 where c.name = 'Ordinacija Bez Računa'$$))),
  'P0001 clinic_without_account',
  'a laboratory does not part with a clinic that nobody signs in to: it could not come back'
);
select is(
  tests.peek($$select count(*) from public.laboratory_clinics lc
               join public.clinics c on c.id = lc.clinic_id
               where c.name = 'Ordinacija Bez Računa' and lc.disconnected_at is null$$),
  '1', 'the two stay connected'
);

-- ---------------------------------------------------------------------------------------
-- 7. A clinic the administrator adds among several laboratories
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a7'));
insert into public.clinics (name) values ('Ordinacija Samostalna');
insert into tests.ids (label, id)
select 'free', c.id from public.clinics c where c.name = 'Ordinacija Samostalna';
select is(
  (select count(*) from public.laboratory_clinics lc where lc.clinic_id = tests.id('free')),
  0::bigint, 'works with no laboratory'
);
select isnt(
  (select c.independent_since from public.clinics c where c.id = tests.id('free')), null,
  'and stands on its own from the start'
);
select lives_ok(
  format(
    $$select public.create_invitation('doktor.samostalni2@lab.test', 'dentist', 'Doktor Drugi',
        repeat('1', 64), p_clinic_id => %L)$$,
    tests.id('free')),
  'the administrator invites its doctors'
);

select tests.nobody();
insert into public.dentists (id, clinic_id, full_name, profile_id)
values (tests.u('d2'), tests.id('free'), 'Doktor Samostalni', tests.u('e2'));
update public.profiles set status = 'active' where id = tests.u('e2');

select tests.login_as(tests.u('e2'));
select is(
  (select count(*) from public.laboratories), 0::bigint,
  'its doctor reads no laboratory until the clinic is connected'
);
select is(
  tests.connect(tests.code_of(tests.id('lab_a'))),
  'connected: ' || tests.peek(format(
    'select l.name from public.laboratories l where l.id = %L', tests.id('lab_a'))),
  'and connects the clinic with one by its code'
);
select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    $$insert into public.dentists (clinic_id, full_name) values (%L, 'Doktor Uljez')$$,
    tests.id('free'))),
  '42501 new row violates row-level security policy for table "dentists"',
  'that laboratory works with the clinic and does not keep it'
);

-- ---------------------------------------------------------------------------------------
-- 8. Wrong codes are counted, and a code can be replaced
-- ---------------------------------------------------------------------------------------

-- '0' and '1' are in no code, so these can never be right.
select tests.login_as(tests.u('b1'));
select is(
  tests.connect('00000000') || ', ' || tests.connect('') || ', ' || tests.connect(null)
  || ', ' || tests.connect('1111-1111') || ', ' || tests.connect('ne znam'),
  'code_not_found, code_not_found, code_not_found, code_not_found, code_not_found',
  'a code that is not there connects nothing'
);
select is(
  tests.peek(format(
    'select count(*) from public.connection_attempts a where a.profile_id = %L', tests.u('b1'))),
  '5', 'and each wrong try is counted'
);
select is(
  tests.connect(tests.code_of(tests.id('free'))), 'too_many_attempts',
  'after five wrong codes in an hour the account waits, also with a right one'
);
select is(
  tests.peek(format(
    'select count(*) from public.laboratory_clinics lc where lc.clinic_id = %L', tests.id('free'))),
  '1', 'which connected nothing'
);
select tests.nobody();
update public.connection_attempts set attempted_at = now() - interval '61 minutes'
where profile_id = tests.u('b1');
select tests.login_as(tests.u('b1'));
select is(
  tests.connect(tests.code_of(tests.id('free'))), 'connected: Ordinacija Samostalna',
  'an hour later the right code connects'
);

insert into tests.notes (label, note) values ('old_code', tests.code_of(tests.u('b0')));
select lives_ok('select public.replace_connection_code()', 'an owner replaces the laboratory''s code');
select isnt(
  public.my_connection_code(), (select n.note from tests.notes n where n.label = 'old_code'), 'the laboratory has a new one'
);
select is(
  tests.peek(format(
    $$select count(*) from public.laboratory_clinics lc
      where lc.laboratory_id = %L and lc.clinic_id = %L and lc.disconnected_at is null$$,
    tests.u('b0'), tests.id('free'))),
  '1', 'who is connected stays connected'
);
select tests.login_as(tests.u('e1'));
select is(
  tests.connect((select n.note from tests.notes n where n.label = 'old_code')), 'code_not_found',
  'and the old code connects nobody any more'
);
select is(
  tests.connect(tests.code_of(tests.u('b0'))), 'connected: Laboratorij Drugi',
  'the new one does'
);

select * from finish();
rollback;
