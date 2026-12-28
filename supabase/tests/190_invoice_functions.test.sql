-- Phase 9 functions: uploading an invoice in three steps, correcting its data, the list of
-- clinics for the filter and the clean-up of uploads nobody finished. Plain SQL only (no
-- psql commands): the file also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(40);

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

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

create function tests.invoice(p_label text) returns public.invoices
language sql stable security definer
as $$ select i from public.invoices i where i.id = tests.id(p_label) $$;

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

-- start_invoice with everything in order except what the test changes.
create function tests.start(
  p_number text,
  p_issue date default null,
  p_amount numeric default 100,
  p_name text default 'racun.pdf',
  p_size bigint default 1000,
  p_due date default null,
  p_note text default null,
  p_clinic uuid default '00000000-0000-0000-0000-0000000000c1'
) returns text
language sql
as $$
  select format(
    'select * from public.start_invoice(%L, %L, %L, %L, %L, %L, %L, %L)',
    p_clinic, p_number, coalesce(p_issue, tests.today() - 5), p_amount, p_name, p_size, p_due,
    p_note
  )
$$;

-- a1 the owner, a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Step 1: what is refused
-- ---------------------------------------------------------------------------------------

select is(tests.code(tests.start('R-1', p_clinic => gen_random_uuid())), 'clinic_not_found',
  'a clinic that does not exist');
select is(tests.code(tests.start('   ')), 'invoice_number_required', 'no number');
select is(tests.code(tests.start(repeat('9', 41))), 'invoice_number_invalid',
  'a number longer than 40 characters');
select is(tests.code(tests.start('R-1', p_issue => tests.today() + 1)), 'invoice_date_in_future',
  'a date of issue that has not come yet');
select is(
  tests.code(tests.start('R-1', p_due => tests.today() - 6)), 'invoice_due_before_issue',
  'a due date before the date of issue'
);
select is(tests.code(tests.start('R-1', p_amount => -1)), 'invoice_amount_invalid',
  'an amount below zero');
select is(tests.code(tests.start('R-1', p_amount => 10.005)), 'invoice_amount_invalid',
  'an amount with a third decimal');
select is(tests.code(tests.start('R-1', p_note => repeat('a', 501))), 'invoice_note_too_long',
  'a note longer than 500 characters');
select is(tests.code(tests.start('R-1', p_name => 'mapa/racun.pdf')), 'file_name_invalid',
  'a file name with a folder in it');
select is(tests.code(tests.start('R-1', p_name => 'racun.jpg')), 'invoice_type_not_allowed',
  'a file that is not a PDF');
select is(tests.code(tests.start('R-1', p_name => 'racun')), 'invoice_type_not_allowed',
  'a file without an extension');
select is(tests.code(tests.start('R-1', p_size => 0)), 'file_empty', 'an empty file');
select is(tests.code(tests.start('R-1', p_size => 20971521)), 'document_too_large',
  'a file over 20 MB');
select is(
  tests.code(format(
    'select * from public.start_invoice(%L, %L, null, 10, %L, 100)',
    '00000000-0000-0000-0000-0000000000c1', 'R-1', 'racun.pdf'
  )),
  'invoice_date_required', 'no date of issue'
);
reset role;
select is((select count(*) from public.invoices), 0::bigint, 'nothing was recorded by a refused call');

-- ---------------------------------------------------------------------------------------
-- The three steps
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids
select 'r1', invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c1', '  R-1/2026  ', tests.today() - 5, 1250.40,
  'Racun 1.PDF', 1000, tests.today() + 10, '  Krunice, prosinac  ', 'application/pdf'
);

reset role;
select is(
  (select array[
    (tests.invoice('r1')).number, (tests.invoice('r1')).clinic_name,
    (tests.invoice('r1')).note, (tests.invoice('r1')).status::text,
    (tests.invoice('r1')).source, (tests.invoice('r1')).bucket,
    (tests.invoice('r1')).storage_path
  ]),
  array['R-1/2026', 'Ordinacija A', 'Krunice, prosinac', 'pending', 'uploaded', 'documents',
        'invoices/' || tests.id('r1')::text],
  'step 1: the data is trimmed, the clinic''s name is copied, the path holds the id only'
);
select is((tests.invoice('r1')).uploaded_by, '00000000-0000-0000-0000-0000000000a1'::uuid,
  'and it knows who is uploading');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('r1'))), 'upload_incomplete',
  'step 3 before the bytes: refused'
);
select is(
  tests.code(format('select public.finish_invoice(%L)', gen_random_uuid())), 'invoice_not_found',
  'step 3 for an invoice that does not exist: refused'
);

-- Step 2: the bytes arrive, a little larger than announced.
insert into storage.objects (bucket_id, name, owner, metadata)
values ('documents', (tests.invoice('r1')).storage_path, (select auth.uid()), '{"size": 1234}');

select public.finish_invoice(tests.id('r1'));
reset role;
select is(
  (select array[(tests.invoice('r1')).status::text, (tests.invoice('r1')).size_bytes::text]),
  array['ready', '1234'], 'step 3: the invoice is there, with the size Storage measured'
);
select isnt((tests.invoice('r1')).completed_at, null, 'and the moment it arrived');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('r1'))), null,
  'asking again for a finished invoice is not an error'
);

-- The number is used once.
select is(tests.code(tests.start('r-1/2026')), 'invoice_number_taken',
  'the same number again, whatever the capitals: refused');

