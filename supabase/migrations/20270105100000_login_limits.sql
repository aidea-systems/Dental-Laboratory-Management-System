-- Phase 10: login rate limits.
--
-- BUILD_PHASES Phase 10: "login rate limits".
--
-- The sign-in form is sent to the application's server, which asks Supabase Auth. Auth's
-- own limits therefore count the server's address, not the visitor's. This table counts
-- attempts per account and per visitor, and two functions say whether another try may be
-- made and record how a try went. Only the server's secret key reaches any of it: a
-- visitor who is not signed in can neither read the counter nor write to it.
--
-- What is stored: no e-mail address, no network address, no password. `subject` is the
-- SHA-256 of what was typed as the account (or of the account's id, for a code of the
-- second step) and `origin` the SHA-256 of the visitor's address. Rows older than a day
-- are removed whenever a new one is written.
--
-- The limits, in a window of 15 minutes, counting failures only:
--   * 5 for one account from one address (a success from that address starts it again),
--   * 20 from one address, whatever the account,
--   * 50 for one account, whatever the address (guessing from many addresses).
-- The last one means that somebody who knows the owner's e-mail address and has many
-- addresses can keep the owner from signing in for a while. That is the price of the
-- limit; the password and the second step are untouched by it.

create table public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  -- 'password': a sign-in. 'code': a code of the second step. 'email': a request that
  -- makes the system send an e-mail (a password reset, a registration).
  kind text not null constraint login_attempts_kind check (kind in ('password', 'code', 'email')),
  subject text not null constraint login_attempts_subject check (subject ~ '^[0-9a-f]{64}$'),
  origin text not null constraint login_attempts_origin check (origin ~ '^[0-9a-f]{64}$'),
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index login_attempts_subject_idx on public.login_attempts (kind, subject, created_at desc);
create index login_attempts_origin_idx on public.login_attempts (kind, origin, created_at desc);
create index login_attempts_created_idx on public.login_attempts (created_at);

comment on table public.login_attempts is
  'Attempts to sign in, hashed, for one day. Read and written by the server only.';

-- Row Level Security with no policy at all: nobody reads or writes it through the API,
-- the owner included. There is nothing in it for a person.
alter table public.login_attempts enable row level security;
revoke all on table public.login_attempts from public, anon, authenticated;

create function private.login_window() returns interval
language sql immutable set search_path = ''
as $$ select interval '15 minutes' $$;

-- How long until a list of failures (newest first) no longer reaches a limit: the seconds
-- until the oldest of the newest `p_limit` leaves the window. 0 when under the limit.
create function private.login_wait_for(p_failures timestamptz[], p_limit integer) returns integer
language sql stable set search_path = ''
as $$
  select case
    when coalesce(array_length(p_failures, 1), 0) >= p_limit then
      greatest(
        1,
        ceil(extract(epoch from (p_failures[p_limit] + private.login_window() - now())))::integer
      )
    else 0
  end
$$;

-- May this account be tried from this address now? The seconds to wait; 0 means yes.
create function public.login_wait(p_kind text, p_subject text, p_origin text) returns integer
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_since timestamptz := now() - private.login_window();
  v_pair_since timestamptz;
  v_pair timestamptz[];
  v_origin timestamptz[];
  v_subject timestamptz[];
begin
  if p_kind is null or p_subject is null or p_origin is null then
    raise exception 'value_required';
  end if;

  -- A success from this address starts the count for this account again.
  select greatest(v_since, coalesce(max(a.created_at), v_since)) into v_pair_since
  from public.login_attempts a
  where a.kind = p_kind and a.subject = p_subject and a.origin = p_origin and a.succeeded;

  select array_agg(a.created_at order by a.created_at desc) into v_pair
  from public.login_attempts a
  where a.kind = p_kind and a.subject = p_subject and a.origin = p_origin
    and not a.succeeded and a.created_at > v_pair_since;

  select array_agg(a.created_at order by a.created_at desc) into v_origin
  from public.login_attempts a
  where a.kind = p_kind and a.origin = p_origin and not a.succeeded and a.created_at > v_since;

  select array_agg(a.created_at order by a.created_at desc) into v_subject
  from public.login_attempts a
  where a.kind = p_kind and a.subject = p_subject and not a.succeeded and a.created_at > v_since;

  return greatest(
    private.login_wait_for(v_pair, 5),
    private.login_wait_for(v_origin, 20),
    private.login_wait_for(v_subject, 50)
  );
end
$$;

-- How a try went. Also tidies: nothing older than a day is kept.
create function public.record_login_attempt(
  p_kind text,
  p_subject text,
  p_origin text,
  p_succeeded boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_succeeded is null then
    raise exception 'value_required';
  end if;
  insert into public.login_attempts (kind, subject, origin, succeeded)
  values (p_kind, p_subject, p_origin, p_succeeded);
  delete from public.login_attempts a where a.created_at < now() - interval '1 day';
end
$$;

revoke all on function
  private.login_window(),
  private.login_wait_for(timestamptz[], integer)
from public, anon, authenticated, service_role;

-- The server only (BUILD_PHASES 4.1: functions that only the server may call are granted
-- to service_role alone).
revoke all on function
  public.login_wait(text, text, text),
  public.record_login_attempt(text, text, text, boolean)
from public, anon, authenticated, service_role;
grant execute on function
  public.login_wait(text, text, text),
  public.record_login_attempt(text, text, text, boolean)
to service_role;
