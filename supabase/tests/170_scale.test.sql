-- Phase 8, "Done when": lists and search stay fast with 5,000 generated jobs.
--
-- 5,000 invented jobs (4,000 archived, 600 finished, 400 in production) with their
-- patients, 15,000 stages, 4,600 deliveries and 2,000 uses of a LOT. Each call the screens
-- make is run three times and the fastest run has to stay under the limit below. The limit
-- is generous on purpose: the test must not fail on a slow machine, only when a list has
-- become slow in kind (a second or more). The measured times are in PROGRESS.md.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.

begin;

select plan(19);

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

-- The limit for one call, in milliseconds.
create function tests.limit_ms() returns numeric
language sql immutable
as $$ select 500::numeric $$;

create table tests.timings (name text primary key, ms numeric not null);
grant all on tests.timings to anon, authenticated, service_role;

-- Runs a statement three times; the fastest run in milliseconds.
create function tests.fastest(p_name text, p_sql text) returns numeric
language plpgsql
as $$
declare
  v_start timestamptz;
  v_ms numeric;
  v_best numeric;
begin
  for v_run in 1..3 loop
    v_start := clock_timestamp();
    execute p_sql;
    v_ms := extract(epoch from clock_timestamp() - v_start) * 1000;
    v_best := least(coalesce(v_best, v_ms), v_ms);
  end loop;
  insert into tests.timings values (p_name, round(v_best, 1));
  return v_best;
end
$$;

create function tests.job_id(p_number integer) returns uuid
language sql immutable
as $$ select ('00000000-0000-4000-8000-' || lpad(to_hex(p_number), 12, '0'))::uuid $$;

-- ---------------------------------------------------------------------------------------
-- People, clinics, catalogue
-- ---------------------------------------------------------------------------------------

-- a1 the owner, b1..b5 employees, a4 a dentist of the first clinic.
insert into auth.users (id, email, raw_user_meta_data)
select
  ('00000000-0000-0000-0000-0000000000' || v.code)::uuid, v.code || '@lab.test',
  jsonb_build_object('full_name', v.full_name)
from (values
  ('a1', 'Vlasnik Test'), ('a4', 'Doktor Test'), ('b1', 'Ana Test'), ('b2', 'Boris Test'),
  ('b3', 'Cvita Test'), ('b4', 'Dino Test'), ('b5', 'Ema Test')
) as v (code, full_name);

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id::text like '00000000-0000-0000-0000-0000000000b_';
update public.profiles set status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a4';

insert into public.clinics (id, name, is_active)
select
  ('00000000-0000-0000-0000-00000000c0' || lpad(n::text, 2, '0'))::uuid,
  'Ordinacija ' || (array['Šarić', 'Čović', 'Đurić', 'Žužić', 'Horvat'])[1 + n % 5] || ' ' || n,
  true
from generate_series(1, 20) n;

-- Two dentists per clinic; the first one of the first clinic has an account.
insert into public.dentists (id, clinic_id, full_name, profile_id)
select
  ('00000000-0000-0000-0000-00000000d' || lpad(n::text, 3, '0'))::uuid,
  ('00000000-0000-0000-0000-00000000c0' || lpad((1 + (n - 1) / 2)::text, 2, '0'))::uuid,
  'dr. ' || (array['Kovačević', 'Babić', 'Marić', 'Jurić', 'Novak', 'Šimić', 'Ćosić'])[1 + n % 7]
    || ' ' || n,
  case when n = 1 then '00000000-0000-0000-0000-0000000000a4'::uuid end
from generate_series(1, 40) n;

insert into public.work_types (id, name, is_active)
select
  ('00000000-0000-0000-0000-00000000e0' || lpad(n::text, 2, '0'))::uuid,
  (array['Krunica', 'Most', 'Udlaga', 'Proteza', 'Ljuskica', 'Inlay', 'Nadogradnja', 'Šablona'])[n],
  true
from generate_series(1, 8) n;

-- ---------------------------------------------------------------------------------------
-- 5,000 jobs
-- ---------------------------------------------------------------------------------------

-- 1..4000 archived, 4001..4600 finished (the first 400 of them delivered), 4601..5000 in
-- production. Received over the last three years; the jobs in production are due between
-- ten days ago and thirty days from now.
insert into public.jobs (
  id, number, clinic_id, dentist_id, work_type_id, description, received_date, expected_date,
  priority, status, current_stage_name, completed_at, archived_at, created_at
)
select
  tests.job_id(n),
  'JOB-' || lpad(n::text, 4, '0'),
  d.clinic_id,
  d.id,
  ('00000000-0000-0000-0000-00000000e0' || lpad((1 + n % 8)::text, 2, '0'))::uuid,
  (array['Most 14-16', 'Krunica na implantatu', 'Gornja totalna proteza', 'Udlaga za bruksizam'])
    [1 + n % 4] || ', rad ' || n,
  (now() - make_interval(days => (5000 - n) / 5 + 3))::date,
  case
    when n > 4600 then (now() at time zone 'Europe/Zagreb')::date + (n % 41 - 10)
    when n % 3 = 0 then (now() - make_interval(days => (5000 - n) / 5))::date
  end,
  (array['normal', 'normal', 'normal', 'high', 'urgent'])[1 + n % 5]::public.job_priority,
  case when n > 4600 then 'started' else 'done' end::public.job_status,
  case when n > 4600
    then (array['Modelacija', 'Glodanje', 'Sinteriranje', 'Završna obrada', 'Kontrola'])[1 + n % 5]
  end,
  case when n <= 4600 then now() - make_interval(days => (5000 - n) / 5) end,
  case when n <= 4000 then now() - make_interval(days => (4000 - n) / 5) end,
  now() - make_interval(days => (5000 - n) / 5 + 3)
