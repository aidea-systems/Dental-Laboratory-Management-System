-- The owner's second step is switched off for the MVP (the owner's decision of 2026-12-29:
-- "remove 2FA, its not needed for MVP. Keep the code just remove functionality for now").
--
-- 20270101100000_owner_second_step.sql gave an owner whose session is `aal1` no role at all.
-- That rule stays, behind one switch: private.second_step_required(). While it says false,
-- the owner's password is enough, as it is for every other role. Nothing else changes:
-- pending and deactivated accounts still have no role.
--
-- To turn the second step on again: a new migration in which this function returns true,
-- together with OWNER_SECOND_STEP = true in lib/auth/second-step-switch.ts (a unit test
-- compares the two). The database tests of the second step switch it on inside their own
-- transaction, so the rule stays tested while it is off.

create function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select false $$;

comment on function private.second_step_required() is
  'Whether the owner must pass the second step before having a role. Off for the MVP.';

create or replace function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
    and (p.role <> 'owner' or not private.second_step_required() or private.second_step_passed())
$$;

comment on function private.active_role() is
  'The role of the caller: active accounts only, and for the owner only after the second step when that is required.';

-- Called inside private.active_role() (a definer function), never by a policy directly.
revoke all on function private.second_step_required() from public, anon, authenticated, service_role;
