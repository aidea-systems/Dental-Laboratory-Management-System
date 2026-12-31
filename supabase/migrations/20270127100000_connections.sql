-- Laboratories, part 5: a clinic and a laboratory find each other by code.
--
-- The owner's answers of 2026-12-31 (PROGRESS.md, "The owner's answers about step 3"):
-- each laboratory and each clinic has a code; typing the other side's code connects the
-- two at once; either side can end it; a code can be replaced. A clinic edits its own
-- details once it has an account, and before that the laboratory that added it. One
-- sign-in of a doctor shows the clinic's jobs at all its laboratories.
--
-- So from here a clinic can work with several laboratories, and three things that were
-- harmless while every clinic was one laboratory's become one laboratory reaching into
-- what a clinic has with another. This migration closes them with the door it opens:
--
--   * A clinic's people. Whoever is given an account of a clinic reads that clinic's
--     jobs at every laboratory it works with, patients included. So a clinic is in one
--     of two states. It is KEPT by the laboratory that added it by hand: that laboratory
--     adds its doctors, invites them and closes their accounts, as before. Or it STANDS
--     ON ITS OWN, from the first time a code connects it (or from the start, when the
--     administrator adds it and there are several laboratories): then no laboratory
--     gives or closes an account in it; the administrator does (`clinic_independent`).
--     The state is the clinic's own, so what a laboratory is told never depends on
--     another laboratory's rows.
--   * A clinic's details: the clinic's own once it has an account (`clinic_edits_itself`
--     for the laboratory from then). The laboratory that keeps a clinic has them until
--     then, and keeps deciding its kind and whether it is in use.
--   * Whether a clinic sees its invoices was one switch on the clinic, so one laboratory
--     would have hidden another's invoices. It is a switch of the pair now.
--
-- Parting ends what is new, never what is there: the jobs the two did together stay
-- with both, and can be finished, delivered, invoiced and paid. No new job is opened
-- for a clinic that left, and its doctors can send no new inquiry (part 3 already asks
-- for a laboratory the clinic works with today).

-- ---------------------------------------------------------------------------------------
-- 1. Codes
-- ---------------------------------------------------------------------------------------

-- One code per laboratory and per clinic, replaced in place. Whoever knows a code can
-- connect, so nobody reads this table: a code is read and replaced through functions, by
-- the people it belongs to. The row says who changed it last and when; it is not copied
-- into the audit log, which keeps whole rows.
create table public.connection_codes (
  id uuid primary key default gen_random_uuid(),
  laboratory_id uuid references public.laboratories (id),
  clinic_id uuid references public.clinics (id),
  code text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references public.profiles (id),
  constraint connection_codes_code_key unique (code),
  constraint connection_codes_laboratory_key unique (laboratory_id),
  constraint connection_codes_clinic_key unique (clinic_id),
  constraint connection_codes_one_party check (num_nonnulls(laboratory_id, clinic_id) = 1),
  constraint connection_codes_format check (code ~ '^[A-HJ-NP-Z2-9]{8}$')
);

comment on table public.connection_codes is
  'The code of a laboratory or of a clinic. Typing the other side''s code connects the two. Read and replaced through functions only.';

alter table public.connection_codes enable row level security;
revoke all on public.connection_codes from public, anon, authenticated;

-- Wrong codes, so that codes cannot be tried one after another: five an hour for one
-- account. Written by `connect_by_code` alone, which answers a wrong code instead of
-- raising (a raised error would take the row back with it).
create table public.connection_attempts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

comment on table public.connection_attempts is
  'Wrong connection codes typed by an account, kept for a day. No policy: only connect_by_code touches it.';

create index connection_attempts_profile_idx
  on public.connection_attempts (profile_id, attempted_at desc);

alter table public.connection_attempts enable row level security;
revoke all on public.connection_attempts from public, anon, authenticated;

-- Eight characters of 32 that cannot be mistaken for one another (no I, O, 0 or 1): a
-- million million codes. The randomness is the database's own (gen_random_uuid; no
-- extension), from bytes of the identifier that carry no version or variant bits.
create function private.new_connection_code() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
    v_code := '';
    for i in 0..3 loop
      v_code := v_code
        || substr(v_alphabet, 1 + get_byte(v_bytes, i) % 32, 1)
        || substr(v_alphabet, 1 + get_byte(v_bytes, 16 + i) % 32, 1);
    end loop;
    exit when not exists (select 1 from public.connection_codes c where c.code = v_code);
  end loop;
  return v_code;
