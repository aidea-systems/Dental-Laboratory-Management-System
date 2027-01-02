-- The declaration that goes with an invoice (20270206100000): "Preuzmi izjavu" on the
-- owner's list of invoices. What the sheet says, who may ask for it, and its number.
--
-- The story: the laboratory makes a crown and a bridge for Ivan Primjer of clinic A. On
-- the crown the owner uses zirconia and wax, and takes the wax back; on the bridge
-- zirconia and ceramics. Both jobs go on one obračun and one invoice. The owner asks for
-- the declaration: it is offered the number 1, names the clinic, the laboratory as the
-- invoice names it, the patient, and a row per job with the materials that stayed in it.
-- The owner confirms 1, then corrects it to 40; the next invoice (a partner laboratory's
-- job without a patient) is offered 41. In the new year the owner starts from 1 again.
-- The clinic makes its purchase order, and its number is then on the sheet. A cancelled
-- invoice has no declaration.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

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

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to authenticated;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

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

-- How many rows of a table the caller reads; 0 when the table may not be asked at all.
create function tests.reads(p_table text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
exception when insufficient_privilege then
  return 0;
end
$$;

-- Read with the rights of the test itself, whoever is signed in at the moment.
create function tests.declared(p_invoice text) returns integer
language sql stable security definer
as $$ select d.number from public.declarations d where d.invoice_id = tests.id(p_invoice) $$;

create function tests.city(p_address text) returns text
language sql stable security definer
as $$ select private.city_of(p_address) $$;

create function tests.audited(p_action text) returns bigint
language sql stable security definer
as $$ select count(*) from public.audit_log where action = p_action $$;

create function tests.stage_of(p_job text) returns uuid
language sql stable security definer
as $$ select s.id from public.job_stages s where s.job_id = tests.id(p_job) and s.sequence = 1 $$;

create function tests.lot(p_number text) returns uuid
language sql stable security definer
as $$ select l.id from public.material_lots l where l.lot_number = p_number $$;

-- The PDF of an invoice arrives, as the owner's browser would send it.
create function tests.arrive(p_invoice text) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by,
         jsonb_build_object('size', 1, 'mimetype', 'application/pdf')
  from public.invoices i where i.id = tests.id(p_invoice)
$$;

create function tests.year() returns text
language sql stable
as $$ select to_char(now() at time zone 'Europe/Zagreb', 'YYYY') $$;

-- a1 the owner, a2 an employee, a4 clinic A's doctor, a8 the accountant.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

-- Clinic A, and a partner laboratory, whose job needs no patient.
insert into public.clinics (id, name, is_active, kind) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A d.o.o.', true, 'clinic'),
  ('00000000-0000-0000-0000-0000000000c2', 'Laboratorij Partner', true, 'laboratory');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Kontakt P',
   null);
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Cirkonska krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Most', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Izrada', 'production');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- Three materials, each with a LOT.
insert into tests.ids (label, id) values
  ('zr', public.create_material('Cirkonij', 'g')),
  ('ker', public.create_material('Keramika', 'g')),
  ('vosak', public.create_material('Vosak', 'g'));
select public.receive_material(tests.id('zr'), 'ZR-100', 100, null, 'Dobavljač Jedan', 2, current_date - 1);
select public.receive_material(tests.id('ker'), 'KER-7', 100, null, 'Dobavljač Jedan', 3, current_date - 1);
select public.receive_material(tests.id('vosak'), 'V-1', 100, null, 'Dobavljač Jedan', 1, current_date - 1);

