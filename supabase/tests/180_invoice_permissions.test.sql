-- Phase 9 permissions: the invoices, their functions and their PDFs in Storage, for every
-- role and account status (BUILD_PHASES 4.8: "Invoices: owner all; employee no; dentist
-- own clinic, if enabled; accountant read only"). Plain SQL only (no psql commands): the
-- file also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(48);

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

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

create function tests.path(p_label text) returns text
language sql stable security definer
as $$ select storage_path from public.invoices where id = tests.id(p_label) $$;

-- How many invoices the caller sees; -1 when the table itself is closed to them.
create function tests.invoices() returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  select count(*) into v_count from public.invoices;
  return v_count;
exception when insufficient_privilege then
  return -1;
end
$$;

-- How many stored documents the caller can see: what listing the bucket would return.
create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'documents' $$;

-- Tries to write an object as the caller, the way an upload does: true when it was taken.
create function tests.put(p_path text) returns boolean
language plpgsql
as $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('documents', p_path, (select auth.uid()), '{"size": 5}');
  return true;
exception when others then
  return false;
end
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

-- Every direct write to the table and to the stored PDFs, tried by the caller.
create function tests.written() returns bigint
language sql
as $$
  select
    tests.changed(
      $w$insert into public.invoices
           (clinic_id, clinic_name, number, issue_date, amount, original_name, size_bytes,
            storage_path)
         values ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', 'IZRAVNO-1',
                 current_date - 1, 10, 'racun.pdf', 10, 'invoices/izravno')$w$
    )
    + tests.changed($w$update public.invoices set amount = 1$w$)
    + tests.changed($w$update public.invoices set status = 'ready'$w$)
    + tests.changed('delete from public.invoices')
    + tests.changed($w$update storage.objects set metadata = '{"size": 1}' where bucket_id = 'documents'$w$)
    + tests.changed($w$delete from storage.objects where bucket_id = 'documents'$w$)
$$;

-- Every function of this phase, called by whoever is signed in: how it was refused ('' when
-- it was not). A refusal by a grant or by the function's own role check is '42501'.
create function tests.refusals() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('1 start_invoice',
       format(
         $c$select * from public.start_invoice(
              '00000000-0000-0000-0000-0000000000c1', 'R-PROBA', %L, 10, 'proba.pdf', 100)$c$,
         tests.today() - 1
       )),
      ('2 finish_invoice', format('select public.finish_invoice(%L)', tests.id('ready a'))),
      ('3 cancel_invoice', format('select public.cancel_invoice(%L)', gen_random_uuid())),
      ('4 update_invoice',
       format(
         $c$select public.update_invoice(%L, 'R-1', %L, 121.50)$c$,
         tests.id('ready a'), tests.today() - 10
       )),
      ('5 invoice_clinics', 'select count(*) from public.invoice_clinics()')
    ) as c (name, sql)
  loop
    begin
      execute v_call.sql;
      name := v_call.name;
      refused := '';
    exception when others then
      name := v_call.name;
      refused := case when sqlstate = '42501' then '42501' else sqlerrm end;
    end;
    return next;
  end loop;
end
$$;

create function tests.refused() returns bigint
language sql
as $$ select count(*) from tests.refusals() where refused = '42501' $$;

-- a1 owner, a2 Ana (employee), a4 the dentist of clinic A, a5 the dentist of clinic B, a8
-- the accountant, a6 an accountant whose account was switched off, a9 an account still
-- waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'bivsi@lab.test', '{"full_name": "Bivsi Racunovodja"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';
update public.profiles set role = 'accountant', status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a6';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true),
  ('00000000-0000-0000-0000-0000000000c3', 'Ordinacija bez računa', true);

-- A clinic is shown its invoices from the start (20270115100000). This file tells the
-- story from "not shown", so the owner's switch is off for the clinics to begin with.
update public.laboratory_clinics lc set shares_invoices = false where lc.shares_invoices;
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');

