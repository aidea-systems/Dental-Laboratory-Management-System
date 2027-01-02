-- Phase 12 permissions (BUILD_PHASES 4.8: "Invoices: owner all; employee NO; dentist own
-- clinic, if enabled; accountant read only"). The laboratory's details and the lines of an
-- invoice as every role, an invoice made here as the accountant and as the dentists of its
-- clinic and of another, its PDF in Storage, and every function as whoever may not call
-- it. Plain SQL only (no psql commands): the file also runs through
-- `npm run test:db:lite`. All data is invented.

begin;

select plan(131);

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

-- The numbers of the invoices the caller reads in the table, in order.
create function tests.numbers() returns text
language sql
as $$ select coalesce(string_agg(i.number, ', ' order by i.number), '') from public.invoices i $$;

-- How many stored documents the caller can see: what listing the bucket would return.
create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'documents' $$;

create function tests.arrive(p_label text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by, jsonb_build_object('size', 20480)
  from public.invoices i
  where i.id = tests.id(p_label)
$$;

-- a1 owner, a2 employee, a4 the dentist of clinic A, a5 the dentist of clinic B, a8 the
-- accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
select is(
  (select bool_and(lc.shares_invoices) from public.laboratory_clinics lc), true,
  'a clinic is shown its invoices from the start'
);

-- A clinic is shown its invoices from the start (20270115100000). This file tells the
-- story from "not shown", so the owner's switch is off for the clinics to begin with.
update public.laboratory_clinics lc set shares_invoices = false where lc.shares_invoices;
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- A finished job of clinic A with a price of 100.
create function tests.job(p_label text) returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_job(
    '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
    '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
    p_patient_name => 'Pacijent Test'
  );
  insert into tests.ids (label, id) values (p_label, v_id);
  perform public.complete_stage(
    (select s.id from public.job_stages s where s.job_id = v_id and s.sequence = 1),
    'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
  );
  perform public.set_job_price(v_id, 100);
end
$$;

-- An invoice is made from an obračun (20270116100000): one of the job alone, then the
-- invoice for it.
create function tests.invoice(p_job text) returns uuid
language plpgsql
as $$
declare
  v_statement uuid;
begin
  v_statement := public.create_statement(array[tests.id(p_job)], gen_random_uuid());
  return public.create_invoice(v_statement, array[tests.id(p_job)], gen_random_uuid());
end
$$;

-- A record of cash (kind 'cash', 20270111100000) as the ones made before the obračun
-- replaced them: nothing makes one any more, and the ones that exist must stay hidden from
-- the accountant. Called as the database's owner; the triggers that keep an invoice's
-- facts are switched off for the change.
create function tests.old_cash_record(p_label text, p_job text, p_number text) returns void
language plpgsql
as $$
declare
  v_id uuid;
  v_statement uuid;
begin
  perform tests.login_as('00000000-0000-0000-0000-0000000000a1');
  v_id := tests.invoice(p_job);
  reset role;
  select i.statement_id into v_statement from public.invoices i where i.id = v_id;
  set local session_replication_role = replica;
  update public.invoices i
  set kind = 'cash', number = p_number, statement_id = null,
      original_name = 'Obracun-' || replace(p_number, '/', '-') || '.pdf'
  where i.id = v_id;
  delete from public.statement_jobs sj where sj.statement_id = v_statement;
  delete from public.statements s where s.id = v_statement;
  set local session_replication_role = origin;
  insert into tests.ids (label, id) values (p_label, v_id);
  perform tests.login_as('00000000-0000-0000-0000-0000000000a1');
end
$$;

-- A purchase order made from an invoice, as create_clinic_order made one until
-- 2027-01-02 (an order is now made from a job: 460_orders_from_jobs). Those that were
-- made stay, and stay readable. Called as the database's owner.
create function tests.old_order(p_invoice_id uuid) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
  select i.id, i.clinic_id, private.next_order_number(i.clinic_id, i.issue_date), i.issue_date
  from public.invoices i where i.id = p_invoice_id
  returning id into v_id;
  return v_id;
end
$$;

-- The owner enters the laboratory's details and makes three invoices for clinic A: one
-- listed, one listed and cancelled, one whose PDF has not arrived.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');
select tests.job('j1');
select tests.job('j2');
select tests.job('j3');
select tests.job('free');
insert into tests.ids
select 'listed', tests.invoice('j1');
insert into tests.ids
select 'cancelled', tests.invoice('j2');
insert into tests.ids
select 'waiting', tests.invoice('j3');
insert into tests.ids
select 'free_statement', public.create_statement(array[tests.id('free')], gen_random_uuid());
select tests.arrive('listed');
select tests.arrive('cancelled');
select public.finish_invoice(tests.id('listed'));
select public.finish_invoice(tests.id('cancelled'));
select public.void_invoice(tests.id('cancelled'), 'Krivi posao.');

reset role;
create table tests.tables (name text primary key);
insert into tests.tables values ('invoice_settings'), ('invoice_items');
grant select on tests.tables to authenticated;

-- Every function of the phase that is the owner's, called with what is really there.
create table tests.calls (fn text primary key, sql text not null);
insert into tests.calls values
  ('set_invoice_settings',
   $$select public.set_invoice_settings('Drugi', 'Adresa 1', '11111111111')$$),
  ('create_invoice',
   format(
     'select public.create_invoice(%L, %L::uuid[], %L)',
     tests.id('free_statement'), array[tests.id('free')], gen_random_uuid()
   )),
  ('invoice_document', format('select public.invoice_document(%L)', tests.id('listed'))),
  ('finish_invoice', format('select public.finish_invoice(%L)', tests.id('waiting'))),
  ('void_invoice', format('select public.void_invoice(%L, %L)', tests.id('listed'), 'x')),
  ('job_invoices', format('select * from public.job_invoices(%L)', tests.id('j1'))),
  ('invoice_payment_states',
   format('select * from public.invoice_payment_states(%L::uuid[])', array[tests.id('listed')])),
  ('overdue_invoices', 'select * from public.overdue_invoices()'),
  ('set_clinic_invoice_sharing',
   $$select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', true)$$);
-- The two that are a dentist's.
create table tests.dentist_calls (fn text primary key, sql text not null);
insert into tests.dentist_calls values
  ('clinic_invoices', 'select * from public.clinic_invoices()'),
  ('clinic_debt', 'select * from public.clinic_debt()'),
  ('cancel_job_order', 'select public.cancel_job_order(gen_random_uuid())'),
  ('clinic_order_document',
   format('select public.clinic_order_document(%L)', tests.id('listed'))),
  ('clinic_invoice_file',
   format('select * from public.clinic_invoice_file(%L)', tests.id('listed')));
grant select on tests.calls, tests.dentist_calls to authenticated;

-- ---------------------------------------------------------------------------------------
-- The owner reads everything and writes nothing directly
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select ok(tests.reads(t.name) > 0, format('the owner reads %s', t.name))
from tests.tables t order by t.name;
select is(
  tests.code(format('insert into public.%I default values', t.name)),
  format('permission denied for table %s', t.name),
  format('the owner cannot insert into %s directly', t.name)
)
from tests.tables t order by t.name;
select is(
  tests.code(format('update public.%I set id = id', t.name)),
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
select is(
  tests.code($$update public.invoices set voided_at = null where source = 'created'$$),
  'permission denied for table invoices', 'nor change an invoice directly'
);
select is(
  tests.code($$update public.laboratory_clinics set shares_invoices = true$$),
  'permission denied for table laboratory_clinics',
  'nor switch a clinic''s sharing on except through the function'
);
select is(tests.numbers(), '1/' || to_char(current_date, 'YYYY') || ', 2/' || to_char(current_date, 'YYYY') || ', 3/' || to_char(current_date, 'YYYY'),
  'the owner reads every invoice, also the one that waits for its PDF');
select is(tests.objects(), 2::bigint, 'and sees the two PDFs that arrived');
select is(tests.code(c.sql), 'not_allowed', format('the owner is not a dentist: %s refuses', c.fn))
from tests.dentist_calls c order by c.fn;

-- ---------------------------------------------------------------------------------------
-- The accountant: the listed invoices, read only
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  tests.numbers(), '1/' || to_char(current_date, 'YYYY') || ', 2/' || to_char(current_date, 'YYYY'),
  'the accountant reads the listed invoices, the cancelled one too, and not the one that waits'
);
select is(
  (select row(i.source, i.voided_at is not null, i.void_reason, i.issuer_name)::text
   from public.invoices i where i.id = tests.id('cancelled')),
  row('created', true, 'Krivi posao.', 'Laboratorij Proba')::text,
  'with what the invoice says and that it was cancelled'
);
select is(tests.objects(), 2::bigint, 'and can download their PDFs');
select is(tests.reads(t.name), 0::bigint, format('the accountant reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('the accountant is refused by %s', c.fn))
from tests.calls c order by c.fn;
select is(tests.code(c.sql), 'not_allowed', format('the accountant is refused by %s', c.fn))
from tests.dentist_calls c order by c.fn;
select is(
  tests.code($$update public.invoices set note = 'x'$$), 'permission denied for table invoices',
  'the accountant changes nothing'
);

-- ---------------------------------------------------------------------------------------
-- An employee: nothing
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.numbers(), '', 'an employee reads no invoice');
select is(tests.objects(), 0::bigint, 'and no PDF');
select is(tests.reads(t.name), 0::bigint, format('an employee reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('an employee is refused by %s', c.fn))
from tests.calls c order by c.fn;
select is(tests.code(c.sql), 'not_allowed', format('an employee is refused by %s', c.fn))
from tests.dentist_calls c order by c.fn;

-- ---------------------------------------------------------------------------------------
-- The dentist of the clinic: nothing until the owner switches it on
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.numbers(), '', 'the dentist reads no invoice in the table, ever');
select is(tests.objects(), 0::bigint, 'and sees no PDF while sharing is off');
select is((select count(*) from public.clinic_invoices()), 0::bigint, 'the clinic''s list is empty');
select is(tests.reads(t.name), 0::bigint, format('the dentist reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('the dentist is refused by %s', c.fn))
from tests.calls c order by c.fn;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', true);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from public.clinic_invoices()), 2::bigint,
  'switched on, the dentist sees the clinic''s two listed invoices'
);
select is(tests.objects(), 2::bigint, 'and can download their PDFs');
select is(tests.numbers(), '', 'the table itself stays closed: the laboratory''s notes are in it');
select is(tests.reads('invoice_items'), 0::bigint, 'and so do the lines');

-- A purchase order that was made from an invoice (until 2027-01-02) stays readable for
-- good; no new one is made that way.
select is(
  tests.code(format('select public.clinic_order_document(%L)', tests.id('listed'))),
  'order_not_found', 'an invoice has no order of its own unless one was made from it then'
);
select is(
  (select count(i.order_number) from public.clinic_invoices() i), 0::bigint,
  'and the clinic''s list names none'
);
reset role;
insert into tests.ids select 'order', tests.old_order(tests.id('listed'));
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from pg_proc p where p.proname = 'create_clinic_order'), 0::bigint,
  'nothing makes an order from an invoice any more'
);
select is(
  (select i.order_number from public.clinic_invoices() i where i.invoice_id = tests.id('listed')),
  'N-1/' || to_char(current_date, 'YYYY'),
  'the order has the first number of the clinic''s own series, and the list shows it'
);
select is(
  (select row(d ->> 'number', d ->> 'invoice_number', d #>> '{buyer,name}',
              d #>> '{supplier,name}', jsonb_array_length(d -> 'items') > 0,
              (d ->> 'order_date')::date <= (d ->> 'invoice_date')::date)::text
   from public.clinic_order_document(tests.id('listed')) d),
  format('(N-1/%s,1/%s,"Ordinacija A","%s",t,t)', to_char(current_date, 'YYYY'),
         to_char(current_date, 'YYYY'),
         'Laboratorij Proba'),
  'it says what the invoice says: the clinic orders from the laboratory, not after the invoice'
);
select is(tests.reads('purchase_orders'), 0::bigint, 'the table of orders is closed to the dentist');

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(
  tests.code(format('select public.cancel_job_order(%L)', tests.id('order'))),
  'order_not_found', 'the dentist of clinic B takes back no order of clinic A'
);
select is(
  tests.code(format('select public.clinic_order_document(%L)', tests.id('listed'))),
  'order_not_found', 'and reads none'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.reads('purchase_orders'), 0::bigint, 'the accountant reads no order');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.reads('purchase_orders'), 0::bigint, 'nor does an employee');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.reads('purchase_orders'), 1::bigint, 'the owner sees that it was made');
select is(
  tests.code('delete from public.purchase_orders where true'),
  'permission denied for table purchase_orders', 'and cannot remove it'
);
select is(
  (select count(*) from public.audit_log a where a.entity_type = 'purchase_orders'), 1::bigint,
  'the audit log holds the order once'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');

-- The dentist of another clinic gains nothing from it.
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*) from public.clinic_invoices()), 0::bigint, 'the dentist of clinic B sees none');
select is(tests.objects(), 0::bigint, 'and no PDF of clinic A');
select is(
  tests.code(format('select * from public.clinic_invoice_file(%L)', tests.id('listed'))),
  'invoice_not_found', 'and gets no place of a PDF'
);

