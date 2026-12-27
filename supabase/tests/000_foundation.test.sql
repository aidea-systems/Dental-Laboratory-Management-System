-- Standing guards that every later phase must keep passing.
-- Run with: npm run test:db

begin;

select plan(4);

-- BUILD_PHASES 3.3: "today", "overdue" and "this month" are calculated in Europe/Zagreb.
select is(
  (timestamptz '2026-12-27 23:30:00+00' at time zone 'Europe/Zagreb')::date,
  date '2026-12-28',
  'Europe/Zagreb is one hour ahead of UTC in winter'
);

select is(
  (timestamptz '2026-06-30 22:30:00+00' at time zone 'Europe/Zagreb')::date,
  date '2026-07-01',
  'Europe/Zagreb is two hours ahead of UTC in summer'
);

-- BUILD_PHASES 1.1 rule 5: every new table gets Row Level Security in the same migration.
select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
    order by 1
  $$,
  'every table in the public schema has Row Level Security enabled'
);

-- BUILD_PHASES 4.1: security definer functions are never executable by anon or public.
select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and (
        has_function_privilege('anon', p.oid, 'execute')
        or has_function_privilege('public', p.oid, 'execute')
      )
    order by 1
  $$,
  'no security definer function in public is executable by anon or public'
);

select * from finish();

rollback;
