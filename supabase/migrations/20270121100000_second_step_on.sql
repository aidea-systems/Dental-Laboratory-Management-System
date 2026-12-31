-- The owner's second step is switched on again (the owner, 2026-12-31: "bring back 2FA",
-- before real users). It was off for the MVP since 20270110100000_second_step_off.sql.
--
-- From here an owner whose session is `aal1` (the password alone) has no role, so every
-- policy and every function refuses such a session without knowing about it, as in
-- 20270101100000_owner_second_step.sql. OWNER_SECOND_STEP in
-- lib/auth/second-step-switch.ts is true together with this (a unit test compares them).
--
-- One account is left out: the demo's visitor (profiles.view_only, 20270118100000). It is
-- one login that everybody who presses "Demo" shares, so nobody can hold its device, and
-- the second step protects what an owner can do: this account can do nothing. Every
-- request of it is read-only (public.before_request), whatever it signed in with, and
-- only the server's key can make such an account (make_demo_viewer). The mark cannot be
-- put on an account by anybody signed in: profiles has no update grant for the column.

create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

comment on function private.second_step_required() is
  'Whether the owner must pass the second step before having a role. On.';

create or replace function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
    and (
      p.role <> 'owner'
      or not private.second_step_required()
      or private.second_step_passed()
      or p.view_only
    )
$$;

comment on function private.active_role() is
  'The role of the caller: active accounts only; for the owner only after the second step when that is required, except the demo''s view-only visitor.';