-- ---------------------------------------------------------------------------------------
-- An internal record of a cash sale (kind 'cash'): the owner's alone, in its own series
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.job('j5');
select tests.job('j6');
select tests.job('j7');
reset role;
select tests.old_cash_record(
  'cash', 'j5', 'G-1/' || to_char((now() at time zone 'Europe/Zagreb')::date, 'YYYY')
);
select tests.arrive('cash');
select public.finish_invoice(tests.id('cash'));
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.code(format('select public.clinic_order_document(%L)', tests.id('cash'))),
  'order_not_found', 'a record of cash is not an invoice: it has no order'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select row(i.kind, i.number, i.status, i.amount, i.original_name)::text
   from public.invoices i where i.id = tests.id('cash')),
  row('cash', 'G-1/' || to_char((now() at time zone 'Europe/Zagreb')::date, 'YYYY'), 'ready', 100.00,
      'Obracun-G-1-' || to_char((now() at time zone 'Europe/Zagreb')::date, 'YYYY') || '.pdf')::text,
  'a record made before the obračun: its own number, listed, with the job''s price'
);
select is(
  public.invoice_document(tests.id('cash')) ->> 'kind', 'cash',
  'what its PDF is drawn from says that it is an internal record'
);
select is(
  public.invoice_document(tests.id('listed')) ->> 'kind', 'r1',
  'and an invoice says that it is an invoice'
);
select is(
  (select count(*) from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') j
   where j.job_id = tests.id('j5')),
  0::bigint, 'its job is not offered for an obračun'
);
select is(
  tests.code(format(
    'select public.create_statement(%L::uuid[], %L)', array[tests.id('j5')], gen_random_uuid()
  )),
  'job_already_invoiced', 'and cannot be put on one while the record stands'
);
select is(
  (select count(*) from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'create_invoice'
     and 'p_kind' = any (p.proargnames)),
  0::bigint, 'nothing makes a record of cash any more: an invoice has no kind to choose'
);
insert into tests.ids select 'after', tests.invoice('j6');
select is(
  (select i.kind from public.invoices i where i.id = tests.id('after')), 'r1',
  'what is made from an obračun is an invoice'
);
reset role;
select tests.old_cash_record(
  'cash2', 'j7', 'G-2/' || to_char((now() at time zone 'Europe/Zagreb')::date, 'YYYY')
);
select is(
  tests.code(format($c$update public.invoices set kind = 'r1' where id = %L$c$, tests.id('cash'))),
  'permission denied for table invoices', 'nobody turns a record into an invoice'
);
select is(
  (select count(*) from public.invoices i where i.kind = 'cash'), 2::bigint,
  'the owner reads the records'
);
select is(tests.objects(), 3::bigint, 'and the PDF of the listed one, beside the two invoices');

