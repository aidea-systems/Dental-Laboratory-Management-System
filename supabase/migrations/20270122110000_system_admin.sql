-- The system administrator (2026-12-31). Whoever runs the platform, not somebody of a
-- laboratory: "Create admin profile that is able to create accounts and manage all
-- accounts"; "they cannot register themselves I will do it as System Admin".
--
-- What the role is, as the platform's owner chose it:
--   * accounts only: it reads the accounts, the clinics with their dentists and the
--     invitations, and nothing else: no job, patient, file, price or message;
--   * it makes an account with an invitation link, as the owner of a laboratory does (the
--     person chooses the password; nobody else ever knows it). It may invite a
--     laboratory's owner too, which nobody else can;
--   * the owner of a laboratory keeps inviting and deactivating the laboratory's own
--     people, as before.
--
-- An administrator is made by `npm run setup:admin` (the server's key) and by nothing
-- else: it cannot be invited, and it signs in in two steps like an owner. An owner does
-- not see administrators at all: they are nobody of the laboratory.

-- ---------------------------------------------------------------------------------------
-- 1. Who the caller is
-- ---------------------------------------------------------------------------------------

-- The second step is asked of the administrator as of the owner (the demo's visitor is
-- still left out: 20270121100000_second_step_on.sql).
create or replace function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.status = 'active'
    and (
      p.role not in ('owner', 'admin')
      or not private.second_step_required()
      or private.second_step_passed()
      or p.view_only
    )
$$;

comment on function private.active_role() is
  'The role of the caller: active accounts only; for an owner and an administrator only after the second step when that is required, except the demo''s view-only visitor.';

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.active_role() = 'admin', false) $$;

comment on function private.is_admin() is 'Whether the caller is an active system administrator.';

-- Used by policies, like private.is_owner().
revoke all on function private.is_admin() from public, anon, authenticated, service_role;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. What the administrator reads: accounts, clinics, dentists, invitations
-- ---------------------------------------------------------------------------------------

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using ((select private.is_admin()));
create policy clinics_select_admin on public.clinics
  for select to authenticated
  using ((select private.is_admin()));
create policy dentists_select_admin on public.dentists
  for select to authenticated
  using ((select private.is_admin()));
create policy invitations_select_admin on public.invitations
  for select to authenticated
  using ((select private.is_admin()));

-- A dentist's account needs a clinic to belong to, so the administrator can add one (its
-- name, its kind and its contact details: the columns already granted). Changing a
-- clinic stays the owner's.
create policy clinics_insert_admin on public.clinics
  for insert to authenticated
  with check ((select private.is_admin()));

