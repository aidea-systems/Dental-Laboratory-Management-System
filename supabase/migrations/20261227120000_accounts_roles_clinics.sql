-- Phase 1: accounts, roles and clinics.
--
-- Tables: profiles, clinics, dentists, invitations, notifications, audit_log, counters,
-- settings. Every table has Row Level Security switched on, its default grants removed and
-- only the privileges it needs granted back. Permission tests: supabase/tests/010_*.sql.
--
-- Rules this file enforces (BUILD_PHASES 4.8 and Phase 1):
--   * role and status are never taken from anything a user can edit;
--   * a new account is always a pending dentist, whatever the sign-up request contains;
--   * an account that is not `active` reads nothing except its own profile row;
--   * nobody can change their own role, status or clinic;
--   * invitation tokens are stored hashed, expire and can be used once.

-- ---------------------------------------------------------------------------------------
-- 1. Schema for helpers that must not be reachable through the API
-- ---------------------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
-- Policies call private.is_owner() and friends, so signed-in users need to resolve the names.
-- The schema is not in the API's exposed schemas, so nothing in it can be called over HTTP.
grant usage on schema private to authenticated, service_role;

create type public.user_role as enum ('owner', 'employee', 'dentist', 'accountant');
create type public.account_status as enum ('pending', 'active', 'rejected', 'deactivated');

-- ---------------------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'dentist',
  status public.account_status not null default 'pending',
  full_name text not null
    constraint profiles_full_name_length check (char_length(full_name) between 1 and 120),
  phone text constraint profiles_phone_length check (char_length(phone) <= 40),
  -- A copy of auth.users.email, kept in step by a trigger, so the owner can list accounts.
  email text not null,
  -- What a self-registered dentist typed. Text only: the clinic list is confidential (D9).
  requested_clinic_name text
    constraint profiles_requested_clinic_length check (char_length(requested_clinic_name) <= 160),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));
create index profiles_role_status_idx on public.profiles (role, status);

comment on table public.profiles is
  'One row per login. Role and status change only through database functions.';

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint clinics_name_length check (char_length(btrim(name)) between 1 and 160),
  address text constraint clinics_address_length check (char_length(address) <= 300),
  oib text constraint clinics_oib_format check (oib ~ '^[0-9]{11}$'),
  email text constraint clinics_email_length check (char_length(email) <= 254),
  phone text constraint clinics_phone_length check (char_length(phone) <= 40),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

-- A dentist is a person at a clinic. The record can exist without a login (D13) and be
-- linked to one later through `profile_id`. A login's clinic is read from here and nowhere
-- else.
create table public.dentists (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  full_name text not null
    constraint dentists_full_name_length check (char_length(btrim(full_name)) between 1 and 120),
  email text constraint dentists_email_length check (char_length(email) <= 254),
  phone text constraint dentists_phone_length check (char_length(phone) <= 40),
  profile_id uuid unique references public.profiles (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create index dentists_clinic_idx on public.dentists (clinic_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null constraint invitations_email_length check (char_length(email) <= 254),
  role public.user_role not null constraint invitations_role_not_owner check (role <> 'owner'),
  full_name text not null
    constraint invitations_full_name_length check (char_length(full_name) between 1 and 120),
  phone text constraint invitations_phone_length check (char_length(phone) <= 40),
  clinic_id uuid references public.clinics (id),
  dentist_id uuid references public.dentists (id),
  -- sha256 of the secret in the link, as hex. The secret itself is never stored.
  token_hash text not null unique
    constraint invitations_token_hash_format check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  constraint invitations_clinic_only_for_dentist check ((role = 'dentist') = (clinic_id is not null)),
  constraint invitations_dentist_needs_clinic check (dentist_id is null or clinic_id is not null)
);
create index invitations_email_idx on public.invitations (lower(email));

-- `job_id` is added in Phase 2, when the jobs table exists.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type text not null constraint notifications_type_format check (type ~ '^[a-z][a-z_]{1,60}$'),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications (recipient_id) where read_at is null;

-- Append-only (BUILD_PHASES 3.3): a trigger below refuses update, delete and truncate.
-- `actor_id` is who did it (null: the system, for example sign-up); `created_at` is when.
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id, created_at desc);
create index audit_log_created_idx on public.audit_log (created_at desc);

-- Gap-free numbering (BUILD_PHASES 4.6). The function that hands out numbers arrives with
-- the first thing that is numbered (jobs, Phase 2). No client reads or writes this table.
create table public.counters (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value bigint not null default 0 constraint counters_value_not_negative check (value >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create table public.settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique constraint settings_key_format check (key ~ '^[a-z][a-z0-9_]{1,60}$'),
  value jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values ('invitation_valid_days', '7'::jsonb);

-- ---------------------------------------------------------------------------------------
-- 3. Who the caller is. Used by every policy.
-- ---------------------------------------------------------------------------------------
-- These read `profiles` with the owner's rights (security definer), otherwise a policy on
-- profiles that asks "is the caller an owner?" would have to read profiles through itself.
-- All of them answer for ACTIVE accounts only: a pending, rejected or deactivated account
-- has no role as far as the policies are concerned.

create function private.active_role() returns public.user_role
language sql stable security definer set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid()) and p.status = 'active'
$$;

create function private.is_active() returns boolean
language sql stable security definer set search_path = ''
as $$ select private.active_role() is not null $$;

create function private.has_role(p_role public.user_role) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.active_role() = p_role, false) $$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.active_role() = 'owner', false) $$;

