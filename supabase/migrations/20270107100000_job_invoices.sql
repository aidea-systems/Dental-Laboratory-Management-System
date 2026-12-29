-- Phase 12: invoices made from jobs, and who else may see an invoice.
--
-- The owner's instruction for this phase (PROGRESS.md, 2026-12-28): no fiscalization. The
-- owner makes the invoice when a job is done; the accountant sees it in her list and types
-- it into her own software. So nothing here is sent to anybody, and no fiscal code exists.
--
--   * invoice_settings  one row: the laboratory as an invoice names it (name, address, OIB,
--                       IBAN, the sentence under the total), the days until payment and
--                       the shape of the number. Owner only.
--   * invoices          gains a second source, `created`: an invoice the application made
--                       from finished jobs. It keeps a copy of the laboratory's and the
--                       clinic's details as they were on the day (BUILD_PHASES Phase 12),
--                       and its PDF is drawn in the owner's browser and stored like an
--                       uploaded one. Uploading an invoice issued elsewhere stays (D27).
--   * invoice_items     the jobs of a made invoice: number, kind of work, dentist, amount.
--                       Never a patient. Owner only; everybody else has the PDF.
--
-- An invoice that was made is never edited and never deleted: a trigger keeps its facts.
-- It can be cancelled ("stornirano") with a reason; it then stays in every list, marked,
-- and its jobs can be invoiced again. So can an uploaded invoice.
--
-- While a job is on an invoice that is not cancelled, its price cannot change.
--
-- What an invoice still owes is not stored (as in Phase 11): it is its total minus the
-- payments allocated to its jobs. Payments stay allocated to jobs.
--
-- A clinic's dentists see the clinic's invoices only when the owner switched that on for
-- the clinic (matrix 4.8: "own clinic, if enabled"), through two functions, never the table.

-- ---------------------------------------------------------------------------------------
-- 1. The laboratory as an invoice names it
-- ---------------------------------------------------------------------------------------

