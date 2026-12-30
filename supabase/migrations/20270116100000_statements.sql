-- "Obračun" (the owner, 2026-12-30): before anything is invoiced or paid, the owner puts
-- the jobs of ONE patient of ONE dentist together.
--
--   "Patient Ivan has 3 Posao regarding him and [an obračun] is created: Lab Uzorak has
--    patient Ivan and 3 jobs. Owner goes to dentist and then dentist says okay i will pay
--    in Cash for 1 job and for 2 i want invoice. … If he presses Create R1 … he can select
--    jobs for invoice (that are already included) … and R1 invoice is created, that 1 job
--    stays … and then he can Record Payment."
--
--   * statements       one obračun: its number (O-1/2027), the clinic and the dentist.
--   * statement_jobs   the jobs on it. A job is on one obračun that stands at a time.
--
-- An obračun is not an invoice and has no PDF: it is seen on screen, by the owner and by
-- the dentists of its clinic. An invoice (R1) from jobs is now made ONLY from an obračun,
-- for some or all of its jobs; what stays on it is paid without an invoice ("Upiši
-- uplatu"). It is finished, never by a stored mark, when each of its jobs is either on an
-- invoice that stands or paid in full.
--
-- It replaces the record of cash (invoices.kind = 'cash', 20270111100000): none is made
-- any more. The column and what reads it stay for the ones that exist.
--
-- The owner also said: "job ALWAYS has a patient and make that field mandatory".

-- ---------------------------------------------------------------------------------------
-- 1. A job always has a patient
-- ---------------------------------------------------------------------------------------

-- Every way of writing a patient's data goes through this table (create_job, update_job,
-- submit_inquiry, update_inquiry), so the rule is here and not in four functions. The one
-- writer that may empty the name is the deletion after the retention period.
create function private.require_patient() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if nullif(btrim(coalesce(new.patient_name, '')), '') is null
     and coalesce(current_setting('app.audit_action', true), '')
         <> 'retention.patient_data_deleted' then
    raise exception 'patient_required';
  end if;
  return new;
end
$$;

revoke all on function private.require_patient() from public, anon, authenticated, service_role;

create trigger job_patient_data_require_patient
  before insert or update on public.job_patient_data
  for each row execute function private.require_patient();

-- ---------------------------------------------------------------------------------------
-- 2. The tables
-- ---------------------------------------------------------------------------------------

create table public.statements (
  id uuid primary key default gen_random_uuid(),
  number text not null unique
    constraint statements_number_length check (char_length(number) between 1 and 40),
  clinic_id uuid not null references public.clinics (id),
  dentist_id uuid not null,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id),
  constraint statements_dentist_in_clinic
    foreign key (dentist_id, clinic_id) references public.dentists (id, clinic_id)
);

create index statements_clinic_idx on public.statements (clinic_id);
create index statements_created_idx on public.statements (created_at desc);

comment on table public.statements is
  'An obračun: the jobs of one patient of one dentist, put together before they are invoiced or paid. Not an invoice. Written by its functions alone.';

create table public.statement_jobs (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.statements (id),
  job_id uuid not null references public.jobs (id),
  added_at timestamptz not null default now(),
  added_by uuid references public.profiles (id),
  -- A job taken off, or the job of an obračun that was cancelled, keeps its row.
  removed_at timestamptz,
  removed_by uuid references public.profiles (id)
);

create index statement_jobs_statement_idx on public.statement_jobs (statement_id);
-- A job is on one obračun that stands.
create unique index statement_jobs_one_per_job on public.statement_jobs (job_id)
  where removed_at is null;

comment on table public.statement_jobs is
  'The jobs of an obračun. A row is never deleted: a job taken off has removed_at.';

create trigger statements_no_delete before delete on public.statements
  for each row execute function private.forbid_change();
create trigger statements_no_truncate before truncate on public.statements
  for each statement execute function private.forbid_change();
create trigger statement_jobs_no_delete before delete on public.statement_jobs
  for each row execute function private.forbid_change();
create trigger statement_jobs_no_truncate before truncate on public.statement_jobs
  for each statement execute function private.forbid_change();
create trigger statements_audit after insert or update or delete on public.statements
  for each row execute function private.audit_row_change();
