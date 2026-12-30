-- Phase 6 permissions: materials, LOTs, costs, purchases and their documents, the stock
-- history and every function of the module, for every role and account status
-- (BUILD_PHASES 4.8: "Materials, LOTs, stock: owner all; employee yes, without cost or
-- supplier; dentist no; accountant no"). Plain SQL only (no psql commands): the file also
-- runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(89);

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

create function tests.stage_id(p_label text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
$$;

-- How many rows of a table the caller can read.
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

-- The six tables of the module, and what reading each gives the caller: a number of rows,
-- or 'denied'.
create function tests.reads() returns table (name text, seen text)
language plpgsql
as $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'materials', 'material_lots', 'lot_costs', 'inventory_transactions',
    'material_purchases', 'purchase_documents'
  ]
  loop
    name := v_table;
    begin
      seen := tests.visible(v_table)::text;
    exception when insufficient_privilege then
      seen := 'denied';
    end;
    return next;
  end loop;
end
$$;

-- A LOT as it is, whoever asks.
create function tests.lot(p_label text) returns public.material_lots
language sql stable security definer
as $$ select l from public.material_lots l where l.id = tests.id(p_label) $$;

create function tests.transactions(p_lot text) returns bigint
language sql stable security definer
as $$ select count(*) from public.inventory_transactions where lot_id = tests.id(p_lot) $$;

create function tests.document_path(p_label text) returns text
language sql stable security definer
as $$ select storage_path from public.purchase_documents where id = tests.id(p_label) $$;

-- How many stored documents the caller can see: what listing the bucket would return.
create function tests.objects() returns bigint
language sql
as $$ select count(*) from storage.objects where bucket_id = 'documents' $$;

-- Tries to write an object as the caller, the way an upload does.
create function tests.put(p_path text) returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('documents', p_path, (select auth.uid()), '{"size": 5}')
$$;

-- Tries to delete or to replace a stored object as the caller: the number affected.
create function tests.removed(p_path text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  with gone as (
    delete from storage.objects where bucket_id = 'documents' and name = p_path returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
exception when others then
  return 0;
end
$$;

create function tests.replaced(p_path text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  with changed as (
    update storage.objects set metadata = '{"size": 1}'
    where bucket_id = 'documents' and name = p_path
    returning 1
  )
  select count(*) into v_count from changed;
  return v_count;
exception when others then
  return 0;
end
$$;

-- The functions only the owner may call. One row per function: its name and the error it
-- gave ('' when it did not refuse).
create function tests.owner_only() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('update_material',
       format('select public.update_material(%L, %L, %L)', tests.id('zr'), 'Drugo ime', 'g')),
      ('adjust_stock',
       format('select public.adjust_stock(%L, 50, %L)', tests.id('l1'), 'Inventura')),
      ('reverse_inventory_transaction',
       format(
         'select public.reverse_inventory_transaction(%L, %L)', tests.id('used'), 'Pogreška'
       )),
      ('add_stage_material',
       format(
         'select public.add_stage_material(%L, %L, 1)', tests.stage_id('done', 1), tests.id('l1')
       )),
      ('update_lot',
       format('select public.update_lot(%L, null, true)', tests.id('l1'))),
      ('set_lot_cost',
       format('select public.set_lot_cost(%L, 1.5, %L)', tests.id('w1'), 'Netko')),
      ('start_purchase_document',
       format(
         'select * from public.start_purchase_document(%L, %L, 1000)', tests.id('p1'), 'racun.pdf'
       )),
      ('finish_purchase_document',
       format('select public.finish_purchase_document(%L)', tests.id('d_pending'))),
      ('cancel_purchase_document',
       format('select public.cancel_purchase_document(%L)', tests.id('d_pending')))
    ) as c (name, sql)
  loop
    begin
      execute v_call.sql;
      name := v_call.name;
      refused := '';
    exception when others then
      name := v_call.name;
      refused := sqlstate;
    end;
    return next;
  end loop;
end
$$;

-- The two functions the owner and employees share.
create function tests.staff_only() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('create_material',
       format('select public.create_material(%L, %L)', 'Materijal ' || gen_random_uuid(), 'g')),
      ('receive_material',
       format('select * from public.receive_material(%L, %L, 1)', tests.id('wax'), 'NOVI'))
    ) as c (name, sql)
  loop
    begin
      execute v_call.sql;
      name := v_call.name;
      refused := '';
    exception when others then
      name := v_call.name;
      refused := sqlstate;
    end;
    return next;
  end loop;
end
$$;

-- a1 owner, a2 Ana and a3 Boris (employees), a7 an employee whose account was switched
-- off, a4 a dentist, a8 the accountant, a9 an account still waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in (
    '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3',
    '00000000-0000-0000-0000-0000000000a7'
  );
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a4';
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Dvije faze', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');

-- The owner: two jobs, a material with a purchased LOT and a document of the purchase.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', v.template::uuid, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('busy', '00000000-0000-0000-0000-0000000000f1'),
  ('done', '00000000-0000-0000-0000-0000000000f3'),
  ('cvita', '00000000-0000-0000-0000-0000000000f3')
) as v (label, template);

