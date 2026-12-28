-- Phase 10: login rate limits. The counter of attempts and the two functions that only
-- the server may call.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(27);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.session(p_user uuid) returns void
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

-- A hash of the right shape for a name: what the server would send.
create function tests.h(p_text text) returns text
language sql immutable
as $$ select encode(sha256(convert_to(p_text, 'UTF8')), 'hex') $$;

-- Failures written straight into the table, some time ago.
create function tests.failed(p_subject text, p_origin text, p_count integer, p_ago interval)
returns void
language sql security definer
as $$
  insert into public.login_attempts (kind, subject, origin, succeeded, created_at)
  select 'password', tests.h(p_subject), tests.h(p_origin), false, now() - p_ago
  from generate_series(1, p_count)
$$;

create function tests.wait(p_subject text, p_origin text, p_kind text default 'password')
returns integer
language sql
as $$ select public.login_wait(p_kind, tests.h(p_subject), tests.h(p_origin)) $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Proba"}');
update public.profiles set role = 'owner', status = 'active'
where id = '00000000-0000-0000-0000-0000000000a1';

-- ---------------------------------------------------------------------------------------
-- Only the server
-- ---------------------------------------------------------------------------------------

set local role anon;
select is(
  tests.outcome(format($$select public.login_wait('password', %L, %L)$$, tests.h('a'), tests.h('1'))),
  '42501 permission denied for function login_wait', 'a visitor cannot ask the counter'
);
select is(
  tests.outcome(format(
    $$select public.record_login_attempt('password', %L, %L, true)$$, tests.h('a'), tests.h('1')
  )),
  '42501 permission denied for function record_login_attempt', 'nor write a success into it'
);
select is(
  tests.outcome($$select count(*) from public.login_attempts$$),
  '42501 permission denied for table login_attempts', 'nor read the table'
);
reset role;
select tests.session('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.outcome(format($$select public.login_wait('password', %L, %L)$$, tests.h('a'), tests.h('1'))),
  '42501 permission denied for function login_wait', 'the owner cannot ask it either'
);
select is(
  tests.outcome(format(
    $$select public.record_login_attempt('password', %L, %L, true)$$, tests.h('a'), tests.h('1')
  )),
  '42501 permission denied for function record_login_attempt',
  'nor clear a count by writing a success'
);
select is(
  tests.outcome($$select count(*) from public.login_attempts$$),
  '42501 permission denied for table login_attempts', 'nor read who tried'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- One account from one address: five failures
-- ---------------------------------------------------------------------------------------

set local role service_role;
select is(tests.wait('ana', 'address 1'), 0, 'nobody has tried: no wait');
select lives_ok(
  format($$select public.record_login_attempt('password', %L, %L, false)$$, tests.h('ana'), tests.h('address 1')),
  'the server records a failure'
);
reset role;
select tests.failed('ana', 'address 1', 3, interval '1 minute');
set local role service_role;
select is(tests.wait('ana', 'address 1'), 0, 'four failures: still no wait');
reset role;
select tests.failed('ana', 'address 1', 1, interval '2 minutes');
set local role service_role;
select is(
  tests.wait('ana', 'address 1'), 13 * 60,
  'the fifth: wait until the oldest of the five is fifteen minutes old'
);
select is(tests.wait('ana', 'address 2'), 0, 'the same account from another address may try');
select is(tests.wait('iva', 'address 1'), 0, 'another account from the same address may try');
select is(tests.wait('ana', 'address 1', 'code'), 0, 'a code of the second step is counted on its own');

-- A success from that address starts the count again.
reset role;
insert into public.login_attempts (kind, subject, origin, succeeded, created_at)
values ('password', tests.h('ana'), tests.h('address 1'), true, now() - interval '30 seconds');
set local role service_role;
select is(tests.wait('ana', 'address 1'), 0, 'after a success from the address the count starts again');
reset role;
-- (The failure the server recorded above carries this moment's time, after the success.)
select tests.failed('ana', 'address 1', 3, interval '10 seconds');
set local role service_role;
select is(tests.wait('ana', 'address 1'), 0, 'four failures after the success: no wait');

-- Old failures no longer count.
reset role;
select tests.failed('mia', 'address 3', 9, interval '16 minutes');
set local role service_role;
select is(tests.wait('mia', 'address 3'), 0, 'failures older than fifteen minutes are forgotten');

-- ---------------------------------------------------------------------------------------
-- One address, many accounts: twenty failures
-- ---------------------------------------------------------------------------------------

reset role;
insert into public.login_attempts (kind, subject, origin, succeeded, created_at)
select 'password', tests.h('account ' || n), tests.h('address 4'), false, now() - interval '5 minutes'
from generate_series(1, 19) as n;
set local role service_role;
select is(tests.wait('account 1', 'address 4'), 0, 'nineteen failures from one address: no wait');
reset role;
select tests.failed('account 20', 'address 4', 1, interval '5 minutes');
set local role service_role;
select is(
  tests.wait('somebody new', 'address 4'), 10 * 60,
  'the twentieth: the address waits, also for an account it has not tried'
);
select is(tests.wait('account 1', 'address 5'), 0, 'the accounts themselves are free elsewhere');

-- ---------------------------------------------------------------------------------------
-- One account, many addresses: fifty failures
-- ---------------------------------------------------------------------------------------

reset role;
insert into public.login_attempts (kind, subject, origin, succeeded, created_at)
select 'password', tests.h('owner'), tests.h('bot ' || n), false, now() - interval '1 minute'
from generate_series(1, 49) as n;
set local role service_role;
select is(tests.wait('owner', 'home'), 0, 'forty-nine failures from forty-nine addresses: no wait');
reset role;
select tests.failed('owner', 'bot 50', 1, interval '1 minute');
set local role service_role;
select is(
  tests.wait('owner', 'home'), 14 * 60, 'the fiftieth: the account waits, from every address'
);

-- ---------------------------------------------------------------------------------------
-- What is kept, and for how long
-- ---------------------------------------------------------------------------------------

select is(
  tests.outcome(format(
    $$select public.record_login_attempt('password', 'ana@lab.test', %L, false)$$, tests.h('1')
  )) || ' / ' || tests.outcome(format(
    $$select public.record_login_attempt('password', %L, '203.0.113.7', false)$$, tests.h('a')
  )),
  '23514 new row for relation "login_attempts" violates check constraint "login_attempts_subject" / 23514 new row for relation "login_attempts" violates check constraint "login_attempts_origin"',
  'an e-mail or a network address written out is refused: the table holds hashes only'
);
select is(
  tests.outcome(format($$select public.record_login_attempt('guess', %L, %L, false)$$, tests.h('a'), tests.h('1'))),
  '23514 new row for relation "login_attempts" violates check constraint "login_attempts_kind"',
  'so is a kind that does not exist'
);
select is(
  tests.outcome(format($$select public.login_wait('password', null, %L)$$, tests.h('1'))),
  'P0001 value_required', 'and a question without an account'
);

reset role;
insert into public.login_attempts (kind, subject, origin, succeeded, created_at)
values ('password', tests.h('old'), tests.h('old'), false, now() - interval '2 days');
set local role service_role;
select public.record_login_attempt('password', tests.h('new'), tests.h('new'), true);
reset role;
select is(
  (select count(*) from public.login_attempts where subject = tests.h('old')), 0::bigint,
  'a row older than a day is removed when the next one is written'
);
select is(
  (select count(*) from public.login_attempts where subject !~ '^[0-9a-f]{64}$' or origin !~ '^[0-9a-f]{64}$'),
  0::bigint, 'nothing in the table is an address'
);
select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'login_attempts'),
  0::bigint, 'the table has Row Level Security and no policy: the API reaches none of it'
);

select * from finish();
rollback;
