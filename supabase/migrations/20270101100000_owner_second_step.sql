-- Phase 10, part 1: the owner's second step (SRS 22.1, "Owner two-factor authentication").
--
-- "The owner cannot reach any data without the second factor" (BUILD_PHASES Phase 10),
-- and "enforced on the server". The rule is put where every other rule of access already
-- is: in the one function that says who the caller is.
--
-- Supabase Auth writes into every access token how the session was proved: `aal1` after a
-- password (or a link from an e-mail), `aal2` once a code from an authenticator app was
-- accepted. The token is signed, so the claim cannot be edited by the person holding it.
--
-- From here on an owner whose session is `aal1` has NO role as far as the database is
-- concerned: exactly like an account that is pending or deactivated. Every policy and
-- every function asks `private.active_role()` (through `is_owner`, `is_active`,
-- `has_role`), so nothing else has to change, and nothing can be forgotten: the owner's
-- password alone opens the owner's own account row (the application needs it to know
-- whom it is talking to) and nothing more. The permission audit tries it on every table,
-- function and bucket.
--
-- An owner who has not set up a second factor yet is in the same position: the only thing
-- that account can do is set one up. There is no switch that turns the rule off.
--
-- The other roles are not asked for a second step (the phase asks it of the owner). Their
-- tokens carry `aal1` and they work as before.

create function private.second_step_passed() returns boolean
language sql stable set search_path = ''
as $$ select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2' $$;

comment on function private.second_step_passed() is
  'True when the session has passed a second factor (the aal claim of the signed token).';

create or replace function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
    and (p.role <> 'owner' or private.second_step_passed())
$$;

comment on function private.active_role() is
  'The role of the caller: active accounts only, and for the owner only after the second step.';

-- Called inside private.active_role() (a definer function), never by a policy directly.
revoke all on function private.second_step_passed() from public, anon, authenticated, service_role;
