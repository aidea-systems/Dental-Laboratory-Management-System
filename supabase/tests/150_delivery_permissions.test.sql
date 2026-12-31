-- Phase 8 permissions: deliveries, the deadline notices and every function of the phase,
-- for every role and account status (BUILD_PHASES 4.8), and what an employee still sees
-- of a job once it is finished (SRS 13.3). Plain SQL only (no psql commands): the file
-- also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(39);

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
  order by s.round desc
  limit 1
$$;

-- How many rows of a table the caller sees; -1 when the table itself is closed to them.
create function tests.rows_of(p_table text) returns bigint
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

-- What the caller sees of the two tables: deliveries, deadline notices.
create function tests.visible() returns bigint[]
language sql
as $$ select array[tests.rows_of('deliveries'), tests.rows_of('deadline_notices')] $$;

-- Tries to change or to remove rows as the caller: how many it changed. A write that Row
-- Level Security does not allow changes nothing and raises nothing; one that a grant does
-- not allow raises, and counts as nothing changed.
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

-- Every direct write to the two tables, tried by the caller: how many rows changed.
create function tests.written() returns bigint
language sql
as $$
  select
    tests.changed(format(
      $w$insert into public.deliveries (job_id, clinic_id, is_current)
         values (%L, '00000000-0000-0000-0000-0000000000c1', false)$w$, tests.id('live')
    ))
    + tests.changed($w$update public.deliveries set status = 'ready_for_collection'$w$)
    + tests.changed($w$update public.deliveries set method = 'courier'$w$)
    + tests.changed('delete from public.deliveries')
    + tests.changed(format(
      $w$insert into public.deadline_notices (job_id, kind, deadline)
         values (%L, 'overdue', current_date)$w$, tests.id('live')
    ))
    + tests.changed('delete from public.deadline_notices')
$$;

-- Every function of this phase, called by whoever is signed in. One row per function: its
-- name and how it was refused ('' when it was not). A refusal by a grant or by the
-- function's own role check is '42501'; anything else is the function's own code.
create function tests.refusals() returns table (name text, refused text)
language plpgsql
as $$
declare
  v_call record;