-- The clinic of the signed-in dentist, or null. Null as well when the dentist record has
-- been deactivated: someone who has left a clinic must not keep reading its data.
create function private.current_clinic_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.clinic_id
  from public.dentists d
  join public.profiles p on p.id = d.profile_id
  where d.profile_id = (select auth.uid())
    and d.is_active
    and p.status = 'active'
    and p.role = 'dentist'
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Internal helpers and triggers
-- ---------------------------------------------------------------------------------------

create function private.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select (s.value #>> '{}')::integer
      from public.settings s
      where s.key = p_key and (s.value #>> '{}') ~ '^[0-9]{1,6}$'
    ),
    p_default
  )
$$;

create function private.notify(p_recipient uuid, p_type text, p_payload jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  values (p_recipient, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid()))
$$;

create function private.notify_owners(p_type text, p_payload jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
$$;

-- A database function names what it is doing ("dentist.approved"); the audit trigger below
-- uses that name for every row the function changes. Cleared again with an empty string.
create function private.set_audit_action(p_action text) returns void
language sql security definer set search_path = ''
as $$ select set_config('app.audit_action', coalesce(p_action, ''), true) $$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- `created_by` is who is signed in, never what the request says.
create function private.stamp_created_by() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
  end if;
  return new;
end
$$;

-- One audit row for every insert, update and delete on an audited table. It cannot be
-- forgotten by a function or skipped by a direct write.
create function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_action text := nullif(current_setting('app.audit_action', true), '');
  v_before jsonb;
  v_after jsonb;
  v_id uuid;
begin
  if tg_op = 'INSERT' then
    v_after := to_jsonb(new) - 'token_hash';
    v_id := new.id;
  elsif tg_op = 'UPDATE' then
    v_before := to_jsonb(old) - 'token_hash';
    v_after := to_jsonb(new) - 'token_hash';
    v_id := new.id;
    if (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
      return null;
    end if;
  else
    v_before := to_jsonb(old) - 'token_hash';
    v_id := old.id;
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (
    (select auth.uid()),
    coalesce(v_action, tg_table_name || '.' || lower(tg_op)),
    tg_table_name,
    v_id,
    v_before,
    v_after
  );
  return null;
end
$$;

create function private.forbid_change() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'append_only'
    using errcode = '42501', detail = format('%I is append-only', tg_table_name);
end
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function private.forbid_change();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.forbid_change();

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger clinics_touch before update on public.clinics
  for each row execute function private.touch_updated_at();
create trigger dentists_touch before update on public.dentists
  for each row execute function private.touch_updated_at();
create trigger counters_touch before update on public.counters
  for each row execute function private.touch_updated_at();
create trigger settings_touch before update on public.settings
  for each row execute function private.touch_updated_at();

create trigger clinics_created_by before insert on public.clinics
  for each row execute function private.stamp_created_by();
create trigger dentists_created_by before insert on public.dentists
  for each row execute function private.stamp_created_by();
create trigger invitations_created_by before insert on public.invitations
  for each row execute function private.stamp_created_by();

create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function private.audit_row_change();
create trigger clinics_audit after insert or update or delete on public.clinics
  for each row execute function private.audit_row_change();
create trigger dentists_audit after insert or update or delete on public.dentists
  for each row execute function private.audit_row_change();
create trigger invitations_audit after insert or update or delete on public.invitations
  for each row execute function private.audit_row_change();
create trigger settings_audit after insert or update or delete on public.settings
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 5. Every new login becomes a pending dentist
-- ---------------------------------------------------------------------------------------
-- `raw_user_meta_data` is whatever the sign-up request sent, so it is used for display
-- text only (name, phone, the clinic name the person typed) and cut to length. Role and
-- status are constants here. `raw_app_meta_data` cannot be set by a user; `onboarding` is
-- set by our own server code for invited and set-up accounts, and its only effect is that
-- the owner is not told "a dentist is waiting for approval".

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text;
  v_phone text;
  v_clinic text;
begin
  v_name := left(btrim(coalesce(v_meta ->> 'full_name', '')), 120);
  if v_name = '' then
    v_name := left(split_part(coalesce(new.email, ''), '@', 1), 120);
  end if;
  if v_name = '' then
    v_name := '-';
  end if;
  v_phone := nullif(left(btrim(coalesce(v_meta ->> 'phone', '')), 40), '');
  v_clinic := nullif(left(btrim(coalesce(v_meta ->> 'clinic_name', '')), 160), '');

  insert into public.profiles (id, role, status, full_name, phone, email, requested_clinic_name)
  values (new.id, 'dentist', 'pending', v_name, v_phone, coalesce(new.email, ''), v_clinic);

  if coalesce(new.raw_app_meta_data ->> 'onboarding', '') = '' then
    perform private.notify_owners(
      'dentist_pending',
      jsonb_build_object('profile_id', new.id, 'full_name', v_name, 'clinic_name', v_clinic)
    );
  end if;

  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- ---------------------------------------------------------------------------------------
-- 6. Operations (BUILD_PHASES 4.1): one function, one transaction, role checked inside
-- ---------------------------------------------------------------------------------------
-- Errors carry a short code as the message (for example `profile_not_pending`); the
-- application turns the code into a Croatian sentence. `42501` means "not allowed".

-- Approves a self-registered dentist and ties the login to a clinic: an existing clinic or
-- a new one, and either an existing dentist record without a login or a new record.
create function public.approve_dentist(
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
  if not private.is_owner() then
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

create function public.reject_dentist(p_profile_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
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

-- Deactivates or reactivates somebody else's account. Calling it again with the same value
-- changes nothing and is not an error (a double tap must not produce a failure message).
create function public.set_user_active(p_profile_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_active is null then
    raise exception 'value_required';
  end if;
  if p_profile_id = (select auth.uid()) then
    raise exception 'cannot_change_self';
  end if;

  select * into v_profile from public.profiles where id = p_profile_id for update;
  if not found then
    raise exception 'profile_not_found';
  end if;
  if v_profile.role = 'owner' then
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

-- The link the owner hands out contains a random secret. Only its sha256 reaches the
-- database. One open invitation per e-mail address: a new one closes the earlier ones.
create function public.create_invitation(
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
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'email_invalid';
  end if;
  if p_role is null or p_role = 'owner' then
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

-- A fresh link for an invitation that has not been used: the old link stops working.
create function public.renew_invitation(p_invitation_id uuid, p_token_hash text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'token_invalid';
  end if;

  perform private.set_audit_action('invitation.renewed');

  update public.invitations i
  set token_hash = p_token_hash,
      expires_at = now() + make_interval(days => private.setting_int('invitation_valid_days', 7))
  where i.id = p_invitation_id and i.used_at is null and i.revoked_at is null;
  if not found then
    raise exception 'invitation_closed';
  end if;

  perform private.set_audit_action('');
end
$$;

create function public.revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invitation.revoked');

  update public.invitations i
  set revoked_at = now()
  where i.id = p_invitation_id and i.used_at is null and i.revoked_at is null;
  if not found then
    raise exception 'invitation_closed';
  end if;

  perform private.set_audit_action('');
end
$$;

-- The next three are called only by our own server code with the secret key (the
-- service_role), never by a signed-in user. They are SECURITY INVOKER on purpose: they have
-- no rights of their own, so even if execute were granted to someone else by mistake, Row
-- Level Security and the column grants would still stop that caller.

-- What the invitation page shows before the person chooses a password.
create function public.get_invitation(p_token_hash text)
returns table (
  email text,
  role public.user_role,
  full_name text,
  phone text,
  clinic_name text,
  state text
)
language sql stable security invoker set search_path = ''
as $$
  select
    i.email,
    i.role,
    i.full_name,
    i.phone,
    c.name,
    case
      when i.used_at is not null then 'used'
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      else 'valid'
    end
  from public.invitations i
  left join public.clinics c on c.id = i.clinic_id
  where i.token_hash = p_token_hash
$$;

-- Turns the freshly created login into the invited account. Single use is guaranteed by
-- one conditional update: of two simultaneous requests, exactly one gets the row.
create function public.redeem_invitation(
  p_token_hash text,
  p_user_id uuid,
  p_full_name text default null,
  p_phone text default null
) returns public.user_role
language plpgsql security invoker set search_path = ''
as $$
declare
  v_inv public.invitations;
  v_profile public.profiles;
  v_name text;
  v_phone text;
  v_linked uuid;
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'profile_not_found';
  end if;

  perform private.set_audit_action('invitation.redeemed');

  update public.invitations i
  set used_at = now(), used_by = p_user_id
  where i.token_hash = p_token_hash
    and i.used_at is null
    and i.revoked_at is null
    and i.expires_at > now()
  returning * into v_inv;
  if not found then
    raise exception 'invitation_invalid';
  end if;

  if lower(v_profile.email) <> lower(v_inv.email) or v_profile.status <> 'pending' then
    raise exception 'invitation_mismatch';
  end if;

  v_name := left(coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), v_inv.full_name), 120);
  v_phone := left(coalesce(nullif(btrim(coalesce(p_phone, '')), ''), v_inv.phone), 40);

  update public.profiles
  set role = v_inv.role,
      status = 'active',
      full_name = v_name,
      phone = v_phone,
      requested_clinic_name = null,
      created_by = v_inv.created_by
  where id = p_user_id;

  if v_inv.role = 'dentist' then
    if v_inv.dentist_id is not null then
      update public.dentists d
      set profile_id = p_user_id,
          email = coalesce(d.email, v_inv.email),
          phone = coalesce(d.phone, v_phone)
      where d.id = v_inv.dentist_id and d.profile_id is null
      returning d.id into v_linked;
    end if;
    if v_linked is null then
      insert into public.dentists (clinic_id, full_name, email, phone, profile_id, created_by)
      values (v_inv.clinic_id, v_name, v_inv.email, v_phone, p_user_id, v_inv.created_by);
    end if;
  end if;

  if v_inv.created_by is not null then
    perform private.notify(
      v_inv.created_by,
      'invitation_accepted',
      jsonb_build_object('profile_id', p_user_id, 'full_name', v_name, 'role', v_inv.role)
    );
  end if;

  perform private.set_audit_action('');
  return v_inv.role;
end
$$;

-- Used once by `npm run setup:owner`. Refuses when the laboratory already has an owner.
create function public.bootstrap_owner(p_user_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('dental_lab.bootstrap_owner'));

  if exists (select 1 from public.profiles p where p.role = 'owner') then
    raise exception 'owner_exists';
  end if;

  perform private.set_audit_action('owner.created');

  update public.profiles
  set role = 'owner', status = 'active', requested_clinic_name = null
  where id = p_user_id and status = 'pending';
  if not found then
    raise exception 'profile_not_found';
  end if;

  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.clinics enable row level security;
alter table public.dentists enable row level security;
alter table public.invitations enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;
alter table public.counters enable row level security;
alter table public.settings enable row level security;

-- profiles: everyone reads their own row (that is how a pending account learns its status);
-- the owner reads all. Name and phone are the only columns a user can write (see grants).
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_select_owner on public.profiles
  for select to authenticated
  using ((select private.is_owner()));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active()))
  with check (id = (select auth.uid()) and (select private.is_active()));

-- clinics: the owner manages them; a dentist reads their own clinic.
create policy clinics_select_owner on public.clinics
  for select to authenticated
  using ((select private.is_owner()));
create policy clinics_select_own_clinic on public.clinics
  for select to authenticated
  using (id = (select private.current_clinic_id()));
create policy clinics_insert_owner on public.clinics
  for insert to authenticated
  with check ((select private.is_owner()));
create policy clinics_update_owner on public.clinics
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- dentists: the owner manages them; a dentist reads the colleagues of their own clinic.
create policy dentists_select_owner on public.dentists
  for select to authenticated
  using ((select private.is_owner()));
create policy dentists_select_own_clinic on public.dentists
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));
create policy dentists_insert_owner on public.dentists
  for insert to authenticated
  with check ((select private.is_owner()));
create policy dentists_update_owner on public.dentists
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- invitations: the owner reads them; every write goes through a function.
create policy invitations_select_owner on public.invitations
  for select to authenticated
  using ((select private.is_owner()));

-- notifications: an active user reads their own and may mark them read.
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (recipient_id = (select auth.uid()) and (select private.is_active()));
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (recipient_id = (select auth.uid()) and (select private.is_active()))
  with check (recipient_id = (select auth.uid()) and (select private.is_active()));

-- audit_log: the owner reads; nobody writes directly.
create policy audit_log_select_owner on public.audit_log
  for select to authenticated
  using ((select private.is_owner()));

-- settings: the owner reads and changes values.
create policy settings_select_owner on public.settings
  for select to authenticated
  using ((select private.is_owner()));
create policy settings_update_owner on public.settings
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- counters: no policy at all. Only database functions touch it.

-- ---------------------------------------------------------------------------------------
-- 8. Grants
-- ---------------------------------------------------------------------------------------
-- Supabase projects may grant everything on new public tables to the API roles. Take that
-- away and give back exactly what each table needs, so this works the same either way.

revoke all on table
  public.profiles, public.clinics, public.dentists, public.invitations,
  public.notifications, public.audit_log, public.counters, public.settings
from public, anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;

grant select on table public.clinics to authenticated;
grant insert (name, address, oib, email, phone) on table public.clinics to authenticated;
grant update (name, address, oib, email, phone, is_active) on table public.clinics to authenticated;

-- No write access to `profile_id` or `clinic_id`: tying a login to a clinic happens only in
-- approve_dentist and redeem_invitation.
grant select on table public.dentists to authenticated;
grant insert (clinic_id, full_name, email, phone) on table public.dentists to authenticated;
grant update (full_name, email, phone, is_active) on table public.dentists to authenticated;

grant select on table public.invitations to authenticated;

grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

grant select on table public.audit_log to authenticated;

grant select on table public.settings to authenticated;
grant update (value) on table public.settings to authenticated;

-- The server-only secret key. It bypasses Row Level Security, so it gets no more than the
-- set-up and invitation functions need. Nothing may rewrite the audit log.
grant select, insert, update, delete on table
  public.profiles, public.clinics, public.dentists, public.invitations,
  public.notifications, public.counters, public.settings
to service_role;
grant select on table public.audit_log to service_role;

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema private from public, anon, authenticated, service_role;
grant execute on function
  private.active_role(), private.is_active(), private.has_role(public.user_role),
  private.is_owner(), private.current_clinic_id()
to authenticated, service_role;
grant execute on function
  private.notify(uuid, text, jsonb), private.set_audit_action(text)
to service_role;

revoke execute on function
  public.approve_dentist(uuid, uuid, text, uuid),
  public.reject_dentist(uuid),
  public.set_user_active(uuid, boolean),
  public.create_invitation(text, public.user_role, text, text, uuid, uuid, text),
  public.renew_invitation(uuid, text),
  public.revoke_invitation(uuid),
  public.get_invitation(text),
  public.redeem_invitation(text, uuid, text, text),
  public.bootstrap_owner(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.approve_dentist(uuid, uuid, text, uuid),
  public.reject_dentist(uuid),
  public.set_user_active(uuid, boolean),
  public.create_invitation(text, public.user_role, text, text, uuid, uuid, text),
  public.renew_invitation(uuid, text),
  public.revoke_invitation(uuid)
to authenticated;

grant execute on function
  public.get_invitation(text),
  public.redeem_invitation(text, uuid, text, text),
  public.bootstrap_owner(uuid)
to service_role;
