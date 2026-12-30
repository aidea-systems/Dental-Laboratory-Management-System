-- Phase 6 functions: the catalogue, receiving, the material step of `complete_stage`, the
-- owner's corrections (adjustment, reversal, added consumption), costs, and the documents
-- of a purchase. Covers these "Done when" items of BUILD_PHASES Phase 6:
--   * the last quantity of a LOT cannot be used twice, and stock never goes below zero
--     (the two requests at the same moment are in the browser test of scenario 7);
--   * a row that fails leaves the stage, the stock and the history as they were;
--   * for every LOT the sum of its transactions equals what is left.
-- Plain SQL only (no psql commands). All data is invented.

begin;

select plan(197);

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

create function tests.stage(p_label text, p_sequence integer) returns public.job_stages
language sql stable security definer
as $$
  select s from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
$$;

create function tests.job(p_label text) returns public.jobs
language sql stable security definer
as $$ select j from public.jobs j where j.id = tests.id(p_label) $$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events where job_id = tests.id(p_label) and type = p_type
$$;

create function tests.event(p_label text, p_type text) returns public.job_events
language sql stable security definer
as $$
  select e from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
  limit 1
$$;

create function tests.lot(p_label text) returns public.material_lots
language sql stable security definer
as $$ select l from public.material_lots l where l.id = tests.id(p_label) $$;

create function tests.cost(p_label text) returns public.lot_costs
language sql stable security definer
as $$ select c from public.lot_costs c where c.lot_id = tests.id(p_label) $$;

create function tests.material(p_label text) returns public.materials
language sql stable security definer
as $$ select m from public.materials m where m.id = tests.id(p_label) $$;

-- How many transactions a LOT has, of one kind or of all.
create function tests.transactions(
  p_lot text,
  p_type public.inventory_transaction_type default null
) returns bigint
language sql stable security definer
as $$
  select count(*) from public.inventory_transactions t
  where t.lot_id = tests.id(p_lot) and (p_type is null or t.type = p_type)
$$;

-- One transaction of a LOT, found by its kind and its quantity (every time in this file is
-- the same instant, so "the last one" cannot be asked for).
create function tests.tx(
  p_lot text,
  p_type public.inventory_transaction_type,
  p_change numeric
) returns public.inventory_transactions
language sql stable security definer
as $$
  select t from public.inventory_transactions t
  where t.lot_id = tests.id(p_lot) and t.type = p_type and t.quantity_change = p_change
  limit 1
$$;

create function tests.audited(p_action text, p_entity uuid default null) returns bigint
language sql stable security definer
as $$
  select count(*) from public.audit_log
  where action = p_action and (p_entity is null or entity_id = p_entity)
$$;

-- Notifications of one kind about one material, sent to the owner.
create function tests.notices(p_type text, p_material text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.notifications
  where type = p_type
    and recipient_id = '00000000-0000-0000-0000-0000000000a1'
    and payload ->> 'material_id' = tests.id(p_material)::text
$$;

-- What such a notification holds.
create function tests.notice(p_type text, p_material text) returns jsonb
language sql stable security definer
as $$
  select payload from public.notifications
  where type = p_type
    and recipient_id = '00000000-0000-0000-0000-0000000000a1'
    and payload ->> 'material_id' = tests.id(p_material)::text
  limit 1
$$;

create function tests.document(p_label text) returns public.purchase_documents
language sql stable security definer
as $$ select d from public.purchase_documents d where d.id = tests.id(p_label) $$;

-- One row of the material step, as the form sends it.
create function tests.item(p_lot text, p_quantity text) returns jsonb
language sql stable
as $$ select jsonb_build_object('lot_id', tests.id(p_lot), 'quantity', p_quantity) $$;

-- Completes a stage with a list of materials.
create function tests.complete(p_stage uuid, p_key text, p_materials jsonb, p_next uuid default null)
returns text
language sql
as $$
  select format(
    'select public.complete_stage(%L, %L, %L, %L, %L::jsonb)',
    p_stage, 'Napravljeno.', tests.id(p_key), p_next, p_materials
  )
$$;

-- What a refused call said: the code, and the details the sentence is built from.
create function tests.failure(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v_message text;
  v_detail text;
begin
  execute p_sql;
  return jsonb_build_object('error', null);
exception when others then
  get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  return jsonb_build_object('error', v_message)
    || coalesce(nullif(v_detail, '')::jsonb, '{}'::jsonb);
end
$$;

-- Today as the laboratory sees it.
create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- a1 owner, a2 Ana and a3 Boris (employees), a4 a dentist.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'boris@lab.test', '{"full_name": "Boris Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor@lab.test', '{"full_name": "Doktor A"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3');
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a4';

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

-- Request keys, as the form makes them.
insert into tests.ids (label, id)
select 'k' || n, gen_random_uuid() from generate_series(1, 12) as n;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-0000000000e1', v.template::uuid, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('j1', '00000000-0000-0000-0000-0000000000f1'),
  ('j2', '00000000-0000-0000-0000-0000000000f1'),
  ('j3', '00000000-0000-0000-0000-0000000000f3'),
  ('j4', '00000000-0000-0000-0000-0000000000f3'),
  ('j5', '00000000-0000-0000-0000-0000000000f1'),
  ('j6', '00000000-0000-0000-0000-0000000000f3'),
  ('j7', '00000000-0000-0000-0000-0000000000f3'),
  ('j8', '00000000-0000-0000-0000-0000000000f3')
) as v (label, template);

-- ---------------------------------------------------------------------------------------
-- The catalogue
-- ---------------------------------------------------------------------------------------

select lives_ok(
  $$insert into tests.ids values (
      'zr',
      public.create_material('  Cirkon disk ', 'g', 'Cirkon', 'Proizvođač A', 'Za krunice.', 50)
    )$$,
  'the owner adds a material'
);
select results_eq(
  $$select name, unit, category, manufacturer, description, min_stock, is_active, needs_review
    from tests.material('zr')$$,
  $$values ('Cirkon disk', 'g', 'Cirkon', 'Proizvođač A', 'Za krunice.', 50::numeric, true, false)$$,
  'it is stored as typed, trimmed, in use and not waiting for review'
);
select is(tests.audited('material.created', tests.id('zr')), 1::bigint, 'the audit log names it');
select is(tests.notices('material_needs_review', 'zr'), 0::bigint, 'the owner is not told about an own entry');