begin
  for v_call in
    select * from (values
      ('1 set_delivery_status',
       format($c$select public.set_delivery_status(%L, p_method => 'courier')$c$, tests.id('live'))),
      ('2 mark_delivered',
       format($c$select public.mark_delivered(%L, 'courier')$c$, tests.id('done b'))),
      ('3 archive_job', format('select public.archive_job(%L)', tests.id('done a'))),
      ('4 restore_job', format('select public.restore_job(%L)', tests.id('done a'))),
      ('5 set_deadline_warning_days', 'select public.set_deadline_warning_days(3)'),
      ('6 run_deadline_check', 'select public.run_deadline_check()'),
      ('7 owner_jobs', 'select count(*) from public.owner_jobs()'),
      ('8 owner_dashboard', 'select public.owner_dashboard()')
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

-- How many of the eight functions refused the caller for lack of permission.
create function tests.refused() returns bigint
language sql
as $$ select count(*) from tests.refusals() where refused = '42501' $$;

-- a1 owner, a2 Ana (employee), a7 an employee whose account was switched off, a4 the
-- dentist of clinic A, a5 the dentist of clinic B, a8 the accountant, a9 an account still
-- waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a7');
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

-- Clinic A: 'done a' (finished and delivered), 'live' (in production, due tomorrow, its
-- method already chosen). Clinic B: 'done b' (finished, not delivered).
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic::uuid, v.dentist::uuid, '00000000-0000-0000-0000-0000000000e1',
  '00000000-0000-0000-0000-0000000000f1',
  p_expected_date => (now() at time zone 'Europe/Zagreb')::date + 1, p_patient_name => $p$Pacijent Test$p$
)
from (values
  ('done a', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('live', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1'),
  ('done b', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2')
) as v (label, clinic, dentist);

-- Ana has the stage of 'live' and of 'done a'.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('live', 1));
select public.take_stage(tests.stage_id('done a', 1));

select is(
  (select array[
    (select count(*) from public.jobs),
    (select count(*) from public.job_stages),
    (select count(*) from public.job_events where job_id = tests.id('done a'))
  ]),
  array[3, 3, 2]::bigint[],
  'before: the employee sees the three jobs in production, their stages and their history'
);

select public.complete_stage(
  tests.stage_id('done a', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);

-- SRS 13.3 and the phase's "Done when": a finished job is gone for employees at once.
select is(
  (select array[
    (select count(*) from public.jobs where id = tests.id('done a')),
    (select count(*) from public.job_stages where job_id = tests.id('done a')),
    (select count(*) from public.job_events where job_id = tests.id('done a')),
    (select count(*) from public.jobs)
  ]),
  array[0, 0, 0, 2]::bigint[],
  'the moment the last stage is finished, the job, its stages and its history are gone for the employee'
);
select is(
  (select count(*) from public.job_names(array[tests.id('done a')])), 0::bigint,
  'and so are its names'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.complete_stage(
  tests.stage_id('done b', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.mark_delivered(tests.id('done a'), 'collection');
select public.set_delivery_status(tests.id('live'), p_method => 'owner_delivery');
select public.run_deadline_check();
reset role;

select is(
  (select array[
    (select count(*) from public.deliveries),
    (select count(*) from public.deadline_notices)
  ]),
  array[3, 1]::bigint[], 'fixture: three delivery records and one deadline notice'
);

-- ---------------------------------------------------------------------------------------
-- Who reads what (BUILD_PHASES 4.8)
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.visible(), array[3, -1]::bigint[],
  'owner: every delivery; the deadline notices are read by nobody');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.visible(), array[0, -1]::bigint[], 'employee: no delivery, no notices');

reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a7';
select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(tests.visible(), array[0, -1]::bigint[], 'employee without an account in use: nothing');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.visible(), array[2, -1]::bigint[], 'dentist of clinic A: the clinic''s two');
select is(
  (select count(*) from public.deliveries where clinic_id = '00000000-0000-0000-0000-0000000000c2'),
  0::bigint, 'and none of clinic B'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(tests.visible(), array[1, -1]::bigint[], 'dentist of clinic B: the clinic''s one');

select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.visible(), array[0, -1]::bigint[], 'accountant: nothing');

select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.visible(), array[0, -1]::bigint[], 'account waiting for approval: nothing');

select tests.login_role('anon');
select is(tests.visible(), array[-1, -1]::bigint[], 'not signed in: both tables are closed');

-- A dentist whose account is switched off loses the clinic's deliveries at once.
reset role;
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a5';
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(tests.visible(), array[0, -1]::bigint[], 'dentist whose account was switched off: nothing');
reset role;
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a5';

-- ---------------------------------------------------------------------------------------
-- Nobody writes the tables directly
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.written(), 0::bigint, 'owner: no direct write, only through the functions');
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.written(), 0::bigint, 'employee: no direct write');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.written(), 0::bigint, 'dentist: no direct write, also not to the clinic''s own');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.written(), 0::bigint, 'accountant: no direct write');
select tests.login_role('anon');
select is(tests.written(), 0::bigint, 'not signed in: no direct write');
select tests.login_role('service_role');
select is(tests.written(), 0::bigint, 'the server''s own key: no direct write either');

reset role;
select is(
  (select array[
    (select count(*) from public.deliveries),
    (select count(*) from public.deliveries where status = 'delivered'),
    (select count(*) from public.deadline_notices)
  ]),
  array[3, 1, 1]::bigint[], 'after all attempts the tables are as they were'
);