-- The crown and the bridge for Ivan; a third job of clinic A; the partner's job.
insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic::uuid, v.dentist::uuid, v.work_type::uuid,
  '00000000-0000-0000-0000-0000000000f1', p_patient_name => v.patient
)
from (values
  ('crown', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000e1', 'Ivan Primjer'),
  ('bridge', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000e2', 'Ivan Primjer'),
  ('other', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000e2', 'Mara Druga'),
  ('partner', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000e1', null)
) as v (label, clinic, dentist, work_type, patient);

-- The owner works as well: takes each job's one stage and says what was used.
select public.take_stage(tests.stage_of('crown'));
select public.complete_stage(
  p_stage_id => tests.stage_of('crown'), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(
    jsonb_build_object('lot_id', tests.lot('ZR-100'), 'quantity', 2),
    jsonb_build_object('lot_id', tests.lot('V-1'), 'quantity', 1)
  )
);
-- The wax was entered by mistake: taken back, so it is not in the product.
select public.reverse_inventory_transaction(
  p_transaction_id => (
    select t.id from public.inventory_transactions t
    where t.job_id = tests.id('crown') and t.lot_id = tests.lot('V-1') and t.type = 'consumption'
  ),
  p_reason => 'Krivi unos'
);
select public.take_stage(tests.stage_of('bridge'));
select public.complete_stage(
  p_stage_id => tests.stage_of('bridge'), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => jsonb_build_array(
    jsonb_build_object('lot_id', tests.lot('KER-7'), 'quantity', 1),
    jsonb_build_object('lot_id', tests.lot('ZR-100'), 'quantity', 1)
  )
);
select public.take_stage(tests.stage_of('other'));
select public.complete_stage(
  p_stage_id => tests.stage_of('other'), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => '[]'::jsonb
);
select public.take_stage(tests.stage_of('partner'));
select public.complete_stage(
  p_stage_id => tests.stage_of('partner'), p_note => 'Gotovo.', p_request_id => gen_random_uuid(),
  p_materials => '[]'::jsonb
);

select public.set_job_price(p_job_id => j.id, p_price => 100)
from public.jobs j where j.id in (select i.id from tests.ids i where i.label in ('crown', 'bridge', 'other', 'partner'));
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');

-- Ivan's two jobs on one obračun and one invoice; the other two each on their own.
insert into tests.ids (label, id)
select 'ivan', public.create_invoice(
  public.create_statement(array[tests.id('crown'), tests.id('bridge')], gen_random_uuid()),
  array[tests.id('crown'), tests.id('bridge')], gen_random_uuid()
);
insert into tests.ids (label, id)
select 'mara', public.create_invoice(
  public.create_statement(array[tests.id('other')], gen_random_uuid()),
  array[tests.id('other')], gen_random_uuid()
);
insert into tests.ids (label, id)
select 'lab', public.create_invoice(
  public.create_statement(array[tests.id('partner')], gen_random_uuid()),
  array[tests.id('partner')], gen_random_uuid()
);

-- ---------------------------------------------------------------------------------------
-- What the sheet says
-- ---------------------------------------------------------------------------------------

select is(
  (select public.declaration_document(tests.id('ivan')) - 'invoice_id' - 'invoice_number' - 'products'),
  jsonb_build_object(
    'number', null,
    'proposed_number', 1,
    'orderer', 'Ordinacija A d.o.o.',
    'order_number', null,
    'laboratory_name', 'Laboratorij Proba',
    'laboratory_address', 'Nepostojeća 5, Zagreb',
    'place', 'Zagreb',
    'issued_on', (now() at time zone 'Europe/Zagreb')::date,
    'patient', 'Ivan Primjer'
  ),
  'the sheet names the clinic, the laboratory as the invoice names it and the patient; no number yet, and 1 is offered'
);
select is(
  (select jsonb_agg(p.value - 'job_number' order by p.ordinality)
   from jsonb_array_elements(public.declaration_document(tests.id('ivan')) -> 'products')
     with ordinality as p (value, ordinality)),
  jsonb_build_array(
    jsonb_build_object(
      'name', 'Cirkonska krunica',
      'materials', jsonb_build_array(jsonb_build_object('name', 'Cirkonij', 'lot', 'ZR-100'))
    ),
    jsonb_build_object(
      'name', 'Most',
      'materials', jsonb_build_array(
        jsonb_build_object('name', 'Cirkonij', 'lot', 'ZR-100'),
        jsonb_build_object('name', 'Keramika', 'lot', 'KER-7')
      )
    )
  ),
  'a row per job: its kind of work and the materials used on it with their LOT; what was taken back is not among them'
);
select is(
  public.declaration_document(tests.id('mara')) -> 'products' -> 0 -> 'materials', '[]'::jsonb,
  'a job on which no material was used has an empty list'
);
select is(
  public.declaration_document(tests.id('lab')) -> 'patient', 'null'::jsonb,
  'a partner laboratory''s job without a patient names none'
);
select is(
  tests.code(format('select public.declaration_document(%L)', gen_random_uuid())),
  'invoice_not_found', 'an invoice that does not exist has no sheet'
);

-- ---------------------------------------------------------------------------------------
-- Who may ask
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  tests.code(format('select public.declaration_document(%L)', tests.id('ivan'))), '42501',
  'an employee gets no sheet'
);
select is(
  tests.code(format('select public.save_declaration(%L, 1)', tests.id('ivan'))), '42501',
  'and gives no number'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  tests.code(format('select public.declaration_document(%L)', tests.id('ivan'))), '42501',
  'the accountant gets no sheet: it names a patient'
);
select is(
  tests.code(format('select public.save_declaration(%L, 1)', tests.id('ivan'))), '42501',
  'and gives no number'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.code(format('select public.declaration_document(%L)', tests.id('ivan'))), '42501',
  'the clinic''s doctor gets no sheet'
);
select is(
  tests.code(format('select public.save_declaration(%L, 1)', tests.id('ivan'))), '42501',
  'and gives no number'
);

-- ---------------------------------------------------------------------------------------
-- The number
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.code(format('select public.save_declaration(%L, null)', tests.id('ivan'))),
  'declaration_number_invalid', 'a declaration has a number'
);
select is(
  tests.code(format('select public.save_declaration(%L, 0)', tests.id('ivan'))),
  'declaration_number_invalid', 'from 1'
);
select is(
  tests.code(format('select public.save_declaration(%L, 1000000)', tests.id('ivan'))),
  'declaration_number_invalid', 'to 999999'
);
select is(
  tests.code(format('select public.save_declaration(%L, 1)', gen_random_uuid())),
  'invoice_not_found', 'and an invoice'
);
select is(tests.declared('ivan'), null, 'nothing was written by the tries that failed');

select is(public.save_declaration(tests.id('ivan'), 1), 1, 'the owner confirms the number that was offered');
select is(tests.declared('ivan'), 1, 'the invoice has its declaration');
select is(
  (select row(d ->> 'number', d ->> 'proposed_number')::text
   from public.declaration_document(tests.id('ivan')) d),
  row('1', '2')::text, 'the sheet carries the number'
);
select is(tests.audited('declaration.created'), 1::bigint, 'the log says that it was made');

select is(public.save_declaration(tests.id('ivan'), 1), 1, 'the same number again');
select is(
  tests.audited('declaration.created') + tests.audited('declaration.renumbered'), 1::bigint,
  'changes nothing and leaves no trace'
);

select is(public.save_declaration(tests.id('ivan'), 40), 40, 'the owner corrects the number');
select is(tests.declared('ivan'), 40, 'the declaration has the new one');
select is(tests.audited('declaration.renumbered'), 1::bigint, 'the log says that it was changed');
select is(tests.reads('declarations'), 1::bigint, 'and the invoice still has one declaration');

select is(
  public.declaration_document(tests.id('lab')) ->> 'proposed_number', '41',
  'the next invoice is offered one more than the number used last'
);
select is(public.save_declaration(tests.id('lab'), 41), 41, 'and takes it');
-- A new year: the owner starts again, and a number is not refused for having been used.
select is(public.save_declaration(tests.id('mara'), 1), 1, 'the owner may start from 1 again');

-- The place and the day. The place is the city of the laboratory's address, always, and
-- is not kept (the owner, 2027-01-02: "remove modify on place and keep modify on date").
-- The day is today until the owner saves another; it is changed as the number is.
select is(
  (select (d ->> 'place') || ' / ' || (d ->> 'issued_on')
   from public.declaration_document(tests.id('mara')) d),
  'Zagreb / ' || (now() at time zone 'Europe/Zagreb')::date::text,
  'a declaration with a number still proposes the city and today while none is saved'
);
select is(
  public.save_declaration(tests.id('mara'), 1, date '2026-12-24'), 1,
  'the owner saves another day'
);
select is(
  (select (d ->> 'place') || ' / ' || (d ->> 'issued_on') || ' / ' || (d ->> 'number')
   from public.declaration_document(tests.id('mara')) d),
  'Zagreb / 2026-12-24 / 1', 'the sheet says it, and the place is still the laboratory''s city'
);
select is(public.save_declaration(tests.id('mara'), 2), 2, 'the number alone is changed');
select is(
  (select d.issued_on::text || ' / ' || d.number::text
   from public.declarations d where d.invoice_id = tests.id('mara')),
  '2026-12-24 / 2', 'and the day stays'
);
select is(
  (select count(*) from public.audit_log a
   where a.action = 'declaration.changed' and a.entity_id = (
     select d.id from public.declarations d where d.invoice_id = tests.id('mara'))),
  1::bigint, 'the change of the day is in the audit log, once'
);
select is(
  array[
    tests.code(format('select public.save_declaration(%L, 2, %L)', tests.id('mara'), date '1999-12-31')),
    (select count(*)::text from information_schema.columns c
     where c.table_schema = 'public' and c.table_name = 'declarations' and c.column_name = 'place')
  ],
  array['declaration_date_invalid', '0'],
  'a day out of this century is refused, and no place is kept anywhere'
);
select is(
  array[tests.city('Ulica 1, 21000 Split'), tests.city('Obala 2, Šibenik'),
        tests.city('10000 Zagreb, Ilica 3'), coalesce(tests.city('Ulica bez mjesta 4'), '-')],
  array['Split', 'Šibenik', 'Zagreb', '-'],
  'the city is what follows the postal code, else what follows the last comma'
);
select is(public.save_declaration(tests.id('mara'), 1), 1, 'the number is put back for what follows');
select is(
  public.declaration_document(tests.id('ivan')) ->> 'proposed_number', '2',
  'and the numbers go on from there'
);

-- A direct write is nobody's, the owner's included.
select is(
  tests.code(format(
    'insert into public.declarations (invoice_id, number) values (%L, 5)', tests.id('ivan')
  )),
  '42501', 'the owner writes no declaration past the function'
);
select is(
  tests.code('update public.declarations set number = 5 where true'), '42501',
  'and changes none'
);
select is(
  tests.code('delete from public.declarations where true'), '42501', 'and removes none'
);

-- ---------------------------------------------------------------------------------------
-- Who reads the table
-- ---------------------------------------------------------------------------------------

select is(tests.reads('declarations'), 3::bigint, 'the owner reads the declarations');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.reads('declarations'), 0::bigint, 'an employee none');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.reads('declarations'), 0::bigint, 'the accountant none');

