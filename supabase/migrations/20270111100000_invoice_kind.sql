-- Two kinds of invoice made from jobs (the owner's request of 2026-12-29).
--
-- "For Posao1 the dentist asked for a receipt, so the owner generates it, the dentist pays
-- and the accountant sees that invoice. For Posao2 the dentist pays in cash and needs no
-- invoice; for the analysis the owner still makes one, only for himself, on which the
-- payment is recorded." The owner asked for a switch "R1" / "Cash" on "Izradi račun".
--
--   r1    the invoice as it was: numbered in the invoices' series, read by the accountant
--         and, where the owner allows it, by the clinic.
--   cash  an internal record of a cash sale ("Interni obračun"). It is made, kept,
--         cancelled and paid exactly like an invoice, and it counts as revenue in the
--         monthly result, but it is the OWNER'S ALONE: the accountant and the clinic never
--         read it or its PDF, and it has a number series of its own (G-1/2027), so the
--         invoices' series has no gaps. Its PDF says that it is not an invoice.
--
-- Nothing is fiscalised or sent anywhere, as before. Whether a cash sale may go without an
-- invoice is a question for the laboratory's accountant, not something this decides.
--
-- An uploaded PDF is always an invoice ('r1').

alter table public.invoices
  add column kind text not null default 'r1'
    constraint invoices_kind_known check (kind in ('r1', 'cash')),
  add constraint invoices_cash_is_made check (kind = 'r1' or source = 'created');

comment on column public.invoices.kind is
  'r1: an invoice (accountant, and the clinic if shared). cash: an internal record of a cash sale, the owner''s alone.';

-- ---------------------------------------------------------------------------------------
-- 1. Numbers of the internal records: G-1/2027, G-2/2027, ... (a series per year)
-- ---------------------------------------------------------------------------------------

create function private.next_cash_record_number(p_date date) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_year text := to_char(p_date, 'YYYY');
  v_key text := 'cash_record_' || to_char(p_date, 'YYYY');
  v_number text;
begin
  insert into public.counters (key, value) values (v_key, 0) on conflict (key) do nothing;
  loop
    v_number := 'G-' || private.next_counter(v_key)::text || '/' || v_year;
    -- A number an uploaded invoice already carries is passed over.
    exit when not exists (
      select 1 from public.invoices i
      where lower(i.number) = lower(v_number) and (i.status = 'ready' or i.source = 'created')
    );
  end loop;
  return v_number;
end
$$;

revoke all on function private.next_cash_record_number(date)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 2. Making one: create_invoice takes the kind (a new parameter, so a new function)
-- ---------------------------------------------------------------------------------------

drop function public.create_invoice(uuid, uuid[], uuid, date, date, text);

create function public.create_invoice(
  p_clinic_id uuid,
  p_job_ids uuid[],
  p_request_key uuid,
  p_due_date date default null,
  p_delivery_date date default null,
  p_note text default null,
  p_kind text default 'r1'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := private.today();
  v_clinic public.clinics;
  v_settings public.invoice_settings;
  v_id uuid;
  v_number text;
  v_total numeric := 0;
  v_delivery date := coalesce(p_delivery_date, private.today());
  v_job record;
  v_found integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'value_required';
  end if;
  if p_kind is null or p_kind not in ('r1', 'cash') then
    raise exception 'invoice_kind_invalid';
  end if;
  select i.id into v_id from public.invoices i where i.request_key = p_request_key;
  if found then
    return v_id;
  end if;

  -- One invoice or payment of a clinic at a time (as in record_payment).
  select * into v_clinic from public.clinics c where c.id = p_clinic_id for no key update;
  if not found then
    raise exception 'clinic_not_found';
  end if;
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

  select count(*) into v_found
  from public.jobs j
  where j.id = any (p_job_ids) and j.clinic_id = p_clinic_id;
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_in_clinic';
  end if;

  -- Every job is checked before anything is written, and the total is theirs.
  for v_job in
    select j.id, j.number, j.status, f.price
    from public.jobs j
    left join public.job_financials f on f.job_id = j.id
    where j.id = any (p_job_ids)
    order by j.created_at, j.number
  loop
    if v_job.status <> 'done' then
      raise exception 'job_not_done'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if v_job.price is null then
      raise exception 'job_has_no_price'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if exists (select 1 from public.invoice_items it where it.job_id = v_job.id and not it.voided) then
      raise exception 'job_already_invoiced'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    v_total := v_total + v_job.price;
  end loop;

  v_id := gen_random_uuid();
  -- An internal record of cash has a series of its own: the invoices keep theirs unbroken.
  v_number := case when p_kind = 'cash'
    then private.next_cash_record_number(v_today)
    else private.next_invoice_number(v_today)
  end;

  perform private.set_audit_action('invoice.created');
  insert into public.invoices
    (id, clinic_id, clinic_name, customer_address, customer_oib, number, issue_date, due_date,
     delivery_date, amount, note, source, original_name, size_bytes, mime_type, storage_path,
     uploaded_by, issuer_name, issuer_address, issuer_oib, issuer_iban, issuer_contact,
     footer_note, request_key, kind)
  values (
    v_id, v_clinic.id, v_clinic.name, v_clinic.address, v_clinic.oib, v_number, v_today,
    p_due_date, v_delivery, v_total, private.blank_to_null(p_note), 'created',
    case when p_kind = 'cash' then 'Interni-obracun-' else 'Racun-' end
      || regexp_replace(v_number, '[^A-Za-z0-9]+', '-', 'g') || '.pdf',
    -- The size is known when the PDF has arrived; finish_invoice writes it.
    1, 'application/pdf', 'invoices/' || v_id::text, v_me,
    v_settings.issuer_name, v_settings.issuer_address, v_settings.issuer_oib,
    v_settings.issuer_iban, v_settings.issuer_contact, v_settings.footer_note, p_request_key, p_kind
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

revoke execute on function public.create_invoice(uuid, uuid[], uuid, date, date, text, text)
from public, anon, service_role;
grant execute on function public.create_invoice(uuid, uuid[], uuid, date, date, text, text)
to authenticated;

-- What its PDF is drawn from now says which of the two it is.
create or replace function public.invoice_document(p_invoice_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice
  from public.invoices i
  where i.id = p_invoice_id and i.source = 'created';
  if not found then
    raise exception 'invoice_not_found';
  end if;
  return jsonb_build_object(
    'invoice_id', v_invoice.id,
    'status', v_invoice.status,
    'bucket', v_invoice.bucket,
    'storage_path', v_invoice.storage_path,
    'file_name', v_invoice.original_name,
    'number', v_invoice.number,
    'kind', v_invoice.kind,
    'issue_date', v_invoice.issue_date,
    'delivery_date', v_invoice.delivery_date,
    'due_date', v_invoice.due_date,
    'amount', v_invoice.amount,
    'note', v_invoice.note,
    'footer_note', v_invoice.footer_note,
    'issuer', jsonb_build_object(
      'name', v_invoice.issuer_name,
      'address', v_invoice.issuer_address,
      'oib', v_invoice.issuer_oib,
      'iban', v_invoice.issuer_iban,
      'contact', v_invoice.issuer_contact
    ),
    'customer', jsonb_build_object(
      'name', v_invoice.clinic_name,
      'address', v_invoice.customer_address,
      'oib', v_invoice.customer_oib
    ),
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'position', it.position,
            'job_number', it.job_number,
            'description', it.description,
            'dentist_name', it.dentist_name,
            'amount', it.amount
          )
          order by it.position
        )
        from public.invoice_items it
        where it.invoice_id = v_invoice.id
      ),
      '[]'::jsonb
    )
  );
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Who reads an internal record: the owner, nobody else
-- ---------------------------------------------------------------------------------------