create trigger statement_jobs_audit after insert or update or delete on public.statement_jobs
  for each row execute function private.audit_row_change();

alter table public.statements enable row level security;
alter table public.statement_jobs enable row level security;

-- The owner reads them. A dentist comes through clinic_statements(), as for invoices; the
-- accountant and the employees read nothing of them.
create policy statements_select_owner on public.statements
  for select to authenticated
  using ((select private.is_owner()));
create policy statement_jobs_select_owner on public.statement_jobs
  for select to authenticated
  using ((select private.is_owner()));

revoke all on table public.statements, public.statement_jobs from public, anon, authenticated;
grant select on table public.statements, public.statement_jobs to authenticated;

-- An invoice made from jobs says which obračun it came from.
alter table public.invoices
  add column statement_id uuid references public.statements (id),
  add constraint invoices_statement_is_made check (statement_id is null or source = 'created');

create index invoices_statement_idx on public.invoices (statement_id)
  where statement_id is not null;

-- ---------------------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------------------

-- Whose a job is (20270114100000). The owner now picks the patient from a list made of
-- these keys, so a name typed with two spaces between its words must not become a second
-- patient: runs of spaces count as one.
create or replace function private.job_patient_key(p_job_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when nullif(btrim(p.patient_name), '') is not null
      then 'n:' || private.fold(regexp_replace(btrim(p.patient_name), '\s+', ' ', 'g'))
    when nullif(btrim(p.patient_reference), '') is not null
      then 'r:' || private.fold(regexp_replace(btrim(p.patient_reference), '\s+', ' ', 'g'))
  end
  from public.job_patient_data p
  where p.job_id = p_job_id
$$;

-- O-1/2027, O-2/2027, …: one series per year, of the laboratory.
create function private.next_statement_number(p_date date) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_year text := to_char(p_date, 'YYYY');
  v_key text := 'statement_' || to_char(p_date, 'YYYY');
begin
  insert into public.counters (key, value) values (v_key, 0) on conflict (key) do nothing;
  return 'O-' || private.next_counter(v_key)::text || '/' || v_year;
end
$$;

-- The jobs that are on an obračun now, each with where it stands: its price, what is paid
-- of it, and the invoice that stands for it, if one does. Nothing here is stored.
create function private.statement_lines()
returns table (
  statement_id uuid,
  job_id uuid,
  job_number text,
  work_type text,
  job_status public.job_status,
  price numeric,
  paid numeric,
  invoice_id uuid,
  invoice_number text,
  added_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select sj.statement_id, j.id, j.number, w.name, j.status, f.price,
         coalesce(p.paid, 0)::numeric(12, 2), i.id, i.number, sj.added_at
  from public.statement_jobs sj
  join public.jobs j on j.id = sj.job_id
  join public.work_types w on w.id = j.work_type_id
  left join public.job_financials f on f.job_id = j.id
  left join lateral (
    select sum(a.amount) as paid from public.payment_allocations a where a.job_id = j.id
  ) p on true
  left join lateral (
    select inv.id, inv.number
    from public.invoice_items it
    join public.invoices inv on inv.id = it.invoice_id
    where it.job_id = j.id and not it.voided
    limit 1
  ) i on true
  where sj.removed_at is null
$$;

-- What every job must be to go on an obračun. The first job that is not says so, with its
-- number, and nothing is written.
create function private.check_statement_jobs(p_job_ids uuid[]) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_job record;
begin
  for v_job in
    select j.id, j.number, j.status, j.closed_at, f.price,
           coalesce(
             (select sum(a.amount) from public.payment_allocations a where a.job_id = j.id), 0
           ) as paid
    from public.jobs j
    left join public.job_financials f on f.job_id = j.id
    where j.id = any (p_job_ids)
    order by j.created_at, j.number
  loop
    if v_job.status = 'inquiry' or v_job.closed_at is not null then
      raise exception 'job_not_for_statement'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if private.job_patient_key(v_job.id) is null then
      raise exception 'job_no_patient'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if v_job.price is null then
      raise exception 'job_has_no_price'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if exists (
      select 1 from public.statement_jobs sj where sj.job_id = v_job.id and sj.removed_at is null
    ) then
      raise exception 'job_on_statement'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if exists (select 1 from public.invoice_items it where it.job_id = v_job.id and not it.voided) then
      raise exception 'job_already_invoiced'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if v_job.paid >= v_job.price then
      raise exception 'job_paid_in_full'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
  end loop;
end
$$;

revoke all on function
  private.next_statement_number(date), private.statement_lines(),
  private.check_statement_jobs(uuid[])
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 4. Making and changing an obračun (the owner)
-- ---------------------------------------------------------------------------------------

-- "Izradi obračun". The clinic, the dentist and the patient are the jobs' own: jobs of two
-- dentists or of two patients are refused. The same request key twice makes one obračun.
create function public.create_statement(p_job_ids uuid[], p_request_key uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid;
  v_found integer;
  v_dentists integer;
  v_clinic uuid;
  v_dentist uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'value_required';
  end if;
  select s.id into v_id from public.statements s where s.request_key = p_request_key;
  if found then
    return v_id;
  end if;

  if p_job_ids is null
     or cardinality(p_job_ids) not between 1 and 100
     or array_position(p_job_ids, null) is not null
     or cardinality(p_job_ids) <> (select count(distinct x) from unnest(p_job_ids) x) then
    raise exception 'statement_jobs_invalid';
  end if;

  select count(*), count(distinct j.dentist_id),
         (array_agg(j.clinic_id))[1], (array_agg(j.dentist_id))[1]
  into v_found, v_dentists, v_clinic, v_dentist
  from public.jobs j
  where j.id = any (p_job_ids);
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_found';
  end if;
  if v_dentists <> 1 then
    raise exception 'statement_one_dentist';
  end if;

  -- One obračun, invoice or payment of a clinic at a time (as in record_payment).
  perform 1 from public.clinics c where c.id = v_clinic for no key update;

  perform private.check_statement_jobs(p_job_ids);
  if (select count(distinct private.job_patient_key(x)) from unnest(p_job_ids) x) <> 1 then
    raise exception 'statement_one_patient';
  end if;

  perform private.set_audit_action('statement.created');
  insert into public.statements (number, clinic_id, dentist_id, request_key, created_by)
  values (private.next_statement_number(private.today()), v_clinic, v_dentist, p_request_key, v_me)
  returning id into v_id;
  insert into public.statement_jobs (statement_id, job_id, added_by)
  select v_id, x, v_me from unnest(p_job_ids) x;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.statement_added') from unnest(p_job_ids) x;
  return v_id;
end
$$;

-- "Dodaj posao": more jobs of the same patient and dentist.
create function public.add_statement_jobs(p_statement_id uuid, p_job_ids uuid[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_statement public.statements;
  v_found integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_statement
  from public.statements s
  where s.id = p_statement_id and s.cancelled_at is null
  for update;
  if not found then
    raise exception 'statement_not_found';
  end if;

  if p_job_ids is null
     or cardinality(p_job_ids) not between 1 and 100
     or array_position(p_job_ids, null) is not null
     or cardinality(p_job_ids) <> (select count(distinct x) from unnest(p_job_ids) x) then
    raise exception 'statement_jobs_invalid';
  end if;

  select count(*) into v_found from public.jobs j where j.id = any (p_job_ids);
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_found';
  end if;
  if exists (
    select 1 from public.jobs j
    where j.id = any (p_job_ids)
      and (j.clinic_id <> v_statement.clinic_id or j.dentist_id <> v_statement.dentist_id)
  ) then
    raise exception 'statement_one_dentist';
  end if;

  perform private.check_statement_jobs(p_job_ids);
  if (
    select count(distinct private.job_patient_key(x.job_id))
    from (
      select unnest(p_job_ids) as job_id
      union
      select sj.job_id from public.statement_jobs sj
      where sj.statement_id = v_statement.id and sj.removed_at is null
    ) x
  ) <> 1 then
    raise exception 'statement_one_patient';
  end if;

  perform private.set_audit_action('statement.jobs_added');
  insert into public.statement_jobs (statement_id, job_id, added_by)
  select v_statement.id, x, v_me from unnest(p_job_ids) x;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.statement_added') from unnest(p_job_ids) x;
end
$$;

-- "Ukloni": a job nothing was done with yet. One on an invoice that stands, or one that
-- something was paid of, stays; and the last job is not taken off: the obračun is
-- cancelled instead.
create function public.remove_statement_job(p_statement_id uuid, p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_line record;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.statements s
  where s.id = p_statement_id and s.cancelled_at is null
  for update;
  if not found then
    raise exception 'statement_not_found';
  end if;

  select * into v_line
  from private.statement_lines() l
  where l.statement_id = p_statement_id and l.job_id = p_job_id;
  if not found then
    raise exception 'job_not_on_statement';
  end if;
  if v_line.invoice_id is not null then
    raise exception 'statement_job_invoiced'
      using detail = jsonb_build_object('number', v_line.job_number)::text;
  end if;
  if v_line.paid > 0 then
    raise exception 'statement_job_paid'
      using detail = jsonb_build_object('number', v_line.job_number)::text;
  end if;
  if (
    select count(*) from public.statement_jobs sj
    where sj.statement_id = p_statement_id and sj.removed_at is null
  ) = 1 then
    raise exception 'statement_last_job';
  end if;

  perform private.set_audit_action('statement.job_removed');
  update public.statement_jobs sj
  set removed_at = now(), removed_by = v_me
  where sj.statement_id = p_statement_id and sj.job_id = p_job_id and sj.removed_at is null;
  perform private.set_audit_action('');

  perform private.finance_event(p_job_id, 'finance.statement_removed');
end
$$;

-- "Poništi obračun": only while nothing was made of it. Its jobs are free again. A
-- cancelled obračun stays on the list and its number is not used again.
create function public.cancel_statement(p_statement_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_statement public.statements;
  v_jobs uuid[];
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_statement from public.statements s where s.id = p_statement_id for update;
  if not found then
    raise exception 'statement_not_found';
  end if;
  if v_statement.cancelled_at is not null then
    return;
  end if;
  if exists (
    select 1 from private.statement_lines() l
    where l.statement_id = p_statement_id and (l.invoice_id is not null or l.paid > 0)
  ) then
    raise exception 'statement_in_use';
  end if;

  select array_agg(sj.job_id) into v_jobs
  from public.statement_jobs sj
  where sj.statement_id = p_statement_id and sj.removed_at is null;

  perform private.set_audit_action('statement.cancelled');
  update public.statement_jobs sj
  set removed_at = now(), removed_by = v_me
  where sj.statement_id = p_statement_id and sj.removed_at is null;
  update public.statements s
  set cancelled_at = now(), cancelled_by = v_me
  where s.id = p_statement_id;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.statement_removed') from unnest(v_jobs) x;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. An invoice is made from an obračun
-- ---------------------------------------------------------------------------------------

drop function public.invoiceable_jobs(uuid);
drop function public.create_invoice(uuid, uuid[], uuid, date, date, text, text);

-- "Izradi R1": for some or all of the jobs of an obračun. Each must be finished, have a
-- price, be on no invoice that stands and have nothing paid of it yet. Always an invoice
-- (kind 'r1'): what the clinic pays without one stays on the obračun.
create function public.create_invoice(
  p_statement_id uuid,
  p_job_ids uuid[],
  p_request_key uuid,
  p_due_date date default null,
  p_delivery_date date default null,
  p_note text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := private.today();
  v_statement public.statements;
  v_clinic public.clinics;
  v_settings public.invoice_settings;
  v_id uuid;
  v_number text;
  v_total numeric := 0;
  v_delivery date := coalesce(p_delivery_date, private.today());
  v_line record;
  v_found integer := 0;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'value_required';
  end if;
  select i.id into v_id from public.invoices i where i.request_key = p_request_key;
  if found then
    return v_id;
  end if;

  select * into v_statement
  from public.statements s
  where s.id = p_statement_id and s.cancelled_at is null;
  if not found then
    raise exception 'statement_not_found';
  end if;

  -- One invoice or payment of a clinic at a time (as in record_payment).
  select * into v_clinic from public.clinics c where c.id = v_statement.clinic_id for no key update;
  select * into v_settings from public.invoice_settings s;
  if v_settings.issuer_name is null or v_settings.issuer_address is null
     or v_settings.issuer_oib is null then
    raise exception 'invoice_settings_missing';
  end if;

  if p_job_ids is null
     or cardinality(p_job_ids) not between 1 and 100
     or array_position(p_job_ids, null) is not null
     or cardinality(p_job_ids) <> (select count(distinct x) from unnest(p_job_ids) x) then
    raise exception 'invoice_jobs_invalid';
  end if;
  if p_due_date is not null and p_due_date < v_today then
    raise exception 'invoice_due_before_issue';
  end if;
  if v_delivery > v_today then
    raise exception 'invoice_delivery_in_future';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 500 then
    raise exception 'invoice_note_too_long';
  end if;

  -- Every job is checked before anything is written, and the total is theirs.
  for v_line in
    select l.*
    from private.statement_lines() l
    join public.jobs j on j.id = l.job_id
    where l.statement_id = v_statement.id and l.job_id = any (p_job_ids)
    order by j.created_at, j.number
  loop
    v_found := v_found + 1;
    if v_line.job_status <> 'done' then
      raise exception 'job_not_done'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end if;
    if v_line.price is null then
      raise exception 'job_has_no_price'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end if;
    if v_line.invoice_id is not null then
      raise exception 'job_already_invoiced'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end if;
    if v_line.paid > 0 then
      raise exception 'job_already_paid'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end if;
    v_total := v_total + v_line.price;
  end loop;
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_on_statement';
  end if;

  v_id := gen_random_uuid();
  v_number := private.next_invoice_number(v_today);

  perform private.set_audit_action('invoice.created');
  insert into public.invoices
    (id, clinic_id, clinic_name, customer_address, customer_oib, number, issue_date, due_date,
     delivery_date, amount, note, source, original_name, size_bytes, mime_type, storage_path,
     uploaded_by, issuer_name, issuer_address, issuer_oib, issuer_iban, issuer_contact,
     footer_note, request_key, kind, statement_id)
  values (
    v_id, v_clinic.id, v_clinic.name, v_clinic.address, v_clinic.oib, v_number, v_today,
    p_due_date, v_delivery, v_total, private.blank_to_null(p_note), 'created',
    'Racun-' || regexp_replace(v_number, '[^A-Za-z0-9]+', '-', 'g') || '.pdf',
    -- The size is known when the PDF has arrived; finish_invoice writes it.
    1, 'application/pdf', 'invoices/' || v_id::text, v_me,
    v_settings.issuer_name, v_settings.issuer_address, v_settings.issuer_oib,
    v_settings.issuer_iban, v_settings.issuer_contact, v_settings.footer_note, p_request_key,
    'r1', v_statement.id
  );

  insert into public.invoice_items
    (invoice_id, job_id, position, job_number, description, dentist_name, amount, created_by)
  select v_id, j.id, (row_number() over (order by j.created_at, j.number))::integer,
         j.number, w.name, d.full_name, f.price, v_me
  from public.jobs j
  join public.job_financials f on f.job_id = j.id
  join public.work_types w on w.id = j.work_type_id
  join public.dentists d on d.id = j.dentist_id
  where j.id = any (p_job_ids);

  -- The jobs are to be paid by the day their invoice says.
  if p_due_date is not null then
    perform private.set_audit_action('job.due_date_from_invoice');
    update public.job_financials f
    set due_date = p_due_date, updated_at = now(), updated_by = v_me
    where f.job_id = any (p_job_ids);
  end if;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.invoice_created') from unnest(p_job_ids) x;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Reading (the owner)
-- ---------------------------------------------------------------------------------------

-- The jobs of a clinic that can go on an obračun: in production or finished, not closed,
-- on no obračun and on no invoice that stands, and not paid in full. A job without a price
-- or without a patient is listed too, so that the screen can say what it lacks.
create function public.statement_candidates(p_clinic_id uuid)
returns table (
  job_id uuid,
  job_number text,
  work_type text,
  dentist_id uuid,
  dentist_name text,
  job_status public.job_status,
  price numeric,
  paid numeric,
  patient_name text,
  patient_key text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, d.id, d.full_name, j.status, f.price,
           coalesce(a.paid, 0)::numeric(12, 2), p.patient_name, private.job_patient_key(j.id)
    from public.jobs j
    join public.work_types w on w.id = j.work_type_id
    join public.dentists d on d.id = j.dentist_id
    left join public.job_financials f on f.job_id = j.id
    left join public.job_patient_data p on p.job_id = j.id
    left join lateral (
      select sum(x.amount) as paid from public.payment_allocations x where x.job_id = j.id
    ) a on true
    where j.clinic_id = p_clinic_id
      and j.status <> 'inquiry'
      and j.closed_at is null
      and (f.price is null or coalesce(a.paid, 0) < f.price)
      and not exists (
        select 1 from public.statement_jobs sj where sj.job_id = j.id and sj.removed_at is null
      )
      and not exists (
        select 1 from public.invoice_items it where it.job_id = j.id and not it.voided
      )
    order by j.created_at, j.number;
end
$$;

-- The owner's list. 'open': the ones that still have a job to invoice or to be paid;
-- 'all': also the finished and the cancelled. No amount: the counts say which buttons a
-- row has. It names the patient: an obračun is one patient's, and the owner looks for it
-- by that name ("he sees [the obračun] with Ivan"). With a clinic: that clinic's only.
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
  invoiceable_count integer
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
           (select p.patient_name
            from public.statement_jobs sj
            join public.job_patient_data p on p.job_id = sj.job_id
            where sj.statement_id = s.id
            order by sj.removed_at is not null, sj.added_at, sj.id
            limit 1),
           s.cancelled_at is not null,
           coalesce(l.jobs, 0)::integer, coalesce(l.open, 0)::integer,
           coalesce(l.payable, 0)::integer, coalesce(l.invoiceable, 0)::integer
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

-- One obračun with its jobs: whose it is, each job's price, what is paid of it and the
-- invoice it is on. Money and a patient: the owner asks for it when a row is opened.
create function public.statement_detail(p_statement_id uuid)
returns table (
  job_id uuid,
  job_number text,
  work_type text,
  job_status public.job_status,
  price numeric,
  paid numeric,
  invoice_id uuid,
  invoice_number text,
  patient_name text,
  -- The same for every job of the patient: which other jobs "Dodaj posao" may offer.
  patient_key text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select l.job_id, l.job_number, l.work_type, l.job_status, l.price, l.paid,
           l.invoice_id, l.invoice_number, p.patient_name, private.job_patient_key(l.job_id)
    from private.statement_lines() l
    join public.jobs j on j.id = l.job_id
    left join public.job_patient_data p on p.job_id = l.job_id
    where l.statement_id = p_statement_id
    order by j.created_at, j.number;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 7. Reading (the dentists of the clinic)
-- ---------------------------------------------------------------------------------------

-- The clinic's own obračuni that stand, a row per job. The number of an invoice is told
-- only while the clinic is shown its invoices; that a job is on one is told always.
create function public.clinic_statements()
returns table (
  statement_id uuid,
  number text,
  created_on date,
  dentist_name text,
  patient_name text,
  job_id uuid,
  job_number text,
  work_type text,
  job_status public.job_status,
  price numeric,
  paid numeric,
  invoiced boolean,
  invoice_number text
)
language plpgsql stable security definer set search_path = ''
as $$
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
           case when c.shares_invoices then l.invoice_number end
    from public.statements s
    join public.clinics c on c.id = s.clinic_id
    join public.dentists d on d.id = s.dentist_id
    join private.statement_lines() l on l.statement_id = s.id
    join public.jobs j on j.id = l.job_id
    left join public.job_patient_data p on p.job_id = l.job_id
    where s.clinic_id = v_clinic and s.cancelled_at is null
    order by s.created_at desc, s.number desc, j.created_at, j.number
    limit 2000;
end
$$;

revoke execute on function
  public.create_statement(uuid[], uuid), public.add_statement_jobs(uuid, uuid[]),
  public.remove_statement_job(uuid, uuid), public.cancel_statement(uuid),
  public.create_invoice(uuid, uuid[], uuid, date, date, text),
  public.statement_candidates(uuid), public.owner_statements(text, uuid),
  public.statement_detail(uuid), public.clinic_statements()
from public, anon, service_role;
grant execute on function
  public.create_statement(uuid[], uuid), public.add_statement_jobs(uuid, uuid[]),
  public.remove_statement_job(uuid, uuid), public.cancel_statement(uuid),
  public.create_invoice(uuid, uuid[], uuid, date, date, text),
  public.statement_candidates(uuid), public.owner_statements(text, uuid),
  public.statement_detail(uuid), public.clinic_statements()
to authenticated;