select throws_ok(
  $$select public.create_material('   ', 'g')$$, 'P0001', 'name_required',
  'a material needs a name'
);
select throws_ok(
  $$select public.create_material('Gips', 'litra')$$, 'P0001', 'unit_invalid',
  'the unit is one of the list'
);
select throws_ok(
  $$select public.create_material('Gips', null)$$, 'P0001', 'unit_invalid',
  'and it is required'
);
select throws_ok(
  $$select public.create_material('Gips', 'kg', null, null, null, -1)$$, 'P0001',
  'quantity_invalid', 'the minimum is not below zero'
);
select throws_ok(
  $$select public.create_material('Gips', 'kg', null, null, null, 1.2345)$$, 'P0001',
  'quantity_invalid', 'nor has it more than three decimals'
);
select throws_ok(
  format('select public.create_material(%L, %L)', repeat('a', 121), 'g'), 'P0001',
  'value_too_long', 'a name over 120 characters is refused'
);
select throws_ok(
  $$select public.create_material('CIRKON DISK', 'g', null, ' proizvođač a ')$$, 'P0001',
  'material_exists', 'the same name of the same manufacturer exists, however it is typed'
);
select lives_ok(
  $$insert into tests.ids values (
      'zr_b', public.create_material('Cirkon disk', 'g', null, 'Proizvođač B')
    )$$,
  'the same name of another manufacturer is another material'
);
select lives_ok(
  $$insert into tests.ids values (
      'akrilat', public.create_material('Akrilat', 'ml', null, null, null, 10)
    )$$,
  'a second material, with a minimum of 10 ml'
);

-- An employee adds what is missing (D23).
select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select lives_ok(
  $$insert into tests.ids values (
      'wax', public.create_material('Vosak', 'g', 'Voskovi', null, 'Opis', 7)
    )$$,
  'an employee adds a material that is missing'
);
select results_eq(
  $$select needs_review, is_active, category, description, min_stock from tests.material('wax')$$,
  $$values (true, true, 'Voskovi', null::text, null::numeric)$$,
  'it waits for the owner''s review and can be used; description and minimum are not taken'
);
select is(tests.notices('material_needs_review', 'wax'), 1::bigint, 'the owner is told');
select is(
  (select created_by from tests.material('wax')), '00000000-0000-0000-0000-0000000000a2'::uuid,
  'the entry names who made it'
);

-- The owner corrects a material.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select lives_ok(
  format(
    'select public.update_material(%L, %L, %L, %L, null, %L, 2)',
    tests.id('wax'), 'Vosak za modeliranje', 'kg', 'Voskovi', 'Plavi.'
  ),
  'the owner changes name, unit, description and minimum: nothing was recorded in it yet'
);
select results_eq(
  $$select name, unit, description, min_stock from tests.material('wax')$$,
  $$values ('Vosak za modeliranje', 'kg', 'Plavi.', 2::numeric)$$,
  'the change is stored'
);
select is(tests.audited('material.updated', tests.id('wax')), 1::bigint, 'and audited');
select lives_ok(
  format('select public.update_material(%L, %L, %L)', tests.id('wax'), 'Vosak', 'g'),
  'and back: what is left empty is cleared'
);
select results_eq(
  $$select name, unit, category, min_stock from tests.material('wax')$$,
  $$values ('Vosak', 'g', null::text, null::numeric)$$,
  'category and minimum are empty again'
);
select throws_ok(
  format('select public.update_material(%L, %L, %L)', tests.id('wax'), 'Akrilat', 'g'),
  'P0001', 'material_exists', 'a material cannot take the name of another'
);
select throws_ok(
  format('select public.update_material(%L, %L, %L)', gen_random_uuid(), 'Nešto', 'g'),
  'P0001', 'material_not_found', 'a material that does not exist'
);

-- ---------------------------------------------------------------------------------------
-- Receiving: purchases of the owner (D26)
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, null, 2, current_date - 1)',
    tests.id('zr'), 'L-100'
  ),
  'P0001', 'supplier_required', 'a purchase names its supplier'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, null, current_date - 1)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'price_invalid', 'and its price'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, -1, current_date - 1)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'price_invalid', 'a price is not below zero'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, 2.005, current_date - 1)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'price_invalid', 'a price has two decimals at most'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, 2)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'purchase_date_required', 'and its date'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, 2, %L)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan', tests.today() + 1
  ),
  'P0001', 'date_in_future', 'which is not in the future'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 100, null, %L, 2, current_date - 1)',
    tests.id('zr'), '  ', 'Dobavljač Jedan'
  ),
  'P0001', 'lot_number_required', 'a LOT has a number'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 0, null, %L, 2, current_date - 1)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'quantity_invalid', 'a quantity is above zero'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 1.0005, null, %L, 2, current_date - 1)',
    tests.id('zr'), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'quantity_invalid', 'with three decimals at most'
);
select throws_ok(
  format(
    'select * from public.receive_material(%L, %L, 1, null, %L, 2, current_date - 1)',
    gen_random_uuid(), 'L-100', 'Dobavljač Jedan'
  ),
  'P0001', 'material_not_found', 'of a material that exists'
);
select is(
  (select count(*) from public.material_lots), 0::bigint, 'none of the refused calls made a LOT'
);

with received as (
  select * from public.receive_material(
    tests.id('zr'), 'L-100', 100, current_date + 300, 'Dobavljač Jedan', 2.00, current_date - 10
  )
)
insert into tests.ids
select 'l100', received_lot_id from received
union all
select 'p1', recorded_purchase_id from received;

