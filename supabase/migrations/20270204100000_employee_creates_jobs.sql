-- An employee who can create jobs (the owner, 2027-01-01: "when someone chooses zaposlenik
-- in dropdown make checkbox appear on the bottom 'Moze kreirati poslove' if they can then
-- that worker can create jobs (same as owner) ... we do this so that senior worker can
-- create jobs when owner is not around").
--
--   * profiles.can_create_jobs, invitations.can_create_jobs
--                         the right, on the invitation and then on the account. Only an
--                         employee can have it.
--   * create_invitation   takes the right with the invitation (a ninth parameter).
--   * redeem_invitation   hands it on to the account.
--   * set_job_creation    the owner gives the right to an employee of the laboratory, or
--                         takes it back, after the invitation.
--   * create_job          lets such an employee through, beside the owner. Nothing else
--                         about a job is theirs: changing it, its stages, its price, its
--                         files for the clinic and its patient card stay the owner's.
--   * job_form_options    what "Novi posao" offers, for whoever may create a job: the
--                         clinics the laboratory works with today and their doctors, the
--                         kinds of work, the templates. An employee reads none of the
--                         three tables of clinics, doctors and templates, and still does
--                         not: the function gives names and ids and nothing else.

-- ---------------------------------------------------------------------------------------
-- The right
-- ---------------------------------------------------------------------------------------
-- A constant default: nothing is written to the audit log for the accounts there are.
alter table public.profiles
  add column can_create_jobs boolean not null default false,
  add constraint profiles_job_creation_is_employees
    check (not can_create_jobs or role = 'employee');
alter table public.invitations
  add column can_create_jobs boolean not null default false,
  add constraint invitations_job_creation_is_employees
    check (not can_create_jobs or role = 'employee');

comment on column public.profiles.can_create_jobs is
  'An employee who can create jobs as the owner does. Given with the invitation or by set_job_creation.';
comment on column public.invitations.can_create_jobs is
  'Whether the employee this invitation makes can create jobs.';

-- The views keep the columns they were made with: the same two definitions again.
create or replace view private.profiles as
select p.* from public.profiles p
where (select private.current_laboratory_id()) is null
   or p.id = (select auth.uid())
   or p.laboratory_id = (select private.current_laboratory_id())
   or (p.role = 'dentist' and private.dentist_account_of_my_clinics(p.id));

create or replace view private.invitations as
select i.* from public.invitations i
where (select private.current_laboratory_id()) is null
   or coalesce(i.laboratory_id, private.only_laboratory())
      = (select private.current_laboratory_id());

revoke all on private.profiles, private.invitations
from public, anon, authenticated, service_role;

-- Who may create a job: the owner, and an employee with the right. The account's own row
-- is read through the view, which always holds it.
create function private.can_create_jobs() returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() or (
    private.has_role('employee')
    and exists (
      select 1 from private.profiles p
      where p.id = (select auth.uid()) and p.can_create_jobs
    )
  )
$$;

revoke all on function private.can_create_jobs() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- The invitation carries the right
-- ---------------------------------------------------------------------------------------
drop function public.create_invitation(text, public.user_role, text, text, uuid, uuid, text, uuid);

create function public.create_invitation(
  p_email text,
  p_role public.user_role,
  p_full_name text,
  p_token_hash text,
  p_clinic_id uuid default null,
  p_dentist_id uuid default null,
  p_phone text default null,
  p_laboratory_id uuid default null,
  p_can_create_jobs boolean default null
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
  v_jobs boolean := coalesce(p_can_create_jobs, false);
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
  -- "Može kreirati poslove" is an employee's right and nobody else's.
  if v_jobs and p_role <> 'employee' then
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
    (email, role, full_name, phone, clinic_id, dentist_id, token_hash, expires_at, laboratory_id,
     can_create_jobs)
  values (
    v_email, p_role, v_name, v_phone, p_clinic_id, p_dentist_id, p_token_hash,
    now() + make_interval(days => private.setting_int('invitation_valid_days', 7)),
    v_laboratory, v_jobs
  )
  returning id into v_id;

  perform private.set_audit_action('');
  return v_id;
end
$$;

revoke execute on function public.create_invitation(text, public.user_role, text, text, uuid, uuid, text, uuid, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.create_invitation(text, public.user_role, text, text, uuid, uuid, text, uuid, boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.redeem_invitation(p_token_hash text, p_user_id uuid, p_full_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
 RETURNS public.user_role
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
      created_by = v_inv.created_by,
      can_create_jobs = v_inv.can_create_jobs and v_inv.role = 'employee',
      laboratory_id = case
        when v_inv.role in ('owner', 'employee', 'accountant') then v_inv.laboratory_id
      end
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
$function$;

-- ---------------------------------------------------------------------------------------
-- After the invitation: the owner gives the right, or takes it back
-- ---------------------------------------------------------------------------------------
create function public.set_job_creation(p_profile_id uuid, p_allowed boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action(
    case when coalesce(p_allowed, false) then 'user.job_creation_given'
         else 'user.job_creation_taken' end
  );
  update private.profiles p
  set can_create_jobs = coalesce(p_allowed, false)
  where p.id = p_profile_id
    and p.role = 'employee'
    and p.laboratory_id = private.current_laboratory_id();
  if not found then
    perform private.set_audit_action('');
    raise exception 'profile_not_found';
  end if;
  perform private.set_audit_action('');
end
$$;

revoke execute on function public.set_job_creation(uuid, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.set_job_creation(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------
-- Creating the job
-- ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_job(p_clinic_id uuid, p_dentist_id uuid, p_work_type_id uuid, p_template_id uuid, p_description text DEFAULT NULL::text, p_lab_instruction text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT 'normal'::public.job_priority, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job_id uuid;
  v_number text;
  v_first_name text;
begin
  -- The owner, or an employee the owner gave the right to.
  if not private.can_create_jobs() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if not exists (select 1 from private.clinics c where c.id = p_clinic_id and c.is_active) then
    raise exception 'clinic_not_found';
  end if;
  -- Part 5: no new job for a clinic that left.
  if not private.working_with(p_clinic_id) then
    raise exception 'clinic_not_connected';
  end if;
  if not exists (
    select 1
    from private.dentists d
    where d.id = p_dentist_id and d.clinic_id = p_clinic_id and d.is_active
  ) then
    raise exception 'dentist_not_found';
  end if;
  if not exists (select 1 from private.work_types w where w.id = p_work_type_id and w.is_active) then
    raise exception 'work_type_not_found';
  end if;
  if not exists (
    select 1 from private.production_templates t where t.id = p_template_id and t.is_active
  ) then
    raise exception 'template_not_found';
  end if;

  select s.name into v_first_name
  from private.template_stages s
  where s.template_id = p_template_id
  order by s.sequence
  limit 1;
  if v_first_name is null then
    raise exception 'template_empty';
  end if;

  perform private.set_audit_action('job.created');

  -- Last of the checks and first of the writes: from here the counter row is locked, so
  -- the number is taken only by a job that is really going to exist.
  v_number := private.job_number(private.next_counter('job', private.current_laboratory_id()));

  insert into public.jobs (
    number, clinic_id, dentist_id, work_type_id, template_id, description,
    requested_date, expected_date, priority, status, current_stage_name
  )
  values (
    v_number, p_clinic_id, p_dentist_id, p_work_type_id, p_template_id,
    private.blank_to_null(p_description), p_requested_date, p_expected_date,
    coalesce(p_priority, 'normal'), 'started', v_first_name
  )
  returning id into v_job_id;

  insert into public.job_patient_data (job_id, patient_name, patient_reference, case_description)
  values (
    v_job_id,
    private.blank_to_null(p_patient_name),
    private.blank_to_null(p_patient_reference),
    private.blank_to_null(p_case_description)
  );

  insert into public.job_lab_instructions (job_id, instruction)
  values (v_job_id, private.blank_to_null(p_lab_instruction));

  -- The stages are copied. The first one is active straight away: a production stage
  -- waits for an employee to take it, an approval stage waits for the owner.
  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    v_job_id,
    1,
    row_number() over (order by s.sequence)::integer,
    s.name,
    s.description,
    s.kind,
    case
      when row_number() over (order by s.sequence) > 1 then 'pending'
      when s.kind = 'prototype_approval' then 'awaiting_owner'
      else 'available'
    end::public.stage_status
  from private.template_stages s
  where s.template_id = p_template_id;

  perform private.add_job_event(
    v_job_id, 'job.created', jsonb_build_object('number', v_number), true, true
  );

  perform private.set_audit_action('');
  return v_job_id;
end
$function$;

create function public.job_form_options() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_create_jobs() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'clinics', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id, 'name', c.name, 'kind', c.kind,
          'dentists', coalesce((
            select jsonb_agg(
              jsonb_build_object('id', d.id, 'name', d.full_name) order by d.full_name, d.id
            )
            from private.dentists d
            where d.clinic_id = c.id and d.is_active
          ), '[]'::jsonb)
        )
        order by c.name, c.id
      )
      from private.clinics c
      where c.is_active and private.working_with(c.id)
    ), '[]'::jsonb),
    'work_types', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) order by w.name, w.id)
      from private.work_types w
      where w.is_active
    ), '[]'::jsonb),
    'templates', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', t.id, 'name', t.name, 'stages', s.stages)
        order by t.name, t.id
      )
      from private.production_templates t
      cross join lateral (
        select count(*) as stages from private.template_stages ts where ts.template_id = t.id
      ) s
      where t.is_active and s.stages > 0
    ), '[]'::jsonb)
  );
end
$$;

revoke execute on function public.job_form_options()
from public, anon, authenticated, service_role;
grant execute on function public.job_form_options() to authenticated;