from generate_series(1, 5000) n
join public.dentists d
  on d.id = ('00000000-0000-0000-0000-00000000d' || lpad((1 + n % 40)::text, 3, '0'))::uuid;

insert into public.job_patient_data (job_id, patient_name, patient_reference)
select
  tests.job_id(n),
  (array['Živković', 'Šarić', 'Čović', 'Đurić', 'Horvat', 'Kovačević', 'Babić', 'Marić', 'Jurić',
         'Novak'])[1 + n % 10]
    || ' ' || (array['Ana', 'Boris', 'Cvita', 'Dino', 'Ema', 'Filip', 'Gita'])[1 + n % 7],
  'K-' || n
from generate_series(1, 5000) n;

-- Three stages each. A finished job has all three completed; a job in production has the
-- first completed, the second with an employee or waiting to be taken, the third pending.
insert into public.job_stages (
  job_id, sequence, name, status, assignee_id, started_at, completed_at, completed_by
)
select
  tests.job_id(n),
  s.sequence,
  case
    when s.sequence = 2 and n > 4600
      then (array['Modelacija', 'Glodanje', 'Sinteriranje', 'Završna obrada', 'Kontrola'])[1 + n % 5]
    else (array['Priprema', 'Izrada', 'Dorada'])[s.sequence]
  end,
  (case
    when n <= 4600 or s.sequence = 1 then 'completed'
    when s.sequence = 3 then 'pending'
    when n % 4 = 0 then 'available'
    else 'in_progress'
  end)::public.stage_status,
  case
    when n > 4600 and s.sequence = 2 and n % 4 <> 0
      then ('00000000-0000-0000-0000-0000000000b' || (1 + n % 5))::uuid
  end,
  case when n <= 4600 or s.sequence <= 2 then now() - interval '1 day' end,
  case when n <= 4600 or s.sequence = 1 then now() - interval '1 day' end,
  case when n <= 4600 or s.sequence = 1
    then ('00000000-0000-0000-0000-0000000000b' || (1 + n % 5))::uuid
  end
from generate_series(1, 5000) n
cross join (values (1), (2), (3)) as s (sequence);

insert into public.deliveries (job_id, clinic_id, method, status, delivered_at, confirmed_by)
select
  j.id, j.clinic_id,
  (array['collection', 'owner_delivery', 'courier'])[1 + n % 3]::public.delivery_method,
  case when n <= 4400 then 'delivered' else 'completed' end::public.delivery_status,
  case when n <= 4400 then j.completed_at + interval '1 day' end,
  case when n <= 4400 then '00000000-0000-0000-0000-0000000000a1'::uuid end
from generate_series(1, 4600) n
join public.jobs j on j.id = tests.job_id(n);

-- Twenty LOTs of five materials, received through the real functions; 2,000 jobs used one.
create table tests.materials (n integer primary key, material_id uuid not null);
create table tests.lots (n integer primary key, lot_id uuid not null);
grant all on tests.materials, tests.lots to authenticated;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
insert into tests.materials
select n, public.create_material('Materijal ' || n, 'g') from generate_series(1, 5) n;
insert into tests.lots
select
  g.n,
  (select r.received_lot_id
   from public.receive_material(
     m.material_id, 'LOT-ŠĆ-' || lpad(g.n::text, 3, '0'), 1000, null, 'Dobavljač Test', 2,
     current_date - 1
   ) r)
from generate_series(1, 20) as g (n)
join tests.materials m on m.n = 1 + g.n % 5;
reset role;

insert into public.inventory_transactions (
  lot_id, material_id, type, quantity_change, job_id, stage_id, employee_id
)
select l.id, l.material_id, 'consumption', -0.5, s.job_id, s.id, s.completed_by
from generate_series(1, 5000) as g (n)
join public.job_stages s on s.job_id = tests.job_id(g.n) and s.sequence = 1
join tests.lots t on t.n = 1 + g.n % 20
join public.material_lots l on l.id = t.lot_id
where g.n % 5 in (0, 1);

analyze;