end
$$;

revoke all on function private.new_connection_code() from public, anon, authenticated;

-- A clinic has a code from the moment it is added, whoever adds it.
create function private.give_clinic_code() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.connection_codes (clinic_id, code)
  values (new.id, private.new_connection_code());
  return null;
end
$$;

revoke all on function private.give_clinic_code() from public, anon, authenticated;

create trigger clinics_code after insert on public.clinics
  for each row execute function private.give_clinic_code();

-- A laboratory starts with a code too (part 3: whatever every laboratory has from its
-- first day is added here).
create or replace function private.start_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.counters (key, laboratory_id, value) values ('job', new.id, 0);
  insert into public.invoice_settings (laboratory_id) values (new.id);
  insert into public.retention_settings (laboratory_id, category)
  select new.id, c.category
  from unnest(enum_range(null::public.retention_category)) as c (category);
  insert into public.connection_codes (laboratory_id, code)
  values (new.id, private.new_connection_code());
  return new;
end
$$;

-- The laboratories and the clinics there are. One at a time: a code is checked against
-- the codes written before it.
do $do$
declare
  r record;
begin
  for r in select l.id from public.laboratories l order by l.created_at, l.id loop
    insert into public.connection_codes (laboratory_id, code)
    values (r.id, private.new_connection_code());
  end loop;
  for r in select c.id from public.clinics c order by c.created_at, c.id loop
    insert into public.connection_codes (clinic_id, code)
    values (r.id, private.new_connection_code());
  end loop;
end
$do$;

-- ---------------------------------------------------------------------------------------
-- 2. A clinic's standing, and the switch of the pair
-- ---------------------------------------------------------------------------------------

-- Null: the clinic is kept by the one laboratory it works with. Set: it stands on its
-- own. Written by the triggers and by `connect_by_code` alone; nobody has a right to
-- the column.
alter table public.clinics add column independent_since timestamptz;

comment on column public.clinics.independent_since is
  'Since when the clinic stands on its own (a code connected it, or the administrator added it among several laboratories). Null: kept by the laboratory that added it.';

grant select (independent_since) on public.clinics to authenticated;

alter table public.laboratory_clinics add column shares_invoices boolean not null default true;

comment on column public.laboratory_clinics.shares_invoices is
  'Whether the clinic sees the invoices this laboratory made for it. On from the start; the laboratory''s owner switches it.';

-- What each clinic had. Nobody did this, so nothing is written to the audit log.
alter table public.laboratory_clinics disable trigger laboratory_clinics_audit;

update public.laboratory_clinics lc
set shares_invoices = c.shares_invoices
from public.clinics c
where c.id = lc.clinic_id and lc.shares_invoices is distinct from c.shares_invoices;

alter table public.laboratory_clinics enable trigger laboratory_clinics_audit;

-- The view of clinics names the table's columns, so it goes and comes back around the
-- two changes (the functions that read it are bound when they run).
drop view private.clinics;
alter table public.clinics drop column shares_invoices;

create view private.clinics as
select c.* from public.clinics c
where (select private.current_laboratory_id()) is null
   or exists (
     select 1 from public.laboratory_clinics lc
     where lc.clinic_id = c.id and lc.laboratory_id = (select private.current_laboratory_id())
   );

revoke all on private.clinics from public, anon, authenticated, service_role;

-- Whether the asker's laboratory works with a clinic today.
create function private.working_with(p_clinic_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.laboratory_clinics lc
    where lc.clinic_id = p_clinic_id
      and lc.laboratory_id = private.current_laboratory_id()
      and lc.disconnected_at is null
  )
$$;

