-- Permissions of the obračun (20270116100000). BUILD_PHASES 4.8 has no row for it; the
-- owner's words of 2026-12-30 are the rule: the owner makes and reads it, the dentists of
-- its clinic see it (through a function, never the tables), the accountant and the
-- employees see nothing of it. Every table and every function as every role. Plain SQL
-- only (no psql commands): the file also runs through `npm run test:db:lite`. All data is
-- invented.

begin;

select plan(99);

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

-- a1 owner, a2 employee, a4 the dentist of clinic A, a5 the dentist of clinic B, a8 the
-- accountant, a9 a dentist who waits for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');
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

-- A job of clinic A for one invented patient, with a price of 100; `p_done` finishes it.
create function tests.job(p_label text, p_done boolean default true) returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_job(
    '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
    '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1',
    p_patient_name => 'Ivan Probni'
  );
  insert into tests.ids (label, id) values (p_label, v_id);
  if p_done then
    perform public.complete_stage(
      (select s.id from public.job_stages s where s.job_id = v_id and s.sequence = 1),
      'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
    );
  end if;
  perform public.set_job_price(v_id, 100);
end
$$;

-- The owner makes an obračun of two jobs of clinic A, one of them still in production;
-- three more jobs are free.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');
select tests.job('j1');
select tests.job('j2', false);
select tests.job('free1');
select tests.job('free2');
select tests.job('free3');
insert into tests.ids
select 'statement', public.create_statement(array[tests.id('j1'), tests.id('j2')], gen_random_uuid());
insert into tests.ids
select 'spare', public.create_statement(array[tests.id('free3')], gen_random_uuid());

reset role;
create table tests.tables (name text primary key);
insert into tests.tables values ('statements'), ('statement_jobs');
grant select on tests.tables to authenticated;

-- Every function of the owner's, called with what is really there. Each call is one the
-- owner could make at this point (the owner runs none of them here: they would change
-- what the others are asked about).
create table tests.calls (fn text primary key, sql text not null);
insert into tests.calls values
  ('create_statement',
   format('select public.create_statement(%L::uuid[], %L)', array[tests.id('free1')], gen_random_uuid())),
  ('add_statement_jobs',
   format('select public.add_statement_jobs(%L, %L::uuid[])', tests.id('statement'), array[tests.id('free2')])),
  ('remove_statement_job',
   format('select public.remove_statement_job(%L, %L)', tests.id('statement'), tests.id('j2'))),
  ('cancel_statement', format('select public.cancel_statement(%L)', tests.id('spare'))),
  ('create_invoice',
   format(
     'select public.create_invoice(%L, %L::uuid[], %L)',
     tests.id('statement'), array[tests.id('j1')], gen_random_uuid()
   )),
  ('statement_candidates',
   $$select * from public.statement_candidates('00000000-0000-0000-0000-0000000000c1')$$),
  ('owner_statements', 'select * from public.owner_statements()'),
  ('statement_detail', format('select * from public.statement_detail(%L)', tests.id('statement')));
grant select on tests.calls to authenticated;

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
  tests.code('select * from public.clinic_statements()'), 'not_allowed',
  'the owner is not a dentist: the clinic''s list refuses'
);
select is(
  (select count(*) from public.owner_statements()), 2::bigint, 'the owner''s list holds both'
);

-- ---------------------------------------------------------------------------------------
-- The accountant, an employee, a dentist of another clinic, a dentist who waits: nothing
-- ---------------------------------------------------------------------------------------

reset role;
create function tests.nothing(p_who text) returns setof text
language plpgsql
as $$
begin
  return query
    select is(tests.reads(t.name), 0::bigint, format('%s reads nothing of %s', p_who, t.name))
    from tests.tables t order by t.name;
  return query
    select is(tests.code(c.sql), 'not_allowed', format('%s is refused by %s', p_who, c.fn))
    from tests.calls c order by c.fn;
  return query
    select is(
      tests.code(format('insert into public.%I default values', t.name)),
      format('permission denied for table %s', t.name),
      format('%s cannot write %s', p_who, t.name)
    )
    from tests.tables t order by t.name;
  return query
    select is(
      (select count(*) from public.invoices i where i.statement_id is not null), 0::bigint,
      format('%s reads no invoice that names an obračun', p_who)
    );
