-- Partner laboratories (the owner, 2026-12-30): "add another profile … that has generally
-- everything same as dentist with different names for buttons. That profile will be given
-- to another laboratories so they can order work from each other".
--
-- A partner laboratory is a clinic of another kind (the owner agreed: "ok"). Its people
-- are dentist records and dentist accounts, so everything a clinic has works for it
-- unchanged: inquiries, files, the two conversations, prices, obračuni, invoices, what it
-- owes. What differs:
--
--   * the words on its screens ("Laboratorij", "Kontakt osoba": the application's part);
--   * a patient is optional ("optional but it will be extremely rare that they insert
--     patient"): the rule that every job has a patient is for clinics;
--   * an obračun of a partner laboratory holds any jobs of one contact person, whatever
--     patient they name or do not name.
--
-- No new role, no new table, no new policy: a dentist of a laboratory reads and writes
-- exactly what a dentist of a clinic does.

-- ---------------------------------------------------------------------------------------
-- 1. The kind of a clinic
-- ---------------------------------------------------------------------------------------

alter table public.clinics
  add column kind text not null default 'clinic'
    constraint clinics_kind_known check (kind in ('clinic', 'laboratory'));

comment on column public.clinics.kind is
  'clinic: a dental practice. laboratory: another laboratory that orders work here; its jobs need no patient.';

-- Clinics are written by the owner directly (20261227120000): the kind is one more column
-- the owner may set. The policies decide that it is the owner.
grant insert (kind) on table public.clinics to authenticated;
grant update (kind) on table public.clinics to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. A job of a partner laboratory needs no patient
-- ---------------------------------------------------------------------------------------

-- As before (20270116100000) for a clinic. It reads the job's clinic whoever is writing,
-- so it runs with its owner's rights.
create or replace function private.require_patient() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.patient_name, '')), '') is null
     and coalesce(current_setting('app.audit_action', true), '')
         <> 'retention.patient_data_deleted'
     and not exists (
       select 1
       from public.jobs j
       join public.clinics c on c.id = j.clinic_id
       where j.id = new.job_id and c.kind = 'laboratory'
     ) then
    raise exception 'patient_required';
  end if;
  return new;
end
$$;

revoke all on function private.require_patient() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 3. An obračun of a partner laboratory
-- ---------------------------------------------------------------------------------------

-- Whose a job is. Every job of a partner laboratory has the same key, so the rules "one
-- obračun, one patient" and "a job without a patient goes on none" (create_statement,
-- add_statement_jobs, private.check_statement_jobs) let any of its jobs go together. The
-- rule of one dentist, here one contact person, stays as it is.
create or replace function private.job_patient_key(p_job_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when c.kind = 'laboratory' then 'lab'
    when nullif(btrim(p.patient_name), '') is not null
      then 'n:' || private.fold(regexp_replace(btrim(p.patient_name), '\s+', ' ', 'g'))
    when nullif(btrim(p.patient_reference), '') is not null
      then 'r:' || private.fold(regexp_replace(btrim(p.patient_reference), '\s+', ' ', 'g'))
  end
  from public.jobs j
  join public.clinics c on c.id = j.clinic_id
  left join public.job_patient_data p on p.job_id = j.id
  where j.id = p_job_id
$$;

revoke all on function private.job_patient_key(uuid) from public, anon, authenticated, service_role;

-- The owner's list says what kind of clinic an obračun is for, and names no patient for
-- a partner laboratory: its jobs may name several, or none.
drop function public.owner_statements(text, uuid);

create function public.owner_statements(
  p_scope text default 'open',
  p_clinic_id uuid default null
)
returns table (
  statement_id uuid,
  number text,
  created_on date,
  clinic_id uuid,
  clinic_name text,
  dentist_name text,
  patient_name text,
  cancelled boolean,
  job_count integer,
  -- Jobs neither on an invoice that stands nor paid in full: zero means finished.
  open_count integer,
  -- Of those, the ones a payment can be recorded for.
  payable_count integer,
  -- The ones an invoice can be made for: finished, with a price, nothing paid.
  invoiceable_count integer,
  clinic_kind text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('open', 'all') then
    raise exception 'value_required';
  end if;
  return query
    select s.id, s.number, (s.created_at at time zone 'Europe/Zagreb')::date, c.id, c.name,
           d.full_name,
           case when c.kind = 'laboratory' then null else
             (select p.patient_name
              from public.statement_jobs sj
              join public.job_patient_data p on p.job_id = sj.job_id
              where sj.statement_id = s.id
              order by sj.removed_at is not null, sj.added_at, sj.id
              limit 1)
           end,
           s.cancelled_at is not null,
           coalesce(l.jobs, 0)::integer, coalesce(l.open, 0)::integer,
           coalesce(l.payable, 0)::integer, coalesce(l.invoiceable, 0)::integer,
           c.kind
    from public.statements s
    join public.clinics c on c.id = s.clinic_id
    join public.dentists d on d.id = s.dentist_id
    left join lateral (
      select count(*) as jobs,
             count(*) filter (
               where x.invoice_id is null and (x.price is null or x.paid < x.price)
             ) as open,
             count(*) filter (
               where x.invoice_id is null and x.price is not null and x.paid < x.price
             ) as payable,
             count(*) filter (
               where x.invoice_id is null and x.price is not null and x.paid = 0
                 and x.job_status = 'done'
             ) as invoiceable
      from private.statement_lines() x
      where x.statement_id = s.id
    ) l on true
    where (p_clinic_id is null or s.clinic_id = p_clinic_id)
      and (p_scope = 'all' or (s.cancelled_at is null and coalesce(l.open, 0) > 0))
    order by s.created_at desc, s.number desc
    limit 300;
end
$$;

revoke execute on function public.owner_statements(text, uuid) from public, anon, service_role;
grant execute on function public.owner_statements(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. An invitation says what kind of clinic it is for
-- ---------------------------------------------------------------------------------------

-- The page of an invitation names the clinic; for a partner laboratory it says
-- "Laboratorij", and the role is called "Partnerski laboratorij". As before, for the
-- server alone.
drop function public.get_invitation(text);

create function public.get_invitation(p_token_hash text)
returns table (
  email text,
  role public.user_role,
  full_name text,
  phone text,
  clinic_name text,
  state text,
  clinic_kind text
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
    end,
    c.kind
  from public.invitations i
  left join public.clinics c on c.id = i.clinic_id
  where i.token_hash = p_token_hash
$$;

revoke execute on function public.get_invitation(text) from public, anon, authenticated;
grant execute on function public.get_invitation(text) to service_role;
