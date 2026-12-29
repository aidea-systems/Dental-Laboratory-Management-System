-- Phase 10: an export leaves a trace in the audit log, and only the owner can leave one.
--
-- What an export may hold is not tested here: an export reads the tables with the
-- reader's own session, and what each role reads is the subject of 900_permission_audit.

-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(9);

-- The owner's second step is switched off for the MVP (20270110100000_second_step_off.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.session(p_user uuid, p_aal text) returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

create function tests.outcome(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Proba"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racuni Proba"}');
update public.profiles set role = 'owner', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set role = 'accountant', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a8';

select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal2');
select is(
  tests.outcome($$select public.record_export('jobs', '{"scope": "archived", "patient": true, "rows": 12}'::jsonb)$$),
  'ok', 'the owner''s export is recorded'
);
select is(
  (select row(actor_id, entity_type, entity_id, before, after ->> 'scope', after ->> 'rows')::text
   from public.audit_log where action = 'export.jobs'),
  row('00000000-0000-0000-0000-0000000000a1'::uuid, 'export', null::uuid, null::jsonb, 'archived', '12')::text,
  'with who, what kind and which filters'
);
select ok(
  (select created_at from public.audit_log where action = 'export.jobs') is not null,
  'and when'
);
select is(
  tests.outcome($$select public.record_export('Jobs; drop')$$), 'P0001 value_required',
  'a kind that is not a plain word is refused'
);
select is(
  tests.outcome(format('select public.record_export(%L, %L::jsonb)', 'jobs', json_build_object('x', repeat('a', 5000)))),
  'P0001 value_required', 'so is a trace that is a document instead of a few filters'
);
select is(
  tests.outcome($$update public.audit_log set after = '{}' where action = 'export.jobs'$$),
  '42501 permission denied for table audit_log', 'the trace cannot be changed afterwards'
);

select tests.session('00000000-0000-0000-0000-0000000000a2', 'aal1');
select is(
  tests.outcome($$select public.record_export('jobs')$$), '42501 not_allowed',
  'an employee has no export to record'
);
select tests.session('00000000-0000-0000-0000-0000000000a8', 'aal1');
select is(
  tests.outcome($$select public.record_export('finance')$$), '42501 not_allowed',
  'nor the accountant'
);
select tests.session('00000000-0000-0000-0000-0000000000a1', 'aal1');
select is(
  tests.outcome($$select public.record_export('jobs')$$), '42501 not_allowed',
  'nor the owner before the second step'
);

select * from finish();
rollback;