-- The accountant: listed invoices only, never an internal record.
drop policy invoices_select_accountant on public.invoices;
create policy invoices_select_accountant on public.invoices
  for select to authenticated
  using (private.is_accountant() and status = 'ready' and kind = 'r1');

-- The clinic's own list and the place of a PDF (dentists), invoices only.
create or replace function public.clinic_invoices()
returns table (
  invoice_id uuid,
  number text,
  issue_date date,
  due_date date,
  amount numeric,
  voided boolean,
  file_name text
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
    select i.id, i.number, i.issue_date, i.due_date, i.amount, i.voided_at is not null,
           i.original_name
    from public.invoices i
    join public.clinics c on c.id = i.clinic_id
    where i.clinic_id = v_clinic
      and c.shares_invoices
      and i.status = 'ready'
      and i.kind = 'r1'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$$;

create or replace function public.clinic_invoice_file(p_invoice_id uuid)
returns table (bucket_name text, object_path text, file_name text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.bucket, i.storage_path, i.original_name
    from public.invoices i
    join public.clinics c on c.id = i.clinic_id
    where i.id = p_invoice_id
      and i.clinic_id = v_clinic
      and c.shares_invoices
      and i.status = 'ready'
      and i.kind = 'r1';
  if not found then
    raise exception 'invoice_not_found';
  end if;
end
$$;

-- Storage asks this for every object of the bucket `documents`. (Replaces Phase 12's
-- version: the PDF of an internal record is the owner's alone.)
create or replace function private.can_read_document(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    (
      private.is_owner() and (
        exists (
          select 1 from public.purchase_documents d
          where d.bucket = p_bucket and d.storage_path = p_name
        )
        or exists (
          select 1 from public.invoices i
          where i.bucket = p_bucket and i.storage_path = p_name
        )
      )
    )
    or (
      private.is_accountant() and exists (
        select 1 from public.invoices i
        where i.bucket = p_bucket and i.storage_path = p_name and i.status = 'ready'
          and i.kind = 'r1'
      )
    )
    or exists (
      select 1
      from public.invoices i
      join public.clinics c on c.id = i.clinic_id
      where i.bucket = p_bucket
        and i.storage_path = p_name
        and i.status = 'ready'
        and i.kind = 'r1'
        and c.shares_invoices
        and i.clinic_id = private.current_clinic_id()
    )
$$;