-- The accountant: as if they did not exist.
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  (select count(*) from public.invoices i where i.kind = 'cash'), 0::bigint,
  'the accountant reads no internal record'
);
select is(
  (select count(*) from public.invoices i where i.number like 'G-%'), 0::bigint,
  'not by its number either'
);
select is(tests.objects(), 2::bigint, 'and no PDF of one: the two invoices, as before');
select is(
  (select count(*) from public.invoice_clinics()), 1::bigint,
  'the list of clinics is still the clinic of the invoices'
);

-- The clinic always sees its records of cash (the owner, 2026-12-29), beside the two
-- invoices that are shown to it. A record whose PDF has not arrived is not listed.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select string_agg(c.kind, ',' order by c.kind) from public.clinic_invoices() c),
  'cash,r1,r1', 'the dentist sees the clinic''s two invoices and its finished record'
);
select is(tests.objects(), 3::bigint, 'and their three PDFs');
select is(
  (select count(*) from public.clinic_invoice_file(tests.id('cash'))), 1::bigint,
  'and is told where the record''s PDF is'
);
select is(tests.numbers(), '', 'still without reading the table of invoices');

-- What the clinic owes (the owner, 2026-12-29: dentists see amounts, days of payment,
-- and what they owe in total and per job). Seven finished jobs of 100 each, none paid.
select is(
  (select count(*) || ' jobs, ' || sum(d.outstanding) || ' owed, ' || sum(d.paid) || ' paid'
   from public.clinic_debt() d),
  '7 jobs, 700.00 owed, 0.00 paid', 'the dentist sees every unpaid job of the clinic and what it owes'
);
select is(
  (select c.amount || ' / ' || c.paid || ' / ' || c.outstanding || ' / ' || c.payment_status
   from public.clinic_invoices() c where c.kind = 'cash'),
  '100.00 / 0.00 / 100.00 / unpaid', 'and the amount of the record, with nothing paid yet'
);