insert into tests.ids values ('zr', public.create_material('Cirkon disk', 'g', 'Cirkon', 'Proizvođač A'));

with received as (
  select * from public.receive_material(
    tests.id('zr'), 'L1', 100, null, 'Dental opskrba d.o.o.', 2.50, current_date - 1
  )
)
insert into tests.ids
select 'l1', received_lot_id from received
union all
select 'p1', recorded_purchase_id from received;

insert into tests.ids
select 'd_ready', document_id
from public.start_purchase_document(tests.id('p1'), 'racun.pdf', 1000, 'application/pdf');
insert into tests.ids
select 'd_pending', document_id
from public.start_purchase_document(tests.id('p1'), 'otpremnica.jpg', 2000);

-- Ana: a material and a LOT that were missing (D23), and one stage with material used.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');

insert into tests.ids values ('wax', public.create_material('Vosak', 'g'));
insert into tests.ids
select 'w1', received_lot_id from public.receive_material(tests.id('wax'), 'W1', 5);

-- The first of the two stages of 'busy': that job stays in production.
select public.take_stage(tests.stage_id('busy', 1));
select public.complete_stage(
  tests.stage_id('busy', 1), 'Gotovo.', '00000000-0000-0000-0000-000000000b03',
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.id('l1'), 'quantity', '1'))
);
select public.take_stage(tests.stage_id('done', 1));
select public.complete_stage(
  tests.stage_id('done', 1), 'Gotovo.', '00000000-0000-0000-0000-000000000b01',
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.id('l1'), 'quantity', '2'))
);

-- Cvita completed a stage with material, and then her account was switched off.
select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select public.take_stage(tests.stage_id('cvita', 1));
select public.complete_stage(
  tests.stage_id('cvita', 1), 'Gotovo.', '00000000-0000-0000-0000-000000000b02',
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.id('l1'), 'quantity', '1'))
);

reset role;

update public.profiles set status = 'deactivated'
  where id = '00000000-0000-0000-0000-0000000000a7';

insert into tests.ids
select 'used', t.id
from public.inventory_transactions t
where t.type = 'consumption' and t.job_id = tests.id('done');

-- The bytes of the first document arrive; the owner confirms.
insert into storage.objects (bucket_id, name, metadata)
values ('documents', tests.document_path('d_ready'), '{"size": 1000}');
-- An object no record points at.
insert into storage.objects (bucket_id, name, metadata)
values ('documents', 'purchases/bez-zapisa/bez-zapisa', '{"size": 3}');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.finish_purchase_document(tests.id('d_ready'));
reset role;

select is((tests.lot('l1')).remaining_qty, 96::numeric, 'fixture: 100 received, 4 used');
select is((tests.lot('w1')).needs_review, true, 'fixture: the employee''s LOT waits for review');
select is(tests.transactions('l1'), 4::bigint, 'fixture: a receipt and three consumptions');