-- The owner: two invoices that arrived (clinic A, clinic B), one whose PDF is still on its
-- way (clinic A), and a document of a purchase in the same bucket.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, i.invoice_id
from (values
  ('ready a', '00000000-0000-0000-0000-0000000000c1', 'R-1', 120.50),
  ('ready b', '00000000-0000-0000-0000-0000000000c2', 'R-2', 80.00),
  ('pending', '00000000-0000-0000-0000-0000000000c1', 'R-3', 15.25)
) as v (label, clinic, number, amount),
lateral public.start_invoice(
  v.clinic::uuid, v.number, tests.today() - 10, v.amount, v.number || '.pdf', 1000
) as i;

insert into tests.ids values ('zr', public.create_material('Cirkon disk', 'g'));
with received as (
  select * from public.receive_material(
    tests.id('zr'), 'L1', 100, null, 'Dental opskrba d.o.o.', 2.50, current_date - 1
  )
)
insert into tests.ids
select 'purchase', recorded_purchase_id from received;
insert into tests.ids
select 'document', document_id
from public.start_purchase_document(tests.id('purchase'), 'nabava.pdf', 1000);

select is(
  tests.put(tests.path('ready a')) and tests.put(tests.path('ready b')), true,
  'owner: the PDF goes where the pending invoice points'
);
select is(tests.put('invoices/' || gen_random_uuid()::text), false,
  'owner: no object where no pending invoice points');
select is(
  tests.put((select storage_path from public.purchase_documents where id = tests.id('document'))),
  true, 'owner: a document of a purchase is still taken'
);

select public.finish_invoice(tests.id('ready a'));
select public.finish_invoice(tests.id('ready b'));
select public.finish_purchase_document(tests.id('document'));

select is(tests.put(tests.path('ready a')), false,
  'owner: nothing more is written once the invoice is there');

reset role;
select is(
  (select array[
    (select count(*) from public.invoices where status = 'ready'),
    (select count(*) from public.invoices where status = 'pending'),
    (select count(*) from storage.objects where bucket_id = 'documents')
  ]),
  array[2, 1, 3]::bigint[], 'fixture: two invoices, one on its way, three stored objects'
);

-- ---------------------------------------------------------------------------------------
-- Who reads what
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.invoices(), 3::bigint, 'owner: every invoice, also the one on its way');
select is(tests.objects(), 3::bigint, 'owner: every stored document');

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.invoices(), 2::bigint, 'accountant: the invoices that arrived');
select is(
  (select count(*) from public.invoices where status = 'pending'), 0::bigint,
  'accountant: not one whose PDF is not there yet'
);
select is(tests.objects(), 2::bigint,
  'accountant: the two PDFs, and not the document of a purchase');
select results_eq(
  'select clinic_name from public.invoice_clinics() order by clinic_name',
  $$values ('Ordinacija A'), ('Ordinacija B')$$,
  'accountant: the clinics on the invoices, for the filter'
);
select is(
  (select array[
    (select count(*) from public.clinics),
    (select count(*) from public.dentists),
    (select count(*) from public.jobs),
    (select count(*) from public.materials),
    (select count(*) from public.purchase_documents),
    (select count(*) from public.profiles where id <> (select auth.uid()))
  ]),
  array[0, 0, 0, 0, 0, 0]::bigint[],
  'accountant: no clinic, dentist, job, material, purchase document or other account'
);

-- The bytes of the third invoice arrive, but nobody has confirmed it.
reset role;
insert into storage.objects (bucket_id, name, metadata)
values ('documents', tests.path('pending'), '{"size": 1000}');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.objects(), 2::bigint,
  'accountant: a PDF that arrived but is not confirmed stays out of reach');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.objects(), 4::bigint, 'owner: sees it');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.invoices(), 0::bigint, 'employee: no invoice');
select is(tests.objects(), 0::bigint, 'employee: no stored document');
select is((select count(*) from public.invoice_clinics()), 0::bigint,
  'employee: nothing from the list of clinics either');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.invoices(), 0::bigint,
  'dentist: no invoice, also not the clinic''s own (that comes with Phase 12)');
