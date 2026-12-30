-- Sending invoices by e-mail (20270119100000): the saved addresses and the record of what
-- was sent where, for every role, and the functions that write them. The owner's alone:
-- the accountant, the employees and the dentists read nothing of it and call none of it.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(66);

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

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

-- What start_invoice_email answered, by a label.
create table tests.started (label text primary key, id uuid, status text, made boolean, key uuid);
grant all on tests.started to authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- The code a statement fails with; null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return case when sqlstate = '42501' then '42501' else sqlerrm end;
end
$$;

-- How many rows of a table the caller reads; -1 when the table itself is closed.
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

-- What the caller reads of the three tables, as one text.
create function tests.seen() returns text
language sql
as $$
  select tests.reads('invoice_email_addresses') || '/' || tests.reads('invoice_emails')
         || '/' || tests.reads('invoice_email_items')
$$;

-- Tries to change or to remove rows as the caller: how many it changed.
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

-- Every direct write to the three tables, tried by the caller.
create function tests.written() returns bigint
language sql
as $$
  select
    tests.changed($w$insert into public.invoice_email_addresses (email) values ('izravno@proba.test')$w$)
    + tests.changed($w$update public.invoice_email_addresses set email = 'drugi@proba.test'$w$)
    + tests.changed('delete from public.invoice_email_addresses')
    + tests.changed(format(
        $w$insert into public.invoice_emails (request_key, recipient) values (%L, 'izravno@proba.test')$w$,
        gen_random_uuid()))
    + tests.changed($w$update public.invoice_emails set recipient = 'drugi@proba.test'$w$)
    + tests.changed('delete from public.invoice_emails')
    + tests.changed(format(
        'insert into public.invoice_email_items (email_id, invoice_id) values (%L, %L)',
        tests.id('first'), tests.id('ready b')))
    + tests.changed('delete from public.invoice_email_items')
$$;

-- Every function of the feature, called by whoever is signed in: how many were refused
-- for lack of the role.
create function tests.refused() returns bigint
language sql
as $$
  select count(*) from (values
    (tests.code($c$select public.save_invoice_email_address('netko@proba.test')$c$)),
    (tests.code(format('select public.remove_invoice_email_address(%L)', gen_random_uuid()))),
    (tests.code(format(
      $c$select * from public.start_invoice_email(%L, 'netko@proba.test', array[%L]::uuid[])$c$,
      gen_random_uuid(), tests.id('ready a')))),
    (tests.code(format('select public.finish_invoice_email(%L)', tests.id('first')))),
    (tests.code(format($c$select public.fail_invoice_email(%L, 'refused')$c$, tests.id('first')))),
    (tests.code(format(
      'select * from public.invoice_email_history(array[%L]::uuid[])', tests.id('ready a'))))
  ) as c (code)
  where c.code = '42501'
$$;

-- What a message says about itself, read without any function of the application.
create function tests.message(p_id uuid) returns text
language sql stable security definer
as $$
  select e.status || '|' || e.recipient || '|' || coalesce(e.note, '-') || '|'
         || coalesce(e.provider_id, '-') || '|' || coalesce(e.failure, '-') || '|'
         || (e.finished_at is not null)::text || '|'
         || (select count(*) from public.invoice_email_items i where i.email_id = e.id)
  from public.invoice_emails e where e.id = p_id
$$;

-- a1 owner, a2 an employee, a4 the dentist of clinic A, a8 the accountant, a9 an account
-- still waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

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

-- The owner uploads five invoices of clinic A. Four arrive; of those one is then
-- cancelled and one is turned into a record of cash, as records made before the obračun
-- are. The fifth still waits for its PDF.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids (label, id)
select v.label, i.invoice_id
from (values
  ('ready a', 'R-1'), ('ready b', 'R-2'), ('voided', 'R-3'), ('cash', 'R-4'), ('pending', 'R-5')
) as v (label, number),
lateral public.start_invoice(
  '00000000-0000-0000-0000-0000000000c1', v.number, tests.today() - 10, 100, v.number || '.pdf', 1000
) as i;
insert into storage.objects (bucket_id, name, owner, metadata)
select 'documents', i.storage_path, (select auth.uid()), '{"size": 1000}'
from public.invoices i where i.id <> tests.id('pending');
select public.finish_invoice(id) from tests.ids where label <> 'pending';

