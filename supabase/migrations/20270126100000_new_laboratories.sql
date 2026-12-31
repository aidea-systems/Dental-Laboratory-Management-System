-- Laboratories, part 4: the administrator makes a laboratory and invites its owner.
--
-- Until here nothing could add a laboratory. Parts 1 to 3 made every row, every answer,
-- every number, setting and name one laboratory's, and section E of the permission audit
-- finds no function whose answer depends on another laboratory's data. So a second
-- laboratory can exist, and this migration holds the one door that makes it:
--
--   * `create_laboratory` (the administrator alone): a laboratory with its name and, in
--     the same step, the invitation of its first owner. A laboratory starts with its own
--     series of job numbers, details for invoices and retention periods (the trigger of
--     part 3) and with nothing else: no clinic, no job, nobody but the owner who accepts.
--   * `rename_laboratory` (the administrator alone).
--   * An invitation that makes somebody a laboratory's person says which laboratory. An
--     owner's invitation is for the owner's own laboratory, as before, and says nothing
--     about it. The administrator belongs to none, so the administrator's invitation
--     names one: the one parameter in the database that names a laboratory, accepted
--     from the administrator alone.
--   * A login that somebody made for themselves, with no invitation, waits for approval
--     and is nobody's. The administrators are told about it; while there is one
--     laboratory its owners are told too, as before.
--   * The trace an export leaves in the audit log says whose laboratory it is. It said
--     nothing (the one writer of the log beside the trigger, missed in part 1), so with
--     a second laboratory no owner would have read the traces of the own exports.
--
-- The administrator still reads nothing of a laboratory's work: a laboratory's name and
-- its people are what an account is, and that is all these functions touch.

-- ---------------------------------------------------------------------------------------
-- 1. A laboratory's name is its own
-- ---------------------------------------------------------------------------------------

-- The administrator, and a clinic that works with several, tell laboratories apart by
-- name.
create unique index laboratories_name_key on public.laboratories (lower(btrim(name)));

-- ---------------------------------------------------------------------------------------
-- 2. An invitation into a laboratory names it
-- ---------------------------------------------------------------------------------------

-- The invitations so far that make an owner name no laboratory (part 1 left them so:
-- there was one). They are the one laboratory's. Nobody did this, so nothing is written
-- to the audit log.
do $do$
declare
  v_laboratory uuid;
begin
  select (array_agg(l.id))[1] into v_laboratory from public.laboratories l having count(*) = 1;
  if v_laboratory is null then
    raise exception 'this migration expects exactly one laboratory';
  end if;
  alter table public.invitations disable trigger invitations_audit;
  update public.invitations i
  set laboratory_id = v_laboratory
  where i.role in ('owner', 'employee', 'accountant') and i.laboratory_id is null;
  alter table public.invitations enable trigger invitations_audit;
end
$do$;

alter table public.invitations add constraint invitations_laboratory_by_role check (
  role not in ('owner', 'employee', 'accountant') or laboratory_id is not null
);

comment on column public.invitations.laboratory_id is
  'The laboratory the invited person joins (owner, employee, accountant), or the laboratory of the owner who invited a dentist. Empty for a dentist invited by the administrator.';

-- A parameter is added, so the function is made again and not replaced: two functions of
-- one name would make every call ambiguous.
drop function public.create_invitation(text, public.user_role, text, text, uuid, uuid, text);