-- ---------------------------------------------------------------------------------------
-- Structure: every table has RLS, and nothing is granted beyond what is needed
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in (
       'materials', 'material_lots', 'lot_costs', 'inventory_transactions',
       'material_purchases', 'purchase_documents'
     )
     and c.relrowsecurity),
  6::bigint, 'RLS is on for every table of the module'
);
select is(
  (select count(*) from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name in (
       'materials', 'material_lots', 'lot_costs', 'inventory_transactions',
       'material_purchases', 'purchase_documents'
     )
     and grantee in ('anon', 'PUBLIC')),
  0::bigint, 'nothing is granted to anon'
);
select is(
  (select count(*) from information_schema.role_table_grants
   where table_schema = 'public'
     and table_name in (
       'materials', 'material_lots', 'lot_costs', 'inventory_transactions',
       'material_purchases', 'purchase_documents'
     )
     and grantee = 'authenticated'
     and privilege_type in ('INSERT', 'DELETE', 'TRUNCATE', 'UPDATE')),
  0::bigint, 'no table can be written as a whole: no insert, delete or table-wide update'
);
select results_eq(
  $$select table_name::text collate "default", column_name::text collate "default"
    from information_schema.column_privileges
    where table_schema = 'public'
      and grantee = 'authenticated'
      and privilege_type = 'UPDATE'
      and table_name in (
        'materials', 'material_lots', 'lot_costs', 'inventory_transactions',
        'material_purchases', 'purchase_documents'
      )
    order by 1, 2$$,
  $$values ('material_lots', 'needs_review'), ('materials', 'is_active'),
           ('materials', 'needs_review')$$,
  'the only columns that can be written directly: in use, and looked at'
);
select is(
  (select public from storage.buckets where id = 'documents'), false,
  'the documents bucket is private'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname like 'documents_%'
     and cmd in ('UPDATE', 'DELETE', 'ALL')),
  0::bigint, 'no policy lets anybody change or delete a stored document'
);

-- The ledger and the purchases cannot be changed even by the owner of the tables.
select throws_ok(
  format(
    'update public.inventory_transactions set quantity_change = 1 where id = %L', tests.id('used')
  ),
  '42501', null, 'a transaction cannot be edited, whoever tries'
);
select throws_ok(
  format('delete from public.inventory_transactions where id = %L', tests.id('used')),
  '42501', null, 'nor deleted'
);
select throws_ok(
  'truncate public.inventory_transactions cascade', '42501', null, 'nor emptied'
);
select throws_ok(
  format('update public.material_purchases set unit_price = 1 where id = %L', tests.id('p1')),
  '42501', null, 'a purchase cannot be edited'
);

-- ---------------------------------------------------------------------------------------
-- Not signed in
-- ---------------------------------------------------------------------------------------

select tests.login_role('anon');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', 'denied'), ('material_lots', 'denied'), ('lot_costs', 'denied'),
           ('inventory_transactions', 'denied'), ('material_purchases', 'denied'),
           ('purchase_documents', 'denied')$$,
  'anon: every table is denied'
);
select results_eq(
  'select name, refused from tests.owner_only()',
  $$values ('update_material', '42501'), ('adjust_stock', '42501'),
           ('reverse_inventory_transaction', '42501'), ('add_stage_material', '42501'),
           ('update_lot', '42501'), ('set_lot_cost', '42501'),
           ('start_purchase_document', '42501'), ('finish_purchase_document', '42501'),
           ('cancel_purchase_document', '42501')$$,
  'anon: no function of the owner can be called'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'anon: cannot add a material or a LOT'
);
select throws_ok(
  format('select count(*) from public.job_material_costs(%L)', tests.id('done')),
  '42501', null, 'anon: no costs'
);
select throws_ok(
  format('select tests.put(%L)', tests.document_path('d_pending')),
  '42501', null, 'anon: cannot upload a document'
);

-- ---------------------------------------------------------------------------------------
-- Owner: reads everything; quantities, costs and purchases only through the functions
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '2'), ('material_lots', '2'), ('lot_costs', '1'),
           ('inventory_transactions', '5'), ('material_purchases', '1'),
           ('purchase_documents', '2')$$,
  'owner: every row of every table'
);
select is(
  (select unit_cost from public.lot_costs where lot_id = tests.id('l1')), 2.5::numeric,
  'owner: the cost of the purchased LOT'
);
select results_eq(
  format(
    'select total_cost, is_complete from public.job_material_costs(%L)', tests.id('done')
  ),
  $$values (5.00::numeric, true)$$,
  'owner: what the job''s materials cost'
);
select is(tests.objects(), 1::bigint, 'owner: the stored document of a purchase');
select is(
  (select count(*) from storage.objects where name = 'purchases/bez-zapisa/bez-zapisa'),
  0::bigint, 'owner: an object without a record is out of reach'
);