select results_eq(
  $$select lot_number, received_qty, remaining_qty, expiry_date, needs_review
    from tests.lot('l100')$$,
  $$values ('L-100', 100::numeric, 100::numeric, current_date + 300, false)$$,
  'the owner registers a LOT: 100 g received, 100 g left'
);
select results_eq(
  $$select supplier, unit_cost, from_purchases from tests.cost('l100')$$,
  $$values ('Dobavljač Jedan', 2::numeric, true)$$,
  'its unit cost is the price of the purchase'
);
select results_eq(
  $$select supplier, quantity, unit_price, purchase_date
    from public.material_purchases where id = tests.id('p1')$$,
  $$values ('Dobavljač Jedan', 100::numeric, 2::numeric, current_date - 10)$$,
  'the purchase is recorded'
);
select is(
  (select quantity_change from tests.tx('l100', 'receipt', 100)), 100::numeric,
  'and a receipt of 100 is in the stock history'
);

-- The same LOT bought again, at another price: quantity added, cost averaged.
with received as (
  select * from public.receive_material(
    tests.id('zr'), '  l-100 ', 50, null, 'Dobavljač Dva', 3.50, current_date - 1
  )
)
insert into tests.ids
select 'l100_again', received_lot_id from received
union all
select 'p2', recorded_purchase_id from received;

select is(tests.id('l100_again'), tests.id('l100'), 'D26: the same number is the same LOT');
select results_eq(
  $$select received_qty, remaining_qty, expiry_date from tests.lot('l100')$$,
  $$values (150::numeric, 150::numeric, current_date + 300)$$,
  'D26: the quantity is added; a receipt without a date keeps the expiry date'
);
select results_eq(
  $$select supplier, unit_cost, from_purchases from tests.cost('l100')$$,
  $$values ('Dobavljač Dva', 2.5::numeric, true)$$,
  'D26: the unit cost is the weighted average (100 x 2,00 + 50 x 3,50) / 150 = 2,50'
);
select is(
  (select count(*) from public.material_purchases where lot_id = tests.id('l100')), 2::bigint,
  'both purchases are kept'
);

-- More LOTs for what follows: one that expired, one that expires today, one to take back.
insert into tests.ids
select 'x1', received_lot_id from public.receive_material(
  tests.id('zr'), 'X1', 20, current_date - 2, 'Dobavljač Jedan', 1.00, current_date - 5
);
insert into tests.ids
select 't1', received_lot_id from public.receive_material(
  tests.id('zr'), 'T1', 3, tests.today(), 'Dobavljač Jedan', 1.00, current_date - 5
);
insert into tests.ids
select 'r1', received_lot_id from public.receive_material(
  tests.id('zr'), 'R1', 10, null, 'Dobavljač Jedan', 4.00, current_date - 5
);
insert into tests.ids
select 'a1', received_lot_id from public.receive_material(
  tests.id('akrilat'), 'A1', 12, null, 'Dobavljač Dva', 1.00, current_date - 5
);

-- ---------------------------------------------------------------------------------------
-- Receiving: an employee enters a LOT that is missing (D23)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select lives_ok(
  format(
    $$insert into tests.ids
      select 'w1', received_lot_id from public.receive_material(%L, 'W1', 5, %L)$$,
    tests.id('wax'), current_date + 60
  ),
  'an employee adds a LOT: number, quantity, expiry date'
);
select results_eq(
  $$select received_qty, remaining_qty, expiry_date, needs_review from tests.lot('w1')$$,
  $$values (5::numeric, 5::numeric, current_date + 60, true)$$,
  'D23: it waits for review and its quantity can be used at once'
);
select is((tests.cost('w1')).id, null, 'D23: the LOT has no cost');
select is(
  tests.notice('lot_needs_review', 'wax'),
  jsonb_build_object('material', 'Vosak', 'lot', 'W1', 'material_id', tests.id('wax')),
  'the owner is told which LOT of which material'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a3');

select lives_ok(
  format(
    'select * from public.receive_material(%L, %L, 10, %L)',
    tests.id('zr'), 'L-100', current_date + 5
  ),
  'an employee adds a quantity to a LOT the owner registered'
);
select results_eq(
  $$select received_qty, remaining_qty, expiry_date, needs_review from tests.lot('l100')$$,
  $$values (160::numeric, 160::numeric, current_date + 300, true)$$,
  'the quantity is added, the LOT waits for review, and the owner''s expiry date stays'
);

reset role;
select is(
  (select count(*) from public.material_purchases where lot_id = tests.id('l100')), 2::bigint,
  'an employee''s receipt is not a purchase'
);
select is((tests.cost('l100')).unit_cost, 2.5::numeric, 'and it does not change the unit cost');

-- ---------------------------------------------------------------------------------------
-- The material step of "Završi fazu"
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage((tests.stage('j1', 1)).id);

select throws_ok(
  format(
    'select public.complete_stage(%L, %L, %L)', (tests.stage('j1', 1)).id, 'Napravljeno.',
    tests.id('k1')
  ),
  'P0001', 'materials_required', 'a stage cannot be completed without saying what was used'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', '{"none": true}'::jsonb),
  'P0001', 'materials_required', 'the answer is a list'
);
select throws_ok(
  tests.complete(
    (tests.stage('j1', 1)).id, 'k1', '[{"lot_id": "nije-id", "quantity": "1"}]'::jsonb
  ),
  'P0001', 'materials_invalid', 'a row names a LOT'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', '[{"quantity": "1"}]'::jsonb),
  'P0001', 'materials_invalid', 'a row without a LOT is refused'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', jsonb_build_array(tests.item('l100', 'puno'))),
  'P0001', 'quantity_invalid', 'a quantity is a number'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', jsonb_build_array(tests.item('l100', '0'))),
  'P0001', 'quantity_invalid', 'above zero'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', jsonb_build_array(tests.item('l100', '-1'))),
  'P0001', 'quantity_invalid', 'never below zero'
);
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k1', jsonb_build_array(tests.item('l100', '1.2345'))),
  'P0001', 'quantity_invalid', 'with three decimals at most'
);
select throws_ok(
  tests.complete(
    (tests.stage('j1', 1)).id, 'k1',
    (select jsonb_agg(tests.item('l100', '0.001')) from generate_series(1, 31))
  ),
  'P0001', 'too_many_materials', 'thirty rows at most'
);
select throws_ok(
  tests.complete(
    (tests.stage('j1', 1)).id, 'k1',
    jsonb_build_array(jsonb_build_object('lot_id', gen_random_uuid(), 'quantity', '1'))
  ),
  'P0001', 'lot_not_found', 'a LOT that does not exist'
);