select is(tests.objects(), 0::bigint, 'dentist: no stored document');

select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(tests.invoices(), 0::bigint, 'accountant whose account was switched off: nothing');
select is(tests.objects(), 0::bigint, 'and no PDF');

select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.invoices(), 0::bigint, 'account waiting for approval: nothing');
select is(tests.objects(), 0::bigint, 'and no PDF');

select tests.login_role('anon');
select is(tests.invoices(), -1::bigint, 'not signed in: the table is closed');
select is(tests.objects(), 0::bigint, 'not signed in: no PDF');

-- An accountant whose account is switched off loses the invoices at once.
reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a8';
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  array[tests.invoices(), tests.objects()], array[0, 0]::bigint[],
  'the moment the accountant''s account is switched off, the invoices and the PDFs are gone'
);
reset role;
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a8';

-- ---------------------------------------------------------------------------------------
-- Nobody writes the table or the stored PDFs directly
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.written(), 0::bigint, 'owner: no direct write, only through the functions');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.written(), 0::bigint, 'accountant: no direct write (read only)');
select is(tests.put(tests.path('pending')), false,
  'accountant: cannot put a PDF where the owner''s pending invoice points');
select is(tests.put('invoices/' || gen_random_uuid()::text), false,
  'accountant: cannot put a PDF anywhere');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.written(), 0::bigint, 'employee: no direct write');
select is(tests.put('invoices/' || gen_random_uuid()::text), false, 'employee: no upload');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.written(), 0::bigint, 'dentist: no direct write');
select is(tests.put('invoices/' || gen_random_uuid()::text), false, 'dentist: no upload');
select tests.login_role('anon');
select is(tests.written(), 0::bigint, 'not signed in: no direct write');

reset role;
select is(
  (select array[
    (select count(*) from public.invoices),
    (select count(*) from public.invoices where amount = 1),
    (select count(*) from storage.objects where bucket_id = 'documents')
  ]),
  array[3, 0, 4]::bigint[], 'after all attempts the table and the bucket are as they were'
);

-- ---------------------------------------------------------------------------------------
-- The functions that write are the owner's
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select results_eq(
  'select * from tests.refusals()',
  $$values ('1 start_invoice', '42501'), ('2 finish_invoice', '42501'),
           ('3 cancel_invoice', '42501'), ('4 update_invoice', '42501'),
           ('5 invoice_clinics', '')$$,
  'accountant: cannot upload, confirm, discard or correct an invoice'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.refused(), 4::bigint, 'employee: the four writing functions refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.refused(), 4::bigint, 'dentist: the four writing functions refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a6');
select is(tests.refused(), 4::bigint, 'account switched off: the four writing functions refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.refused(), 4::bigint, 'account waiting for approval: they refuse');
select tests.login_role('anon');
select is(tests.refused(), 5::bigint, 'not signed in: all five are closed');

reset role;
select is(
  (select array[
    (select count(*) from public.invoices),
    (select count(*) from public.invoices where number = 'R-PROBA')
  ]),
  array[3, 0]::bigint[], 'none of the refused calls left anything behind'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.refused(), 0::bigint, 'owner: no function refuses for lack of permission');
reset role;
select is(
  (select count(*) from public.invoices where number = 'R-PROBA' and status = 'pending'),
  1::bigint, 'the owner''s call did start an upload'
);

-- ---------------------------------------------------------------------------------------
-- The audit log, and the shape of the table
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.audit_log
   where entity_type = 'invoices' and entity_id = tests.id('ready a') and action = 'invoice.added'),
  1::bigint, 'an invoice that arrived is in the audit log'
);
select is(
  (select count(*) from public.audit_log
   where entity_type = 'invoices' and entity_id = tests.id('ready a')
     and action = 'invoice.corrected'),
  1::bigint, 'and so is the owner''s correction'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.invoices'::regclass), true,
  'Row Level Security is on for invoices'
);

select * from finish();
rollback;