select throws_ok(
  $$insert into public.materials (name, unit) values ('Izravno', 'g')$$,
  '42501', null, 'owner: cannot insert a material directly'
);
select throws_ok(
  format('update public.materials set unit = %L where id = %L', 'kg', tests.id('zr')),
  '42501', null, 'owner: cannot change a unit by a direct write'
);
select throws_ok(
  format('delete from public.materials where id = %L', tests.id('zr')),
  '42501', null, 'owner: cannot delete a material'
);
select throws_ok(
  format('update public.material_lots set remaining_qty = 1000 where id = %L', tests.id('l1')),
  '42501', null, 'owner: cannot change a quantity by a direct write'
);
select throws_ok(
  format('update public.material_lots set negative_allowed = true where id = %L', tests.id('l1')),
  '42501', null, 'owner: cannot allow a negative quantity by a direct write'
);
select throws_ok(
  format('update public.material_lots set expired_use_allowed = true where id = %L', tests.id('l1')),
  '42501', null, 'owner: cannot allow an expired LOT by a direct write'
);
select throws_ok(
  format(
    'insert into public.inventory_transactions (lot_id, material_id, type, quantity_change)
     values (%L, %L, %L, 500)', tests.id('l1'), tests.id('zr'), 'receipt'
  ),
  '42501', null, 'owner: cannot write a transaction directly'
);
select throws_ok(
  format('update public.lot_costs set unit_cost = 0 where lot_id = %L', tests.id('l1')),
  '42501', null, 'owner: cannot change a cost by a direct write'
);
select throws_ok(
  format(
    'insert into public.material_purchases
       (lot_id, transaction_id, supplier, quantity, unit_price, purchase_date)
     values (%L, %L, %L, 1, 1, current_date)', tests.id('l1'), tests.id('used'), 'Netko'
  ),
  '42501', null, 'owner: cannot write a purchase directly'
);
select throws_ok(
  format(
    'update public.purchase_documents set status = %L where id = %L', 'ready', tests.id('d_pending')
  ),
  '42501', null, 'owner: cannot mark a document as arrived by a direct write'
);

select lives_ok(
  format('update public.materials set needs_review = false where id = %L', tests.id('wax')),
  'owner: marks an employee''s material as looked at'
);
select lives_ok(
  format('update public.material_lots set needs_review = false where id = %L', tests.id('w1')),
  'owner: marks an employee''s LOT as looked at'
);
select lives_ok(
  format('update public.materials set is_active = false where id = %L', tests.id('wax')),
  'owner: takes a material out of use'
);
select lives_ok(
  format('update public.materials set is_active = true where id = %L', tests.id('wax')),
  'owner: and puts it back'
);

-- Storage: only the path of the owner's own pending document, once, and never changed.
select throws_ok(
  $$select tests.put('purchases/izmisljeno/izmisljeno')$$,
  '42501', null, 'owner: cannot upload where no pending document points'
);
select throws_ok(
  format('select tests.put(%L)', tests.document_path('d_ready')),
  null, null, 'owner: cannot upload over a document that has arrived'
);
select lives_ok(
  format('select tests.put(%L)', tests.document_path('d_pending')),
  'owner: uploads to the path of the pending document'
);
select is(
  tests.replaced(tests.document_path('d_ready')), 0::bigint,
  'owner: cannot replace a stored document'
);
select is(
  tests.removed(tests.document_path('d_ready')), 0::bigint,
  'owner: cannot delete a stored document'
);