-- ---------------------------------------------------------------------------------------
-- The clinic's purchase order, and a cancelled invoice
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.reads('declarations'), 0::bigint, 'and a doctor none');

-- The invoices' PDFs arrive, and the owner can cancel one. An order that the clinic made
-- from the invoice itself, as it was done until 2027-01-02, is still the sheet's "radni
-- nalog" (an order made from a job: 460_orders_from_jobs).
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.arrive('ivan');
select public.finish_invoice(tests.id('ivan'));
select tests.arrive('mara');
select public.finish_invoice(tests.id('mara'));
reset role;
insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
select i.id, i.clinic_id, private.next_order_number(i.clinic_id, i.issue_date), i.issue_date
from public.invoices i where i.id = tests.id('ivan');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  public.declaration_document(tests.id('ivan')) ->> 'order_number', 'N-1/' || tests.year(),
  'the number of the purchase order the clinic made from the invoice is on the sheet'
);

select public.void_invoice(tests.id('mara'), 'Pogrešan račun');
select is(
  tests.code(format('select public.declaration_document(%L)', tests.id('mara')))
    || ', '
    || tests.code(format('select public.save_declaration(%L, 7)', tests.id('mara'))),
  'declaration_not_possible, declaration_not_possible',
  'a cancelled invoice has no sheet, and its number is not changed any more'
);

select * from finish();
rollback;