reset role;
set local session_replication_role = replica;
update public.invoices i
set voided_at = now(), void_reason = 'Proba', voided_by = '00000000-0000-0000-0000-0000000000a1'
where i.id = tests.id('voided');
update public.invoices i
set kind = 'cash', source = 'created', number = 'G-1/2027', issuer_name = 'Laboratorij Proba',
    issuer_address = 'Nepostojeća 5, Zagreb', issuer_oib = '98765432109',
    delivery_date = i.issue_date, request_key = gen_random_uuid()
where i.id = tests.id('cash');
set local session_replication_role = origin;

-- ---------------------------------------------------------------------------------------
-- Saved addresses
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids
select 'address', public.save_invoice_email_address('  Racuni@Knjigovodstvo.TEST ');
select is(
  (select string_agg(a.email, ',') from public.invoice_email_addresses a),
  'racuni@knjigovodstvo.test', 'an address is saved trimmed and in small letters'
);
select is(
  public.save_invoice_email_address('racuni@knjigovodstvo.test'), tests.id('address'),
  'saving it again gives the one that is there'
);
select is(tests.reads('invoice_email_addresses'), 1::bigint, 'and makes no second row');
select is(
  (select count(*) from (values
    ('nije adresa'), ('a@b'), ('a b@c.test'), ('prva@a.test, druga@b.test'), ('@a.test'),
    ('ime@a.test.'), ('<ime@a.test>'), (''), (null)
  ) as v (email)
  where tests.code(format('select public.save_invoice_email_address(%L)', v.email))
        is distinct from 'email_invalid'),
  0::bigint, 'what is not one address is refused'
);
insert into tests.ids select 'address two', public.save_invoice_email_address('ured@ordinacija-a.test');
select lives_ok(
  format('select public.remove_invoice_email_address(%L)', tests.id('address two')),
  'the owner takes a saved address off the list'
);
select is(tests.reads('invoice_email_addresses'), 1::bigint, 'it is gone');
select is(
  tests.code(format('select public.remove_invoice_email_address(%L)', tests.id('address two'))),
  'address_not_found', 'and cannot be taken off twice'
);

-- ---------------------------------------------------------------------------------------
-- A message: recorded before it is sent
-- ---------------------------------------------------------------------------------------

insert into tests.started
select 'first', s.id, s.status, s.made, '00000000-0000-0000-0000-00000000e001'
from public.start_invoice_email(
  '00000000-0000-0000-0000-00000000e001', ' Racuni@Knjigovodstvo.TEST ',
  array[tests.id('ready a'), tests.id('ready b')], '  Računi za prosinac.  '
) s;
insert into tests.ids select 'first', id from tests.started where label = 'first';

select is(
  (select status || '/' || made from tests.started where label = 'first'), 'pending/true',
  'a new message is recorded as pending, and the caller is told it made it'
);
select is(
  tests.message(tests.id('first')),
  'pending|racuni@knjigovodstvo.test|Računi za prosinac.|-|-|false|2',
  'with its address, the owner''s note and its two invoices'
);
select is(
  (select created_by from public.invoice_emails where id = tests.id('first')),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'and who asked for it'
);

-- The same key again: the same message, and this caller did not make it.
select is(
  (select s.id::text || '/' || s.status || '/' || s.made
   from public.start_invoice_email(
     '00000000-0000-0000-0000-00000000e001', 'netko.drugi@proba.test',
     array[tests.id('ready a')]
   ) s),
  tests.id('first')::text || '/pending/false',
  'the same key twice is one message, whatever is sent with it the second time'
);
select is(tests.reads('invoice_emails'), 1::bigint, 'one row');
select is(
  tests.message(tests.id('first')),
  'pending|racuni@knjigovodstvo.test|Računi za prosinac.|-|-|false|2', 'unchanged'
);