-- "Done when": a row that fails leaves the stage, the stock and the history unchanged.
select is(
  tests.failure(
    tests.complete(
      (tests.stage('j1', 1)).id, 'k1',
      jsonb_build_array(tests.item('l100', '10'), tests.item('w1', '5.001'))
    )
  ),
  '{"error": "lot_stock_too_low", "material": "Vosak", "lot": "W1", "remaining": 5, "unit": "g"}'::jsonb,
  'one LOT has too little: the error names the material, the LOT and what is left'
);
select results_eq(
  $$select status::text, completed_at, completion_key, note from tests.stage('j1', 1)$$,
  $$values ('in_progress', null::timestamptz, null::uuid, null::text)$$,
  'failed row: the stage is still in progress'
);
select is((tests.stage('j1', 2)).status::text, 'pending', 'failed row: the next stage did not open');
select is((tests.lot('l100')).remaining_qty, 160::numeric, 'failed row: the other LOT kept its quantity');
select is((tests.lot('w1')).remaining_qty, 5::numeric, 'failed row: the short LOT kept its quantity');
select is(
  (select count(*) from public.inventory_transactions t where t.type = 'consumption'), 0::bigint,
  'failed row: nothing was written to the stock history'
);
select is(tests.events('j1', 'stage.completed'), 0::bigint, 'failed row: nothing in the job''s history');

-- The same request with quantities that are there.
select lives_ok(
  tests.complete(
    (tests.stage('j1', 1)).id, 'k1',
    jsonb_build_array(tests.item('l100', '10'), tests.item('w1', '0.5'))
  ),
  'Ana completes the stage with two materials'
);
select is((tests.stage('j1', 1)).status::text, 'completed', 'the stage is completed');
select is((tests.stage('j1', 2)).status::text, 'available', 'the next stage is open');
select is((tests.lot('l100')).remaining_qty, 150::numeric, 'scenario 7: stock is reduced by what was used');
select is((tests.lot('w1')).remaining_qty, 4.5::numeric, 'a quantity with decimals is exact');
select is((tests.lot('l100')).received_qty, 160::numeric, 'what was received does not change');
select results_eq(
  $$select type::text, quantity_change, job_id, stage_id, employee_id, material_id
    from tests.tx('l100', 'consumption', -10)$$,
  format(
    $$values ('consumption', -10::numeric, %L::uuid, %L::uuid, %L::uuid, %L::uuid)$$,
    tests.id('j1'), (tests.stage('j1', 1)).id, '00000000-0000-0000-0000-0000000000a2',
    tests.id('zr')
  ),
  '4.5: the consumption names the job, the stage, the employee and the material'
);
select is(
  (select created_at is not null from tests.tx('w1', 'consumption', -0.5)), true,
  '4.5: and when'
);

-- The same request arriving twice consumes once.
select lives_ok(
  tests.complete(
    (tests.stage('j1', 1)).id, 'k1',
    jsonb_build_array(tests.item('l100', '10'), tests.item('w1', '0.5'))
  ),
  'the same request a second time is not an error'
);
select is((tests.lot('l100')).remaining_qty, 150::numeric, 'and takes nothing again');
select is(tests.transactions('l100', 'consumption'), 1::bigint, 'one consumption, not two');
select throws_ok(
  tests.complete((tests.stage('j1', 1)).id, 'k2', jsonb_build_array(tests.item('l100', '10'))),
  'P0001', 'stage_not_in_progress', 'another request for a completed stage is refused'
);
select is((tests.lot('l100')).remaining_qty, 150::numeric, 'and takes nothing');

-- "Moja aktivnost" shows the person's own materials.
select is(
  (select materials from public.my_activity() where stage_id = (tests.stage('j1', 1)).id),
  jsonb_build_array(
    jsonb_build_object('material', 'Cirkon disk', 'lot', 'L-100', 'quantity', 10, 'unit', 'g'),
    jsonb_build_object('material', 'Vosak', 'lot', 'W1', 'quantity', 0.5, 'unit', 'g')
  ),
  'my activity: the stage with its materials, LOTs, quantities and units'
);

-- D25: an expired LOT.
select public.take_stage((tests.stage('j2', 1)).id);