create table public.invoice_settings (
  id uuid primary key default gen_random_uuid(),
  -- There is one laboratory, so one row.
  singleton boolean not null default true unique
    constraint invoice_settings_one_row check (singleton),
  issuer_name text
    constraint invoice_settings_name_length check (char_length(issuer_name) between 1 and 200),
  issuer_address text
    constraint invoice_settings_address_length check (char_length(issuer_address) between 1 and 300),
  issuer_oib text constraint invoice_settings_oib_format check (issuer_oib ~ '^[0-9]{11}$'),
  issuer_iban text
    constraint invoice_settings_iban_format check (issuer_iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$'),
  issuer_contact text
    constraint invoice_settings_contact_length check (char_length(issuer_contact) between 1 and 200),
  -- Printed under the total of every invoice: the sentence about VAT, as the accountant
  -- words it. The application calculates no tax.
  footer_note text
    constraint invoice_settings_footer_length check (char_length(footer_note) between 1 and 1000),
  -- Days from the day of issue until payment, offered in the form. Empty: no term offered.
  payment_days integer
    constraint invoice_settings_days_range check (payment_days between 0 and 365),
  -- {n} is the number in the series, {y} the year. With {y} the series starts again every
  -- year; without it the series runs on.
  number_format text not null default '{n}/{y}'
    constraint invoice_settings_format_length check (char_length(number_format) between 3 and 30),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

comment on table public.invoice_settings is
  'The laboratory''s details on an invoice, the days until payment and the shape of the number. Owner only.';

insert into public.invoice_settings default values;

alter table public.invoice_settings enable row level security;

create policy invoice_settings_select_owner on public.invoice_settings
  for select to authenticated
  using ((select private.is_owner()));

create trigger invoice_settings_audit
  after insert or update or delete on public.invoice_settings
  for each row execute function private.audit_row_change();

-- A shape of number is usable when it holds {n} once, {y} at most once and nothing that
-- breaks a line or a file name.
create function private.invoice_format_ok(p_format text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_format is not null
     and char_length(p_format) between 3 and 30
     and p_format !~ '[\x01-\x1f\x7f]'
     and (char_length(p_format) - char_length(replace(p_format, '{n}', ''))) = 3
     and (char_length(p_format) - char_length(replace(p_format, '{y}', ''))) in (0, 3)
     and replace(replace(p_format, '{n}', ''), '{y}', '') !~ '[{}]'
$$;

create function public.set_invoice_settings(
  p_issuer_name text,
  p_issuer_address text,
  p_issuer_oib text,
  p_issuer_iban text default null,
  p_issuer_contact text default null,
  p_footer_note text default null,
  p_payment_days integer default null,
  p_number_format text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := nullif(btrim(p_issuer_name), '');
  v_address text := nullif(btrim(p_issuer_address), '');
  v_oib text := nullif(btrim(p_issuer_oib), '');
  v_iban text := nullif(upper(regexp_replace(coalesce(p_issuer_iban, ''), '\s', '', 'g')), '');
  v_contact text := nullif(btrim(p_issuer_contact), '');
  v_footer text := nullif(btrim(p_footer_note), '');
  v_format text := coalesce(nullif(btrim(p_number_format), ''), '{n}/{y}');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or v_address is null or v_oib is null then
    raise exception 'value_required';
  end if;
  if char_length(v_name) > 200 or char_length(v_address) > 300
     or char_length(coalesce(v_contact, '')) > 200 or char_length(coalesce(v_footer, '')) > 1000 then
    raise exception 'value_too_long';
  end if;
  if v_oib !~ '^[0-9]{11}$' then
    raise exception 'oib_invalid';
  end if;
  if v_iban is not null and v_iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$' then
    raise exception 'iban_invalid';
  end if;
  if p_payment_days is not null and p_payment_days not between 0 and 365 then
    raise exception 'payment_days_invalid';
  end if;
  if not private.invoice_format_ok(v_format) then
    raise exception 'invoice_format_invalid';
  end if;

  perform private.set_audit_action('invoice.settings_changed');
  update public.invoice_settings s
  set issuer_name = v_name,
      issuer_address = v_address,
      issuer_oib = v_oib,
      issuer_iban = v_iban,
      issuer_contact = v_contact,
      footer_note = v_footer,
      payment_days = p_payment_days,
      number_format = v_format,
      updated_at = now(),
      updated_by = (select auth.uid());
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 2. An invoice made here
-- ---------------------------------------------------------------------------------------

alter table public.invoices drop constraint invoices_source_known;
alter table public.invoices
  add constraint invoices_source_known check (source in ('uploaded', 'created')),
  -- The clinic as it was on the day of issue (its name is `clinic_name`, since Phase 9).
  add column customer_address text,
  add column customer_oib text,
  -- The laboratory as it was on the day of issue.
  add column issuer_name text,
  add column issuer_address text,
  add column issuer_oib text,
  add column issuer_iban text,
  add column issuer_contact text,
  add column footer_note text,
  add column delivery_date date,
  -- Cancelled ("stornirano"): it stays, marked. Both kinds of invoice can be.
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles (id),
  add column void_reason text
    constraint invoices_void_reason_length check (char_length(void_reason) between 1 and 500),
  -- Made by the form that created it: the same key twice makes one invoice.
  add column request_key uuid unique,
  add constraint invoices_created_is_complete check (
    source <> 'created'
    or (issuer_name is not null and issuer_address is not null and issuer_oib is not null
        and delivery_date is not null and request_key is not null)
  ),
  add constraint invoices_void_is_complete check ((voided_at is null) = (void_reason is null));

comment on table public.invoices is
  'Invoices: uploaded PDFs with their data (D27) and invoices made from jobs (Phase 12). Owner: all. Accountant: read only. Never deleted.';

create index invoices_due_idx on public.invoices (due_date)
  where source = 'created' and status = 'ready' and voided_at is null;

-- An invoice that was made keeps what it says. What may still happen to it: its PDF
-- arrives (status, size, time), and it is cancelled.
create function private.keep_invoice_facts() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_free text[] := array[
    'status', 'size_bytes', 'completed_at', 'updated_at', 'voided_at', 'voided_by', 'void_reason'
  ];
begin
  if tg_op = 'DELETE' then
    if old.source = 'created' then
      raise exception 'append_only'
        using errcode = '42501', detail = 'an invoice that was made is never deleted';
    end if;
    return old;
  end if;
  if old.source = 'created' and (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'append_only'
      using errcode = '42501', detail = 'an invoice that was made keeps what it says';
  end if;
  -- A cancellation is not taken back, whatever the kind of invoice.
  if old.voided_at is not null and (
    new.voided_at is distinct from old.voided_at
    or new.voided_by is distinct from old.voided_by
    or new.void_reason is distinct from old.void_reason
  ) then
    raise exception 'append_only'
      using errcode = '42501', detail = 'a cancellation stays';
  end if;
  return new;
end
$$;

create trigger invoices_keep_facts before update or delete on public.invoices
  for each row execute function private.keep_invoice_facts();

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id),
  job_id uuid not null references public.jobs (id),
  position integer not null constraint invoice_items_position_positive check (position > 0),
  -- Copies, as printed. An invoice names the job and the work, never the patient.
  job_number text not null,
  description text not null
    constraint invoice_items_description_length check (char_length(description) between 1 and 300),
  dentist_name text,
  amount numeric(12, 2) not null constraint invoice_items_amount_range check (amount >= 0),
  -- Set when the invoice is cancelled: the job is free for another invoice.
  voided boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (invoice_id, position)
);

-- A job is on one invoice at a time.
create unique index invoice_items_one_live_invoice on public.invoice_items (job_id)
  where not voided;
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

comment on table public.invoice_items is
  'The jobs of an invoice made here, as printed. Owner only. Append-only but for the mark of a cancellation.';

create function private.keep_invoice_items() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'append_only'
      using errcode = '42501', detail = 'invoice_items is append-only';
  end if;
  if (to_jsonb(new) - 'voided') <> (to_jsonb(old) - 'voided') or (old.voided and not new.voided) then
    raise exception 'append_only'
      using errcode = '42501', detail = 'a line of an invoice keeps what it says';
  end if;
  return new;
end
$$;

create trigger invoice_items_keep_facts before update or delete on public.invoice_items
  for each row execute function private.keep_invoice_items();
create trigger invoice_items_no_truncate before truncate on public.invoice_items
  for each statement execute function private.forbid_change();
create trigger invoice_items_audit after insert or update or delete on public.invoice_items
  for each row execute function private.audit_row_change();

alter table public.invoice_items enable row level security;

create policy invoice_items_select_owner on public.invoice_items
  for select to authenticated
  using ((select private.is_owner()));

-- While a job is on an invoice that stands, its price is the one printed there.
create function private.keep_invoiced_price() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_number text;
begin
  if new.price is distinct from old.price then
    select i.number into v_number
    from public.invoice_items it
    join public.invoices i on i.id = it.invoice_id
    where it.job_id = new.job_id and not it.voided;
    if found then
      raise exception 'job_invoiced'
        using detail = jsonb_build_object('invoice', v_number)::text;
    end if;
  end if;
  return new;
end
$$;

create trigger job_financials_keep_invoiced_price before update on public.job_financials
  for each row execute function private.keep_invoiced_price();

-- ---------------------------------------------------------------------------------------
-- 3. Numbers (BUILD_PHASES 4.6: a counter with a row lock, no gaps)
-- ---------------------------------------------------------------------------------------

create function private.next_invoice_number(p_date date) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_format text;
  v_year text := to_char(p_date, 'YYYY');
  v_key text;
  v_number text;
begin
  select s.number_format into v_format from public.invoice_settings s;
  v_key := case when position('{y}' in v_format) > 0 then 'invoice_' || v_year else 'invoice' end;
  insert into public.counters (key, value) values (v_key, 0) on conflict (key) do nothing;
  loop
    v_number := replace(
      replace(v_format, '{n}', private.next_counter(v_key)::text), '{y}', v_year
    );
    -- A number an uploaded invoice already carries is passed over.
    exit when not exists (
      select 1 from public.invoices i
      where lower(i.number) = lower(v_number) and (i.status = 'ready' or i.source = 'created')
    );
  end loop;
  return v_number;
end
$$;

-- A number typed beside an uploaded PDF must not be one an invoice made here carries,
-- also while that invoice's PDF is still on its way. (Replaces Phase 9's version.)
create or replace function private.checked_invoice_number(
  p_number text,
  p_issue_date date,
  p_due_date date,
  p_amount numeric,
  p_note text,
  p_except uuid
) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_number text := btrim(coalesce(p_number, ''));
begin
  if v_number = '' then
    raise exception 'invoice_number_required';
  end if;
  if char_length(v_number) > 40 or v_number ~ '[\x01-\x1f\x7f]' then
    raise exception 'invoice_number_invalid';
  end if;
  if p_issue_date is null then
    raise exception 'invoice_date_required';
  end if;
  -- An invoice is uploaded after it was issued.
  if p_issue_date > private.today() then
    raise exception 'invoice_date_in_future';
  end if;
  if p_due_date is not null and p_due_date < p_issue_date then
    raise exception 'invoice_due_before_issue';
  end if;
  if p_amount is null or p_amount < 0 or p_amount >= 10000000000 or p_amount <> round(p_amount, 2) then
    raise exception 'invoice_amount_invalid';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 500 then
    raise exception 'invoice_note_too_long';
  end if;
  if exists (
    select 1 from public.invoices i
    where lower(i.number) = lower(v_number)
      and (i.status = 'ready' or i.source = 'created')
      and i.id is distinct from p_except
  ) then
    raise exception 'invoice_number_taken';
  end if;
  return v_number;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Making an invoice
-- ---------------------------------------------------------------------------------------

-- The finished jobs of a clinic that have a price and are on no invoice.
create function public.invoiceable_jobs(p_clinic_id uuid)
returns table (
  job_id uuid,
  job_number text,
  work_type text,
  dentist_name text,
  price numeric
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, d.full_name, f.price
    from public.jobs j
    join public.job_financials f on f.job_id = j.id
    join public.work_types w on w.id = j.work_type_id
    join public.dentists d on d.id = j.dentist_id
    where j.clinic_id = p_clinic_id
      and j.status = 'done'
      and f.price is not null
      and not exists (
        select 1 from public.invoice_items it where it.job_id = j.id and not it.voided
      )
    order by j.created_at, j.number;
end
$$;

-- The owner makes an invoice from finished jobs of one clinic. It is dated today; its
-- number is the next of the series. It is listed once its PDF has arrived (finish_invoice),
-- and until then it waits, with its number, for the owner to finish it.
create function public.create_invoice(
  p_clinic_id uuid,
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
  v_number := private.next_invoice_number(v_today);

  perform private.set_audit_action('invoice.created');
  insert into public.invoices
    (id, clinic_id, clinic_name, customer_address, customer_oib, number, issue_date, due_date,
     delivery_date, amount, note, source, original_name, size_bytes, mime_type, storage_path,
     uploaded_by, issuer_name, issuer_address, issuer_oib, issuer_iban, issuer_contact,
     footer_note, request_key)
  values (
    v_id, v_clinic.id, v_clinic.name, v_clinic.address, v_clinic.oib, v_number, v_today,
    p_due_date, v_delivery, v_total, private.blank_to_null(p_note), 'created',
    'Racun-' || regexp_replace(v_number, '[^A-Za-z0-9]+', '-', 'g') || '.pdf',
    -- The size is known when the PDF has arrived; finish_invoice writes it.
    1, 'application/pdf', 'invoices/' || v_id::text, v_me,
    v_settings.issuer_name, v_settings.issuer_address, v_settings.issuer_oib,
    v_settings.issuer_iban, v_settings.issuer_contact, v_settings.footer_note, p_request_key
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

-- What a made invoice says, for whoever draws its PDF: the owner's browser, when the
-- invoice is made and whenever the drawing has to be done again.
create function public.invoice_document(p_invoice_id uuid) returns jsonb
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

-- Step 3 of both kinds: the PDF has arrived. (Replaces Phase 9's version: an invoice made
-- here keeps its number while it waits, so only another invoice can stand in its way.)
create or replace function public.finish_invoice(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_size bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice from public.invoices i where i.id = p_invoice_id for update;
  if not found then
    raise exception 'invoice_not_found';
  end if;
  if v_invoice.status = 'ready' then
    return;
  end if;

  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_invoice.bucket and o.name = v_invoice.storage_path;
  if not found then
    raise exception 'upload_incomplete';
  end if;
  -- Somebody may have uploaded the same number in the meantime.
  if exists (
    select 1 from public.invoices i
    where lower(i.number) = lower(v_invoice.number)
      and i.id <> v_invoice.id
      and (i.status = 'ready' or i.source = 'created')
  ) then
    raise exception 'invoice_number_taken';
  end if;

  perform private.set_audit_action(
    case when v_invoice.source = 'created' then 'invoice.issued' else 'invoice.added' end
  );
  update public.invoices i
  set status = 'ready', size_bytes = coalesce(v_size, i.size_bytes), completed_at = now()
  where i.id = p_invoice_id;
  perform private.set_audit_action('');
end
$$;

-- Giving up an upload. An invoice that was made has a number and is not given up: it is
-- finished, or cancelled once it is listed.
create or replace function public.cancel_invoice(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.invoices i where i.id = p_invoice_id and i.source = 'created'
  ) then
    raise exception 'invoice_issued';
  end if;
  perform private.set_audit_action('invoice.upload_discarded');
  delete from public.invoices i where i.id = p_invoice_id and i.status = 'pending';
  perform private.set_audit_action('');
end
$$;

-- Correcting what was typed beside an uploaded PDF. Not for an invoice that was made, and
-- not for a cancelled one.
create or replace function public.update_invoice(
  p_invoice_id uuid,
  p_number text,
  p_issue_date date,
  p_amount numeric,
  p_due_date date default null,
  p_note text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_number text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice from public.invoices i where i.id = p_invoice_id for update;
  if not found or v_invoice.status <> 'ready' then
    raise exception 'invoice_not_found';
  end if;
  if v_invoice.source = 'created' then
    raise exception 'invoice_issued';
  end if;
  if v_invoice.voided_at is not null then
    raise exception 'invoice_already_voided';
  end if;
  v_number := private.checked_invoice_number(
    p_number, p_issue_date, p_due_date, p_amount, p_note, p_invoice_id
  );

  perform private.set_audit_action('invoice.corrected');
  update public.invoices i
  set number = v_number,
      issue_date = p_issue_date,
      due_date = p_due_date,
      amount = p_amount,
      note = private.blank_to_null(p_note)
  where i.id = p_invoice_id;
  perform private.set_audit_action('');
end
$$;

-- "Storniraj": the invoice stays in every list, marked, with the reason. Its jobs are free
-- for another invoice, and their prices can change again.
create function public.void_invoice(p_invoice_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'value_too_long';
  end if;
  select * into v_invoice from public.invoices i where i.id = p_invoice_id for update;
  if not found or v_invoice.status <> 'ready' then
    raise exception 'invoice_not_found';
  end if;
  if v_invoice.voided_at is not null then
    raise exception 'invoice_already_voided';
  end if;

  perform private.set_audit_action('invoice.voided');
  update public.invoices i
  set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason
  where i.id = p_invoice_id;
  perform private.finance_event(it.job_id, 'finance.invoice_voided')
  from public.invoice_items it
  where it.invoice_id = p_invoice_id and not it.voided;
  update public.invoice_items it set voided = true
  where it.invoice_id = p_invoice_id and not it.voided;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. What the owner reads about invoices and money
-- ---------------------------------------------------------------------------------------

-- The invoices a job is or was on (SRS 18.3: "store the invoice in the job card").
create function public.job_invoices(p_job_id uuid)
returns table (
  invoice_id uuid,
  number text,
  issue_date date,
  due_date date,
  amount numeric,
  ready boolean,
  voided boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id, i.number, i.issue_date, i.due_date, i.amount, i.status = 'ready',
           i.voided_at is not null
    from public.invoice_items it
    join public.invoices i on i.id = it.invoice_id
    where it.job_id = p_job_id
    order by i.created_at;
end
$$;

-- What each of these invoices has been paid, from the payments allocated to its jobs.
-- Only invoices made here, listed and not cancelled: the others are tied to no job.
create function public.invoice_payment_states(p_invoice_ids uuid[])
returns table (
  invoice_id uuid,
  paid numeric,
  outstanding numeric,
  payment_status text,
  overdue boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id,
           coalesce(p.paid, 0)::numeric(12, 2),
           (i.amount - coalesce(p.paid, 0))::numeric(12, 2),
           private.payment_status(i.amount, coalesce(p.paid, 0)),
           (i.due_date is not null and i.due_date < private.today()
            and i.amount - coalesce(p.paid, 0) > 0)
    from public.invoices i
    left join lateral (
      select sum(a.amount) as paid
      from public.invoice_items it
      join public.payment_allocations a on a.job_id = it.job_id
      where it.invoice_id = i.id and not it.voided
    ) p on true
    where i.id = any (p_invoice_ids)
      and i.source = 'created'
      and i.status = 'ready'
      and i.voided_at is null;
end
$$;

-- The invoices whose day of payment has passed with something still owed (SRS 18.8).
create function public.overdue_invoices() returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id
    from public.invoices i
    where i.source = 'created'
      and i.status = 'ready'
      and i.voided_at is null
      and i.due_date < private.today()
      and i.amount > coalesce(
        (
          select sum(a.amount)
          from public.invoice_items it
          join public.payment_allocations a on a.job_id = it.job_id
          where it.invoice_id = i.id and not it.voided
        ),
        0
      );
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. A clinic's own invoices (matrix 4.8: "dentist: own clinic, if enabled")
-- ---------------------------------------------------------------------------------------

alter table public.clinics add column shares_invoices boolean not null default false;

comment on column public.clinics.shares_invoices is
  'Whether the clinic''s dentists see its invoices. Off until the owner switches it on (set_clinic_invoice_sharing).';

create function public.set_clinic_invoice_sharing(p_clinic_id uuid, p_shared boolean) returns void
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
  update public.clinics c set shares_invoices = p_shared
  where c.id = p_clinic_id and c.shares_invoices is distinct from p_shared;
  perform private.set_audit_action('');
  if not exists (select 1 from public.clinics c where c.id = p_clinic_id) then
    raise exception 'clinic_not_found';
  end if;
end
$$;

-- The invoices of the caller's clinic, as far as a dentist sees them: what the invoice
-- says of itself, nothing of payments, nothing of the laboratory's notes. Nothing at all
-- while the owner has not switched it on for the clinic.
create function public.clinic_invoices()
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
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$$;

-- Where the PDF of one of those invoices is, for the download link.
create function public.clinic_invoice_file(p_invoice_id uuid)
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
      and i.status = 'ready';
  if not found then
    raise exception 'invoice_not_found';
  end if;
end
$$;

-- Storage asks this for every object of the bucket `documents`. (Replaces Phase 9's
-- version, adding the dentist of a clinic whose invoices are shared.)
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
      )
    )
    or exists (
      select 1
      from public.invoices i
      join public.clinics c on c.id = i.clinic_id
      where i.bucket = p_bucket
        and i.storage_path = p_name
        and i.status = 'ready'
        and c.shares_invoices
        and i.clinic_id = private.current_clinic_id()
    )
$$;

-- ---------------------------------------------------------------------------------------
-- 7. The daily clean-up (BUILD_PHASES 4.7), replaced as a whole once more
-- ---------------------------------------------------------------------------------------
-- It repeats every kind of upload it already tidied: clinic files (Phase 3), purchase
-- documents (Phase 6), internal files (Phase 7), uploaded invoices (Phase 9). New here: an
-- invoice that was MADE is never removed, because its number is taken. If its PDF arrived
-- and only the confirmation was lost, it is listed; otherwise it waits for the owner.
create or replace function private.cleanup_unfinished_uploads() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_document public.purchase_documents;
  v_invoice public.invoices;
begin
  for v_id in
    select v.id
    from public.job_file_versions v
    where v.status = 'pending' and v.created_at < now() - interval '24 hours'
    order by v.created_at
    limit 200
  loop
    if not private.complete_upload(v_id) then
      perform private.discard_upload(v_id);
    end if;
    v_count := v_count + 1;
  end loop;

  for v_document in
    select d.*
    from public.purchase_documents d
    where d.status = 'pending' and d.created_at < now() - interval '24 hours'
    order by d.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_document.bucket and o.name = v_document.storage_path
    ) then
      perform private.set_audit_action('purchase.document_added');
      update public.purchase_documents d
      set status = 'ready', completed_at = now()
      where d.id = v_document.id;
    else
      perform private.set_audit_action('purchase.document_discarded');
      delete from public.purchase_documents d where d.id = v_document.id;
    end if;
    v_count := v_count + 1;
  end loop;

  for v_id in
    select f.id
    from public.internal_files f
    where f.status = 'pending' and f.created_at < now() - interval '24 hours'
    order by f.created_at
    limit 200
  loop
    if not private.complete_internal_file(v_id) then
      perform private.set_audit_action('internal_file.discarded');
      delete from public.internal_files f where f.id = v_id and f.status = 'pending';
    end if;
    v_count := v_count + 1;
  end loop;

  for v_invoice in
    select i.*
    from public.invoices i
    where i.status = 'pending' and i.created_at < now() - interval '24 hours'
    order by i.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_invoice.bucket and o.name = v_invoice.storage_path
    ) and not exists (
      select 1 from public.invoices other
      where lower(other.number) = lower(v_invoice.number)
        and other.id <> v_invoice.id
        and (other.status = 'ready' or other.source = 'created')
    ) then
      perform private.set_audit_action(
        case when v_invoice.source = 'created' then 'invoice.issued' else 'invoice.added' end
      );
      update public.invoices i
      set status = 'ready', completed_at = now()
      where i.id = v_invoice.id;
      v_count := v_count + 1;
    elsif v_invoice.source = 'uploaded' then
      perform private.set_audit_action('invoice.upload_discarded');
      delete from public.invoices i where i.id = v_invoice.id;
      v_count := v_count + 1;
    end if;
  end loop;
  perform private.set_audit_action('');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 8. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table public.invoice_settings, public.invoice_items
  from public, anon, authenticated, service_role;
grant select on table public.invoice_settings, public.invoice_items to authenticated;

revoke all on function
  private.invoice_format_ok(text),
  private.keep_invoice_facts(),
  private.keep_invoice_items(),
  private.keep_invoiced_price(),
  private.next_invoice_number(date)
from public, anon, authenticated, service_role;

revoke execute on function
  public.set_invoice_settings(text, text, text, text, text, text, integer, text),
  public.invoiceable_jobs(uuid),
  public.create_invoice(uuid, uuid[], uuid, date, date, text),
  public.invoice_document(uuid),
  public.void_invoice(uuid, text),
  public.job_invoices(uuid),
  public.invoice_payment_states(uuid[]),
  public.overdue_invoices(),
  public.set_clinic_invoice_sharing(uuid, boolean),
  public.clinic_invoices(),
  public.clinic_invoice_file(uuid)
from public, anon, service_role;

grant execute on function
  public.set_invoice_settings(text, text, text, text, text, text, integer, text),
  public.invoiceable_jobs(uuid),
  public.create_invoice(uuid, uuid[], uuid, date, date, text),
  public.invoice_document(uuid),
  public.void_invoice(uuid, text),
  public.job_invoices(uuid),
  public.invoice_payment_states(uuid[]),
  public.overdue_invoices(),
  public.set_clinic_invoice_sharing(uuid, boolean),
  public.clinic_invoices(),
  public.clinic_invoice_file(uuid)
to authenticated;