-- The owner collects the cash for the record's job.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    $c$select public.record_payment(
         '00000000-0000-0000-0000-0000000000c1', 60, 'cash', current_date,
         jsonb_build_array(jsonb_build_object('job_id', %L, 'amount', 60)), gen_random_uuid(),
         p_invoice_number => 'G-1')$c$,
    tests.id('j5')
  ),
  'the owner records 60 in cash for the job of the record'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select c.paid || ' / ' || c.outstanding || ' / ' || c.payment_status
   from public.clinic_invoices() c where c.kind = 'cash'),
  '60.00 / 40.00 / partial', 'the dentist sees the record partly paid'
);
select is(
  (select d.price || ' / ' || d.paid || ' / ' || d.outstanding
   from public.clinic_debt() d where d.job_id = tests.id('j5')),
  '100.00 / 60.00 / 40.00', 'and the job with what is left'
);
select is(
  (select sum(d.outstanding) from public.clinic_debt() d), 640.00,
  'and the total is 60 less'
);
-- Still nothing of the payments themselves, of prices or of costs.
select is(tests.reads(t.name), 0::bigint, format('the dentist still reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(
  (select count(*) from public.payments) + (select count(*) from public.payment_allocations)
    + (select count(*) from public.job_financials),
  0::bigint, 'nor a payment, an allocation or a price in the tables'
);

-- With the clinic's invoices switched off, the record stays.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', false)$$,
  'the owner stops showing invoices to the clinic'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select string_agg(c.kind, ',') from public.clinic_invoices() c), 'cash',
  'the dentist sees the record alone'
);
select is(tests.objects(), 1::bigint, 'and its PDF alone');
select is(
  tests.code(format('select * from public.clinic_invoice_file(%L)', tests.id('listed'))),
  'invoice_not_found', 'and no place of an invoice''s PDF'
);

-- The dentist of another clinic: nothing of it.
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*) from public.clinic_invoices()), 0::bigint, 'another clinic sees no record');
select is((select count(*) from public.clinic_debt()), 0::bigint, 'and nothing of what clinic A owes');
select is(tests.objects(), 0::bigint, 'and no PDF');
select is(
  tests.code(format('select * from public.clinic_invoice_file(%L)', tests.id('cash'))),
  'invoice_not_found', 'and no place of the record''s PDF'
);

-- An employee: a finished job is gone from every list of theirs, invoiced or not, and
-- nothing of an invoice or a record is theirs to read.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is((select count(*) from public.jobs), 0::bigint, 'an employee reads no finished job');
select is(tests.numbers(), '', 'and no invoice or record');
select is(tests.objects(), 0::bigint, 'and no PDF of either');

-- A dentist whose account was switched off.
reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a4';
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.objects(), 0::bigint, 'a dentist whose account was switched off sees no PDF');
select is(
  tests.code('select * from public.clinic_invoices()'), 'not_allowed',
  'and is refused the list'
);

select * from finish();
rollback;