select is(
  tests.failure(
    tests.complete((tests.stage('j2', 1)).id, 'k3', jsonb_build_array(tests.item('x1', '1')))
  ),
  '{"error": "lot_expired", "material": "Cirkon disk", "lot": "X1"}'::jsonb,
  'D25: an expired LOT cannot be used, and the error names it'
);
select is((tests.lot('x1')).remaining_qty, 20::numeric, 'D25: nothing was taken from it');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format('select public.update_lot(%L, %L, true)', tests.id('x1'), current_date - 2),
  'D25: the owner allows the exception for this LOT'
);
select is(
  tests.audited('lot.expired_use_allowed', tests.id('x1')), 1::bigint,
  'D25: the exception is in the audit log'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select lives_ok(
  tests.complete(
    (tests.stage('j2', 1)).id, 'k3',
    jsonb_build_array(tests.item('x1', '1'), tests.item('t1', '1'))
  ),
  'D25: with the exception the LOT is used; a LOT that expires today is still good'
);
select is((tests.lot('x1')).remaining_qty, 19::numeric, 'the expired LOT gave 1 g');
select is((tests.lot('t1')).remaining_qty, 2::numeric, 'the LOT of today gave 1 g');

-- The last quantity of a LOT (the two requests at one moment are in the browser test).
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select public.take_stage((tests.stage('j3', 1)).id);

select is(
  tests.failure(
    tests.complete((tests.stage('j3', 1)).id, 'k4', jsonb_build_array(tests.item('w1', '4.501')))
  ),
  '{"error": "lot_stock_too_low", "material": "Vosak", "lot": "W1", "remaining": 4.5, "unit": "g"}'::jsonb,
  'one thousandth more than what is left is refused'
);
select lives_ok(
  tests.complete((tests.stage('j3', 1)).id, 'k4', jsonb_build_array(tests.item('w1', '4.5'))),
  'exactly what is left can be used'
);
select is((tests.lot('w1')).remaining_qty, 0::numeric, 'the LOT is empty');
select is((tests.job('j3')).status::text, 'done', 'the job with one stage is done');

-- The owner completes a stage with material too, and the entry names the owner.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(
  tests.failure(
    tests.complete((tests.stage('j4', 1)).id, 'k5', jsonb_build_array(tests.item('w1', '0.001')))
  ),
  '{"error": "lot_stock_too_low", "material": "Vosak", "lot": "W1", "remaining": 0, "unit": "g"}'::jsonb,
  'nothing can be taken from an empty LOT, not by the owner either'
);
select is((tests.lot('w1')).remaining_qty, 0::numeric, 'the empty LOT stays at zero');
select lives_ok(
  tests.complete((tests.stage('j4', 1)).id, 'k5', jsonb_build_array(tests.item('l100', '6'))),
  'the owner completes a stage and records material'
);
select is(
  (select employee_id from tests.tx('l100', 'consumption', -6)),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'the consumption names the owner'
);
select is((tests.lot('l100')).remaining_qty, 144::numeric, 'and stock is reduced');

reset role;
select throws_ok(
  format('update public.material_lots set remaining_qty = -1 where id = %L', tests.id('w1')),
  '23514', null, 'the table itself refuses a quantity below zero'
);

-- A material that was taken out of use.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
update public.materials set is_active = false where id = tests.id('akrilat');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage((tests.stage('j5', 1)).id);
select is(
  tests.failure(
    tests.complete((tests.stage('j5', 1)).id, 'k6', jsonb_build_array(tests.item('a1', '1')))
  ),
  '{"error": "material_not_active", "material": "Akrilat"}'::jsonb,
  'a material out of use cannot be used'
);
select is(
  tests.failure(
    format('select * from public.receive_material(%L, %L, 1)', tests.id('akrilat'), 'A2')
  ),
  '{"error": "material_not_active", "material": "Akrilat"}'::jsonb,
  'nor received'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
update public.materials set is_active = true where id = tests.id('akrilat');

-- SRS 12.4: the owner is told once, when a use takes the material below its minimum.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');

select lives_ok(
  tests.complete(
    (tests.stage('j5', 1)).id, 'k6', jsonb_build_array(tests.item('a1', '1')),
    '00000000-0000-0000-0000-0000000000a2'
  ),
  'Ana uses 1 ml of 12 and keeps the next stage'
);
select is(tests.notices('material_low_stock', 'akrilat'), 0::bigint, '11 ml of a minimum of 10: no notice');
select lives_ok(
  tests.complete((tests.stage('j5', 2)).id, 'k7', jsonb_build_array(tests.item('a1', '2'))),
  'she uses 2 ml more'
);
select is(tests.notices('material_low_stock', 'akrilat'), 1::bigint, '9 ml: the owner is told');

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select public.take_stage((tests.stage('j6', 1)).id);
select lives_ok(
  tests.complete(
    (tests.stage('j6', 1)).id, 'k8',
    jsonb_build_array(tests.item('a1', '1'), tests.item('a1', '0.5'))
  ),
  'Boris uses the same LOT in two rows'
);
select is((tests.lot('a1')).remaining_qty, 7.5::numeric, 'both rows are taken');
select is(
  tests.notices('material_low_stock', 'akrilat'), 1::bigint,
  'already below the minimum: the owner is not told again'
);

-- An explicit "no material was used".
select public.take_stage((tests.stage('j7', 1)).id);
select lives_ok(
  tests.complete((tests.stage('j7', 1)).id, 'k9', jsonb_build_array(tests.item('r1', '8'))),
  'Boris uses 8 g of a LOT of 10'
);
select public.take_stage((tests.stage('j2', 2)).id);
select lives_ok(
  tests.complete((tests.stage('j2', 2)).id, 'k10', '[]'::jsonb),
  'an empty list is the explicit "no material was used"'
);
select is(
  (select count(*) from public.inventory_transactions t
   where t.stage_id = (tests.stage('j2', 2)).id),
  0::bigint, 'and records nothing'
);

-- ---------------------------------------------------------------------------------------
-- What a job's materials cost (D24)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select results_eq(
  format(
    'select material_name, unit, lot_number, quantity, unit_cost, cost, total_cost, is_complete
     from public.job_material_costs(%L)', tests.id('j1')
  ),
  $$values
    ('Cirkon disk', 'g', 'L-100', 10::numeric, 2.5::numeric, 25::numeric, 25::numeric, false),
    ('Vosak', 'g', 'W1', 0.5::numeric, null::numeric, null::numeric, 25::numeric, false)$$,
  'D24: a LOT without a price has no cost, and the total is marked incomplete, not zero'
);

-- The owner writes what the employee's LOT cost; that is also its review.
select throws_ok(
  format('select public.set_lot_cost(%L, 3)', tests.id('l100')),
  'P0001', 'lot_cost_from_purchases', 'the cost of a LOT that was bought comes from its purchases'
);
select throws_ok(
  format('select public.set_lot_cost(%L, -1)', tests.id('w1')),
  'P0001', 'price_invalid', 'a cost is not below zero'
);
select throws_ok(
  format('select public.set_lot_cost(%L, 0.12345)', tests.id('w1')),
  'P0001', 'price_invalid', 'four decimals at most'
);
select throws_ok(
  format('select public.set_lot_cost(%L, 1)', gen_random_uuid()),
  'P0001', 'lot_not_found', 'a LOT that does not exist'
);
select lives_ok(
  format('select public.set_lot_cost(%L, 0.1234, %L)', tests.id('w1'), ' Dobavljač Tri '),
  'the owner enters the cost and the supplier of the employee''s LOT'
);
select results_eq(
  $$select supplier, unit_cost, from_purchases from tests.cost('w1')$$,
  $$values ('Dobavljač Tri', 0.1234::numeric, false)$$,
  'the cost is stored as typed'
);
select is((tests.lot('w1')).needs_review, false, 'and the LOT no longer waits for review');
select is(tests.audited('lot.cost_set', tests.id('w1')), 1::bigint, 'the entry is audited');
select results_eq(
  format(
    'select lot_number, cost, total_cost, is_complete from public.job_material_costs(%L)',
    tests.id('j1')
  ),
  $$values ('L-100', 25::numeric, 25.06::numeric, true), ('W1', 0.06::numeric, 25.06::numeric, true)$$,
  'the cost of the job is complete now: 25,00 + 0,06'
);
select is(
  (select count(*) from public.job_material_costs(tests.id('j2'))), 2::bigint,
  'a job with two LOTs has two lines'
);
select is(
  (select count(*) from public.job_material_costs(tests.id('j8'))), 0::bigint,
  'a job that used nothing has none'
);

-- ---------------------------------------------------------------------------------------
-- "Ispravi stanje": an adjustment with a reason
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format('select public.adjust_stock(%L, 144, %L)', tests.id('l100'), 'Inventura'),
  'P0001', 'stock_unchanged', 'the quantity that is already there is not a correction'
);
select throws_ok(
  format('select public.adjust_stock(%L, 140, %L)', tests.id('l100'), '   '),
  'P0001', 'reason_required', 'a correction needs a reason'
);
select throws_ok(
  format('select public.adjust_stock(%L, 140.0005, %L)', tests.id('l100'), 'Inventura'),
  'P0001', 'quantity_invalid', 'three decimals at most'
);
select throws_ok(
  format('select public.adjust_stock(%L, -2, %L)', tests.id('l100'), 'Inventura'),
  'P0001', 'stock_would_be_negative', 'below zero only when the owner says so'
);
select throws_ok(
  format('select public.adjust_stock(%L, 1, %L)', gen_random_uuid(), 'Inventura'),
  'P0001', 'lot_not_found', 'a LOT that does not exist'
);
select lives_ok(
  format('select public.adjust_stock(%L, 134, %L)', tests.id('l100'), ' Inventura: rasuto '),
  'the owner writes what is really on the shelf'
);
select is((tests.lot('l100')).remaining_qty, 134::numeric, 'the LOT holds the new quantity');
select results_eq(
  $$select type::text, quantity_change, reason, job_id from tests.tx('l100', 'adjustment', -10)$$,
  $$values ('adjustment', -10::numeric, 'Inventura: rasuto', null::uuid)$$,
  'the history holds the difference and the reason'
);
select lives_ok(
  format('select public.adjust_stock(%L, -2, %L, true)', tests.id('t1'), 'Izdano prije unosa'),
  'the owner takes a LOT below zero, explicitly'
);
select results_eq(
  $$select remaining_qty, negative_allowed from tests.lot('t1')$$,
  $$values (-2::numeric, true)$$,
  'the LOT is below zero and marked as allowed'
);
select lives_ok(
  format('select public.adjust_stock(%L, 1, %L)', tests.id('t1'), 'Stigla pošiljka'),
  'and back above zero'
);
select results_eq(
  $$select remaining_qty, negative_allowed from tests.lot('t1')$$,
  $$values (1::numeric, false)$$,
  'the permission ends when the quantity is not negative any more'
);
select is(tests.audited('stock.adjusted') > 0, true, 'adjustments are audited');