-- What cannot be sent.
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'nije adresa', array[%L]::uuid[])$c$,
    gen_random_uuid(), tests.id('ready a'))),
  'email_invalid', 'an address that is none'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test, b@b.test', array[%L]::uuid[])$c$,
    gen_random_uuid(), tests.id('ready a'))),
  'email_invalid', 'two addresses in one'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(null, 'a@a.test', array[%L]::uuid[])$c$,
    tests.id('ready a'))),
  'value_required', 'no key'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', '{}'::uuid[])$c$, gen_random_uuid())),
  'invoice_email_invalid', 'no invoice'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', null)$c$, gen_random_uuid())),
  'invoice_email_invalid', 'no list at all'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L, %L]::uuid[])$c$,
    gen_random_uuid(), tests.id('ready a'), tests.id('ready a'))),
  'invoice_email_invalid', 'the same invoice twice'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', %L::uuid[])$c$,
    gen_random_uuid(),
    (select array_agg(gen_random_uuid()) from generate_series(1, 21)))),
  'invoice_email_invalid', 'more than twenty invoices'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L]::uuid[], %L)$c$,
    gen_random_uuid(), tests.id('ready a'), repeat('x', 1001))),
  'note_too_long', 'a note over a thousand characters'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L]::uuid[])$c$,
    gen_random_uuid(), tests.id('pending'))),
  'invoice_not_sendable', 'an invoice whose PDF has not arrived'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L]::uuid[])$c$,
    gen_random_uuid(), tests.id('voided'))),
  'invoice_not_sendable', 'a cancelled invoice'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L]::uuid[])$c$,
    gen_random_uuid(), tests.id('cash'))),
  'invoice_not_sendable', 'a record of cash: only R1 invoices are sent'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L, %L]::uuid[])$c$,
    gen_random_uuid(), tests.id('ready a'), tests.id('cash'))),
  'invoice_not_sendable', 'also among invoices that can be sent'
);
select is(
  tests.code(format(
    $c$select * from public.start_invoice_email(%L, 'a@a.test', array[%L]::uuid[])$c$,
    gen_random_uuid(), gen_random_uuid())),
  'invoice_not_sendable', 'an invoice that does not exist'
);
select is(tests.reads('invoice_emails'), 1::bigint, 'none of them left a row');

-- A note of nothing but spaces is no note.
insert into tests.started
select 'second', s.id, s.status, s.made, '00000000-0000-0000-0000-00000000e002'
from public.start_invoice_email(
  '00000000-0000-0000-0000-00000000e002', 'ured@ordinacija-a.test',
  array[tests.id('ready a')], '   '
) s;
insert into tests.ids select 'second', id from tests.started where label = 'second';
select is(
  tests.message(tests.id('second')), 'pending|ured@ordinacija-a.test|-|-|-|false|1',
  'a note of spaces is stored as no note'
);

-- ---------------------------------------------------------------------------------------
-- Marked afterwards
-- ---------------------------------------------------------------------------------------

-- Nothing has left yet, so nothing was sent.
select is(
  (select count(*) from public.invoice_email_history(array[tests.id('ready a'), tests.id('ready b')])),
  0::bigint, 'a message that has not left is not in the history of an invoice'
);

select lives_ok(
  format($c$select public.finish_invoice_email(%L, '  re_proba_123  ')$c$, tests.id('first')),
  'the owner''s request marks the message as sent'
);
select is(
  tests.message(tests.id('first')),
  'sent|racuni@knjigovodstvo.test|Računi za prosinac.|re_proba_123|-|true|2',
  'sent, with the service''s id and the moment'
);
select is(
  tests.code(format('select public.finish_invoice_email(%L)', tests.id('first'))),
  'invoice_email_not_pending', 'it is not marked twice'
);
select is(
  tests.code(format($c$select public.fail_invoice_email(%L, 'refused')$c$, tests.id('first'))),
  'invoice_email_not_pending', 'nor marked as failed once it has left'
);
select is(
  (select s.status || '/' || s.made
   from public.start_invoice_email(
     '00000000-0000-0000-0000-00000000e001', 'racuni@knjigovodstvo.test',
     array[tests.id('ready a')]
   ) s),
  'sent/false', 'its key says so to whoever sends the same form again'
);

select is(
  tests.code(format($c$select public.fail_invoice_email(%L, 'nepoznato')$c$, tests.id('second'))),
  'value_required', 'a failure has one of the known reasons'
);
select is(
  tests.code(format('select public.fail_invoice_email(%L, null)', tests.id('second'))),
  'value_required', 'and has one at all'
);
select lives_ok(
  format($c$select public.fail_invoice_email(%L, 'unavailable')$c$, tests.id('second')),
  'a message that did not leave is marked so'
);
select is(
  tests.message(tests.id('second')), 'failed|ured@ordinacija-a.test|-|-|unavailable|true|1',
  'failed, with the reason'
);
select is(
  tests.code(format('select public.finish_invoice_email(%L)', tests.id('second'))),
  'invoice_email_not_pending', 'and cannot become sent afterwards'
);
select is(
  tests.code(format('select public.finish_invoice_email(%L)', gen_random_uuid())),
  'invoice_email_not_pending', 'a message that does not exist is not marked'
);