-- ---------------------------------------------------------------------------------------
-- Employee: materials, LOTs and quantities; never a cost, a supplier or a purchase
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '2'), ('material_lots', '2'), ('lot_costs', '0'),
           ('inventory_transactions', '2'), ('material_purchases', '0'),
           ('purchase_documents', '0')$$,
  'employee: materials and LOTs, own consumption, and nothing of costs or purchases'
);
select is(
  (select remaining_qty from public.material_lots where id = tests.id('l1')), 96::numeric,
  'employee: reads what is left of a LOT'
);
select is(
  (select count(*) from information_schema.columns
   where table_schema = 'public' and table_name in ('materials', 'material_lots')
     and (column_name like '%cost%' or column_name like '%price%'
          or column_name like '%supplier%')),
  0::bigint, 'the tables an employee reads hold no cost, price or supplier at all'
);
select is(
  (select count(*) from public.job_material_costs(tests.id('done'))), 0::bigint,
  'employee: the cost of a job gives nothing'
);
select is(
  (select count(*) from public.inventory_transactions where type = 'receipt'), 0::bigint,
  'employee: receipts are not shown'
);
select results_eq(
  'select name, refused from tests.owner_only()',
  $$values ('update_material', '42501'), ('adjust_stock', '42501'),
           ('reverse_inventory_transaction', '42501'), ('add_stage_material', '42501'),
           ('update_lot', '42501'), ('set_lot_cost', '42501'),
           ('start_purchase_document', '42501'), ('finish_purchase_document', '42501'),
           ('cancel_purchase_document', '42501')$$,
  'employee: every function of the owner refuses'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 1, null, %L)',
    tests.id('zr'), 'L9', 'Dobavljač'
  ),
  '42501', null, 'employee: cannot name a supplier'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 1, null, null, 3.5)', tests.id('zr'), 'L9'
  ),
  '42501', null, 'employee: cannot enter a price'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 1, null, null, null, current_date)',
    tests.id('zr'), 'L9'
  ),
  '42501', null, 'employee: cannot enter a purchase date'
);
select is(
  (select needs_review from public.material_lots where id = tests.id('w1')), false,
  'employee: sees that the owner looked at the LOT'
);
select throws_ok(
  format('update public.material_lots set remaining_qty = 500 where id = %L', tests.id('w1')),
  '42501', null, 'employee: cannot change a quantity directly'
);
-- A write the policies do not allow changes no row; it does not raise.
with changed as (
  update public.materials set is_active = false where id = tests.id('zr') returning 1
)
select is(
  (select count(*) from changed), 0::bigint, 'employee: cannot take a material out of use'
);
select is(
  (select is_active from public.materials where id = tests.id('zr')), true,
  'employee: the material is still in use'
);
select is(tests.objects(), 0::bigint, 'employee: no stored document');
select throws_ok(
  format('select tests.put(%L)', 'purchases/od-zaposlenika/x'),
  '42501', null, 'employee: cannot upload a document'
);

-- What an employee adds is marked for review, without a minimum and without a description.
select lives_ok(
  $$insert into tests.ids values (
      'gips', public.create_material('Gips', 'kg', null, null, 'Opis zaposlenika', 3)
    )$$,
  'employee: adds a material that is missing'
);
select results_eq(
  format(
    'select needs_review, min_stock, description from public.materials where id = %L',
    tests.id('gips')
  ),
  $$values (true, null::numeric, null::text)$$,
  'employee: the entry is marked for review; minimum and description are the owner''s'
);
select lives_ok(
  format(
    $$insert into tests.ids
      select 'g1', received_lot_id from public.receive_material(%L, 'G1', 2.5, '2031-01-31')$$,
    tests.id('gips')
  ),
  'employee: adds a LOT that is missing'
);
select is(
  (select count(*) from public.lot_costs where lot_id = tests.id('g1')), 0::bigint,
  'employee: the LOT has no cost row'
);
with changed as (
  update public.materials set needs_review = false where id = tests.id('gips') returning 1
)
select is(
  (select count(*) from changed), 0::bigint,
  'employee: cannot mark an own entry as looked at'
);

-- Boris sees what a job in production used, whoever recorded it, and not what Ana used
-- on a job that is finished.
select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select results_eq(
  'select job_id, type::text, quantity_change from public.inventory_transactions',
  format($$values (%L::uuid, 'consumption', -1::numeric)$$, tests.id('busy')),
  'another employee: the consumption of a job in production, and nothing of a finished job'
);
select is(tests.visible('lot_costs'), 0::bigint, 'another employee: no costs');
select is(tests.visible('material_purchases'), 0::bigint, 'another employee: no purchases');

-- ---------------------------------------------------------------------------------------
-- A dentist
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '0'), ('material_lots', '0'), ('lot_costs', '0'),
           ('inventory_transactions', '0'), ('material_purchases', '0'),
           ('purchase_documents', '0')$$,
  'dentist: nothing of materials'
);
select results_eq(
  'select name, refused from tests.owner_only()',
  $$values ('update_material', '42501'), ('adjust_stock', '42501'),
           ('reverse_inventory_transaction', '42501'), ('add_stage_material', '42501'),
           ('update_lot', '42501'), ('set_lot_cost', '42501'),
           ('start_purchase_document', '42501'), ('finish_purchase_document', '42501'),
           ('cancel_purchase_document', '42501')$$,
  'dentist: every function of the owner refuses'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'dentist: cannot add a material or a LOT'
);
select is(
  (select count(*) from public.job_material_costs(tests.id('done'))), 0::bigint,
  'dentist: no cost of a job of the dentist''s own clinic'
);
select is(tests.objects(), 0::bigint, 'dentist: no stored document');
select throws_ok(
  format('select tests.put(%L)', 'purchases/od-doktora/x'),
  '42501', null, 'dentist: cannot upload a document'
);
with changed as (
  update public.materials set is_active = false where id = tests.id('zr') returning 1
)
select is((select count(*) from changed), 0::bigint, 'dentist: cannot change a material');

