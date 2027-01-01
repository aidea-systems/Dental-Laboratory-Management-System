-- The people of a clinic sign in in two steps as well.
--
-- The owner, 2027-01-01: "clinic people should also have authenticator". Until now the
-- second step (BUILD_PHASES Phase 10) was the owner's and the system administrator's. A
-- clinic's account reads its patients' names, scans and photographs and what the clinic
-- owes at every laboratory it works with, so a password alone is no longer enough for
-- it either. A partner laboratory's contact person is such an account too.
--
-- How it is enforced is unchanged: a session that has only the password has no role in
-- the database, so every policy and every function refuses it without knowing why. For
-- a dentist three helpers say who is asking, and each now looks at the session:
--
--   private.active_role()        the role, for every policy and function that asks
--   private.current_clinic_id()  the clinic of the signed-in dentist
--   private.current_dentist_id() the dentist record of the signed-in account
--
-- The employee and the accountant keep signing in with the password alone.
--
-- IMPORTANT for whoever applies this to a project that is in use: apply it together
-- with the application's code that sends a dentist to /dva-koraka. Without that code a
-- dentist signs in, is asked for nothing and sees empty pages.

create or replace function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
    and (
      p.role not in ('owner', 'admin', 'dentist')
      or not private.second_step_required()
      or private.second_step_passed()
      or p.view_only
    )
$$;

comment on function private.active_role() is
  'The role of the caller: active accounts only; for an owner, an administrator and a dentist only after the second step when that is required, except the view-only visitor of the demo.';

create or replace function private.current_clinic_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.clinic_id
  from public.dentists d
  join public.profiles p on p.id = d.profile_id
  where d.profile_id = (select auth.uid())
    and d.is_active
    and p.status = 'active'
    and p.role = 'dentist'
    and (not private.second_step_required() or private.second_step_passed())
$$;

comment on function private.current_clinic_id() is
  'The clinic of the signed-in dentist, or null: also null before the second step when that is required.';

create or replace function private.current_dentist_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.id
  from public.dentists d
  join public.profiles p on p.id = d.profile_id
  where d.profile_id = (select auth.uid())
    and d.is_active
    and p.status = 'active'
    and p.role = 'dentist'
    and (not private.second_step_required() or private.second_step_passed())
$$;

comment on function private.current_dentist_id() is
  'The dentist record of the signed-in account, or null: also null before the second step when that is required.';

comment on function private.second_step_required() is
  'Whether an owner, an administrator and a dentist must pass the second step before having a role. On.';