-- An owner reads the accounts of the laboratory and of its clinics, not the platform's
-- administrators, and not an invitation that makes an owner (it is the administrator's).
drop policy profiles_select_owner on public.profiles;
create policy profiles_select_owner on public.profiles
  for select to authenticated
  using ((select private.is_owner()) and role <> 'admin');

drop policy invitations_select_owner on public.invitations;
create policy invitations_select_owner on public.invitations
  for select to authenticated
  using ((select private.is_owner()) and role <> 'owner');

-- An owner can be invited now (by the administrator: create_invitation decides); an
-- administrator never can.
alter table public.invitations drop constraint invitations_role_not_owner;
alter table public.invitations
  add constraint invitations_role_not_admin check (role <> 'admin');

-- ---------------------------------------------------------------------------------------
-- 3. What the administrator does: the functions of accounts, opened to it
-- ---------------------------------------------------------------------------------------

-- Each function below is the one of 20261227120000_accounts_roles_clinics.sql with its
-- door widened from "the owner" to "the owner or the administrator", and with what an
-- owner may not do to an owner's or an administrator's account said in so many words.

create or replace function public.approve_dentist(
  p_profile_id uuid,
  p_clinic_id uuid default null,
  p_new_clinic_name text default null,
  p_dentist_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_clinic_id uuid := p_clinic_id;
  v_clinic_name text := nullif(btrim(coalesce(p_new_clinic_name, '')), '');
  v_dentist_id uuid;
begin
  if not (private.is_owner() or private.is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_profile_id for update;
  if not found or v_profile.role <> 'dentist' or v_profile.status not in ('pending', 'rejected') then
    raise exception 'profile_not_pending';
  end if;

  if (v_clinic_id is null) = (v_clinic_name is null) then
    raise exception 'clinic_required';
  end if;

  perform private.set_audit_action('dentist.approved');

  if v_clinic_id is null then
    insert into public.clinics (name) values (left(v_clinic_name, 160)) returning id into v_clinic_id;
  elsif not exists (select 1 from public.clinics c where c.id = v_clinic_id and c.is_active) then
    raise exception 'clinic_not_found';
  end if;

  if p_dentist_id is not null then
    update public.dentists d
    set profile_id = p_profile_id,
        email = coalesce(d.email, v_profile.email),
        phone = coalesce(d.phone, v_profile.phone)
    where d.id = p_dentist_id and d.clinic_id = v_clinic_id and d.profile_id is null and d.is_active
    returning d.id into v_dentist_id;
    if v_dentist_id is null then
      raise exception 'dentist_not_linkable';
    end if;
  else
    insert into public.dentists (clinic_id, full_name, email, phone, profile_id)
    values (v_clinic_id, v_profile.full_name, v_profile.email, v_profile.phone, p_profile_id)
    returning id into v_dentist_id;
  end if;

  update public.profiles set status = 'active' where id = p_profile_id;
  perform private.notify(p_profile_id, 'account_approved', '{}'::jsonb);

  perform private.set_audit_action('');
  return v_dentist_id;
end
$$;

create or replace function public.reject_dentist(p_profile_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not (private.is_owner() or private.is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('dentist.rejected');

  update public.profiles
  set status = 'rejected'
  where id = p_profile_id and role = 'dentist' and status = 'pending';
  if not found then
    raise exception 'profile_not_pending';
  end if;

  perform private.set_audit_action('');
end
$$;

-- Deactivates or reactivates somebody else's account. An owner: everybody of the
-- laboratory but an owner, as before. The administrator: everybody but an administrator,
-- an owner included. Nobody the own account, and nobody the demo's visitor.
create or replace function public.set_user_active(p_profile_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_admin boolean := private.is_admin();
begin
  if not (private.is_owner() or v_admin) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_active is null then
    raise exception 'value_required';
  end if;
  if p_profile_id = (select auth.uid()) then
    raise exception 'cannot_change_self';
  end if;

  select * into v_profile from public.profiles where id = p_profile_id for update;
  -- An owner does not see an administrator; nobody manages the demo's visitor.
  if not found or v_profile.view_only or (v_profile.role = 'admin' and not v_admin) then
    raise exception 'profile_not_found';
  end if;
  if v_profile.role = 'admin' then
    raise exception 'cannot_change_admin';
  end if;
  if v_profile.role = 'owner' and not v_admin then
    raise exception 'cannot_change_owner';
  end if;

  if p_active then
    if v_profile.status = 'active' then
      return;
    end if;
    if v_profile.status <> 'deactivated' then
      raise exception 'profile_not_deactivated';
    end if;
    perform private.set_audit_action('user.reactivated');
    update public.profiles set status = 'active' where id = p_profile_id;
  else
    if v_profile.status = 'deactivated' then
      return;
    end if;
    if v_profile.status <> 'active' then
      raise exception 'profile_not_active';
    end if;
    perform private.set_audit_action('user.deactivated');
    update public.profiles set status = 'deactivated' where id = p_profile_id;
  end if;

  perform private.set_audit_action('');
end
$$;

-- An invitation. The owner invites an employee, an accountant or a dentist; the
-- administrator those and an owner. Nobody invites an administrator.
create or replace function public.create_invitation(
  p_email text,
  p_role public.user_role,
  p_full_name text,
  p_token_hash text,
  p_clinic_id uuid default null,
  p_dentist_id uuid default null,
  p_phone text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_admin boolean := private.is_admin();
  v_id uuid;
begin
  if not (private.is_owner() or v_admin) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'email_invalid';
  end if;
  if p_role is null or p_role = 'admin' or (p_role = 'owner' and not v_admin) then
    raise exception 'role_not_allowed';
  end if;
  if v_name = '' or char_length(v_name) > 120 then
    raise exception 'name_required';
  end if;
  if char_length(v_phone) > 40 then
    raise exception 'phone_invalid';
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'token_invalid';
  end if;
  if exists (select 1 from public.profiles p where lower(p.email) = v_email) then
    raise exception 'email_taken';
  end if;

  if p_role = 'dentist' then
    if p_clinic_id is null then
      raise exception 'clinic_required';
    end if;
    if not exists (select 1 from public.clinics c where c.id = p_clinic_id and c.is_active) then
      raise exception 'clinic_not_found';
    end if;
    if p_dentist_id is not null and not exists (
      select 1
      from public.dentists d
      where d.id = p_dentist_id and d.clinic_id = p_clinic_id and d.profile_id is null and d.is_active
    ) then
      raise exception 'dentist_not_linkable';
    end if;
  elsif p_clinic_id is not null or p_dentist_id is not null then
    raise exception 'clinic_not_allowed';
  end if;

  -- One open invitation per address: a new one closes the earlier ones. An owner's new
  -- invitation does not close one that makes an owner: that one is the administrator's,
  -- and the owner is told the address is taken.
  if not v_admin and exists (
    select 1 from public.invitations i
    where lower(i.email) = v_email and i.role = 'owner'
      and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  ) then
    raise exception 'email_taken';
  end if;

  perform private.set_audit_action('invitation.created');

  update public.invitations i
  set revoked_at = now()
  where lower(i.email) = v_email and i.used_at is null and i.revoked_at is null;

  insert into public.invitations
    (email, role, full_name, phone, clinic_id, dentist_id, token_hash, expires_at)
  values (
    v_email, p_role, v_name, v_phone, p_clinic_id, p_dentist_id, p_token_hash,
    now() + make_interval(days => private.setting_int('invitation_valid_days', 7))
  )
  returning id into v_id;

  perform private.set_audit_action('');
  return v_id;
end
$$;

-- A fresh link, or none any more. An invitation that makes an owner is the
-- administrator's alone: an owner with a new link to it could hand out owner accounts.
create or replace function public.renew_invitation(p_invitation_id uuid, p_token_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin boolean := private.is_admin();
begin
  if not (private.is_owner() or v_admin) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'token_invalid';
  end if;

  perform private.set_audit_action('invitation.renewed');

  update public.invitations i
  set token_hash = p_token_hash,
      expires_at = now() + make_interval(days => private.setting_int('invitation_valid_days', 7))
  where i.id = p_invitation_id and i.used_at is null and i.revoked_at is null
    and (v_admin or i.role <> 'owner');
  if not found then
    raise exception 'invitation_closed';
  end if;

  perform private.set_audit_action('');
end
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin boolean := private.is_admin();
begin
  if not (private.is_owner() or v_admin) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invitation.revoked');

  update public.invitations i
  set revoked_at = now()
  where i.id = p_invitation_id and i.used_at is null and i.revoked_at is null
    and (v_admin or i.role <> 'owner');
  if not found then
    raise exception 'invitation_closed';
  end if;

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Making an administrator (`npm run setup:admin`, the server's key)
-- ---------------------------------------------------------------------------------------

-- Turns a login that was just made into an administrator, as `bootstrap_owner` turns one
-- into the owner. SECURITY INVOKER on purpose, like the other functions of the server's
-- key: it has no rights of its own. There may be more than one administrator.
create function public.bootstrap_admin(p_user_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.set_audit_action('admin.created');

  update public.profiles
  set role = 'admin', status = 'active', requested_clinic_name = null
  where id = p_user_id and status = 'pending';
  if not found then
    raise exception 'profile_not_found';
  end if;

  perform private.set_audit_action('');
end
$$;

revoke execute on function public.bootstrap_admin(uuid) from public, anon, authenticated;
grant execute on function public.bootstrap_admin(uuid) to service_role;