-- ---------------------------------------------------------------------------------------
-- The accountant
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a8');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '0'), ('material_lots', '0'), ('lot_costs', '0'),
           ('inventory_transactions', '0'), ('material_purchases', '0'),
           ('purchase_documents', '0')$$,
  'accountant: nothing of materials'
);
select results_eq(
  'select name, refused from tests.owner_only()',
  $$values ('update_material', '42501'), ('adjust_stock', '42501'),
           ('reverse_inventory_transaction', '42501'), ('add_stage_material', '42501'),
           ('update_lot', '42501'), ('set_lot_cost', '42501'),
           ('start_purchase_document', '42501'), ('finish_purchase_document', '42501'),
           ('cancel_purchase_document', '42501')$$,
  'accountant: every function of the owner refuses'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'accountant: cannot add a material or a LOT'
);
select is(
  (select count(*) from public.job_material_costs(tests.id('done'))), 0::bigint,
  'accountant: no cost of a job'
);
select is(tests.objects(), 0::bigint, 'accountant: no stored document');

-- ---------------------------------------------------------------------------------------
-- An account waiting for approval, and one that was switched off
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a9');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '0'), ('material_lots', '0'), ('lot_costs', '0'),
           ('inventory_transactions', '0'), ('material_purchases', '0'),
           ('purchase_documents', '0')$$,
  'pending: nothing of materials'
);
select results_eq(
  'select name, refused from tests.owner_only()',
  $$values ('update_material', '42501'), ('adjust_stock', '42501'),
           ('reverse_inventory_transaction', '42501'), ('add_stage_material', '42501'),
           ('update_lot', '42501'), ('set_lot_cost', '42501'),
           ('start_purchase_document', '42501'), ('finish_purchase_document', '42501'),
           ('cancel_purchase_document', '42501')$$,
  'pending: every function of the owner refuses'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'pending: cannot add a material or a LOT'
);

-- Cvita used material while her account was in use. Switched off, she reads nothing, not
-- even her own entries, and can do nothing.
select tests.login_as('00000000-0000-0000-0000-0000000000a7');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', '0'), ('material_lots', '0'), ('lot_costs', '0'),
           ('inventory_transactions', '0'), ('material_purchases', '0'),
           ('purchase_documents', '0')$$,
  'deactivated employee: nothing, not even her own consumption'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'deactivated employee: cannot add a material or a LOT'
);
select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L, p_materials => %L::jsonb)',
    tests.stage_id('busy', 1), 'Napomena', gen_random_uuid(),
    jsonb_build_array(jsonb_build_object('lot_id', tests.id('l1'), 'quantity', '1'))
  ),
  '42501', null, 'deactivated employee: cannot use material'
);
select is(
  (select count(*) from public.my_activity()), 0::bigint,
  'deactivated employee: no activity'
);

-- ---------------------------------------------------------------------------------------
-- The service role has no grant on the tables either (the app never uses it for these)
-- ---------------------------------------------------------------------------------------

select tests.login_role('service_role');

select results_eq(
  'select name, seen from tests.reads()',
  $$values ('materials', 'denied'), ('material_lots', 'denied'), ('lot_costs', 'denied'),
           ('inventory_transactions', 'denied'), ('material_purchases', 'denied'),
           ('purchase_documents', 'denied')$$,
  'service_role: no table of the module'
);
select results_eq(
  'select name, refused from tests.staff_only()',
  $$values ('create_material', '42501'), ('receive_material', '42501')$$,
  'service_role: no function of the module'
);

reset role;

-- Nothing above moved a quantity that was not meant to move.
select is((tests.lot('l1')).remaining_qty, 96::numeric, 'the purchased LOT is as it was');
select is((tests.lot('w1')).remaining_qty, 5::numeric, 'the employee''s LOT is as it was');
select is(tests.transactions('l1'), 4::bigint, 'no transaction was added to it');

select * from finish();

rollback;