select is(
  (select array[
    (select count(*) from public.jobs),
    (select count(*) from public.jobs where archived_at is not null),
    (select count(*) from public.jobs where status = 'started'),
    (select count(*) from public.job_stages),
    (select count(*) from public.deliveries),
    (select count(*) from public.inventory_transactions where type = 'consumption')
  ]),
  array[5000, 4000, 400, 15000, 4600, 2000]::bigint[],
  'fixture: 5,000 jobs, 4,000 of them archived and 400 in production, with stages, deliveries and LOTs'
);

-- ---------------------------------------------------------------------------------------
-- The owner's screens
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select cmp_ok(
  tests.fastest('list', 'select * from public.owner_jobs()'), '<', tests.limit_ms(),
  'the list of jobs, first page'
);
select cmp_ok(
  tests.fastest('list page 9', 'select * from public.owner_jobs(p_offset => 400)'),
  '<', tests.limit_ms(), 'a later page of the list'
);
select cmp_ok(
  tests.fastest(
    'search patient', $$select * from public.owner_jobs(p_scope => 'all', p_query => 'zivkovic ana')$$
  ),
  '<', tests.limit_ms(), 'search by a patient''s name without its marks, over all 5,000'
);
select is(
  (select total from public.owner_jobs(p_scope => 'all', p_query => 'zivkovic ana', p_limit => 1)),
  (select count(*) from public.job_patient_data where patient_name = 'Živković Ana'),
  'and it finds every one of them'
);
select cmp_ok(
  tests.fastest(
    'search reference', $$select * from public.owner_jobs(p_scope => 'all', p_query => 'k-4321')$$
  ),
  '<', tests.limit_ms(), 'search by a patient reference'
);
select cmp_ok(
  tests.fastest(
    'search lot', $$select * from public.owner_jobs(p_scope => 'all', p_query => 'lot-sc-007')$$
  ),
  '<', tests.limit_ms(), 'search by a LOT number'
);
select is(
  (select total from public.owner_jobs(p_scope => 'all', p_query => 'lot-sc-007', p_limit => 1)),
  250::bigint, 'which finds the 250 jobs that used it'
);
select cmp_ok(
  tests.fastest(
    'search nothing',
    $$select * from public.owner_jobs(p_scope => 'all', p_query => 'nema toga nigdje')$$
  ),
  '<', tests.limit_ms(), 'a search that finds nothing (it has to look at everything)'
);
select cmp_ok(
  tests.fastest(
    'search date',
    format(
      $$select * from public.owner_jobs(p_scope => 'all', p_query => %L)$$,
      to_char(now() - interval '100 days', 'DD.MM.YYYY.')
    )
  ),
  '<', tests.limit_ms(), 'search by a date'
);
select cmp_ok(
  tests.fastest(
    'archive',
    $$select * from public.owner_jobs(
        p_scope => 'archived', p_sort => 'archived', p_descending => true, p_offset => 3950)$$
  ),
  '<', tests.limit_ms(), 'the last page of the archive, newest first'
);
select cmp_ok(
  tests.fastest(
    'sorted by clinic',
    $$select * from public.owner_jobs(p_scope => 'all', p_sort => 'clinic', p_offset => 2500)$$
  ),
  '<', tests.limit_ms(), 'everything sorted by clinic, a page in the middle'
);
select cmp_ok(
  tests.fastest(
    'boards',
    $$select * from public.owner_jobs(
        p_statuses => array['started', 'correction']::public.job_status[], p_limit => 500)$$
  ),
  '<', tests.limit_ms(), 'the boards: every job in production'
);
select cmp_ok(
  tests.fastest(
    'calendar',
    format(
      'select * from public.owner_jobs(p_deadline_from => %L, p_deadline_to => %L, p_limit => 500)',
      date_trunc('month', now())::date, (date_trunc('month', now()) + interval '1 month')::date
    )
  ),
  '<', tests.limit_ms(), 'the calendar: a month of deadlines'
);
select cmp_ok(
  tests.fastest('dashboard', 'select public.owner_dashboard()'), '<', tests.limit_ms(),
  'the dashboard'
);
select cmp_ok(
  tests.fastest('deadline check', 'select public.run_deadline_check()'), '<', tests.limit_ms(),
  'the daily deadline check'
);

-- ---------------------------------------------------------------------------------------
-- The other roles' lists
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000b1');
select cmp_ok(
  tests.fastest(
    'employee lists',
    $$select j.id, j.number, s.id
      from public.jobs j
      join public.job_stages s on s.job_id = j.id
      where s.status in ('available', 'in_progress')
      order by j.priority desc, j.deadline nulls last
      limit 200$$
  ),
  '<', tests.limit_ms(), 'an employee''s lists: the stages to take and the ones in work'
);
select is(
  (select count(*) from public.jobs), 400::bigint,
  'and of the 5,000 an employee sees the 400 in production'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select cmp_ok(
  tests.fastest(
    'dentist list',
    'select id, number, status from public.jobs order by created_at desc limit 200'
  ),
  '<', tests.limit_ms(), 'a dentist''s list of the clinic''s jobs'
);

select * from finish();
rollback;