-- ---------------------------------------------------------------------------------------
-- The functions are the owner's
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.refused(), 8::bigint, 'employee: all eight functions refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select is(tests.refused(), 8::bigint, 'employee without an account in use: all refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.refused(), 8::bigint, 'dentist: all refuse, also for the clinic''s own jobs');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.refused(), 8::bigint, 'accountant: all refuse');
select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.refused(), 8::bigint, 'account waiting for approval: all refuse');
select tests.login_role('anon');
select is(tests.refused(), 8::bigint, 'not signed in: all refuse');
select tests.login_role('service_role');
select is(tests.refused(), 8::bigint, 'the server''s own key: all refuse; these are the owner''s');

reset role;
select is(
  (select array[
    (select count(*) from public.deliveries where status = 'delivered'),
    (select count(*) from public.jobs where archived_at is not null),
    (select count(*) from public.deadline_notices),
    (select (value #>> '{}')::bigint from public.settings where key = 'deadline_warning_days')
  ]),
  array[1, 0, 1, 2]::bigint[], 'none of the refused calls changed anything'
);

-- The owner's own account, once switched off, is refused like anyone else.
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a1';
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.refused(), 8::bigint, 'an owner whose account was switched off: all refuse');
select is(tests.visible(), array[0, -1]::bigint[], 'and sees no delivery');
reset role;
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select string_agg(name || '=' || refused, ', ' order by name) from tests.refusals()),
  '1 set_delivery_status=, 2 mark_delivered=, 3 archive_job=, 4 restore_job=, '
    || '5 set_deadline_warning_days=, 6 run_deadline_check=, 7 owner_jobs=, 8 owner_dashboard=',
  'owner: every function runs'
);
reset role;
select is(
  (select array[
    (select method::text from public.deliveries where job_id = tests.id('live')),
    (select status::text from public.deliveries where job_id = tests.id('done b')),
    (select (archived_at is null)::text from public.jobs where id = tests.id('done a')),
    (select value #>> '{}' from public.settings where key = 'deadline_warning_days')
  ]),
  array['courier', 'delivered', 'true', '3'],
  'and did what it says: the method, the delivery, archived and restored, the warning period'
);

-- ---------------------------------------------------------------------------------------
-- What the tables are made of
-- ---------------------------------------------------------------------------------------

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('deliveries', 'deadline_notices')
     and c.relrowsecurity),
  array['deadline_notices', 'deliveries'], 'both tables have Row Level Security on'
);
select is(
  (select array_agg(p.policyname::text || ' ' || p.cmd order by p.policyname)
   from pg_policies p where p.schemaname = 'public' and p.tablename = 'deliveries'
     -- The wall between laboratories (20270123100000) is restrictive: it only takes away.
     and p.permissive = 'PERMISSIVE'),
  array['deliveries_select_dentist SELECT', 'deliveries_select_owner SELECT'],
  'deliveries can only be read: by the owner and by the clinic'
);
select is(
  (select count(*) from pg_policies p
   where p.schemaname = 'public' and p.tablename = 'deadline_notices'
     and p.permissive = 'PERMISSIVE'),
  0::bigint, 'deadline_notices has no policy that lets anybody in'
);
select is(
  (select count(*) from information_schema.columns c
   where c.table_schema = 'public' and c.table_name in ('deliveries', 'deadline_notices')
     and c.column_name ~* 'price|cost|amount'),
  0::bigint, 'neither table holds an amount of money'
);
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in (
       'set_delivery_status', 'mark_delivered', 'archive_job', 'restore_job',
       'set_deadline_warning_days', 'run_deadline_check', 'owner_jobs', 'owner_dashboard'
     )
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('public', p.oid, 'execute'))),
  null::text[], 'no function of the phase can be called without signing in'
);
select is(
  (select count(*) from public.audit_log a
   where a.entity_type = 'deliveries' and a.action in ('job.delivered', 'delivery.changed')),
  5::bigint, 'the changes of a delivery are in the audit log under their own names'
);

select * from finish();
rollback;