-- ---------------------------------------------------------------------------------------
-- "Storniraj": a reversal, not an edit
-- ---------------------------------------------------------------------------------------

insert into tests.ids
select 'c_j1', id from tests.tx('l100', 'consumption', -10)
union all
select 'adj', id from tests.tx('l100', 'adjustment', -10)
union all
select 'rec2', id from tests.tx('l100', 'receipt', 50)
union all
select 'rec_r1', id from tests.tx('r1', 'receipt', 10);

select throws_ok(
  format('select public.reverse_inventory_transaction(%L, %L)', tests.id('c_j1'), ''),
  'P0001', 'reason_required', 'a reversal needs a reason'
);
select throws_ok(
  format('select public.reverse_inventory_transaction(%L, %L)', gen_random_uuid(), 'Pogreška'),
  'P0001', 'transaction_not_found', 'an entry that does not exist'
);
select lives_ok(
  format(
    'select public.reverse_inventory_transaction(%L, %L)', tests.id('c_j1'), 'Krivi LOT'
  ),
  'the owner reverses a wrong consumption'
);
select is((tests.lot('l100')).remaining_qty, 144::numeric, 'the quantity is back on the shelf');
select results_eq(
  $$select type::text, quantity_change, reason, reverses_id, job_id, stage_id, employee_id
    from tests.tx('l100', 'reversal', 10)$$,
  format(
    $$values ('reversal', 10::numeric, 'Krivi LOT', %L::uuid, %L::uuid, %L::uuid, %L::uuid)$$,
    tests.id('c_j1'), tests.id('j1'), (tests.stage('j1', 1)).id,
    '00000000-0000-0000-0000-0000000000a2'
  ),
  'a new entry with the opposite quantity points at the one it takes back'
);
select is(
  (select quantity_change from public.inventory_transactions where id = tests.id('c_j1')),
  -10::numeric, 'the wrong entry itself is as it was'
);
select results_eq(
  $$select details, visible_to_employees, visible_to_dentist
    from tests.event('j1', 'material.reversed')$$,
  $$values ('{"stage": "Priprema"}'::jsonb, true, false)$$,
  'the job''s history names the stage, never the material; a dentist does not see it'
);
select throws_ok(
  format(
    'select public.reverse_inventory_transaction(%L, %L)', tests.id('c_j1'), 'Još jednom'
  ),
  'P0001', 'transaction_already_reversed', 'an entry is reversed once'
);
select throws_ok(
  format(
    'select public.reverse_inventory_transaction(%L, %L)',
    (select id from tests.tx('l100', 'reversal', 10)), 'Predomislio sam se'
  ),
  'P0001', 'transaction_not_reversible', 'a reversal is not reversed'
);
select is((tests.lot('l100')).remaining_qty, 144::numeric, 'the refused reversals changed nothing');
select results_eq(
  format(
    'select lot_number, quantity, total_cost from public.job_material_costs(%L)', tests.id('j1')
  ),
  $$values ('W1', 0.5::numeric, 0.06::numeric)$$,
  'the cost of the job no longer counts what was reversed'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select materials from public.my_activity() where stage_id = (tests.stage('j1', 1)).id),
  jsonb_build_array(
    jsonb_build_object('material', 'Vosak', 'lot', 'W1', 'quantity', 0.5, 'unit', 'g')
  ),
  'my activity leaves the reversed entry out'
);