-- A second try of an upload that was never finished takes the place of the first.
insert into tests.ids
select 'try1', invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c2', 'R-2/2026', tests.today() - 3, 80, 'r2.pdf', 500
);
insert into tests.ids
select 'try2', invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c2', 'R-2/2026', tests.today() - 3, 80, 'r2.pdf', 500
);
reset role;
select is(
  (select array[
    (select count(*) from public.invoices where id = tests.id('try1')),
    (select count(*) from public.invoices where id = tests.id('try2'))
  ]),
  array[0, 1]::bigint[], 'a second try of the same number drops the unfinished first one'
);

-- Giving up.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.cancel_invoice(tests.id('try2'));
select public.cancel_invoice(tests.id('r1'));
reset role;
select is(
  (select array[
    (select count(*) from public.invoices where id = tests.id('try2')),
    (select count(*) from public.invoices where id = tests.id('r1'))
  ]),
  array[0, 1]::bigint[], 'giving up removes an upload on its way, never an invoice that arrived'
);

-- ---------------------------------------------------------------------------------------
-- Correcting the data
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids
select 'r3', invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c2', 'R-3/2026', tests.today() - 2, 60, 'r3.pdf', 500
);
insert into storage.objects (bucket_id, name, owner, metadata)
values ('documents', (tests.invoice('r3')).storage_path, (select auth.uid()), '{"size": 500}');

select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 60)', tests.id('r3'), 'R-3/2026', tests.today() - 2
  )),
  'invoice_not_found', 'an invoice on its way cannot be corrected'
);
select public.finish_invoice(tests.id('r3'));

select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 60)', tests.id('r3'), 'R-1/2026', tests.today() - 2
  )),
  'invoice_number_taken', 'a correction cannot take the number of another invoice'
);
select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 60)', tests.id('r3'), 'R-3/2026', tests.today() + 1
  )),
  'invoice_date_in_future', 'a correction is checked like a new invoice'
);
select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 60)', gen_random_uuid(), 'R-9', tests.today() - 2
  )),
  'invoice_not_found', 'an invoice that does not exist cannot be corrected'
);

select public.update_invoice(
  tests.id('r3'), 'R-3/2026', tests.today() - 4, 65.50, tests.today() + 20, 'Ispravljen iznos'
);
reset role;
select is(
  (select array[
    (tests.invoice('r3')).number, (tests.invoice('r3')).amount::text,
    (tests.invoice('r3')).issue_date::text, (tests.invoice('r3')).due_date::text,
    (tests.invoice('r3')).note
  ]),
  array['R-3/2026', '65.50', (tests.today() - 4)::text, (tests.today() + 20)::text,
        'Ispravljen iznos'],
  'the owner corrects number, dates, amount and note (the own number may stay)'
);
select is(
  (select array[
    (tests.invoice('r3')).storage_path, (tests.invoice('r3')).original_name,
    (tests.invoice('r3')).clinic_name
  ]),
  array['invoices/' || tests.id('r3')::text, 'r3.pdf', 'Ordinacija B'],
  'the PDF and the clinic stay as they were'
);
select is(
  (select count(*) from public.audit_log
   where entity_type = 'invoices' and entity_id = tests.id('r3') and action = 'invoice.corrected'),
  1::bigint, 'the correction is in the audit log'
);

-- The clinic is renamed afterwards: the invoice keeps the name it was uploaded with.
update public.clinics set name = 'Ordinacija B plus' where id = '00000000-0000-0000-0000-0000000000c2';
select is((tests.invoice('r3')).clinic_name, 'Ordinacija B', 'an invoice keeps the clinic''s name');

-- ---------------------------------------------------------------------------------------
-- The clinics of the filter
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select results_eq(
  'select clinic_name from public.invoice_clinics() order by clinic_name',
  $$values ('Ordinacija A'), ('Ordinacija B')$$,
  'one row per clinic that has an invoice'
);

-- ---------------------------------------------------------------------------------------
-- Uploads nobody finished
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.ids
select v.label, i.invoice_id
from (values ('lost', 'R-4/2026'), ('arrived', 'R-5/2026'), ('late twin', 'R-1/2026x'), ('fresh', 'R-6/2026'))
  as v (label, number),
lateral public.start_invoice(
  '00000000-0000-0000-0000-0000000000c1', v.number, tests.today() - 1, 10, 'r.pdf', 100
) as i;
insert into storage.objects (bucket_id, name, owner, metadata)
values
  ('documents', (tests.invoice('arrived')).storage_path, (select auth.uid()), '{"size": 100}'),
  ('documents', (tests.invoice('late twin')).storage_path, (select auth.uid()), '{"size": 100}');

reset role;
-- Three of them are older than a day; the twin's number has been taken in the meantime.
update public.invoices set created_at = now() - interval '25 hours'
where id in (tests.id('lost'), tests.id('arrived'), tests.id('late twin'));
update public.invoices set number = 'R-1/2026' where id = tests.id('late twin');

select is(private.cleanup_unfinished_uploads(), 3, 'the clean-up looks at the three old uploads');
select is(
  (select count(*) from public.invoices where id = tests.id('lost')), 0::bigint,
  'an old upload whose bytes never came is removed'
);
select is((tests.invoice('arrived')).status::text, 'ready',
  'an old upload whose bytes did come is kept as an invoice');
select is(
  (select count(*) from public.invoices where id = tests.id('late twin')), 0::bigint,
  'unless its number belongs to another invoice by now'
);
select is((tests.invoice('fresh')).status::text, 'pending', 'a fresh upload is left alone');

select is(
  (select count(*) from public.invoices where status = 'ready'), 3::bigint,
  'three invoices are there in the end'
);

select * from finish();
rollback;
