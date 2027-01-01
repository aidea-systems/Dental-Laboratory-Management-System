-- A clinic, or a partner laboratory, is opened together with the invitation of its first
-- person.
--
-- The owner of the platform, 2027-01-01: "when in admin i can see for laboratories you
-- made it so that i enter information and owner gets invitation, it needs to be the same
-- for dentists and partner labs because they will also get their own accounts and
-- logins." Until now the administrator added a clinic on one page and invited its doctor
-- on another (the question "one form for both" stood in OWNER_TODO.md since 2026-12-31).
--
-- `create_clinic` does for a clinic what `create_laboratory` does for a laboratory: the
-- row and, in the same step, the invitation of the first person who signs in to it (a
-- doctor; for a partner laboratory its contact person, who is a dentist's account like
-- every person of a clinic). If the invitation is refused (the address has an account),
-- no clinic is left behind.
--
-- It is the system administrator's alone, as every account of a doctor is
-- (20270129100000). Nothing else changes: a laboratory still adds a clinic by hand, as a
-- record without a sign-in; the administrator still invites a further doctor of a clinic
-- on "Korisnici"; whose laboratory a new clinic works with is decided where it always
-- was, by the triggers of `clinics` (the one laboratory while there is one, none once
-- there are several: the clinic then connects by code).
--
-- The values are checked by the table's own rules (the name, the OIB, the kind) and by
-- `create_invitation` (the person's name, address and the token), so the function adds
-- no code of its own.

create function public.create_clinic(
  p_name text,
  p_kind text,
  p_person_email text,
  p_person_name text,
  p_token_hash text,
  p_address text default null,
  p_oib text default null,
  p_email text default null,
  p_phone text default null,
  p_person_phone text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  insert into public.clinics (name, kind, address, oib, email, phone)
  values (
    btrim(p_name), p_kind,
    nullif(btrim(coalesce(p_address, '')), ''),
    nullif(btrim(coalesce(p_oib, '')), ''),
    nullif(btrim(coalesce(p_email, '')), ''),
    nullif(btrim(coalesce(p_phone, '')), '')
  )
  returning id into v_id;

  -- Every check of an invitation is that function's; a refusal there undoes the clinic
  -- too. The person is written down as a doctor of the clinic when the invitation is
  -- accepted, as for every doctor the administrator invites.
  return public.create_invitation(
    p_person_email, 'dentist', p_person_name, p_token_hash,
    p_clinic_id => v_id, p_phone => p_person_phone
  );
end
$$;

revoke execute on function
  public.create_clinic(text, text, text, text, text, text, text, text, text, text)
from public, anon, authenticated, service_role;
grant execute on function
  public.create_clinic(text, text, text, text, text, text, text, text, text, text)
to authenticated;