-- Whether the asker's laboratory keeps a clinic: it works with it today and the clinic
-- does not stand on its own.
create function private.keeps_clinic(p_clinic_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.working_with(p_clinic_id)
    and exists (
      select 1 from private.clinics c
      where c.id = p_clinic_id and c.independent_since is null
    )
$$;

-- Whether somebody of a clinic has an account, in whatever state: from then on the
-- clinic's details are its own.
create function private.clinic_has_account(p_clinic_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.dentists d
    where d.clinic_id = p_clinic_id and d.profile_id is not null
  )
$$;

revoke all on function private.working_with(uuid) from public, anon;
revoke all on function private.keeps_clinic(uuid) from public, anon;
revoke all on function private.clinic_has_account(uuid) from public, anon;
grant execute on function private.working_with(uuid) to authenticated;
grant execute on function private.keeps_clinic(uuid) to authenticated;
grant execute on function private.clinic_has_account(uuid) to authenticated;

-- A clinic comes to stand on its own once and stays so. The links a laboratory made
-- into it and nobody has used yet stop working: the person such a link was sent to was
-- chosen by one laboratory, and would read what the clinic has with every other. They
-- are found whichever laboratory made them, so this goes past the views.
create function private.free_clinic(p_clinic_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.set_audit_action('clinic.independent');
  update public.clinics c
  set independent_since = now()
  where c.id = p_clinic_id and c.independent_since is null;
  if found then
    update public.invitations i
    set revoked_at = now()
    where i.clinic_id = p_clinic_id and i.used_at is null and i.revoked_at is null
      and i.laboratory_id is not null;
  end if;
  perform private.set_audit_action('');
end
$$;

revoke all on function private.free_clinic(uuid) from public, anon, authenticated;

-- Which laboratory a new clinic is connected to: the laboratory of whoever adds it, or
-- the one laboratory there is. (The fallback of part 1, moved here so that the standing
-- below asks the same question.)
create function private.new_clinic_laboratory() returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_laboratory_id(), private.only_laboratory())
$$;

revoke all on function private.new_clinic_laboratory() from public, anon, authenticated;

create or replace function private.connect_new_clinic() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_laboratory uuid := private.new_clinic_laboratory();
begin
  if v_laboratory is not null then
    insert into public.laboratory_clinics (laboratory_id, clinic_id, connected_by)
    values (v_laboratory, new.id, (select auth.uid()))
    on conflict (laboratory_id, clinic_id) do nothing;
  end if;
  return null;
end
$$;

-- A clinic that no laboratory gets at its start stands on its own from the start.
create function private.new_clinic_standing() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.independent_since := case when private.new_clinic_laboratory() is null then now() end;
  return new;
end
$$;

revoke all on function private.new_clinic_standing() from public, anon, authenticated;

create trigger clinics_standing before insert on public.clinics
  for each row execute function private.new_clinic_standing();

-- Whatever road connects a clinic to a second laboratory, the clinic stands on its own
-- from then: a kept clinic has one laboratory, always.
create function private.second_laboratory_frees_clinic() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.laboratory_clinics lc
    where lc.clinic_id = new.clinic_id and lc.laboratory_id <> new.laboratory_id
  ) then
    perform private.free_clinic(new.clinic_id);
  end if;
  return null;
end
$$;

revoke all on function private.second_laboratory_frees_clinic() from public, anon, authenticated;

create trigger laboratory_clinics_frees after insert on public.laboratory_clinics
  for each row execute function private.second_laboratory_frees_clinic();

-- A clinic's row: the laboratory that keeps it. Its kind and whether it is in use are
-- how that one laboratory treats its client, and stay the laboratory's. Its details
-- (name, address, OIB, e-mail, phone) are the clinic's own once somebody of it has an
-- account: a policy cannot tell columns apart, so a trigger says it.
drop policy clinics_update_owner on public.clinics;
create policy clinics_update_owner on public.clinics
  for update to authenticated
  using ((select private.is_owner()) and private.keeps_clinic(id))
  with check ((select private.is_owner()) and private.keeps_clinic(id));

create function private.clinic_details_are_its_own() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.current_laboratory_id() is not null
     and private.clinic_has_account(old.id)
     and (new.name, new.address, new.oib, new.email, new.phone)
         is distinct from (old.name, old.address, old.oib, old.email, old.phone) then
    raise exception 'clinic_edits_itself';
  end if;
  return new;
end
$$;

revoke all on function private.clinic_details_are_its_own() from public, anon, authenticated;

create trigger clinics_details before update on public.clinics
  for each row execute function private.clinic_details_are_its_own();

-- A clinic's doctors: the laboratory that keeps the clinic.
drop policy dentists_insert_owner on public.dentists;
create policy dentists_insert_owner on public.dentists
  for insert to authenticated
  with check ((select private.is_owner()) and private.keeps_clinic(clinic_id));

drop policy dentists_update_owner on public.dentists;
create policy dentists_update_owner on public.dentists
  for update to authenticated
  using ((select private.is_owner()) and private.keeps_clinic(clinic_id))
  with check ((select private.is_owner()) and private.keeps_clinic(clinic_id));

-- A dentist reads the name of a laboratory the clinic worked with, and of its work
-- types, after the two have parted: they are on the jobs that stay. What can be ordered
-- is still decided by `submit_inquiry`, which asks for a laboratory of today.
grant execute on function private.clinic_laboratories_ever() to authenticated;

