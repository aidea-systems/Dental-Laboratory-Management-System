-- An R1 invoice for a job that is still in production.
--
-- The owner, 2027-01-01: "allow R1 for jobs in production". An obračun holds jobs in
-- production as well as finished ones, and until now an invoice could be made for the
-- finished ones only (P350: that half of the rule was Claude's own). So an obračun whose
-- unpaid jobs were all still being made had no "Izradi R1", and the owner who had taken
-- cash for one job could not invoice the rest.
--
-- From here an invoice is made for any job of the obračun that has a price, nothing paid
-- and no invoice that stands. What stays: a job something was paid of gets no invoice
-- (the owner agreed to that on 2026-12-30), and the day of delivery an invoice names is
-- not in the future.
--
-- Two functions are replaced as they stand in 20270124100000_laboratory_reads.sql, each
-- with one condition taken out. Nothing stored changes, and no right.

-- ---------------------------------------------------------------------------------------
-- create_invoice: no longer refuses a job that is not finished ('job_not_done')
-- ---------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_invoice(p_statement_id uuid, p_job_ids uuid[], p_request_key uuid, p_due_date date DEFAULT NULL::date, p_delivery_date date DEFAULT NULL::date, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select i.id into v_id from private.invoices i where i.request_key = p_request_key;
  if found then
    return v_id;
  end if;

  select * into v_statement
  from private.statements s
  where s.id = p_statement_id and s.cancelled_at is null;
  if not found then
    raise exception 'statement_not_found';
  end if;

  -- One invoice or payment of a clinic at a time (as in record_payment).
  select * into v_clinic from private.clinics c where c.id = v_statement.clinic_id for no key update;
  select * into v_settings from private.invoice_settings s;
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
    join private.jobs j on j.id = l.job_id
    where l.statement_id = v_statement.id and l.job_id = any (p_job_ids)
    order by j.created_at, j.number
  loop
    v_found := v_found + 1;
    -- Finished or still in production: whatever is on the obračun (a cancelled job is
    -- not, and an inquiry never was).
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
  from private.jobs j
  join private.job_financials f on f.job_id = j.id
  join private.work_types w on w.id = j.work_type_id
  join private.dentists d on d.id = j.dentist_id
  where j.id = any (p_job_ids);

  -- The jobs are to be paid by the day their invoice says.
  if p_due_date is not null then
    perform private.set_audit_action('job.due_date_from_invoice');
    update private.job_financials f
    set due_date = p_due_date, updated_at = now(), updated_by = v_me
    where f.job_id = any (p_job_ids);
  end if;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.invoice_created') from unnest(p_job_ids) x;
  return v_id;
end
$function$;

-- ---------------------------------------------------------------------------------------
-- owner_statements: "invoiceable" counts the jobs in production too, so the button stays
-- ---------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.owner_statements(p_scope text DEFAULT 'open'::text, p_clinic_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(statement_id uuid, number text, created_on date, clinic_id uuid, clinic_name text, dentist_name text, patient_name text, cancelled boolean, job_count integer, open_count integer, payable_count integer, invoiceable_count integer, clinic_kind text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
              from private.statement_jobs sj
              join private.job_patient_data p on p.job_id = sj.job_id
              where sj.statement_id = s.id
              order by sj.removed_at is not null, sj.added_at, sj.id
              limit 1)
           end,
           s.cancelled_at is not null,
           coalesce(l.jobs, 0)::integer, coalesce(l.open, 0)::integer,
           coalesce(l.payable, 0)::integer, coalesce(l.invoiceable, 0)::integer,
           c.kind
    from private.statements s
    join private.clinics c on c.id = s.clinic_id
    join private.dentists d on d.id = s.dentist_id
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
             ) as invoiceable
      from private.statement_lines() x
      where x.statement_id = s.id
    ) l on true
    where (p_clinic_id is null or s.clinic_id = p_clinic_id)
      and (p_scope = 'all' or (s.cancelled_at is null and coalesce(l.open, 0) > 0))
    order by s.created_at desc, s.number desc
    limit 300;
end
$function$;