create function public.create_invitation(
  p_email text,
  p_role public.user_role,
  p_full_name text,
  p_token_hash text,
  p_clinic_id uuid default null,
  p_dentist_id uuid default null,
  p_phone text default null,
  p_laboratory_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_admin boolean := private.is_admin();
  v_staff boolean := p_role in ('owner', 'employee', 'accountant');
  v_laboratory uuid;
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

  -- Whose laboratory. An owner's own, and an owner says nothing about it. The
  -- administrator names the laboratory a laboratory's person joins, and names none for a
  -- dentist, who belongs to a clinic.
  if not v_admin then
    if p_laboratory_id is not null then
      raise exception 'laboratory_not_allowed';
    end if;
    v_laboratory := private.current_laboratory_id();
  elsif v_staff then
    if p_laboratory_id is null then
      raise exception 'laboratory_required';
    end if;
    if not exists (select 1 from public.laboratories l where l.id = p_laboratory_id) then
      raise exception 'laboratory_not_found';
    end if;
    v_laboratory := p_laboratory_id;
  elsif p_laboratory_id is not null then
    raise exception 'laboratory_not_allowed';
  end if;

  if exists (select 1 from private.profiles p where lower(p.email) = v_email) then
    raise exception 'email_taken';
  end if;

  if p_role = 'dentist' then
    if p_clinic_id is null then
      raise exception 'clinic_required';
    end if;
    if not exists (select 1 from private.clinics c where c.id = p_clinic_id and c.is_active) then
      raise exception 'clinic_not_found';
    end if;
    if p_dentist_id is not null and not exists (
      select 1
      from private.dentists d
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
    select 1 from private.invitations i
    where lower(i.email) = v_email and i.role = 'owner'
      and i.used_at is null and i.revoked_at is null and i.expires_at > now()
  ) then
    raise exception 'email_taken';
  end if;

  perform private.set_audit_action('invitation.created');

  update private.invitations i
  set revoked_at = now()
  where lower(i.email) = v_email and i.used_at is null and i.revoked_at is null;

  insert into public.invitations
    (email, role, full_name, phone, clinic_id, dentist_id, token_hash, expires_at, laboratory_id)
  values (
    v_email, p_role, v_name, v_phone, p_clinic_id, p_dentist_id, p_token_hash,
    now() + make_interval(days => private.setting_int('invitation_valid_days', 7)),
    v_laboratory
  )
  returning id into v_id;

  perform private.set_audit_action('');
  return v_id;
end
$$;

revoke execute on function
  public.create_invitation(text, public.user_role, text, text, uuid, uuid, text, uuid)
from public, anon, authenticated, service_role;
grant execute on function
  public.create_invitation(text, public.user_role, text, text, uuid, uuid, text, uuid)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Making a laboratory
-- ---------------------------------------------------------------------------------------

-- A laboratory and the invitation of its first owner, in one step: a laboratory nobody
-- can enter is never left behind. The answer is the invitation, as `create_invitation`
-- gives it; the administrator hands its link over.
create function public.create_laboratory(
  p_name text,
  p_owner_email text,
  p_owner_name text,
  p_token_hash text,
  p_owner_phone text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 160 then
    raise exception 'laboratory_name_required';
  end if;
  if exists (select 1 from public.laboratories l where lower(btrim(l.name)) = lower(v_name)) then
    raise exception 'laboratory_name_taken';
  end if;

  perform private.set_audit_action('laboratory.created');
  insert into public.laboratories (name, created_by)
  values (v_name, (select auth.uid()))
  returning id into v_id;
  perform private.set_audit_action('');

  -- Every check of an invitation is that function's; a refusal there undoes the
  -- laboratory too.
  return public.create_invitation(
    p_owner_email, 'owner', p_owner_name, p_token_hash,
    p_phone => p_owner_phone, p_laboratory_id => v_id
  );
end
$$;

create function public.rename_laboratory(p_laboratory_id uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 160 then
    raise exception 'laboratory_name_required';
  end if;
  if exists (
    select 1 from public.laboratories l
    where lower(btrim(l.name)) = lower(v_name) and l.id <> p_laboratory_id
  ) then
    raise exception 'laboratory_name_taken';
  end if;

  perform private.set_audit_action('laboratory.renamed');
  update public.laboratories l set name = v_name where l.id = p_laboratory_id;
  if not found then
    raise exception 'laboratory_not_found';
  end if;
  perform private.set_audit_action('');
end
$$;

revoke execute on function
  public.create_laboratory(text, text, text, text, text),
  public.rename_laboratory(uuid, text)
from public, anon, authenticated, service_role;
grant execute on function
  public.create_laboratory(text, text, text, text, text),
  public.rename_laboratory(uuid, text)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. A login nobody invited
-- ---------------------------------------------------------------------------------------

-- The administrators: who manages the accounts of the whole platform.
create function private.notify_admins(p_type text, p_payload jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'admin' and p.status = 'active'
$$;

revoke all on function private.notify_admins(text, jsonb) from public, anon, authenticated;

-- A login made at the Auth service directly becomes a dentist who waits. It belongs to
-- no laboratory and to no clinic, so it is the administrators' to approve. While there
-- is one laboratory its owners read such an account and are told as well (part 1); with
-- several, `notify_owners` finds no laboratory to tell and tells nobody.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text;
  v_phone text;
  v_clinic text;
  v_payload jsonb;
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
    v_payload := jsonb_build_object('profile_id', new.id, 'full_name', v_name, 'clinic_name', v_clinic);
    perform private.notify_owners('dentist_pending', v_payload);
    perform private.notify_admins('dentist_pending', v_payload);
  end if;

  return new;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. An export's trace is its laboratory's
-- ---------------------------------------------------------------------------------------

-- `record_export` writes the audit log itself, and since part 1 an entry says whose
-- laboratory it is about. This one did not: an owner reads an entry of no laboratory only
-- while there is one laboratory, so the day a second one is made the traces of every
-- export would have gone from every owner's reading. The owner's laboratory, from the
-- account.
create or replace function public.record_export(p_kind text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_kind is null or p_kind !~ '^[a-z][a-z_]{1,30}$' then
    raise exception 'value_required';
  end if;
  if pg_column_size(coalesce(p_details, '{}'::jsonb)) > 4000 then
    raise exception 'value_required';
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after, laboratory_id)
  values (
    (select auth.uid()), 'export.' || p_kind, 'export', null, null,
    coalesce(p_details, '{}'::jsonb), private.current_laboratory_id()
  );
end
$$;

revoke all on function public.record_export(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_export(text, jsonb) to authenticated;

-- The traces written since part 1 and before this (on a database that got the parts one
-- by one) get the laboratory of the owner who exported. The log refuses a change, so its
-- guard is off for this one statement; what the entries say stays as it was.
alter table public.audit_log disable trigger audit_log_append_only;

update public.audit_log a
set laboratory_id = p.laboratory_id
from public.profiles p
where a.laboratory_id is null
  and a.entity_type = 'export'
  and p.id = a.actor_id
  and p.laboratory_id is not null;

alter table public.audit_log enable trigger audit_log_append_only;