-- The right entry after the wrong one: the owner adds what the stage really used.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  format(
    'select public.add_stage_material(%L, %L, 4)', (tests.stage('j8', 1)).id, tests.id('l100')
  ),
  'P0001', 'stage_not_completed', 'material is added only to a completed stage'
);
select throws_ok(
  format('select public.add_stage_material(%L, %L, 4)', gen_random_uuid(), tests.id('l100')),
  'P0001', 'stage_not_found', 'a stage that does not exist'
);
select is(
  tests.failure(
    format(
      'select public.add_stage_material(%L, %L, 2.001)', (tests.stage('j1', 1)).id, tests.id('t1')
    )
  ),
  '{"error": "lot_stock_too_low", "material": "Cirkon disk", "lot": "T1", "remaining": 1, "unit": "g"}'::jsonb,
  'the owner cannot take more than is left either'
);
select lives_ok(
  format(
    'select public.add_stage_material(%L, %L, 4)', (tests.stage('j1', 1)).id, tests.id('l100')
  ),
  'the owner adds 4 g to the completed stage'
);
select is((tests.lot('l100')).remaining_qty, 140::numeric, 'stock is reduced');
select results_eq(
  $$select job_id, stage_id, employee_id from tests.tx('l100', 'consumption', -4)$$,
  format(
    $$values (%L::uuid, %L::uuid, %L::uuid)$$,
    tests.id('j1'), (tests.stage('j1', 1)).id, '00000000-0000-0000-0000-0000000000a1'
  ),
  'the entry names the job, the stage and the owner'
);
select results_eq(
  $$select details, visible_to_employees, visible_to_dentist from tests.event('j1', 'material.added')$$,
  $$values ('{"stage": "Priprema"}'::jsonb, true, false)$$,
  'the job''s history says material was added to the stage'
);

-- An adjustment is reversed like any other entry.
select lives_ok(
  format('select public.reverse_inventory_transaction(%L, %L)', tests.id('adj'), 'Krivo izbrojano'),
  'the owner reverses an adjustment'
);
select is((tests.lot('l100')).remaining_qty, 150::numeric, 'the 10 g are back');

-- A receipt is reversed: quantity and received go back, and the cost is averaged again.
select lives_ok(
  format('select public.reverse_inventory_transaction(%L, %L)', tests.id('rec2'), 'Vraćeno dobavljaču'),
  'the owner reverses the second purchase'
);
select results_eq(
  $$select received_qty, remaining_qty from tests.lot('l100')$$,
  $$values (110::numeric, 100::numeric)$$,
  'what was received and what is left are both 50 less'
);
select results_eq(
  $$select supplier, unit_cost, from_purchases from tests.cost('l100')$$,
  $$values ('Dobavljač Jedan', 2::numeric, true)$$,
  'the unit cost is that of the purchase that still counts'
);
select results_eq(
  format(
    'select lot_number, cost, total_cost, is_complete from public.job_material_costs(%L)',
    tests.id('j1')
  ),
  $$values ('L-100', 8::numeric, 8.06::numeric, true), ('W1', 0.06::numeric, 8.06::numeric, true)$$,
  'the cost of a job follows the corrected price: 4 x 2,00 + 0,06'
);
select is(
  (select count(*) from public.material_purchases where lot_id = tests.id('l100')), 2::bigint,
  'the reversed purchase is still on record'
);

-- Reversing a receipt of which part was used: only with the owner's explicit permission.
select throws_ok(
  format('select public.reverse_inventory_transaction(%L, %L)', tests.id('rec_r1'), 'Krivi unos'),
  'P0001', 'stock_would_be_negative', '8 of the 10 g were used: the receipt cannot simply be taken back'
);
select is((tests.lot('r1')).remaining_qty, 2::numeric, 'the LOT is as it was');
select lives_ok(
  format(
    'select public.reverse_inventory_transaction(%L, %L, true)', tests.id('rec_r1'), 'Krivi unos'
  ),
  'with the permission it is'
);
select results_eq(
  $$select received_qty, remaining_qty, negative_allowed from tests.lot('r1')$$,
  $$values (0::numeric, -8::numeric, true)$$,
  'the LOT is 8 g below zero, and marked as allowed'
);
select results_eq(
  $$select unit_cost, from_purchases from tests.cost('r1')$$,
  $$values (null::numeric, false)$$,
  'no purchase counts any more: the LOT has no price'
);
select results_eq(
  format(
    'select quantity, cost, total_cost, is_complete from public.job_material_costs(%L)',
    tests.id('j7')
  ),
  $$values (8::numeric, null::numeric, 0::numeric, false)$$,
  'D24: the job that used it shows an incomplete cost'
);
select lives_ok(
  format('select public.set_lot_cost(%L, 4)', tests.id('r1')),
  'the owner may type the cost of a LOT whose purchases were all reversed'
);
select lives_ok(
  format('select public.adjust_stock(%L, 0, %L)', tests.id('r1'), 'Poravnanje'),
  'and sets the LOT to zero'
);
select results_eq(
  $$select remaining_qty, negative_allowed from tests.lot('r1')$$,
  $$values (0::numeric, false)$$,
  'the LOT is at zero and the permission is gone'
);
select is(tests.audited('stock.reversed') > 0, true, 'reversals are audited');