-- A third message, to another address, with one of the two invoices; and a fourth that
-- stays pending.
insert into tests.started
select 'third', s.id, s.status, s.made, '00000000-0000-0000-0000-00000000e003'
from public.start_invoice_email(
  '00000000-0000-0000-0000-00000000e003', 'ured@ordinacija-a.test', array[tests.id('ready a')]
) s;
insert into tests.ids select 'third', id from tests.started where label = 'third';
select public.finish_invoice_email(tests.id('third'));
select count(*) from public.start_invoice_email(
  '00000000-0000-0000-0000-00000000e004', 'kasnije@proba.test', array[tests.id('ready b')]
);

select is(
  (select string_agg(h.recipient, ',' order by h.recipient)
   from public.invoice_email_history(array[tests.id('ready a')]) h),
  'racuni@knjigovodstvo.test,ured@ordinacija-a.test',
  'the history of an invoice: every address it has left for'
);
select is(
  (select string_agg(h.recipient, ',' order by h.recipient)
   from public.invoice_email_history(array[tests.id('ready b')]) h),
  'racuni@knjigovodstvo.test', 'not the failed message, not the one still pending'
);
select is(
  (select count(*) from public.invoice_email_history(array[tests.id('ready a'), tests.id('ready b')])),
  3::bigint, 'asked for several invoices at once: a row per invoice and message'
);
select is(
  (select count(*) from public.invoice_email_history(null)), 0::bigint,
  'asked for none: nothing'
);
select is(
  (select bool_and(h.sent_at is not null)
   from public.invoice_email_history(array[tests.id('ready a')]) h),
  true, 'each with the moment it left'
);

-- A saved address that is taken off does not take the record with it.
select public.remove_invoice_email_address(tests.id('address'));
select is(
  (select count(*) from public.invoice_email_history(array[tests.id('ready a')])), 2::bigint,
  'taking a saved address off the list leaves what was sent to it'
);
insert into tests.ids
select 'kept', public.save_invoice_email_address('racuni@knjigovodstvo.test');

-- ---------------------------------------------------------------------------------------
-- Nobody writes the tables directly, and nothing of a message is ever removed
-- ---------------------------------------------------------------------------------------

select is(tests.written(), 0::bigint, 'the owner writes none of the three tables directly');
select is(tests.seen(), '1/4/5', 'the owner reads them: one address, four messages, five invoices on them');

reset role;
select throws_ok(
  format('delete from public.invoice_emails where id = %L', tests.id('first')),
  '42501', 'append_only', 'a message is never deleted, whoever asks'
);
select throws_ok(
  format('delete from public.invoice_email_items where email_id = %L', tests.id('first')),
  '42501', 'append_only', 'nor are its invoices'
);
select throws_ok(
  format('update public.invoice_email_items set invoice_id = %L where email_id = %L',
         tests.id('ready b'), tests.id('third')),
  '42501', 'append_only', 'nor changed'
);
select throws_ok(
  format($c$update public.invoice_emails set status = 'sent' where id = %L$c$, tests.id('second')),
  '23514', null, 'a failed message cannot be made to look sent: the reason would have to go'
);
select is(
  (select count(*) from public.audit_log l
   where l.entity_type in ('invoice_email_addresses', 'invoice_emails', 'invoice_email_items')
     and l.action like 'invoice\_email.%'),
  17::bigint,
  'every step is in the audit log under its own name (4 addresses saved or removed, 4 messages with 5 invoices, 4 marks)'
);

-- ---------------------------------------------------------------------------------------
-- Everybody else
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.seen(), '0/0/0', 'employee: reads nothing of it');
select is(tests.written(), 0::bigint, 'employee: writes nothing');
select is(tests.refused(), 6::bigint, 'employee: every function refuses');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.seen(), '0/0/0', 'dentist of the clinic the invoices are for: reads nothing of it');
select is(tests.written(), 0::bigint, 'dentist: writes nothing');
select is(tests.refused(), 6::bigint, 'dentist: every function refuses');

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.seen(), '0/0/0', 'accountant: reads nothing of it, though the invoices are theirs to read');
select is(tests.written(), 0::bigint, 'accountant: writes nothing');
select is(tests.refused(), 6::bigint, 'accountant: every function refuses');

select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.seen(), '0/0/0', 'an account waiting for approval: reads nothing');
select is(tests.refused(), 6::bigint, 'and every function refuses');

select tests.login_role('anon');
select is(tests.seen(), '-1/-1/-1', 'nobody signed in: the tables are closed');
select is(tests.refused(), 6::bigint, 'and every function refuses');

select * from finish();
rollback;