drop policy laboratories_select_clinic on public.laboratories;
create policy laboratories_select_clinic on public.laboratories
  for select to authenticated
  using (id in (select private.clinic_laboratories_ever()));

drop policy work_types_select_lab_and_dentists on public.work_types;
create policy work_types_select_lab_and_dentists on public.work_types
  for select to authenticated
  using (
    (select private.active_role()) in ('owner', 'employee')
    or (
      (select private.active_role()) = 'dentist'
      and laboratory_id in (select private.clinic_laboratories_ever())
    )
  );

-- ---------------------------------------------------------------------------------------
-- 3. Whether a clinic sees its invoices is the pair's
-- ---------------------------------------------------------------------------------------

create function private.shares_invoices(p_laboratory_id uuid, p_clinic_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select lc.shares_invoices from public.laboratory_clinics lc
      where lc.laboratory_id = p_laboratory_id and lc.clinic_id = p_clinic_id
    ),
    false
  )
$$;

revoke all on function private.shares_invoices(uuid, uuid) from public, anon, authenticated;

create or replace function public.set_clinic_invoice_sharing(p_clinic_id uuid, p_shared boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shared is null then
    raise exception 'value_required';
  end if;
  perform private.set_audit_action('clinic.invoice_sharing_changed');
  update public.laboratory_clinics lc
  set shares_invoices = p_shared
  where lc.clinic_id = p_clinic_id
    and lc.laboratory_id = private.current_laboratory_id()
    and lc.shares_invoices is distinct from p_shared;
  perform private.set_audit_action('');
  if not private.connected_clinic(p_clinic_id) then
    raise exception 'clinic_not_found';
  end if;
end
$$;

-- The five that read the switch (generated: the definition the database had, with the
-- clinic's column replaced by the pair's).

CREATE OR REPLACE FUNCTION private.can_read_document(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    (
      private.is_owner() and (
        exists (
          select 1 from private.purchase_documents d
          where d.bucket = p_bucket and d.storage_path = p_name
        )
        or exists (
          select 1 from private.invoices i
          where i.bucket = p_bucket and i.storage_path = p_name
        )
      )
    )
    or (
      private.is_accountant() and exists (
        select 1 from private.invoices i
        where i.bucket = p_bucket and i.storage_path = p_name and i.status = 'ready'
          and i.kind = 'r1'
      )
    )
    or exists (
      select 1
      from private.invoices i
      join private.clinics c on c.id = i.clinic_id
      where i.bucket = p_bucket
        and i.storage_path = p_name
        and i.status = 'ready'
        and (i.kind = 'cash' or private.shares_invoices(i.laboratory_id, i.clinic_id))
        and i.clinic_id = private.current_clinic_id()
    )
$function$;

CREATE OR REPLACE FUNCTION public.clinic_invoice_file(p_invoice_id uuid)
 RETURNS TABLE(bucket_name text, object_path text, file_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.bucket, i.storage_path, i.original_name
    from private.invoices i
    join private.clinics c on c.id = i.clinic_id
    where i.id = p_invoice_id
      and i.clinic_id = v_clinic
      and (i.kind = 'cash' or private.shares_invoices(i.laboratory_id, i.clinic_id))
      and i.status = 'ready';
  if not found then
    raise exception 'invoice_not_found';
  end if;
end
$function$;

-- One more column, so the function is made again and its right given again.
drop function public.clinic_invoices();

CREATE OR REPLACE FUNCTION public.clinic_invoices()
 RETURNS TABLE(invoice_id uuid, number text, issue_date date, due_date date, amount numeric, voided boolean, file_name text, kind text, paid numeric, outstanding numeric, payment_status text, overdue boolean, order_number text, can_order boolean, laboratory_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id, i.number, i.issue_date, i.due_date, i.amount, i.voided_at is not null,
           i.original_name, i.kind,
           case when s.tied then coalesce(p.paid, 0)::numeric(12, 2) end,
           case when s.tied then (i.amount - coalesce(p.paid, 0))::numeric(12, 2) end,
           case when s.tied then private.payment_status(i.amount, coalesce(p.paid, 0)) end,
           case when s.tied then
             (i.due_date is not null and i.due_date < private.today()
              and i.amount - coalesce(p.paid, 0) > 0)
           end,
           (select o.number from private.purchase_orders o where o.invoice_id = i.id),
           i.kind = 'r1' and i.source = 'created' and i.voided_at is null,
           (select lab.name from public.laboratories lab where lab.id = i.laboratory_id)
    from private.invoices i
    join private.clinics c on c.id = i.clinic_id
    cross join lateral (select i.source = 'created' and i.voided_at is null as tied) s
    left join lateral (
      select sum(a.amount) as paid
      from private.invoice_items it
      join private.payment_allocations a on a.job_id = it.job_id
      where it.invoice_id = i.id and not it.voided
    ) p on true
    where i.clinic_id = v_clinic
      and (i.kind = 'cash' or private.shares_invoices(i.laboratory_id, i.clinic_id))
      and i.status = 'ready'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$function$;

revoke all on function public.clinic_invoices() from public, anon, authenticated, service_role;
grant execute on function public.clinic_invoices() to authenticated;

-- One more column, so the function is made again and its right given again.
drop function public.clinic_statements();

CREATE OR REPLACE FUNCTION public.clinic_statements()
 RETURNS TABLE(statement_id uuid, number text, created_on date, dentist_name text, patient_name text, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoiced boolean, invoice_number text, laboratory_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select s.id, s.number, (s.created_at at time zone 'Europe/Zagreb')::date, d.full_name,
           p.patient_name, l.job_id, l.job_number, l.work_type, l.job_status, l.price, l.paid,
           l.invoice_id is not null,
           case when private.shares_invoices(s.laboratory_id, s.clinic_id) then l.invoice_number end,
           (select lab.name from public.laboratories lab where lab.id = s.laboratory_id)
    from private.statements s
    join private.clinics c on c.id = s.clinic_id
    join private.dentists d on d.id = s.dentist_id
    join private.statement_lines() l on l.statement_id = s.id
    join private.jobs j on j.id = l.job_id
    left join private.job_patient_data p on p.job_id = l.job_id
    where s.clinic_id = v_clinic and s.cancelled_at is null
    order by s.created_at desc, s.number desc, j.created_at, j.number
    limit 2000;
end
$function$;

revoke all on function public.clinic_statements() from public, anon, authenticated, service_role;
grant execute on function public.clinic_statements() to authenticated;

CREATE OR REPLACE FUNCTION public.create_clinic_order(p_invoice_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.current_clinic_id();
  v_invoice public.invoices;
  v_id uuid;
  v_day date;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- The invoice is held while the order is made, so two presses make one order.
  select i.* into v_invoice
  from private.invoices i
  join private.clinics c on c.id = i.clinic_id
  where i.id = p_invoice_id
    and i.clinic_id = v_clinic
    and private.shares_invoices(i.laboratory_id, i.clinic_id)
    and i.kind = 'r1'
    and i.source = 'created'
    and i.status = 'ready'
    and i.voided_at is null
  for no key update of i;
  if not found then
    raise exception 'invoice_not_found';
  end if;

  select o.id into v_id from private.purchase_orders o where o.invoice_id = v_invoice.id;
  if found then
    return v_id;
  end if;

  select coalesce(min(j.received_date), v_invoice.issue_date) into v_day
  from private.invoice_items it
  join private.jobs j on j.id = it.job_id
  where it.invoice_id = v_invoice.id;

  perform private.set_audit_action('order.created');
  insert into public.purchase_orders (invoice_id, clinic_id, number, order_date, created_by)
  values (
    v_invoice.id, v_clinic,
    private.next_order_number(v_clinic, (now() at time zone 'Europe/Zagreb')::date),
    least(v_day, v_invoice.issue_date), (select auth.uid())
  )
  returning id into v_id;
  return v_id;
end
$function$;

-- One more column, so the function is made again and its right given again.
drop function public.clinic_debt();

CREATE OR REPLACE FUNCTION public.clinic_debt()
 RETURNS TABLE(job_id uuid, job_number text, work_type_name text, price numeric, paid numeric, outstanding numeric, due_date date, overdue boolean, laboratory_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false),
           (select lab.name from public.laboratories lab where lab.id = j.laboratory_id)
    from private.job_balances() b
    join private.jobs j on j.id = b.job_id
    join private.work_types w on w.id = j.work_type_id
    where b.clinic_id = v_clinic and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number
    limit 500;
end
$function$;

revoke all on function public.clinic_debt() from public, anon, authenticated, service_role;
grant execute on function public.clinic_debt() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. Connecting and parting
-- ---------------------------------------------------------------------------------------

-- Who is told. The owners of one laboratory, whoever acts (a dentist belongs to none);
-- the doctors of one clinic who have an account. Never the one who acted.
create function private.notify_laboratory(p_laboratory_id uuid, p_type text, p_payload jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
    and p.laboratory_id = p_laboratory_id
    and p.id is distinct from (select auth.uid())
$$;

create function private.notify_clinic(p_clinic_id uuid, p_type text, p_payload jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.dentists d
  join public.profiles p on p.id = d.profile_id
  where d.clinic_id = p_clinic_id and d.is_active
    and p.role = 'dentist' and p.status = 'active'
    and p.id is distinct from (select auth.uid())
$$;

revoke all on function private.notify_laboratory(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function private.notify_clinic(uuid, text, jsonb) from public, anon, authenticated;

-- Whose code the caller holds: an owner the laboratory's, a doctor the clinic's. Nobody
-- else has one.
create function private.my_code_row() returns public.connection_codes
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_row public.connection_codes;
begin
  if private.is_owner() then
    select * into v_row from public.connection_codes c
    where c.laboratory_id = private.current_laboratory_id();
  elsif private.has_role('dentist') and private.current_clinic_id() is not null then
    select * into v_row from public.connection_codes c
    where c.clinic_id = private.current_clinic_id();
  else
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_row.id is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return v_row;
end
$$;

revoke all on function private.my_code_row() from public, anon, authenticated;

create function public.my_connection_code() returns text
language sql stable security definer set search_path = ''
as $$
  select (private.my_code_row()).code
$$;

-- A new code. The old one stops working at once; who is connected stays connected. The
-- new one is read with `my_connection_code`.
create function public.replace_connection_code() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.connection_codes := private.my_code_row();
begin
  update public.connection_codes c
  set code = private.new_connection_code(), changed_at = now(), changed_by = (select auth.uid())
  where c.id = v_row.id;
end
$$;

-- Typing the other side's code connects the two at once: an owner types a clinic's, a
-- doctor a laboratory's. The answer is a word, never an error, for a code that is not
-- there: the try is counted, and after five wrong ones in an hour the account waits.
-- The other side is told.
create function public.connect_by_code(p_code text)
returns table (outcome text, party_name text)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_variable
declare
  v_me uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_laboratory uuid;
  v_clinic uuid;
  v_by_laboratory boolean := false;
  v_laboratory_name text;
  v_clinic_name text;
  v_changed integer;
begin
  if private.is_owner() then
    v_laboratory := private.current_laboratory_id();
    v_by_laboratory := true;
  elsif private.has_role('dentist') then
    v_clinic := private.current_clinic_id();
  end if;
  if v_laboratory is null and v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if (
    select count(*) from public.connection_attempts a
    where a.profile_id = v_me and a.attempted_at > now() - interval '1 hour'
  ) >= 5 then
    return query select 'too_many_attempts'::text, null::text;
    return;
  end if;

  if v_by_laboratory then
    select c.clinic_id into v_clinic
    from public.connection_codes c
    where c.code = v_code and c.clinic_id is not null;
  else
    select c.laboratory_id into v_laboratory
    from public.connection_codes c
    join public.laboratories l on l.id = c.laboratory_id
    where c.code = v_code and l.is_active;
  end if;

  if v_laboratory is null or v_clinic is null then
    delete from public.connection_attempts a
    where a.profile_id = v_me and a.attempted_at < now() - interval '1 day';
    insert into public.connection_attempts (profile_id) values (v_me);
    return query select 'code_not_found'::text, null::text;
    return;
  end if;

  perform private.set_audit_action('connection.made');
  insert into public.laboratory_clinics as lc (laboratory_id, clinic_id, connected_by)
  values (v_laboratory, v_clinic, v_me)
  on conflict (laboratory_id, clinic_id) do update
    set disconnected_at = null, disconnected_by = null, connected_at = now(), connected_by = v_me
    where lc.disconnected_at is not null;
  get diagnostics v_changed = row_count;
  perform private.set_audit_action('');

  -- A clinic that a code connected stands on its own from then.
  if v_changed > 0 then
    perform private.free_clinic(v_clinic);
  end if;

  select l.name into v_laboratory_name from public.laboratories l where l.id = v_laboratory;
  -- Through the view: the clinic is the laboratory's now, or the doctor's own.
  select c.name into v_clinic_name from private.clinics c where c.id = v_clinic;

  if v_changed = 0 then
    return query select 'already_connected'::text,
      case when v_by_laboratory then v_clinic_name else v_laboratory_name end;
    return;
  end if;

  if v_by_laboratory then
    perform private.notify_clinic(
      v_clinic, 'connection_made',
      jsonb_build_object('laboratory_name', v_laboratory_name)
    );
  else
    perform private.notify_laboratory(
      v_laboratory, 'connection_made',
      jsonb_build_object('clinic_id', v_clinic, 'clinic_name', v_clinic_name)
    );
  end if;

  return query select 'connected'::text,
    case when v_by_laboratory then v_clinic_name else v_laboratory_name end;
end
$$;

-- Either side ends it: the laboratory's owner, or a doctor of the clinic. The
-- connection is named by its own id, so nothing here names a laboratory. What the two
-- did together stays with both; only what is new stops.
create function public.end_connection(p_connection_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_link public.laboratory_clinics;
  v_by_laboratory boolean := private.is_owner();
  v_clinic uuid;
begin
  if not v_by_laboratory then
    if private.has_role('dentist') then
      v_clinic := private.current_clinic_id();
    end if;
    if v_clinic is null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;

  select * into v_link
  from public.laboratory_clinics lc
  where lc.id = p_connection_id
    and lc.disconnected_at is null
    and case
          when v_by_laboratory then lc.laboratory_id = private.current_laboratory_id()
          else lc.clinic_id = v_clinic
        end
  for update;
  if not found then
    raise exception 'connection_not_found';
  end if;
  -- A clinic nobody signs in to could never come back: its code is read by its own
  -- people alone. Such a clinic is the laboratory's own record: switched off, not left.
  if v_by_laboratory and not private.clinic_has_account(v_link.clinic_id) then
    raise exception 'clinic_without_account';
  end if;

  perform private.set_audit_action('connection.ended');
  update public.laboratory_clinics lc
  set disconnected_at = now(), disconnected_by = v_me
  where lc.id = v_link.id;
  perform private.set_audit_action('');

  if v_by_laboratory then
    perform private.notify_clinic(
      v_link.clinic_id, 'connection_ended',
      jsonb_build_object(
        'laboratory_name',
        (select l.name from public.laboratories l where l.id = v_link.laboratory_id)
      )
    );
  else
    perform private.notify_laboratory(
      v_link.laboratory_id, 'connection_ended',
      jsonb_build_object(
        'clinic_id', v_link.clinic_id,
        'clinic_name', (select c.name from private.clinics c where c.id = v_link.clinic_id)
      )
    );
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. A clinic's own details
-- ---------------------------------------------------------------------------------------

-- Any doctor of the clinic who has an account. Which clinic comes from the account. The
-- kind of the clinic and whether it is in use are not details: they stay as they are.
create function public.update_my_clinic(
  p_name text,
  p_address text default null,
  p_oib text default null,
  p_email text default null,
  p_phone text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if private.has_role('dentist') then
    v_clinic := private.current_clinic_id();
  end if;
  if v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'name_required';
  end if;

  perform private.set_audit_action('clinic.updated_by_clinic');
  update private.clinics c
  set name = v_name,
      address = nullif(btrim(coalesce(p_address, '')), ''),
      oib = nullif(btrim(coalesce(p_oib, '')), ''),
      email = nullif(btrim(coalesce(p_email, '')), ''),
      phone = nullif(btrim(coalesce(p_phone, '')), '')
  where c.id = v_clinic;
  perform private.set_audit_action('');
end
$$;

revoke all on function public.my_connection_code() from public, anon, authenticated, service_role;
revoke all on function public.replace_connection_code() from public, anon, authenticated, service_role;
revoke all on function public.connect_by_code(text) from public, anon, authenticated, service_role;
revoke all on function public.end_connection(uuid) from public, anon, authenticated, service_role;
revoke all on function public.update_my_clinic(text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.my_connection_code() to authenticated;
grant execute on function public.replace_connection_code() to authenticated;
grant execute on function public.connect_by_code(text) to authenticated;
grant execute on function public.end_connection(uuid) to authenticated;
grant execute on function public.update_my_clinic(text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 6. The functions that follow from it (generated: the definition the database had, with
--    the lines marked "part 5" added)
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
  if not private.is_owner() then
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

-- An inquiry is not moved to another laboratory by changing its kind of work.
CREATE OR REPLACE FUNCTION public.update_inquiry(p_job_id uuid, p_work_type_id uuid, p_description text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_patient public.job_patient_data;
  v_fields text[] := '{}';
begin
  v_job := private.open_inquiry_for_dentist(p_job_id);

  if p_work_type_id is distinct from v_job.work_type_id and not exists (
    select 1 from private.work_types w where w.id = p_work_type_id and w.is_active
      -- Part 5: a clinic with several laboratories reads the kinds of work of each. An
      -- inquiry stays where it was sent: another laboratory's kind of work is not there.
      and w.laboratory_id = v_job.laboratory_id
  ) then
    raise exception 'work_type_not_found';
  end if;
  -- A date that was fine when the inquiry was sent may stay; a new one must not be past.
  if p_requested_date is distinct from v_job.requested_date
     and p_requested_date < private.today() then
    raise exception 'date_in_past';
  end if;

  select * into v_patient from private.job_patient_data where job_id = p_job_id for update;

  -- Names of what changed, for the history. Values are not copied there.
  if p_work_type_id is distinct from v_job.work_type_id then
    v_fields := array_append(v_fields, 'work_type');
  end if;
  if private.blank_to_null(p_description) is distinct from v_job.description then
    v_fields := array_append(v_fields, 'description');
  end if;
  if p_requested_date is distinct from v_job.requested_date then
    v_fields := array_append(v_fields, 'requested_date');
  end if;
  if private.blank_to_null(p_patient_name) is distinct from v_patient.patient_name
     or private.blank_to_null(p_patient_reference) is distinct from v_patient.patient_reference
     or private.blank_to_null(p_case_description) is distinct from v_patient.case_description then
    v_fields := array_append(v_fields, 'patient');
  end if;

  if cardinality(v_fields) = 0 then
    return;
  end if;

  perform private.set_audit_action('inquiry.updated');

  update private.jobs
  set work_type_id = p_work_type_id,
      description = private.blank_to_null(p_description),
      requested_date = p_requested_date
  where id = p_job_id;

  update private.job_patient_data
  set patient_name = private.blank_to_null(p_patient_name),
      patient_reference = private.blank_to_null(p_patient_reference),
      case_description = private.blank_to_null(p_case_description)
  where job_id = p_job_id;

  perform private.add_job_event(
    p_job_id, 'inquiry.updated', jsonb_build_object('fields', to_jsonb(v_fields)), false, true
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.create_invitation(p_email text, p_role public.user_role, p_full_name text, p_token_hash text, p_clinic_id uuid DEFAULT NULL::uuid, p_dentist_id uuid DEFAULT NULL::uuid, p_phone text DEFAULT NULL::text, p_laboratory_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- Part 5: an account of a clinic reads its jobs at every laboratory, so a laboratory
    -- gives one only in a clinic it keeps.
    if not v_admin then
      if not private.working_with(p_clinic_id) then
        raise exception 'clinic_not_connected';
      end if;
      if not private.keeps_clinic(p_clinic_id) then
        raise exception 'clinic_independent';
      end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.renew_invitation(p_invitation_id uuid, p_token_hash text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_admin boolean := private.is_admin();
begin
  if not (private.is_owner() or v_admin) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'token_invalid';
  end if;

  -- Part 5: no new link into a clinic the laboratory no longer keeps.
  if not v_admin and exists (
    select 1 from private.invitations i
    where i.id = p_invitation_id and i.clinic_id is not null
      and not private.keeps_clinic(i.clinic_id)
  ) then
    raise exception 'clinic_independent';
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
$function$;

CREATE OR REPLACE FUNCTION public.set_user_active(p_profile_id uuid, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  select * into v_profile from private.profiles where id = p_profile_id for update;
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
  -- Part 5: a doctor's account is the laboratory's to close or open only while it
  -- keeps the clinic.
  if not v_admin and v_profile.role = 'dentist' and exists (
    select 1 from private.dentists d
    where d.profile_id = p_profile_id and not private.keeps_clinic(d.clinic_id)
  ) then
    raise exception 'clinic_independent';
  end if;

  if p_active then
    if v_profile.status = 'active' then
      return;
    end if;
    if v_profile.status <> 'deactivated' then
      raise exception 'profile_not_deactivated';
    end if;
    perform private.set_audit_action('user.reactivated');
    update private.profiles set status = 'active' where id = p_profile_id;
  else
    if v_profile.status = 'deactivated' then
      return;
    end if;
    if v_profile.status <> 'active' then
      raise exception 'profile_not_active';
    end if;
    perform private.set_audit_action('user.deactivated');
    update private.profiles set status = 'deactivated' where id = p_profile_id;
  end if;

  perform private.set_audit_action('');
end
$function$;