-- The owner corrects a LOT's date.
select lives_ok(
  format('select public.update_lot(%L, %L)', tests.id('x1'), current_date + 30),
  'the owner corrects an expiry date; the exception ends when it is not ticked'
);
select results_eq(
  $$select expiry_date, expired_use_allowed from tests.lot('x1')$$,
  $$values (current_date + 30, false)$$,
  'date and exception are stored'
);
select throws_ok(
  format('select public.update_lot(%L)', gen_random_uuid()),
  'P0001', 'lot_not_found', 'a LOT that does not exist'
);

-- ---------------------------------------------------------------------------------------
-- Documents of a purchase
-- ---------------------------------------------------------------------------------------

select throws_ok(
  format(
    'select * from public.start_purchase_document(%L, %L, 1000)', gen_random_uuid(), 'racun.pdf'
  ),
  'P0001', 'purchase_not_found', 'a document belongs to a purchase that exists'
);
select throws_ok(
  format(
    'select * from public.start_purchase_document(%L, %L, 1000)', tests.id('p1'), 'mapa/racun.pdf'
  ),
  'P0001', 'file_name_invalid', 'a name holds no path'
);
select throws_ok(
  format(
    'select * from public.start_purchase_document(%L, %L, 1000)', tests.id('p1'), 'racun.exe'
  ),
  'P0001', 'document_type_not_allowed', 'only documents and pictures'
);
select throws_ok(
  format('select * from public.start_purchase_document(%L, %L, 0)', tests.id('p1'), 'racun.pdf'),
  'P0001', 'file_empty', 'an empty file is refused'
);
select throws_ok(
  format(
    'select * from public.start_purchase_document(%L, %L, 20971521)', tests.id('p1'), 'racun.pdf'
  ),
  'P0001', 'document_too_large', 'over 20 MB is refused'
);

insert into tests.ids
select v.label, d.document_id
from (values ('d1', 'Račun 12.PDF'), ('d2', 'otpremnica.jpg'), ('d3', 'stari.png'), ('d4', 'izgubljen.png'))
  as v (label, name),
  lateral public.start_purchase_document(tests.id('p1'), v.name, 1000) as d;

select results_eq(
  $$select status::text, original_name, extension, bucket,
           storage_path = 'purchases/' || purchase_id || '/' || id
    from tests.document('d1')$$,
  $$values ('pending', 'Račun 12.PDF', 'pdf', 'documents', true)$$,
  'a started document waits, at a path made of ids only'
);
select throws_ok(
  format('select public.finish_purchase_document(%L)', tests.id('d1')),
  'P0001', 'upload_incomplete', 'it cannot be confirmed before the bytes arrive'
);

reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', (tests.document(v.label)).storage_path, '{"size": 1234}'
from (values ('d1'), ('d3')) as v (label);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select lives_ok(
  format('select public.finish_purchase_document(%L)', tests.id('d1')),
  'with the bytes in place the document is confirmed'
);
select results_eq(
  $$select status::text, size_bytes, completed_at is not null from tests.document('d1')$$,
  $$values ('ready', 1234::bigint, true)$$,
  'it is ready, with the size that was really stored'
);
select lives_ok(
  format('select public.finish_purchase_document(%L)', tests.id('d1')),
  'confirming twice is not an error'
);
select lives_ok(
  format('select public.cancel_purchase_document(%L)', tests.id('d2')),
  'the owner gives up on an upload'
);
select is((tests.document('d2')).id, null, 'the pending record is gone');
select lives_ok(
  format('select public.cancel_purchase_document(%L)', tests.id('d1')),
  'giving up on a finished document does nothing'
);
select is((tests.document('d1')).status::text, 'ready', 'it is still there');

-- Tidying: when the next upload starts, a pending document older than a day is kept if
-- its bytes arrived, and removed if they did not.
reset role;
update public.purchase_documents set created_at = now() - interval '25 hours'
where id in (tests.id('d3'), tests.id('d4'));
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format(
    'select * from public.start_purchase_document(%L, %L, 500)', tests.id('p1'), 'novi.pdf'
  ),
  'the owner starts another upload'
);
reset role;

select is((tests.document('d3')).status::text, 'ready', 'clean-up: bytes arrived, the document is kept');
select is((tests.document('d4')).id, null, 'clean-up: no bytes, the record is removed');

-- ---------------------------------------------------------------------------------------
-- "Done when": for every LOT, the sum of its transactions equals what is left
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.material_lots), 6::bigint, 'six LOTs were made in this file'
);
select is(
  (select count(*)
   from public.material_lots l
   where l.remaining_qty is distinct from (
     select coalesce(sum(t.quantity_change), 0)
     from public.inventory_transactions t
     where t.lot_id = l.id
   )),
  0::bigint, 'for every LOT the sum of its transactions equals the remaining quantity'
);
select is(
  (select count(*)
   from public.material_lots l
   where l.received_qty is distinct from (
     select coalesce(sum(t.quantity_change), 0)
     from public.inventory_transactions t
     where t.lot_id = l.id
       and (t.type = 'receipt'
            or (t.type = 'reversal' and exists (
              select 1 from public.inventory_transactions o
              where o.id = t.reverses_id and o.type = 'receipt'
            )))
   )),
  0::bigint, 'and what was received is the sum of the receipts that were not taken back'
);
select is(
  (select count(*) from public.material_lots l where l.remaining_qty < 0), 0::bigint,
  'no LOT is below zero at the end'
);
select is(
  (select count(*) from public.inventory_transactions t
   where t.type = 'consumption'
     and (t.job_id is null or t.stage_id is null or t.employee_id is null)),
  0::bigint, 'every consumption names its job, its stage and who used the material'
);

select * from finish();

rollback;