end
$$;

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select tests.nothing('the accountant');
select is(
  tests.code('select * from public.clinic_statements()'), 'not_allowed',
  'the accountant is refused the clinic''s list'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select tests.nothing('an employee');
select is(
  tests.code('select * from public.clinic_statements()'), 'not_allowed',
  'an employee is refused the clinic''s list'
);
-- An employee reads the job in production itself, and nothing that says it is on an
-- obračun or what it costs.
select is((select count(*) from public.jobs j where j.id = tests.id('j2')), 1::bigint, 'an employee reads the job in production');
select is(
  (select count(*) from public.job_events e where e.type like 'finance.%'), 0::bigint,
  'and nothing in its history about an obračun'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select tests.nothing('the dentist of another clinic');
select is(
  (select count(*) from public.clinic_statements()), 0::bigint,
  'the dentist of another clinic gets an empty list'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select tests.nothing('a dentist who waits for approval');
select is(
  tests.code('select * from public.clinic_statements()'), 'not_allowed',
  'a dentist who waits for approval is refused the clinic''s list'
);

-- ---------------------------------------------------------------------------------------
-- The dentist of the clinic: the list, and nothing else
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select tests.nothing('the dentist of the clinic');
select is(
  (select count(*) || ' rows of ' || count(distinct s.statement_id) from public.clinic_statements() s),
  '3 rows of 2', 'the dentist of the clinic sees its two obračuni, a row per job'
);
select is(
  (select sum(s.price) from public.clinic_statements() s), 300.00,
  'with the prices of the clinic''s own jobs'
);
select is(
  (select count(*) from public.payments) + (select count(*) from public.payment_allocations)
    + (select count(*) from public.job_financials) + (select count(*) from public.clinic_prices),
  0::bigint, 'still no payment, allocation, price or price list in the tables'
);
select is(
  tests.code(format(
    'update public.jobs set description = %L where id = %L', 'x', tests.id('j1')
  )),
  'permission denied for table jobs', 'and a dentist changes nothing of a job on an obračun'
);

-- ---------------------------------------------------------------------------------------
-- Not signed in, and switched off
-- ---------------------------------------------------------------------------------------

reset role;
select is(
  (select count(*)
   from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in (
       'create_statement', 'add_statement_jobs', 'remove_statement_job', 'cancel_statement',
       'statement_candidates', 'owner_statements', 'statement_detail', 'clinic_statements',
       'create_invoice'
     )
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('service_role', p.oid, 'execute'))),
  0::bigint, 'a visitor who is not signed in can call none of the functions, nor can the server''s key'
);
select is(
  (select count(*) from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.table_name in ('statements', 'statement_jobs')
     and g.grantee in ('anon', 'authenticated') and g.privilege_type <> 'SELECT'),
  0::bigint, 'and nobody has a right to write the tables'
);
select is(
  (select count(*) from pg_policies p
   where p.schemaname = 'public' and p.tablename in ('statements', 'statement_jobs')
     -- The wall between laboratories (20270123100000) is restrictive: it only takes away.
     and p.permissive = 'PERMISSIVE'),
  2::bigint, 'each table has one policy that lets somebody in: the owner reads'
);

update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a4';
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.code('select * from public.clinic_statements()'), 'not_allowed',
  'a dentist whose account was switched off is refused the list'
);
reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a1';
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.reads(t.name), 0::bigint, format('an owner who was switched off reads nothing of %s', t.name))
from tests.tables t order by t.name;
select is(tests.code(c.sql), 'not_allowed', format('an owner who was switched off is refused by %s', c.fn))
from tests.calls c order by c.fn;

select * from finish();
rollback;
