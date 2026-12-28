-- Phase 9: invoices for the accountant, in their demo version (BUILD_PHASES D27).
--
-- The laboratory issues its invoices elsewhere (Phase 12 decides how). Here the owner
-- uploads the PDF of an invoice that already exists, with its basic data, and the external
-- accountant lists, filters and downloads them (SRS 2.4).
--
--   * invoices     one row per uploaded invoice: the clinic, the number, the dates, the
--                  amount and the PDF. Owner: all. Accountant: read only, once the PDF has
--                  arrived. Employees and dentists: nothing (BUILD_PHASES 4.8; "dentist:
--                  own clinic, if enabled" comes with Phase 12).
--
-- The PDF lives in the private bucket `documents` (BUILD_PHASES 4.7: "owner, plus specific
-- access"), at invoices/{invoice}, and arrives in the same three steps as every other file:
-- a pending record, the bytes straight to Storage, a confirmation.
--
-- An invoice is never deleted, and its PDF is never replaced. The owner may correct the
-- data that was typed beside it; the audit log keeps what it was.

-- ---------------------------------------------------------------------------------------
-- 1. Table
-- ---------------------------------------------------------------------------------------

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  -- The clinic as it was called on the day of the upload. The accountant reads no clinics,
  -- and an invoice keeps the name it was issued to.
  clinic_name text not null
    constraint invoices_clinic_name_length check (char_length(clinic_name) between 1 and 200),
  number text not null
    constraint invoices_number_length check (char_length(number) between 1 and 40),
  issue_date date not null,
  due_date date,
  -- The total of the invoice as printed on it, in euro.
  amount numeric(12, 2) not null constraint invoices_amount_range check (amount >= 0),
  note text constraint invoices_note_length check (note is null or char_length(note) <= 500),
  -- Where the invoice comes from. Today only an uploaded PDF; Phase 12 adds its own.
  source text not null default 'uploaded' constraint invoices_source_known check (source in ('uploaded')),
  original_name text not null
    constraint invoices_file_name_length check (char_length(original_name) between 1 and 200),
  size_bytes bigint not null constraint invoices_size_positive check (size_bytes > 0),
  mime_type text,
  bucket text not null default 'documents',
  -- Ids only: invoices/{invoice}.
  storage_path text not null unique,
  status public.file_upload_status not null default 'pending',
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint invoices_due_after_issue check (due_date is null or due_date >= issue_date)
);

-- A number is used once among the invoices that are there. An upload that was abandoned
-- does not keep its number.
create unique index invoices_number_unique on public.invoices (lower(number))
  where status = 'ready';
create index invoices_issue_date_idx on public.invoices (issue_date desc, created_at desc)
  where status = 'ready';
create index invoices_clinic_idx on public.invoices (clinic_id, issue_date desc)
  where status = 'ready';
create index invoices_pending_idx on public.invoices (created_at) where status = 'pending';

comment on table public.invoices is
  'Uploaded invoice PDFs with their data (D27). Owner: all. Accountant: read only.';

create trigger invoices_touch before update on public.invoices
  for each row execute function private.touch_updated_at();
create trigger invoices_audit after insert or update or delete on public.invoices
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------------------

create function private.is_accountant() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.active_role() = 'accountant', false) $$;

-- What an invoice may be. Keep in step with `features/invoices/rules.ts`.
create function private.invoice_extension_allowed(p_extension text) returns boolean
language sql immutable set search_path = ''
as $$ select p_extension in ('pdf') $$;

-- The typed data of an invoice, checked the same way when it is entered and when it is
-- corrected. Returns the number as it will be stored.
create function private.checked_invoice_number(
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
      and i.status = 'ready'
      and i.id is distinct from p_except
  ) then
    raise exception 'invoice_number_taken';
  end if;
  return v_number;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Uploading an invoice: the three steps (BUILD_PHASES 4.7)
-- ---------------------------------------------------------------------------------------

-- Step 1: the owner says which invoice is about to arrive. Nothing is listed yet.
create function public.start_invoice(
  p_clinic_id uuid,
  p_number text,
  p_issue_date date,
  p_amount numeric,
  p_original_name text,
  p_size_bytes bigint,
  p_due_date date default null,
  p_note text default null,
  p_mime_type text default null
) returns table (invoice_id uuid, bucket_name text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_clinic public.clinics;
  v_number text;
  v_name text := btrim(coalesce(p_original_name, ''));
  v_extension text;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_clinic from public.clinics c where c.id = p_clinic_id;
  if not found then
    raise exception 'clinic_not_found';
  end if;
  v_number := private.checked_invoice_number(
    p_number, p_issue_date, p_due_date, p_amount, p_note, null
  );

  if v_name = '' or char_length(v_name) > 200 or v_name ~ '[\x01-\x1f\x7f/\\]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.invoice_extension_allowed(v_extension) then
    raise exception 'invoice_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > 20971520 then
    raise exception 'document_too_large';
  end if;

  -- Uploads that were abandoned are tidied whenever a new one starts.
  perform private.cleanup_unfinished_uploads();
  -- An earlier try of the same invoice by the same person, never finished, is dropped.
  delete from public.invoices i
  where i.status = 'pending' and i.uploaded_by = v_me and lower(i.number) = lower(v_number);

  v_path := 'invoices/' || v_id::text;
  perform private.set_audit_action('invoice.upload_started');
  insert into public.invoices
    (id, clinic_id, clinic_name, number, issue_date, due_date, amount, note,
     original_name, size_bytes, mime_type, storage_path, uploaded_by)
  values (
    v_id, v_clinic.id, v_clinic.name, v_number, p_issue_date, p_due_date, p_amount,
    private.blank_to_null(p_note), v_name, p_size_bytes,
    private.short_text(p_mime_type, 200), v_path, v_me
  );
  perform private.set_audit_action('');
  return query select v_id, 'documents'::text, v_path;
end
$$;

-- Step 3: the bytes have arrived. Asking again for a finished invoice is not an error.
create function public.finish_invoice(p_invoice_id uuid) returns void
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
    where lower(i.number) = lower(v_invoice.number) and i.status = 'ready'
  ) then
    raise exception 'invoice_number_taken';
  end if;

  perform private.set_audit_action('invoice.added');
  update public.invoices i
  set status = 'ready', size_bytes = coalesce(v_size, i.size_bytes), completed_at = now()
  where i.id = p_invoice_id;
  perform private.set_audit_action('');
