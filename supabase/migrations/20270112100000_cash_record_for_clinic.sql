-- A record of cash is for the laboratory AND the clinic (the owner, 2026-12-29: "if its
-- selected as Cash (gotovina) dentist always needs to be able to see it, accounting never
-- sees Cash invoices").
--
-- Until now a record (invoices.kind = 'cash') was the owner's alone. From here on the
-- dentists of its clinic always reach it, whether or not the clinic's invoices are
-- shown to it (clinics.shares_invoices decides about invoices only). The accountant
-- still reads none: that policy is not touched.
--
-- Dentists get no policy on `invoices`, as before: they come through the two functions
-- below, and through the rule for stored documents.

-- The list says which of the two a row is. A new column, so the function is made again.
drop function public.clinic_invoices();

create function public.clinic_invoices()
returns table (
  invoice_id uuid,
  number text,
  issue_date date,
  due_date date,
  amount numeric,
  voided boolean,
  file_name text,
  kind text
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
           i.original_name, i.kind
    from public.invoices i
    join public.clinics c on c.id = i.clinic_id
    where i.clinic_id = v_clinic
      and (i.kind = 'cash' or c.shares_invoices)
      and i.status = 'ready'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$$;

revoke execute on function public.clinic_invoices() from public, anon, service_role;
grant execute on function public.clinic_invoices() to authenticated;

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
      and (i.kind = 'cash' or c.shares_invoices)
      and i.status = 'ready';
  if not found then
    raise exception 'invoice_not_found';
  end if;
end
$$;

-- Stored documents: the owner all, the accountant finished invoices (never a record), a
-- dentist the clinic's records always and its invoices while they are shown to it.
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
        and (i.kind = 'cash' or c.shares_invoices)
        and i.clinic_id = private.current_clinic_id()
    )
$$;

-- The record is no longer internal, so its file is not called that: "Obracun-G-1-2027.pdf".
-- The function is the one of the migration before, with that one word changed.
create or replace function public.create_invoice(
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
    case when p_kind = 'cash' then 'Obracun-' else 'Racun-' end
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
