-- Every account of a doctor comes from the system administrator.
--
-- The owner of the platform, 2026-12-31: "dentists need to create their profiles. If
-- laboratory needs dentist and wants them to use the program they will give them my
-- website and then they can reach out and i can create profile for them and they can
-- connect via code", and, asked whether laboratories keep their invitation of a doctor:
-- "Only I create them".
--
-- Until now the owner of a laboratory could invite a doctor into a clinic the laboratory
-- keeps (part 5, 20270127100000). An account of a clinic reads the clinic's jobs at every
-- laboratory it works with, today and later, so it is the platform's to give, not one
-- laboratory's. From here on:
--
--   * `create_invitation` makes a doctor's invitation for the administrator alone. An
--     owner gets `dentist_account_by_admin`; the owner still invites the laboratory's own
--     people (an employee, an accountant).
--   * `renew_invitation` gives no new link to a doctor's invitation an owner made before
--     today: a new link is a new invitation. The same code.
--
-- What does not change: a laboratory still adds a clinic by hand and writes its doctors
-- into it as records without a sign-in (a job names a doctor), still deactivates the
-- people of a clinic it keeps, and still revokes an invitation it made. An open
-- invitation of a doctor that an owner made before this migration stays as it is: its
-- link works until it expires or the owner revokes it. A login nobody invited is approved
-- as before (by an owner only while there is one laboratory, 20270126100000).
--
-- Both functions keep their parameters, so their rights stay as they are.

create or replace function public.create_invitation(
  p_email text,
  p_role public.user_role,
  p_full_name text,
  p_token_hash text,
  p_clinic_id uuid default null,
  p_dentist_id uuid default null,
  p_phone text default null,
  p_laboratory_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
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
  -- A doctor's account is the administrator's to give.
  if p_role = 'dentist' and not v_admin then
    raise exception 'dentist_account_by_admin';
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

  -- Only the administrator comes this far with a dentist.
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

create or replace function public.renew_invitation(p_invitation_id uuid, p_token_hash text) returns void
language plpgsql
security definer
set search_path = ''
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

  -- A new link is a new invitation, and a doctor's is the administrator's to give: also
  -- for one the owner made while a laboratory still invited doctors.
  if not v_admin and exists (
    select 1 from private.invitations i
    where i.id = p_invitation_id and i.role = 'dentist'
  ) then
    raise exception 'dentist_account_by_admin';
  end if;

  perform private.set_audit_action('invitation.renewed');

  update private.invitations i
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