end
$$;

-- The owner gave up on an upload that has not finished.
create function public.cancel_invoice(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.set_audit_action('invoice.upload_discarded');
  delete from public.invoices i where i.id = p_invoice_id and i.status = 'pending';
  perform private.set_audit_action('');
end
$$;

-- The owner corrects what was typed beside the PDF. The PDF and the clinic stay.
create function public.update_invoice(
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

-- The clinics that have invoices, for the filter. It reads through the caller's own
-- permissions: the accountant gets the names on her invoices and no other clinic.
create function public.invoice_clinics()
returns table (clinic_id uuid, clinic_name text)
language sql stable security invoker set search_path = ''
as $$
  select distinct on (i.clinic_id) i.clinic_id, i.clinic_name
  from public.invoices i
  where i.status = 'ready'
  order by i.clinic_id, i.issue_date desc, i.created_at desc
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Storage: the `documents` bucket also holds invoices
-- ---------------------------------------------------------------------------------------

-- Storage asks these two for every object of the bucket. Writing: only the owner, only
-- where a pending record of their own points. Reading: the owner; and the accountant, an
-- invoice that has arrived. No policy lets anybody change or delete an object.
create or replace function private.can_upload_document(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() and (
    exists (
      select 1
      from public.purchase_documents d
      where d.bucket = p_bucket
        and d.storage_path = p_name
        and d.status = 'pending'
        and d.uploaded_by = (select auth.uid())
    )
    or exists (
      select 1
      from public.invoices i
      where i.bucket = p_bucket
        and i.storage_path = p_name
        and i.status = 'pending'
        and i.uploaded_by = (select auth.uid())
    )
  )
$$;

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
$$;

-- The daily clean-up (BUILD_PHASES 4.7), extended once more: an invoice whose upload was
-- never confirmed is removed after a day. Where the bytes did arrive it is kept, unless
-- its number has been used by another invoice since.
--
-- The function is replaced as a whole, so it must repeat every kind of upload it already
-- tidied: clinic files (Phase 3), purchase documents (Phase 6), internal files (Phase 7).
-- A kind that is left out here stops being tidied, and only its own test notices.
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
      where lower(other.number) = lower(v_invoice.number) and other.status = 'ready'
    ) then
      perform private.set_audit_action('invoice.added');
      update public.invoices i
      set status = 'ready', completed_at = now()
      where i.id = v_invoice.id;
    else
      perform private.set_audit_action('invoice.upload_discarded');
      delete from public.invoices i where i.id = v_invoice.id;
    end if;
    v_count := v_count + 1;
  end loop;
  perform private.set_audit_action('');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Row Level Security (BUILD_PHASES 4.8: "Invoices: owner all; employee no; dentist own
--    clinic, if enabled; accountant read only")
-- ---------------------------------------------------------------------------------------

alter table public.invoices enable row level security;

create policy invoices_select_owner on public.invoices
  for select to authenticated
  using (private.is_owner());

-- The accountant sees an invoice once its PDF is there. Dentists have no policy: their
-- access is switched on in Phase 12, per clinic.
create policy invoices_select_accountant on public.invoices
  for select to authenticated
  using (private.is_accountant() and status = 'ready');

-- ---------------------------------------------------------------------------------------
-- 6. Privileges
-- ---------------------------------------------------------------------------------------

-- The server's own key has no business here either: it is for invitations only.
revoke all on table public.invoices from public, anon, authenticated, service_role;
grant select on table public.invoices to authenticated;

revoke execute on function
  public.start_invoice(uuid, text, date, numeric, text, bigint, date, text, text),
  public.finish_invoice(uuid),
  public.cancel_invoice(uuid),
  public.update_invoice(uuid, text, date, numeric, date, text),
  public.invoice_clinics()
from public, anon, service_role;

revoke execute on function
  private.is_accountant(),
  private.invoice_extension_allowed(text),
  private.checked_invoice_number(text, date, date, numeric, text, uuid)
from public, anon, authenticated, service_role;

-- The policy on invoices is evaluated as the signed-in user.
grant execute on function private.is_accountant() to authenticated;

grant execute on function
  public.start_invoice(uuid, text, date, numeric, text, bigint, date, text, text),
  public.finish_invoice(uuid),
  public.cancel_invoice(uuid),
  public.update_invoice(uuid, text, date, numeric, date, text),
  public.invoice_clinics()
to authenticated;
