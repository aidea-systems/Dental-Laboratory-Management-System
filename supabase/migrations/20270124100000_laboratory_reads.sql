-- Laboratories, part 2: what a function reads is the caller's laboratory's.
--
-- Part 1 (20270123100000) put a wall under every WRITE and in front of every direct
-- read. It left one road open, and said so: the functions. They run with the rights of
-- their owner, past Row Level Security, so a function that looks a job up by its id, or
-- lists "all jobs", looked at every laboratory's rows.
--
-- This migration closes that road in one way for all of them:
--
--   * for each of the 44 tables of a laboratory's work there is a view of the same name
--     in the schema `private`. It holds, for a laboratory's person, the rows of that
--     laboratory; for a dentist, the rows of the laboratories the clinic works with or
--     once did (which of them are the clinic's is the function's own question, as
--     before); for the server's own work, which has nobody signed in and tidies up for
--     everybody, every row; for anybody else, nothing;
--   * every function that runs with its owner's rights reads, updates and deletes
--     through those views. The change in a function is one word, `public.jobs` to
--     `private.jobs`; an INSERT still goes to the table, where the wall gives the row
--     its laboratory. A function that runs with its caller's rights is left alone: it
--     reads under Row Level Security, where the wall already stands.
--
-- So for a laboratory's person another laboratory's job is simply not there: "not
-- found", by the function's own words, and a list holds the own rows only.
--
-- The views are not reachable from outside: the Data API serves the schema `public`
-- only, and nobody but their owner has a right to them. A view in `public` would read
-- past Row Level Security for whoever asks (the permission audit refuses one); these
-- are read by functions that are past it already, and take away, never add.
--
-- Five shared tables get such a view too (clinics, dentists, accounts, invitations,
-- logos), each with its own rule of what a laboratory's person reaches.
--
-- THE FUNCTIONS BELOW ARE GENERATED: each is the definition the database had, as the
-- database itself prints it (asked with an empty search path, so every type carries its
-- schema), with that one word changed and nothing else. CREATE OR REPLACE keeps each
-- function's grants. The nine that needed more are at the end, changed by hand, each
-- with its reason: who is told about what, whose laboratory an invited person joins, a
-- whole row handed to a helper, and one function that had no door of its own.
--
-- The proof that it holds is section E of the permission audit
-- (supabase/tests/900_permission_audit.test.sql): every function, called as the people
-- of a second laboratory with the ids of the first one's rows.

-- ---------------------------------------------------------------------------------------
-- The views
-- ---------------------------------------------------------------------------------------

-- The laboratories a dentist's clinic works with, or did: what the clinic ordered from
-- a laboratory stays the clinic's to read after the two have parted.
create function private.clinic_laboratories_ever() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select lc.laboratory_id
  from public.laboratory_clinics lc
  where lc.clinic_id = private.current_clinic_id()
$$;

revoke all on function private.clinic_laboratories_ever() from public, anon, authenticated;

-- Makes, or brings up to date, the view of one table. A migration that adds a column to
-- such a table calls it again: a view keeps the columns it was made with.
create function private.make_laboratory_view(p_table text) returns void
language plpgsql set search_path = ''
as $$
begin
  execute format(
    $v$
      create or replace view private.%I as
      select t.* from public.%I t
      where (select auth.uid()) is null
         or t.laboratory_id = (select private.current_laboratory_id())
         or t.laboratory_id in (select private.clinic_laboratories_ever())
    $v$,
    p_table, p_table
  );
  execute format(
    'revoke all on private.%I from public, anon, authenticated, service_role', p_table
  );
end
$$;

revoke all on function private.make_laboratory_view(text) from public, anon, authenticated;

do $do$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'laboratory_id'
      and a.attnotnull and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname <> 'laboratory_clinics'
    order by c.relname
  loop
    perform private.make_laboratory_view(r.relname::text);
  end loop;
end
$do$;

-- The shared tables, as far as a laboratory's person reaches them through a function:
-- the clinics the laboratory works with (or once did: their jobs stay), those clinics'
-- dentists, the accounts of the laboratory's own people and of those dentists, the
-- laboratory's invitations, its own logo and its clinics' logos. Somebody of no
-- laboratory is not narrowed here: a dentist's functions go by the clinic, the
-- administrator's by what they are.
create view private.clinics as
select c.* from public.clinics c
where (select private.current_laboratory_id()) is null
   or exists (
     select 1 from public.laboratory_clinics lc
     where lc.clinic_id = c.id and lc.laboratory_id = (select private.current_laboratory_id())
   );

create view private.dentists as
select d.* from public.dentists d
where (select private.current_laboratory_id()) is null
   or exists (
     select 1 from public.laboratory_clinics lc
     where lc.clinic_id = d.clinic_id
       and lc.laboratory_id = (select private.current_laboratory_id())
   );

-- An account that is nobody's (it waits for approval, or was rejected) is the one
-- laboratory's while there is one: private.dentist_account_of_my_clinics says so, as the
-- owner's policy on the table does.
create view private.profiles as
select p.* from public.profiles p
where (select private.current_laboratory_id()) is null
   or p.id = (select auth.uid())
   or p.laboratory_id = (select private.current_laboratory_id())
   or (p.role = 'dentist' and private.dentist_account_of_my_clinics(p.id));

create view private.invitations as
select i.* from public.invitations i
where (select private.current_laboratory_id()) is null
   or coalesce(i.laboratory_id, private.only_laboratory())
      = (select private.current_laboratory_id());

create view private.logos as
select l.* from public.logos l
where (select private.current_laboratory_id()) is null
   or l.laboratory_id = (select private.current_laboratory_id())
   or (
     l.clinic_id is not null
     and exists (
       select 1 from public.laboratory_clinics lc
       where lc.clinic_id = l.clinic_id
         and lc.laboratory_id = (select private.current_laboratory_id())
     )
   );

revoke all on private.clinics, private.dentists, private.profiles, private.invitations, private.logos
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- The functions (generated: see the head of this file)
-- ---------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.active_stage_assignee(p_job_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.assignee_id
  from private.job_stages s
  where s.job_id = p_job_id and s.status in ('in_progress', 'paused')
$function$;

CREATE OR REPLACE FUNCTION private.allocate(p_clinic_id uuid, p_job_id uuid, p_amount numeric)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_financials public.job_financials;
  v_paid numeric;
  v_number text;
begin
  if p_job_id is null or p_amount is null or p_amount <= 0 or not private.is_money(p_amount) then
    raise exception 'amount_invalid';
  end if;

  select * into v_financials
  from private.job_financials f
  where f.job_id = p_job_id and f.clinic_id = p_clinic_id
  for update;
  if not found then
    raise exception 'job_not_in_clinic';
  end if;
  select j.number into v_number from private.jobs j where j.id = p_job_id;
  if v_financials.price is null then
    raise exception 'job_has_no_price'
      using detail = jsonb_build_object('number', v_number)::text;
  end if;

  select coalesce(sum(a.amount), 0) into v_paid
  from private.payment_allocations a
  where a.job_id = p_job_id;
  if p_amount > v_financials.price - v_paid then
    raise exception 'allocation_over_outstanding'
      using detail = jsonb_build_object(
        'number', v_number, 'outstanding', v_financials.price - v_paid
      )::text;
  end if;
  return v_financials.price - v_paid;
end
$function$;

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
        and (i.kind = 'cash' or c.shares_invoices)
        and i.clinic_id = private.current_clinic_id()
    )
$function$;

CREATE OR REPLACE FUNCTION private.can_read_internal_file(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from private.internal_files f
    where f.bucket = p_bucket
      and f.storage_path = p_name
      and (
        private.is_owner()
        or (
          f.status = 'ready'
          and f.purged_at is null
          and private.has_role('employee')
          and private.job_in_production(f.job_id)
        )
      )
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_read_logo(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from private.logos l
    where l.bucket = p_bucket
      and l.storage_path = p_name
      and (
        private.is_owner()
        or (l.clinic_id is not null and l.clinic_id = private.current_clinic_id())
      )
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_read_object(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from private.job_file_versions v
    join private.job_files f on f.id = v.file_id
    where v.bucket = p_bucket
      and v.storage_path = p_name
      and (
        private.is_owner()
        or (
          v.status = 'ready'
          and v.purged_at is null
          and f.visibility = 'clinic'
          and f.clinic_id = private.current_clinic_id()
        )
      )
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_remove_object(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_owner() and (
    exists (
      select 1 from private.job_file_versions v
      where v.bucket = p_bucket and v.storage_path = p_name and v.purged_at is not null
    )
    or exists (
      select 1 from private.internal_files f
      where f.bucket = p_bucket and f.storage_path = p_name and f.purged_at is not null
    )
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_upload_document(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_owner() and (
    exists (
      select 1
      from private.purchase_documents d
      where d.bucket = p_bucket
        and d.storage_path = p_name
        and d.status = 'pending'
        and d.uploaded_by = (select auth.uid())
    )
    or exists (
      select 1
      from private.invoices i
      where i.bucket = p_bucket
        and i.storage_path = p_name
        and i.status = 'pending'
        and i.uploaded_by = (select auth.uid())
    )
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_upload_internal_file(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active() and exists (
    select 1
    from private.internal_files f
    where f.bucket = p_bucket
      and f.storage_path = p_name
      and f.status = 'pending'
      and f.uploaded_by = (select auth.uid())
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_upload_logo(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active() and exists (
    select 1
    from private.logos l
    where l.bucket = p_bucket
      and l.storage_path = p_name
      and l.status = 'pending'
      and l.uploaded_by = (select auth.uid())
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_upload_object(p_bucket text, p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_active() and exists (
    select 1
    from private.job_file_versions v
    where v.bucket = p_bucket
      and v.storage_path = p_name
      and v.status = 'pending'
      and v.uploaded_by = (select auth.uid())
  )
$function$;

CREATE OR REPLACE FUNCTION private.check_statement_jobs(p_job_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job record;
begin
  for v_job in
    select j.id, j.number, j.status, j.closed_at, f.price,
           coalesce(
             (select sum(a.amount) from private.payment_allocations a where a.job_id = j.id), 0
           ) as paid
    from private.jobs j
    left join private.job_financials f on f.job_id = j.id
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
      select 1 from private.statement_jobs sj where sj.job_id = v_job.id and sj.removed_at is null
    ) then
      raise exception 'job_on_statement'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if exists (select 1 from private.invoice_items it where it.job_id = v_job.id and not it.voided) then
      raise exception 'job_already_invoiced'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
    if v_job.paid >= v_job.price then
      raise exception 'job_paid_in_full'
        using detail = jsonb_build_object('number', v_job.number)::text;
    end if;
  end loop;
end
$function$;

CREATE OR REPLACE FUNCTION private.checked_invoice_number(p_number text, p_issue_date date, p_due_date date, p_amount numeric, p_note text, p_except uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    select 1 from private.invoices i
    where lower(i.number) = lower(v_number)
      and (i.status = 'ready' or i.source = 'created')
      and i.id is distinct from p_except
  ) then
    raise exception 'invoice_number_taken';
  end if;
  return v_number;
end
$function$;

CREATE OR REPLACE FUNCTION private.cleanup_unfinished_uploads()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_count integer := 0;
  v_document public.purchase_documents;
  v_invoice public.invoices;
begin
  for v_id in
    select v.id
    from private.job_file_versions v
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
    from private.purchase_documents d
    where d.status = 'pending' and d.created_at < now() - interval '24 hours'
    order by d.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_document.bucket and o.name = v_document.storage_path
    ) then
      perform private.set_audit_action('purchase.document_added');
      update private.purchase_documents d
      set status = 'ready', completed_at = now()
      where d.id = v_document.id;
    else
      perform private.set_audit_action('purchase.document_discarded');
      delete from private.purchase_documents d where d.id = v_document.id;
    end if;
    v_count := v_count + 1;
  end loop;

  for v_id in
    select f.id
    from private.internal_files f
    where f.status = 'pending' and f.created_at < now() - interval '24 hours'
    order by f.created_at
    limit 200
  loop
    if not private.complete_internal_file(v_id) then
      perform private.set_audit_action('internal_file.discarded');
      delete from private.internal_files f where f.id = v_id and f.status = 'pending';
    end if;
    v_count := v_count + 1;
  end loop;

  for v_invoice in
    select i.*
    from private.invoices i
    where i.status = 'pending' and i.created_at < now() - interval '24 hours'
    order by i.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_invoice.bucket and o.name = v_invoice.storage_path
    ) and not exists (
      select 1 from private.invoices other
      where lower(other.number) = lower(v_invoice.number)
        and other.id <> v_invoice.id
        and (other.status = 'ready' or other.source = 'created')
    ) then
      perform private.set_audit_action(
        case when v_invoice.source = 'created' then 'invoice.issued' else 'invoice.added' end
      );
      update private.invoices i
      set status = 'ready', completed_at = now()
      where i.id = v_invoice.id;
      v_count := v_count + 1;
    elsif v_invoice.source = 'uploaded' then
      perform private.set_audit_action('invoice.upload_discarded');
      delete from private.invoices i where i.id = v_invoice.id;
      v_count := v_count + 1;
    end if;
  end loop;
  perform private.set_audit_action('');
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.complete_internal_file(p_file_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.internal_files;
  v_size bigint;
begin
  select * into v_file from private.internal_files f where f.id = p_file_id for update;
  if not found or v_file.status <> 'pending' then
    return false;
  end if;
  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_file.bucket and o.name = v_file.storage_path;
  if not found then
    return false;
  end if;

  perform private.set_audit_action('internal_file.added');
  update private.internal_files f
  set status = 'ready', size_bytes = coalesce(v_size, f.size_bytes), completed_at = now()
  where f.id = p_file_id;
  -- The history says that a file was added, never its name.
  insert into public.job_events (job_id, type, actor_id, details, visible_to_employees)
  values (v_file.job_id, 'internal_file.added', v_file.uploaded_by, '{}'::jsonb, true);
  perform private.set_audit_action('');
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION private.complete_upload(p_version_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_version public.job_file_versions;
  v_file public.job_files;
  v_size bigint;
  v_number integer;
begin
  select * into v_version from private.job_file_versions v where v.id = p_version_id for update;
  if not found or v_version.status <> 'pending' then
    return false;
  end if;

  -- Locking the file gives two uploads that finish together two different numbers.
  select * into v_file from private.job_files f where f.id = v_version.file_id for update;

  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_version.bucket and o.name = v_version.storage_path;
  if not found then
    return false;
  end if;

  select coalesce(max(v.version), 0) + 1 into v_number
  from private.job_file_versions v
  where v.file_id = v_file.id;

  perform private.set_audit_action('file.uploaded');
  update private.job_file_versions v
  set status = 'ready',
      version = v_number,
      size_bytes = coalesce(v_size, v.size_bytes),
      completed_at = now()
  where v.id = v_version.id;

  -- The history says what kind of file it was, never its name.
  insert into public.job_events (job_id, type, actor_id, details)
  values (
    v_file.job_id,
    case when v_number = 1 then 'file.added' else 'file.version_added' end,
    v_version.uploaded_by,
    jsonb_build_object('category', v_file.category, 'version', v_number)
  );
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION private.consume_lot(p_lot_id uuid, p_quantity numeric, p_job_id uuid, p_stage_id uuid, p_employee_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lot public.material_lots;
  v_material public.materials;
  v_quantity numeric := private.checked_quantity(p_quantity);
  v_left numeric;
  v_stock numeric;
begin
  select * into v_lot from private.material_lots l where l.id = p_lot_id;
  if not found then
    raise exception 'lot_not_found';
  end if;
  select * into v_material from private.materials m where m.id = v_lot.material_id;
  if not v_material.is_active then
    raise exception 'material_not_active'
      using detail = jsonb_build_object('material', v_material.name)::text;
  end if;
  -- D25. A LOT is good through the day written on it.
  if v_lot.expiry_date < private.today() and not v_lot.expired_use_allowed then
    raise exception 'lot_expired'
      using detail = jsonb_build_object(
        'material', v_material.name, 'lot', v_lot.lot_number
      )::text;
  end if;

  update private.material_lots l
  set remaining_qty = l.remaining_qty - v_quantity
  where l.id = p_lot_id and l.remaining_qty >= v_quantity
  returning l.remaining_qty into v_left;
  if not found then
    select l.remaining_qty into v_left from private.material_lots l where l.id = p_lot_id;
    raise exception 'lot_stock_too_low'
      using detail = jsonb_build_object(
        'material', v_material.name, 'lot', v_lot.lot_number,
        'remaining', greatest(v_left, 0), 'unit', v_material.unit
      )::text;
  end if;

  insert into public.inventory_transactions
    (lot_id, material_id, type, quantity_change, job_id, stage_id, employee_id)
  values (p_lot_id, v_material.id, 'consumption', -v_quantity, p_job_id, p_stage_id, p_employee_id);

  -- SRS 12.4: the owner is told once, when this use takes the material below its minimum.
  if v_material.min_stock is not null then
    v_stock := private.material_stock(v_material.id);
    if v_stock < v_material.min_stock and v_stock + v_quantity >= v_material.min_stock then
      perform private.notify_owners(
        'material_low_stock',
        jsonb_build_object('material', v_material.name, 'material_id', v_material.id)
      );
    end if;
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION private.current_delivery(p_job public.jobs)
 RETURNS public.deliveries
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_delivery public.deliveries;
begin
  select * into v_delivery
  from private.deliveries d
  where d.job_id = p_job.id and d.is_current
  for update;
  if not found then
    insert into public.deliveries (job_id, clinic_id, status)
    values (
      p_job.id, p_job.clinic_id,
      case when p_job.status = 'done' then 'completed' else 'waiting' end::public.delivery_status
    )
    returning * into v_delivery;
  end if;
  return v_delivery;
end
$function$;

CREATE OR REPLACE FUNCTION private.discard_upload(p_version_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file_id uuid;
begin
  perform private.set_audit_action('file.upload_discarded');
  delete from private.job_file_versions v
  where v.id = p_version_id and v.status = 'pending'
  returning v.file_id into v_file_id;
  if v_file_id is null then
    return;
  end if;
  delete from private.job_files f
  where f.id = v_file_id
    and not exists (select 1 from private.job_file_versions v where v.file_id = f.id);
end;
$function$;

CREATE OR REPLACE FUNCTION private.file_shared_with_clinic(p_file_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select f.clinic_id from private.job_files f where f.id = p_file_id and f.visibility = 'clinic'
$function$;

CREATE OR REPLACE FUNCTION private.follow_job_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_current public.deliveries;
begin
  if new.deadline is distinct from old.deadline then
    delete from private.deadline_notices n where n.job_id = new.id;
  end if;

  if new.status = 'done' and old.status = 'started' then
    update private.deliveries d
    set status = 'completed'
    where d.job_id = new.id and d.is_current and d.status = 'waiting';
    if not exists (select 1 from private.deliveries d where d.job_id = new.id and d.is_current) then
      insert into public.deliveries (job_id, clinic_id, status)
      values (new.id, new.clinic_id, 'completed');
    end if;
    perform private.notify_job_dentist(
      'job_completed', new.id, jsonb_build_object('number', new.number)
    );
  elsif old.correction_from = 'done' and new.correction_from = 'started' then
    select * into v_current
    from private.deliveries d
    where d.job_id = new.id and d.is_current
    for update;
    if found then
      update private.deliveries d set is_current = false where d.id = v_current.id;
    end if;
    insert into public.deliveries (job_id, clinic_id, method, status)
    values (new.id, new.clinic_id, v_current.method, 'waiting');
  end if;

  return null;
end
$function$;

CREATE OR REPLACE FUNCTION private.is_active_employee(p_profile_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from private.profiles p
    where p.id = p_profile_id and p.role = 'employee' and p.status = 'active'
  )
$function$;

CREATE OR REPLACE FUNCTION private.job_balances()
 RETURNS TABLE(job_id uuid, clinic_id uuid, price numeric, paid numeric, outstanding numeric, due_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select f.job_id, f.clinic_id, f.price,
         coalesce(a.paid, 0)::numeric(12, 2),
         (f.price - coalesce(a.paid, 0))::numeric(12, 2),
         f.due_date
  from private.job_financials f
  left join (
    select x.job_id, sum(x.amount) as paid
    from private.payment_allocations x
    group by x.job_id
  ) a on a.job_id = f.job_id
  where f.price is not null
$function$;

CREATE OR REPLACE FUNCTION private.job_clinic_id(p_job_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select j.clinic_id from private.jobs j where j.id = p_job_id $function$;

CREATE OR REPLACE FUNCTION private.job_closed_on(p_job public.jobs)
 RETURNS date
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (
    greatest(
      p_job.completed_at,
      p_job.closed_at,
      (select d.delivered_at from private.deliveries d where d.job_id = p_job.id and d.is_current)
    ) at time zone 'Europe/Zagreb'
  )::date
  where p_job.status = 'done' or p_job.closed_at is not null
$function$;

CREATE OR REPLACE FUNCTION private.job_holds(p_job_id uuid, p_category public.retention_category)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case p_category
    when 'patient_data' then exists (
      select 1 from private.job_patient_data d
      where d.job_id = p_job_id
        and (
          d.patient_name is not null
          or d.patient_reference is not null
          or d.case_description is not null
        )
    )
    else exists (
      select 1
      from private.job_file_versions v
      join private.job_files f on f.id = v.file_id
      where f.job_id = p_job_id
        and v.status = 'ready'
        and (
          v.purged_at is null
          or exists (
            select 1 from storage.objects o
            where o.bucket_id = v.bucket and o.name = v.storage_path
          )
        )
    )
    or exists (
      select 1
      from private.internal_files f
      where f.job_id = p_job_id
        and f.status = 'ready'
        and (
          f.purged_at is null
          or exists (
            select 1 from storage.objects o
            where o.bucket_id = f.bucket and o.name = f.storage_path
          )
        )
    )
  end
$function$;

CREATE OR REPLACE FUNCTION private.job_in_production(p_job_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from private.jobs j
    where j.id = p_job_id
      and j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
  )
$function$;

CREATE OR REPLACE FUNCTION private.job_patient_key(p_job_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when c.kind = 'laboratory' then 'lab'
    when nullif(btrim(p.patient_name), '') is not null
      then 'n:' || private.fold(regexp_replace(btrim(p.patient_name), '\s+', ' ', 'g'))
    when nullif(btrim(p.patient_reference), '') is not null
      then 'r:' || private.fold(regexp_replace(btrim(p.patient_reference), '\s+', ' ', 'g'))
  end
  from private.jobs j
  join private.clinics c on c.id = j.clinic_id
  left join private.job_patient_data p on p.job_id = j.id
  where j.id = p_job_id
$function$;

CREATE OR REPLACE FUNCTION private.keep_invoiced_price()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_number text;
begin
  if new.price is distinct from old.price then
    select i.number into v_number
    from private.invoice_items it
    join private.invoices i on i.id = it.invoice_id
    where it.job_id = new.job_id and not it.voided;
    if found then
      raise exception 'job_invoiced'
        using detail = jsonb_build_object('invoice', v_number)::text;
    end if;
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION private.lock_job_for_clinic_side(p_job_id uuid)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_owner boolean := private.is_owner();
begin
  if not (v_owner or private.current_dentist_id() is not null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id for update;
  if not found
     or (not v_owner and v_job.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'job_not_found';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.lock_job_for_owner(p_job_id uuid)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.lock_job_of_stage(p_stage_id uuid)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job_id uuid;
  v_job public.jobs;
begin
  select s.job_id into v_job_id from private.job_stages s where s.id = p_stage_id;
  if v_job_id is null then
    raise exception 'stage_not_found';
  end if;
  select * into v_job from private.jobs j where j.id = v_job_id for update;
  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.mark_comments_read(p_job_id uuid, p_channel public.comment_channel)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_last bigint;
begin
  if p_channel = 'external' then
    select coalesce(max(c.seq), 0) into v_last
    from private.external_comments c where c.job_id = p_job_id;
  else
    select coalesce(max(c.seq), 0) into v_last
    from private.internal_comments c where c.job_id = p_job_id;
  end if;
  insert into public.comment_reads (profile_id, job_id, channel, last_seq, read_at)
  values ((select auth.uid()), p_job_id, p_channel, v_last, now())
  on conflict (profile_id, job_id, channel) do update
  set last_seq = greatest(public.comment_reads.last_seq, excluded.last_seq), read_at = now();
end
$function$;

CREATE OR REPLACE FUNCTION private.material_stock(p_material_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(sum(l.remaining_qty), 0)
  from private.material_lots l
  where l.material_id = p_material_id
$function$;

CREATE OR REPLACE FUNCTION private.may_settle_internal_file(p_file_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_owner() or (
    private.has_role('employee') and exists (
      select 1 from private.internal_files f
      where f.id = p_file_id and f.uploaded_by = (select auth.uid())
    )
  )
$function$;

CREATE OR REPLACE FUNCTION private.may_settle_upload(p_version_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_owner() or exists (
    select 1
    from private.job_file_versions v
    join private.job_files f on f.id = v.file_id
    where v.id = p_version_id
      and v.uploaded_by = (select auth.uid())
      and f.clinic_id = private.current_clinic_id()
  )
$function$;

CREATE OR REPLACE FUNCTION private.next_cash_record_number(p_date date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      select 1 from private.invoices i
      where lower(i.number) = lower(v_number) and (i.status = 'ready' or i.source = 'created')
    );
  end loop;
  return v_number;
end
$function$;

CREATE OR REPLACE FUNCTION private.next_invoice_number(p_date date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_format text;
  v_year text := to_char(p_date, 'YYYY');
  v_key text;
  v_number text;
begin
  select s.number_format into v_format from private.invoice_settings s;
  v_key := case when position('{y}' in v_format) > 0 then 'invoice_' || v_year else 'invoice' end;
  insert into public.counters (key, value) values (v_key, 0) on conflict (key) do nothing;
  loop
    v_number := replace(
      replace(v_format, '{n}', private.next_counter(v_key)::text), '{y}', v_year
    );
    -- A number an uploaded invoice already carries is passed over.
    exit when not exists (
      select 1 from private.invoices i
      where lower(i.number) = lower(v_number) and (i.status = 'ready' or i.source = 'created')
    );
  end loop;
  return v_number;
end
$function$;

CREATE OR REPLACE FUNCTION private.notify_job_dentist(p_type text, p_job_id uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, j.id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from private.jobs j
  join private.dentists d on d.id = j.dentist_id
  join private.profiles p on p.id = d.profile_id
  where j.id = p_job_id and d.is_active and p.status = 'active' and p.role = 'dentist'
$function$;

CREATE OR REPLACE FUNCTION private.open_inquiry_for_dentist(p_job_id uuid)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
begin
  if not private.has_role('dentist') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id for update;
  if not found or v_job.clinic_id is distinct from private.current_clinic_id() then
    raise exception 'job_not_found';
  end if;
  if v_job.status <> 'inquiry' or v_job.closed_at is not null or v_job.archived_at is not null then
    raise exception 'inquiry_not_open';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.open_inquiry_for_owner(p_job_id uuid)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.closed_at is not null or v_job.archived_at is not null then
    raise exception 'inquiry_closed';
  end if;
  if v_job.status <> 'inquiry' then
    raise exception 'inquiry_already_accepted';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.payment_remainder(p_payment public.payments)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when p_payment.kind <> 'payment' then 0
    when exists (select 1 from private.payments r where r.reverses_id = p_payment.id) then 0
    else p_payment.amount - coalesce(
      (select sum(a.amount) from private.payment_allocations a where a.payment_id = p_payment.id),
      0
    )
  end
$function$;

CREATE OR REPLACE FUNCTION private.price_new_job()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_price numeric(12, 2);
  v_action text := current_setting('app.audit_action', true);
begin
  if new.status = 'inquiry' or new.closed_at is not null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'inquiry' then
    return null;
  end if;

  select p.price into v_price
  from private.clinic_prices p
  where p.clinic_id = new.clinic_id and p.work_type_id = new.work_type_id;

  perform private.set_audit_action('job.price_from_list');
  insert into public.job_financials (job_id, clinic_id, price, price_source, created_by)
  values (
    new.id, new.clinic_id, v_price,
    case when v_price is null then null else 'price_list'::public.price_source end,
    (select auth.uid())
  )
  on conflict (job_id) do nothing;
  perform private.set_audit_action(v_action);
  return null;
end
$function$;

CREATE OR REPLACE FUNCTION private.profile_name(p_profile_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select p.full_name from private.profiles p where p.id = p_profile_id $function$;

CREATE OR REPLACE FUNCTION private.recalculate_lot_cost(p_lot_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cost numeric;
  v_supplier text;
  v_count integer;
begin
  select count(*),
         sum(p.quantity * p.unit_price) / nullif(sum(p.quantity), 0),
         (array_agg(p.supplier order by p.purchase_date desc, p.created_at desc, p.id))[1]
  into v_count, v_cost, v_supplier
  from private.material_purchases p
  where p.lot_id = p_lot_id
    and not exists (
      select 1 from private.inventory_transactions r where r.reverses_id = p.transaction_id
    );

  if v_count > 0 then
    insert into public.lot_costs (lot_id, supplier, unit_cost, from_purchases)
    values (p_lot_id, v_supplier, round(v_cost, 4), true)
    on conflict (lot_id) do update
    set supplier = excluded.supplier, unit_cost = excluded.unit_cost, from_purchases = true;
  else
    update private.lot_costs
    set unit_cost = null, from_purchases = false
    where lot_id = p_lot_id and from_purchases;
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION private.require_patient()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if nullif(btrim(coalesce(new.patient_name, '')), '') is null
     and coalesce(current_setting('app.audit_action', true), '')
         <> 'retention.patient_data_deleted'
     and not exists (
       select 1
       from private.jobs j
       join private.clinics c on c.id = j.clinic_id
       where j.id = new.job_id and c.kind = 'laboratory'
     ) then
    raise exception 'patient_required';
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION private.retention_check(p_job_id uuid, p_category public.retention_category, p_confirm text)
 RETURNS public.jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_years integer;
  v_closed date;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  select s.years into v_years from private.retention_settings s where s.category = p_category;
  if v_years is null then
    raise exception 'retention_not_set';
  end if;
  v_closed := private.job_closed_on(v_job);
  if v_closed is null
     or (v_closed + make_interval(years => v_years))::date > private.today() then
    raise exception 'retention_not_expired';
  end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> v_job.number then
    raise exception 'confirmation_mismatch';
  end if;
  return v_job;
end
$function$;

CREATE OR REPLACE FUNCTION private.setting_int(p_key text, p_default integer)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (
      select (s.value #>> '{}')::integer
      from private.settings s
      where s.key = p_key and (s.value #>> '{}') ~ '^[0-9]{1,6}$'
    ),
    p_default
  )
$function$;

CREATE OR REPLACE FUNCTION private.statement_lines()
 RETURNS TABLE(statement_id uuid, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoice_id uuid, invoice_number text, added_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select sj.statement_id, j.id, j.number, w.name, j.status, f.price,
         coalesce(p.paid, 0)::numeric(12, 2), i.id, i.number, sj.added_at
  from private.statement_jobs sj
  join private.jobs j on j.id = sj.job_id
  join private.work_types w on w.id = j.work_type_id
  left join private.job_financials f on f.job_id = j.id
  left join lateral (
    select sum(a.amount) as paid from private.payment_allocations a where a.job_id = j.id
  ) p on true
  left join lateral (
    select inv.id, inv.number
    from private.invoice_items it
    join private.invoices inv on inv.id = it.invoice_id
    where it.job_id = j.id and not it.voided
    limit 1
  ) i on true
  where sj.removed_at is null
$function$;

CREATE OR REPLACE FUNCTION public.accept_inquiry(p_job_id uuid, p_template_id uuid, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT 'normal'::public.job_priority, p_lab_instruction text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_first_name text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);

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

  perform private.set_audit_action('inquiry.accepted');

  update private.jobs
  set status = 'started',
      template_id = p_template_id,
      expected_date = p_expected_date,
      priority = coalesce(p_priority, 'normal'),
      needs_info = false,
      current_stage_name = v_first_name
  where id = p_job_id;

  insert into public.job_lab_instructions (job_id, instruction)
  values (p_job_id, private.blank_to_null(p_lab_instruction))
  on conflict (job_id) do update set instruction = excluded.instruction;

  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    p_job_id,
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

  -- From here on employees see the job, and this is where its history starts for them.
  perform private.add_job_event(
    p_job_id, 'inquiry.accepted', jsonb_build_object('number', v_job.number), true, true
  );
  perform private.notify_job_dentist(
    'inquiry_accepted', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.add_external_cost(p_job_id uuid, p_description text, p_amount numeric, p_cost_date date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_id uuid;
  v_description text := nullif(btrim(p_description), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.status = 'inquiry' then
    raise exception 'job_not_accepted';
  end if;
  if v_description is null then
    raise exception 'value_required';
  end if;
  if p_amount is null or p_amount <= 0 or not private.is_money(p_amount) then
    raise exception 'amount_invalid';
  end if;
  if p_cost_date > private.today() then
    raise exception 'finance_date_in_future';
  end if;

  perform private.set_audit_action('job.external_cost_added');
  insert into public.external_costs (job_id, description, amount, cost_date)
  values (p_job_id, v_description, p_amount, coalesce(p_cost_date, private.today()))
  returning id into v_id;
  perform private.set_audit_action('');
  perform private.finance_event(p_job_id, 'finance.external_cost_added');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.add_stage_material(p_stage_id uuid, p_lot_id uuid, p_quantity numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_stage public.job_stages;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_stage from private.job_stages s where s.id = p_stage_id;
  if not found then
    raise exception 'stage_not_found';
  end if;
  if v_stage.status <> 'completed' then
    raise exception 'stage_not_completed';
  end if;

  perform private.set_audit_action('material.added_to_stage');
  perform private.consume_lot(
    p_lot_id, p_quantity, v_stage.job_id, v_stage.id, (select auth.uid())
  );
  perform private.add_job_event(
    v_stage.job_id, 'material.added', jsonb_build_object('stage', v_stage.name), true, false
  );
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.add_statement_jobs(p_statement_id uuid, p_job_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_statement public.statements;
  v_found integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_statement
  from private.statements s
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

  select count(*) into v_found from private.jobs j where j.id = any (p_job_ids);
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_found';
  end if;
  if exists (
    select 1 from private.jobs j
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
      select sj.job_id from private.statement_jobs sj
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
$function$;

CREATE OR REPLACE FUNCTION public.adjust_stock(p_lot_id uuid, p_new_quantity numeric, p_reason text, p_allow_negative boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_reason text;
  v_lot public.material_lots;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_new_quantity is null or abs(p_new_quantity) >= 1000000000
     or p_new_quantity <> round(p_new_quantity, 3) then
    raise exception 'quantity_invalid';
  end if;
  v_reason := private.stage_reason(p_reason);

  select * into v_lot from private.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;
  if p_new_quantity = v_lot.remaining_qty then
    raise exception 'stock_unchanged';
  end if;
  if p_new_quantity < 0 and not coalesce(p_allow_negative, false) then
    raise exception 'stock_would_be_negative';
  end if;

  perform private.set_audit_action('stock.adjusted');
  update private.material_lots
  set remaining_qty = p_new_quantity, negative_allowed = p_new_quantity < 0
  where id = p_lot_id;
  insert into public.inventory_transactions (lot_id, material_id, type, quantity_change, reason)
  values (
    p_lot_id, v_lot.material_id, 'adjustment', p_new_quantity - v_lot.remaining_qty, v_reason
  );
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.answer_inquiry_info(p_job_id uuid, p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_text text;
  v_clinic_name text;
  v_dentist_name text;
begin
  v_job := private.open_inquiry_for_dentist(p_job_id);
  if not v_job.needs_info then
    raise exception 'info_not_requested';
  end if;
  v_text := private.inquiry_text(p_message);

  perform private.set_audit_action('inquiry.info_answered');

  update private.jobs set needs_info = false where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'info_answer', v_text);

  select c.name into v_clinic_name from private.clinics c where c.id = v_job.clinic_id;
  select d.full_name into v_dentist_name
  from private.dentists d where d.id = private.current_dentist_id();

  perform private.add_job_event(p_job_id, 'inquiry.info_answered', '{}'::jsonb, false, true);
  perform private.notify_owners_about_job(
    'inquiry_info_answered', p_job_id,
    jsonb_build_object('number', v_job.number, 'clinic', v_clinic_name, 'dentist', v_dentist_name)
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.approve_dentist(p_profile_id uuid, p_clinic_id uuid DEFAULT NULL::uuid, p_new_clinic_name text DEFAULT NULL::text, p_dentist_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile public.profiles;
  v_clinic_id uuid := p_clinic_id;
  v_clinic_name text := nullif(btrim(coalesce(p_new_clinic_name, '')), '');
  v_dentist_id uuid;
begin
  if not (private.is_owner() or private.is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_profile from private.profiles where id = p_profile_id for update;
  if not found or v_profile.role <> 'dentist' or v_profile.status not in ('pending', 'rejected') then
    raise exception 'profile_not_pending';
  end if;

  if (v_clinic_id is null) = (v_clinic_name is null) then
    raise exception 'clinic_required';
  end if;

  perform private.set_audit_action('dentist.approved');

  if v_clinic_id is null then
    insert into public.clinics (name) values (left(v_clinic_name, 160)) returning id into v_clinic_id;
  elsif not exists (select 1 from private.clinics c where c.id = v_clinic_id and c.is_active) then
    raise exception 'clinic_not_found';
  end if;

  if p_dentist_id is not null then
    update private.dentists d
    set profile_id = p_profile_id,
        email = coalesce(d.email, v_profile.email),
        phone = coalesce(d.phone, v_profile.phone)
    where d.id = p_dentist_id and d.clinic_id = v_clinic_id and d.profile_id is null and d.is_active
    returning d.id into v_dentist_id;
    if v_dentist_id is null then
      raise exception 'dentist_not_linkable';
    end if;
  else
    insert into public.dentists (clinic_id, full_name, email, phone, profile_id)
    values (v_clinic_id, v_profile.full_name, v_profile.email, v_profile.phone, p_profile_id)
    returning id into v_dentist_id;
  end if;

  update private.profiles set status = 'active' where id = p_profile_id;
  perform private.notify(p_profile_id, 'account_approved', '{}'::jsonb);

  perform private.set_audit_action('');
  return v_dentist_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.approve_prototype(p_review_id uuid, p_source public.decision_source DEFAULT NULL::public.decision_source)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_source public.decision_source := private.decision_source(p_source);
  v_review public.prototype_reviews;
  v_job public.jobs;
  v_stage public.job_stages;
  v_next public.job_stages;
begin
  select * into v_review from private.prototype_reviews r where r.id = p_review_id;
  if not found
     or (not v_owner and v_review.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'review_not_found';
  end if;
  select * into v_job from private.jobs j where j.id = v_review.job_id for update;
  select * into v_review from private.prototype_reviews r where r.id = p_review_id for update;

  if v_review.result = 'approved' then
    return;
  end if;
  select * into v_stage from private.job_stages s where s.id = v_review.stage_id for update;
  if v_review.result <> 'pending' or v_stage.status <> 'awaiting_dentist' then
    raise exception 'review_not_pending';
  end if;
  if v_job.status <> 'started' or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;

  perform private.set_audit_action('prototype.approved');
  update private.prototype_reviews
  set result = 'approved', decided_at = now(), decided_by = v_me, source = v_source,
      dentist_id = coalesce(private.current_dentist_id(), v_job.dentist_id)
  where id = p_review_id;

  -- The finished stage first: a job has one active stage at most.
  update private.job_stages set status = 'completed', completed_at = now() where id = v_stage.id;

  select * into v_next
  from private.job_stages s
  where s.job_id = v_job.id
    and s.round = v_stage.round
    and s.sequence > v_stage.sequence
    and s.status = 'pending'
  order by s.sequence
  limit 1;

  if v_next.id is null then
    update private.jobs
    set status = 'done', completed_at = now(), current_stage_name = null
    where id = v_job.id;
  else
    update private.job_stages
    set status = case when v_next.kind = 'prototype_approval' then 'awaiting_owner'
                      else 'available' end::public.stage_status
    where id = v_next.id;
    update private.jobs set current_stage_name = v_next.name where id = v_job.id;
  end if;

  perform private.add_job_event(
    v_job.id, 'prototype.approved',
    jsonb_build_object('stage', v_stage.name, 'next', v_next.name, 'source', v_source),
    true, true
  );
  if v_next.id is null then
    perform private.add_job_event(v_job.id, 'job.completed', '{}'::jsonb, true, true);
  end if;
  if not v_owner then
    perform private.notify_owners_about_job(
      'prototype_approved', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'dentist', (
          select d.full_name from private.dentists d where d.id = private.current_dentist_id()
        )
      )
    );
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.archive_job(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  if v_job.archived_at is not null then
    raise exception 'job_archived';
  end if;
  if v_job.closed_at is null then
    if v_job.status <> 'done' then
      raise exception 'job_not_finished';
    end if;
    if not exists (
      select 1 from private.deliveries d
      where d.job_id = v_job.id and d.is_current and d.status = 'delivered'
    ) then
      raise exception 'job_not_delivered';
    end if;
  end if;

  perform private.set_audit_action('job.archived');
  update private.jobs set archived_at = now() where id = v_job.id;
  perform private.add_job_event(v_job.id, 'job.archived', '{}'::jsonb, false, false);
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_external_cost(p_cost_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cost public.external_costs;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'reason_required';
  end if;
  select * into v_cost from private.external_costs c where c.id = p_cost_id for update;
  if not found then
    raise exception 'cost_not_found';
  end if;
  if v_cost.cancelled_at is not null then
    raise exception 'cost_already_cancelled';
  end if;

  perform private.set_audit_action('job.external_cost_cancelled');
  update private.external_costs c
  set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = v_reason
  where c.id = p_cost_id;
  perform private.set_audit_action('');
  perform private.finance_event(v_cost.job_id, 'finance.external_cost_cancelled');
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_file_upload(p_version_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_status public.file_upload_status;
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from private.job_file_versions v where v.id = p_version_id;
  if not found then
    return true;
  end if;
  if not private.may_settle_upload(p_version_id) then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' or private.complete_upload(p_version_id) then
    return false;
  end if;
  perform private.discard_upload(p_version_id);
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.invoices i where i.id = p_invoice_id and i.source = 'created'
  ) then
    raise exception 'invoice_issued';
  end if;
  perform private.set_audit_action('invoice.upload_discarded');
  delete from private.invoices i where i.id = p_invoice_id and i.status = 'pending';
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_purchase_document(p_document_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.set_audit_action('purchase.document_discarded');
  delete from private.purchase_documents d where d.id = p_document_id and d.status = 'pending';
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_statement(p_statement_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_statement public.statements;
  v_jobs uuid[];
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_statement from private.statements s where s.id = p_statement_id for update;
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
  from private.statement_jobs sj
  where sj.statement_id = p_statement_id and sj.removed_at is null;

  perform private.set_audit_action('statement.cancelled');
  update private.statement_jobs sj
  set removed_at = now(), removed_by = v_me
  where sj.statement_id = p_statement_id and sj.removed_at is null;
  update private.statements s
  set cancelled_at = now(), cancelled_by = v_me
  where s.id = p_statement_id;
  perform private.set_audit_action('');

  perform private.finance_event(x, 'finance.statement_removed') from unnest(v_jobs) x;
end
$function$;

CREATE OR REPLACE FUNCTION public.cash_without_invoice()
 RETURNS TABLE(payment_id uuid, clinic_id uuid, clinic_name text, paid_on date, amount numeric, job_numbers text[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, c.id, c.name, p.paid_on, p.amount,
           coalesce(
             (
               select array_agg(distinct j.number order by j.number)
               from private.payment_allocations a
               join private.jobs j on j.id = a.job_id
               where a.payment_id = p.id and a.amount > 0
             ),
             '{}'
           )
    from private.payments p
    join private.clinics c on c.id = p.clinic_id
    where p.invoice_pending
      and not exists (select 1 from private.payments r where r.reverses_id = p.id)
     
    order by p.paid_on, p.created_at
    limit 500;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_debt()
 RETURNS TABLE(job_id uuid, job_number text, work_type_name text, price numeric, paid numeric, outstanding numeric, due_date date, overdue boolean)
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
           coalesce(b.due_date < private.today(), false)
    from private.job_balances() b
    join private.jobs j on j.id = b.job_id
    join private.work_types w on w.id = j.work_type_id
    where b.clinic_id = v_clinic and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number
    limit 500;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_finance(p_clinic_id uuid)
 RETURNS TABLE(jobs_value numeric, invoiced numeric, paid numeric, outstanding numeric, overdue numeric, credit numeric, unpaid_jobs integer, unpriced_jobs integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with balances as (
      select b.* from private.job_balances() b where b.clinic_id = p_clinic_id
    ),
    money as (
      select coalesce(sum(p.amount), 0) as received
      from private.payments p
      where p.clinic_id = p_clinic_id
    ),
    allocated as (
      select coalesce(sum(a.amount), 0) as amount
      from private.payment_allocations a
      join private.payments p on p.id = a.payment_id
      where p.clinic_id = p_clinic_id
    )
    select coalesce((select sum(b.price) from balances b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(i.amount) from private.invoices i
               where i.clinic_id = p_clinic_id and i.status = 'ready'
             ),
             0
           )::numeric(12, 2),
           (select m.received from money m)::numeric(12, 2),
           coalesce((select sum(b.outstanding) from balances b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(b.outstanding) from balances b
               where b.outstanding > 0 and b.due_date < private.today()
             ),
             0
           )::numeric(12, 2),
           ((select m.received from money m) - (select a.amount from allocated a))::numeric(12, 2),
           (select count(*) from balances b where b.outstanding > 0)::integer,
           (
             select count(*)
             from private.job_financials f
             join private.jobs j on j.id = f.job_id
             where f.clinic_id = p_clinic_id and f.price is null and j.closed_at is null
           )::integer
    where exists (select 1 from private.clinics c where c.id = p_clinic_id);
end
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
      and (i.kind = 'cash' or c.shares_invoices)
      and i.status = 'ready';
  if not found then
    raise exception 'invoice_not_found';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_invoices()
 RETURNS TABLE(invoice_id uuid, number text, issue_date date, due_date date, amount numeric, voided boolean, file_name text, kind text, paid numeric, outstanding numeric, payment_status text, overdue boolean, order_number text, can_order boolean)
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
           i.kind = 'r1' and i.source = 'created' and i.voided_at is null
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
      and (i.kind = 'cash' or c.shares_invoices)
      and i.status = 'ready'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_open_jobs(p_clinic_id uuid)
 RETURNS TABLE(job_id uuid, job_number text, work_type_name text, received_date date, status public.job_status, is_closed boolean, price numeric, paid numeric, outstanding numeric, due_date date, overdue boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, j.received_date, j.status, j.closed_at is not null,
           b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false)
    from private.job_balances() b
    join private.jobs j on j.id = b.job_id
    join private.work_types w on w.id = j.work_type_id
    where b.clinic_id = p_clinic_id and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_order_document(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.current_clinic_id();
  v_invoice public.invoices;
  v_order public.purchase_orders;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select o.* into v_order
  from private.purchase_orders o
  where o.invoice_id = p_invoice_id and o.clinic_id = v_clinic;
  if not found then
    raise exception 'order_not_found';
  end if;
  select i.* into v_invoice from private.invoices i where i.id = v_order.invoice_id;

  return jsonb_build_object(
    'number', v_order.number,
    'order_date', v_order.order_date,
    'invoice_number', v_invoice.number,
    'invoice_date', v_invoice.issue_date,
    'amount', v_invoice.amount,
    'buyer', jsonb_build_object(
      'name', v_invoice.clinic_name,
      'address', v_invoice.customer_address,
      'oib', v_invoice.customer_oib
    ),
    'supplier', jsonb_build_object(
      'name', v_invoice.issuer_name,
      'address', v_invoice.issuer_address,
      'oib', v_invoice.issuer_oib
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
        from private.invoice_items it
        where it.invoice_id = v_invoice.id
      ),
      '[]'::jsonb
    )
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_statements()
 RETURNS TABLE(statement_id uuid, number text, created_on date, dentist_name text, patient_name text, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoiced boolean, invoice_number text)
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
           case when c.shares_invoices then l.invoice_number end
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

CREATE OR REPLACE FUNCTION public.complete_stage(p_stage_id uuid, p_note text, p_request_id uuid, p_next_assignee_id uuid DEFAULT NULL::uuid, p_materials jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_role public.user_role := private.active_role();
  v_note text := btrim(coalesce(p_note, ''));
  v_job_id uuid;
  v_job public.jobs;
  v_stage public.job_stages;
  v_next public.job_stages;
  v_kind public.stage_assignment_kind;
  v_handover text;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'value_required';
  end if;

  select s.job_id into v_job_id from private.job_stages s where s.id = p_stage_id;
  if v_job_id is null then
    raise exception 'stage_not_found';
  end if;
  -- Everything about one job waits here for whatever is already changing it, so a second
  -- copy of this request finds the stage completed by the first.
  select * into v_job from private.jobs j where j.id = v_job_id for update;
  select * into v_stage from private.job_stages s where s.id = p_stage_id for update;

  if v_stage.status = 'completed'
     and v_stage.completion_key = p_request_id
     and v_stage.completed_by = v_me then
    return;
  end if;

  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_in_production';
  end if;
  if v_stage.kind <> 'production' then
    raise exception 'stage_not_in_progress';
  end if;
  if v_role = 'employee' then
    if v_stage.status <> 'in_progress' then
      raise exception 'stage_not_in_progress';
    end if;
    if v_stage.assignee_id <> v_me then
      raise exception 'stage_not_yours';
    end if;
  elsif v_stage.status not in ('available', 'in_progress') then
    raise exception 'stage_not_in_progress';
  end if;

  if v_note = '' then
    raise exception 'note_required';
  end if;
  if char_length(v_note) > 4000 then
    raise exception 'note_too_long';
  end if;

  select * into v_next
  from private.job_stages s
  where s.job_id = v_job.id
    and s.round = v_stage.round
    and s.sequence > v_stage.sequence
    and s.status = 'pending'
  order by s.sequence
  limit 1;

  if p_next_assignee_id is not null then
    -- BUILD_PHASES 4.3: no handover to a person when nothing follows, or when what follows
    -- is the approval of a prototype.
    if v_next.id is null or v_next.kind <> 'production' then
      raise exception 'handover_not_possible';
    end if;
    if not private.is_active_employee(p_next_assignee_id) then
      raise exception 'assignee_not_found';
    end if;
  end if;

  perform private.set_audit_action('stage.completed');

  -- The finished stage first: a job has one active stage at most (job_stages_one_active_idx).
  update private.job_stages
  set status = 'completed', completed_at = now(), completed_by = v_me,
      note = v_note, completion_key = p_request_id
  where id = p_stage_id;

  -- BUILD_PHASES 4.3: a LOT with too little raises, and with it everything above is undone.
  perform private.consume_for_stage(p_materials, v_job.id, p_stage_id, v_me);

  if v_next.id is null then
    v_handover := 'none';
    update private.jobs
    set status = 'done', completed_at = now(), current_stage_name = null
    where id = v_job.id;
  elsif v_next.kind = 'prototype_approval' then
    v_handover := 'approval';
    update private.job_stages set status = 'awaiting_owner' where id = v_next.id;
    update private.jobs set current_stage_name = v_next.name where id = v_job.id;
  elsif p_next_assignee_id is null then
    v_handover := 'queue';
    update private.job_stages set status = 'available' where id = v_next.id;
    update private.jobs set current_stage_name = v_next.name where id = v_job.id;
  else
    v_handover := 'person';
    -- D19: a stage given to a person starts when it is given.
    update private.job_stages
    set status = 'in_progress', assignee_id = p_next_assignee_id, started_at = now()
    where id = v_next.id;
    update private.jobs set current_stage_name = v_next.name where id = v_job.id;

    v_kind := case
      when p_next_assignee_id = v_me then 'taken'
      when v_role = 'owner' then 'assigned'
      else 'handed_over'
    end;
    perform private.record_assignment(
      v_job.id, v_next.id, v_kind,
      case when v_kind = 'handed_over' then v_me end,
      p_next_assignee_id, null
    );
    if p_next_assignee_id <> v_me then
      perform private.notify_about_job(
        p_next_assignee_id,
        case when v_role = 'owner' then 'stage_assigned' else 'stage_handed_over' end,
        v_job.id,
        jsonb_build_object(
          'number', v_job.number, 'stage', v_next.name, 'from', private.profile_name(v_me)
        )
      );
    end if;
  end if;

  -- The entry names the stage and what follows; the note itself stays on the stage.
  perform private.add_job_event(
    v_job.id, 'stage.completed',
    jsonb_build_object('stage', v_stage.name, 'next', v_next.name, 'handover', v_handover),
    true, false
  );
  if v_next.id is null then
    perform private.add_job_event(v_job.id, 'job.completed', '{}'::jsonb, true, true);
  end if;

  perform private.set_audit_action('');
end
$function$;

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
    and c.shares_invoices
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

CREATE OR REPLACE FUNCTION public.create_invitation(p_email text, p_role public.user_role, p_full_name text, p_token_hash text, p_clinic_id uuid DEFAULT NULL::uuid, p_dentist_id uuid DEFAULT NULL::uuid, p_phone text DEFAULT NULL::text)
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
    (email, role, full_name, phone, clinic_id, dentist_id, token_hash, expires_at)
  values (
    v_email, p_role, v_name, v_phone, p_clinic_id, p_dentist_id, p_token_hash,
    now() + make_interval(days => private.setting_int('invitation_valid_days', 7))
  )
  returning id into v_id;

  perform private.set_audit_action('');
  return v_id;
end
$function$;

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
  v_number := private.job_number(private.next_counter('job'));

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

CREATE OR REPLACE FUNCTION public.create_material(p_name text, p_unit text, p_category text DEFAULT NULL::text, p_manufacturer text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_min_stock numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role := private.active_role();
  v_name text := private.short_text(p_name, 120);
  v_manufacturer text := private.short_text(p_manufacturer, 120);
  v_id uuid;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'name_required';
  end if;
  if p_unit is null or p_unit not in ('kom', 'g', 'kg', 'mg', 'ml', 'l', 'cm', 'm', 'pak') then
    raise exception 'unit_invalid';
  end if;
  if p_min_stock is not null and (p_min_stock < 0 or p_min_stock <> round(p_min_stock, 3)) then
    raise exception 'quantity_invalid';
  end if;
  if exists (
    select 1 from private.materials m
    where lower(btrim(m.name)) = lower(v_name)
      and lower(btrim(coalesce(m.manufacturer, ''))) = lower(coalesce(v_manufacturer, ''))
  ) then
    raise exception 'material_exists';
  end if;

  perform private.set_audit_action('material.created');
  insert into public.materials
    (name, unit, category, manufacturer, description, min_stock, needs_review)
  values (
    v_name, p_unit, private.short_text(p_category, 80), v_manufacturer,
    case when v_role = 'owner' then private.short_text(p_description, 1000) end,
    case when v_role = 'owner' then p_min_stock end,
    v_role = 'employee'
  )
  returning id into v_id;

  if v_role = 'employee' then
    perform private.notify_owners(
      'material_needs_review', jsonb_build_object('material', v_name, 'material_id', v_id)
    );
  end if;
  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.create_statement(p_job_ids uuid[], p_request_key uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select s.id into v_id from private.statements s where s.request_key = p_request_key;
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
  from private.jobs j
  where j.id = any (p_job_ids);
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_found';
  end if;
  if v_dentists <> 1 then
    raise exception 'statement_one_dentist';
  end if;

  -- One obračun, invoice or payment of a clinic at a time (as in record_payment).
  perform 1 from private.clinics c where c.id = v_clinic for no key update;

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
$function$;

CREATE OR REPLACE FUNCTION public.current_logo()
 RETURNS TABLE(logo_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.logo_clinic();
begin
  return query
  select l.id, l.bucket, l.storage_path
  from private.logos l
  where l.is_current and l.clinic_id is not distinct from v_clinic;
end
$function$;

CREATE OR REPLACE FUNCTION public.delete_expired_job_files(p_job_id uuid, p_confirm text)
 RETURNS TABLE(bucket text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_versions uuid[];
  v_files uuid[];
  v_internal uuid[];
begin
  v_job := private.retention_check(p_job_id, 'job_files', p_confirm);

  perform private.set_audit_action('retention.files_deleted');
  with gone as (
    update private.job_file_versions v
    set purged_at = now(), original_name = 'deleted', description = null
    from private.job_files f
    where f.id = v.file_id and f.job_id = v_job.id
      and v.status = 'ready' and v.purged_at is null
    returning v.id
  )
  select array_agg(g.id) into v_versions from gone g;

  with gone as (
    update private.job_files f
    set purged_at = now(), name = 'deleted'
    where f.job_id = v_job.id and f.purged_at is null
      and exists (
        select 1 from private.job_file_versions v
        where v.file_id = f.id and v.purged_at is not null
      )
    returning f.id
  )
  select array_agg(g.id) into v_files from gone g;

  with gone as (
    update private.internal_files f
    set purged_at = now(), original_name = 'deleted'
    where f.job_id = v_job.id and f.status = 'ready' and f.purged_at is null
    returning f.id
  )
  select array_agg(g.id) into v_internal from gone g;
  perform private.set_audit_action('');

  perform private.scrub_audit('job_file_versions', v_versions, array['original_name', 'description']);
  perform private.scrub_audit('job_files', v_files, array['name']);
  perform private.scrub_audit('internal_files', v_internal, array['original_name']);
  if v_versions is not null or v_internal is not null then
    perform private.add_job_event(v_job.id, 'retention.files_deleted', '{}'::jsonb, true, true);
  end if;

  return query
  select v.bucket, v.storage_path
  from private.job_file_versions v
  join private.job_files f on f.id = v.file_id
  where f.job_id = v_job.id and v.purged_at is not null
    and exists (
      select 1 from storage.objects o where o.bucket_id = v.bucket and o.name = v.storage_path
    )
  union all
  select f.bucket, f.storage_path
  from private.internal_files f
  where f.job_id = v_job.id and f.purged_at is not null
    and exists (
      select 1 from storage.objects o where o.bucket_id = f.bucket and o.name = f.storage_path
    );
end
$function$;

CREATE OR REPLACE FUNCTION public.delete_expired_patient_data(p_job_id uuid, p_confirm text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_ids uuid[];
begin
  v_job := private.retention_check(p_job_id, 'patient_data', p_confirm);
  if not private.job_holds(v_job.id, 'patient_data') then
    return;
  end if;

  perform private.set_audit_action('retention.patient_data_deleted');
  with emptied as (
    update private.job_patient_data d
    set patient_name = null, patient_reference = null, case_description = null
    where d.job_id = v_job.id
    returning d.id
  )
  select array_agg(e.id) into v_ids from emptied e;
  perform private.set_audit_action('');

  perform private.scrub_audit(
    'job_patient_data', v_ids, array['patient_name', 'patient_reference', 'case_description']
  );
  perform private.add_job_event(
    v_job.id, 'retention.patient_data_deleted', '{}'::jsonb, false, true
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.duplicate_template(p_template_id uuid, p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_name text := private.blank_to_null(p_name);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'name_required';
  end if;
  if exists (
    select 1 from private.production_templates t where lower(btrim(t.name)) = lower(v_name)
  ) then
    raise exception 'name_taken';
  end if;

  perform private.set_audit_action('template.duplicated');

  insert into public.production_templates (name, description)
  select v_name, t.description
  from private.production_templates t
  where t.id = p_template_id
  returning id into v_id;
  if v_id is null then
    raise exception 'template_not_found';
  end if;

  insert into public.template_stages (template_id, sequence, name, description, kind)
  select v_id, s.sequence, s.name, s.description, s.kind
  from private.template_stages s
  where s.template_id = p_template_id;

  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.fail_invoice_email(p_email_id uuid, p_failure text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_failure is null
     or p_failure not in ('not_configured', 'file_missing', 'too_large', 'refused', 'unavailable') then
    raise exception 'value_required';
  end if;

  perform private.set_audit_action('invoice_email.failed');
  update private.invoice_emails e
  set status = 'failed', finished_at = now(), failure = p_failure
  where e.id = p_email_id and e.status = 'pending';
  if not found then
    perform private.set_audit_action('');
    raise exception 'invoice_email_not_pending';
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.finance_clinics()
 RETURNS TABLE(clinic_id uuid, clinic_name text, outstanding numeric, overdue numeric, credit numeric, unpaid_jobs integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with owed as (
      select b.clinic_id,
             sum(b.outstanding) as outstanding,
             coalesce(
               sum(b.outstanding) filter (where b.outstanding > 0 and b.due_date < private.today()),
               0
             ) as overdue,
             count(*) filter (where b.outstanding > 0) as unpaid_jobs
      from private.job_balances() b
      group by b.clinic_id
    ),
    received as (
      select p.clinic_id, sum(p.amount) as amount
      from private.payments p
      group by p.clinic_id
    ),
    allocated as (
      select p.clinic_id, sum(a.amount) as amount
      from private.payment_allocations a
      join private.payments p on p.id = a.payment_id
      group by p.clinic_id
    )
    select c.id, c.name,
           coalesce(o.outstanding, 0)::numeric(12, 2),
           coalesce(o.overdue, 0)::numeric(12, 2),
           (coalesce(r.amount, 0) - coalesce(a.amount, 0))::numeric(12, 2),
           coalesce(o.unpaid_jobs, 0)::integer
    from private.clinics c
    left join owed o on o.clinic_id = c.id
    left join received r on r.clinic_id = c.id
    left join allocated a on a.clinic_id = c.id
    where (coalesce(o.outstanding, 0) <> 0 or coalesce(r.amount, 0) - coalesce(a.amount, 0) <> 0)
    order by 4 desc, 3 desc, c.name;
end
$function$;

CREATE OR REPLACE FUNCTION public.finance_overview()
 RETURNS TABLE(outstanding numeric, overdue numeric, credit numeric, unpaid_jobs integer, overdue_jobs integer, unpriced_jobs integer, cash_without_invoice integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select coalesce((select sum(b.outstanding) from private.job_balances() b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(b.outstanding) from private.job_balances() b
               where b.outstanding > 0 and b.due_date < private.today()
             ),
             0
           )::numeric(12, 2),
           (
             coalesce((select sum(p.amount) from private.payments p), 0)
             - coalesce((select sum(a.amount) from private.payment_allocations a), 0)
           )::numeric(12, 2),
           (select count(*) from private.job_balances() b where b.outstanding > 0)::integer,
           (
             select count(*) from private.job_balances() b
             where b.outstanding > 0 and b.due_date < private.today()
           )::integer,
           (
             select count(*)
             from private.job_financials f
             join private.jobs j on j.id = f.job_id
             where f.price is null and j.closed_at is null
           )::integer,
           (
             select count(*) from private.payments p
             where p.invoice_pending
               and not exists (select 1 from private.payments r where r.reverses_id = p.id)
           )::integer;
end
$function$;

CREATE OR REPLACE FUNCTION public.finish_file_upload(p_version_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_status public.file_upload_status;
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select v.status into v_status from private.job_file_versions v where v.id = p_version_id;
  if not found or not private.may_settle_upload(p_version_id) then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' then
    return;
  end if;
  if not private.complete_upload(p_version_id) then
    raise exception 'upload_incomplete';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.finish_internal_file(p_file_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_status public.file_upload_status;
begin
  select f.status into v_status from private.internal_files f where f.id = p_file_id;
  if not found or not private.may_settle_internal_file(p_file_id) then
    raise exception 'file_not_found';
  end if;
  if v_status = 'ready' then
    return;
  end if;
  if not private.complete_internal_file(p_file_id) then
    raise exception 'upload_incomplete';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.finish_invoice(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_invoice public.invoices;
  v_size bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice from private.invoices i where i.id = p_invoice_id for update;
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
    select 1 from private.invoices i
    where lower(i.number) = lower(v_invoice.number)
      and i.id <> v_invoice.id
      and (i.status = 'ready' or i.source = 'created')
  ) then
    raise exception 'invoice_number_taken';
  end if;

  perform private.set_audit_action(
    case when v_invoice.source = 'created' then 'invoice.issued' else 'invoice.added' end
  );
  update private.invoices i
  set status = 'ready', size_bytes = coalesce(v_size, i.size_bytes), completed_at = now()
  where i.id = p_invoice_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.finish_invoice_email(p_email_id uuid, p_provider_id text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invoice_email.sent');
  update private.invoice_emails e
  set status = 'sent', finished_at = now(),
      provider_id = nullif(left(btrim(coalesce(p_provider_id, '')), 200), '')
  where e.id = p_email_id and e.status = 'pending';
  if not found then
    perform private.set_audit_action('');
    raise exception 'invoice_email_not_pending';
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.finish_logo(p_logo_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.logo_clinic();
  v_logo public.logos;
  v_size bigint;
begin
  perform private.lock_logo(v_clinic);
  select * into v_logo
  from private.logos l
  where l.id = p_logo_id and l.clinic_id is not distinct from v_clinic
  for update;
  if not found then
    raise exception 'logo_not_found';
  end if;
  if v_logo.status = 'ready' then
    return;
  end if;
  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_logo.bucket and o.name = v_logo.storage_path;
  if not found then
    raise exception 'upload_incomplete';
  end if;
  if coalesce(v_size, v_logo.size_bytes) > 1048576 then
    raise exception 'file_too_large';
  end if;

  perform private.set_audit_action('logo.replaced');
  update private.logos l
  set is_current = false
  where l.is_current and l.clinic_id is not distinct from v_clinic;
  perform private.set_audit_action('logo.added');
  update private.logos l
  set status = 'ready',
      is_current = true,
      size_bytes = greatest(coalesce(v_size, l.size_bytes), 1),
      completed_at = now()
  where l.id = p_logo_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.finish_purchase_document(p_document_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_document public.purchase_documents;
  v_size bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_document
  from private.purchase_documents d
  where d.id = p_document_id
  for update;
  if not found then
    raise exception 'file_not_found';
  end if;
  if v_document.status = 'ready' then
    return;
  end if;

  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_document.bucket and o.name = v_document.storage_path;
  if not found then
    raise exception 'upload_incomplete';
  end if;

  perform private.set_audit_action('purchase.document_added');
  update private.purchase_documents d
  set status = 'ready', size_bytes = coalesce(v_size, d.size_bytes), completed_at = now()
  where d.id = p_document_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.invoice_document(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_invoice public.invoices;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice
  from private.invoices i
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
        from private.invoice_items it
        where it.invoice_id = v_invoice.id
      ),
      '[]'::jsonb
    )
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.invoice_email_history(p_invoice_ids uuid[])
 RETURNS TABLE(invoice_id uuid, recipient text, sent_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.invoice_id, e.recipient, e.finished_at
    from private.invoice_email_items i
    join private.invoice_emails e on e.id = i.email_id
    where i.invoice_id = any (coalesce(p_invoice_ids, '{}'))
      and e.status = 'sent'
    order by e.finished_at desc, e.id;
end
$function$;

CREATE OR REPLACE FUNCTION public.invoice_payment_states(p_invoice_ids uuid[])
 RETURNS TABLE(invoice_id uuid, paid numeric, outstanding numeric, payment_status text, overdue boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    from private.invoices i
    left join lateral (
      select sum(a.amount) as paid
      from private.invoice_items it
      join private.payment_allocations a on a.job_id = it.job_id
      where it.invoice_id = i.id and not it.voided
    ) p on true
    where i.id = any (p_invoice_ids)
      and i.source = 'created'
      and i.status = 'ready'
      and i.voided_at is null;
end
$function$;

CREATE OR REPLACE FUNCTION public.job_finance(p_job_id uuid)
 RETURNS TABLE(clinic_id uuid, price numeric, price_source public.price_source, list_price numeric, due_date date, paid numeric, outstanding numeric, payment_status text, overdue boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.clinic_id, f.price, f.price_source,
           (
             select p.price from private.clinic_prices p
             where p.clinic_id = j.clinic_id and p.work_type_id = j.work_type_id
           ),
           f.due_date,
           coalesce(a.paid, 0)::numeric(12, 2),
           (f.price - coalesce(a.paid, 0))::numeric(12, 2),
           private.payment_status(f.price, coalesce(a.paid, 0)),
           coalesce(f.due_date < private.today() and f.price > coalesce(a.paid, 0), false)
    from private.jobs j
    left join private.job_financials f on f.job_id = j.id
    left join lateral (
      select sum(x.amount) as paid from private.payment_allocations x where x.job_id = j.id
    ) a on true
    where j.id = p_job_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.job_history_for_dentist(p_job_id uuid)
 RETURNS TABLE(id uuid, type text, details jsonb, by_laboratory boolean, actor_name text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.id, e.type, e.details, d.id is null, d.full_name, e.created_at
  from private.job_events e
  join private.jobs j on j.id = e.job_id
  left join private.dentists d on d.profile_id = e.actor_id and d.clinic_id = j.clinic_id
  where e.job_id = p_job_id
    and e.visible_to_dentist
    and j.clinic_id = private.current_clinic_id()
  order by e.created_at desc, e.id
$function$;

CREATE OR REPLACE FUNCTION public.job_invoices(p_job_id uuid)
 RETURNS TABLE(invoice_id uuid, number text, issue_date date, due_date date, amount numeric, ready boolean, voided boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id, i.number, i.issue_date, i.due_date, i.amount, i.status = 'ready',
           i.voided_at is not null
    from private.invoice_items it
    join private.invoices i on i.id = it.invoice_id
    where it.job_id = p_job_id
    order by i.created_at;
end
$function$;

CREATE OR REPLACE FUNCTION public.job_material_costs(p_job_id uuid)
 RETURNS TABLE(material_name text, unit text, lot_number text, quantity numeric, unit_cost numeric, cost numeric, total_cost numeric, is_complete boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with used as (
    select t.lot_id, -sum(t.quantity_change) as quantity
    from private.inventory_transactions t
    where t.job_id = p_job_id
      and t.type in ('consumption', 'reversal')
      and (select private.is_owner())
    group by t.lot_id
    having -sum(t.quantity_change) > 0
  ),
  priced as (
    select m.name, m.unit, l.lot_number, u.quantity, c.unit_cost,
           round(u.quantity * c.unit_cost, 2) as cost
    from used u
    join private.material_lots l on l.id = u.lot_id
    join private.materials m on m.id = l.material_id
    left join private.lot_costs c on c.lot_id = u.lot_id
  )
  select p.name, p.unit, p.lot_number, p.quantity, p.unit_cost, p.cost,
         coalesce(sum(p.cost) over (), 0)::numeric(12, 2),
         bool_and(p.unit_cost is not null) over ()
  from priced p
  order by p.name, p.lot_number
$function$;

CREATE OR REPLACE FUNCTION public.job_names(p_job_ids uuid[])
 RETURNS TABLE(job_id uuid, clinic_name text, dentist_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select j.id, c.name, d.full_name
  from private.jobs j
  join private.clinics c on c.id = j.clinic_id
  join private.dentists d on d.id = j.dentist_id
  where j.id = any (p_job_ids)
    and (select private.has_role('employee'))
    and j.status in ('started', 'correction')
    and j.archived_at is null
    and j.closed_at is null
$function$;

CREATE OR REPLACE FUNCTION public.job_payments(p_job_id uuid)
 RETURNS TABLE(payment_id uuid, paid_on date, method public.payment_method, amount numeric, reversed boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, p.paid_on, p.method,
           sum(a.amount) filter (where a.amount > 0)::numeric(12, 2),
           exists (select 1 from private.payments r where r.reverses_id = p.id)
    from private.payment_allocations a
    join private.payments p on p.id = a.payment_id
    where a.job_id = p_job_id
    group by p.id, p.paid_on, p.method, p.created_at
    order by p.paid_on, p.created_at;
end
$function$;

CREATE OR REPLACE FUNCTION public.jobs_without_price()
 RETURNS TABLE(job_id uuid, job_number text, clinic_name text, work_type_name text, received_date date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, c.name, w.name, j.received_date
    from private.job_financials f
    join private.jobs j on j.id = f.job_id
    join private.clinics c on c.id = j.clinic_id
    join private.work_types w on w.id = j.work_type_id
    where f.price is null and j.closed_at is null
    order by j.received_date, j.number
    limit 500;
end
$function$;

CREATE OR REPLACE FUNCTION public.mark_delivered(p_job_id uuid, p_method public.delivery_method DEFAULT NULL::public.delivery_method)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_delivery public.deliveries;
  v_method public.delivery_method;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  perform private.check_job_open(v_job);
  if v_job.status <> 'done' then
    raise exception 'job_not_finished';
  end if;

  perform private.set_audit_action('job.delivered');
  v_delivery := private.current_delivery(v_job);
  if v_delivery.status = 'delivered' then
    raise exception 'already_delivered';
  end if;
  v_method := coalesce(p_method, v_delivery.method);
  if v_method is null then
    raise exception 'delivery_method_required';
  end if;

  update private.deliveries d
  set method = v_method, status = 'delivered', delivered_at = now(),
      confirmed_by = (select auth.uid())
  where d.id = v_delivery.id;

  perform private.add_job_event(
    v_job.id, 'job.delivered', jsonb_build_object('method', v_method), false, true
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.mark_external_comments_read(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1 from private.jobs j
    where j.id = p_job_id
      and (private.is_owner() or j.clinic_id = private.current_clinic_id())
  ) then
    raise exception 'job_not_found';
  end if;
  perform private.mark_comments_read(p_job_id, 'external');
end
$function$;

CREATE OR REPLACE FUNCTION public.mark_internal_comments_read(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (
    (private.is_owner() and exists (select 1 from private.jobs j where j.id = p_job_id))
    or (private.has_role('employee') and private.job_in_production(p_job_id))
  ) then
    raise exception 'job_not_found';
  end if;
  perform private.mark_comments_read(p_job_id, 'internal');
end
$function$;

CREATE OR REPLACE FUNCTION public.mark_prototype_ready(p_stage_id uuid, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_stage public.job_stages;
  v_note text;
  v_round integer;
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_note := private.short_text(p_note, 2000);
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from private.job_stages s where s.id = p_stage_id for update;
  if v_stage.kind <> 'prototype_approval' or v_stage.status <> 'awaiting_owner' then
    raise exception 'stage_not_awaiting_owner';
  end if;

  select count(*) + 1 into v_round from private.prototype_reviews r where r.job_id = v_job.id;

  perform private.set_audit_action('prototype.ready');
  update private.job_stages set status = 'awaiting_dentist' where id = p_stage_id;
  insert into public.prototype_reviews (job_id, clinic_id, stage_id, round, note, requested_by)
  values (v_job.id, v_job.clinic_id, p_stage_id, v_round, v_note, (select auth.uid()))
  returning id into v_id;

  perform private.add_job_event(
    v_job.id, 'prototype.ready', jsonb_build_object('stage', v_stage.name), true, true
  );
  perform private.notify_job_dentist(
    'prototype_ready', v_job.id, jsonb_build_object('number', v_job.number)
  );
  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.monthly_results(p_year integer)
 RETURNS TABLE(month date, invoiced numeric, collected numeric, materials numeric, materials_incomplete boolean, salaries numeric, paid_out numeric, external_costs numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_from date;
  v_to date;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'year_invalid';
  end if;
  v_from := make_date(p_year, 1, 1);
  v_to := make_date(p_year + 1, 1, 1);

  return query
    with months as (
      select make_date(p_year, m, 1) as first_day from generate_series(1, 12) as m
    ),
    invoiced as (
      select date_trunc('month', i.issue_date)::date as first_day, sum(i.amount) as total
      from private.invoices i
      where i.voided_at is null
        and (i.status = 'ready' or i.source = 'created')
        and i.issue_date >= v_from and i.issue_date < v_to
      group by 1
    ),
    collected as (
      select date_trunc('month', p.paid_on)::date as first_day, sum(p.amount) as total
      from private.payments p
      where p.kind = 'payment'
        and not exists (select 1 from private.payments r where r.reverses_id = p.id)
        and p.paid_on >= v_from and p.paid_on < v_to
      group by 1
    ),
    used as (
      -- A use that was taken back belongs to the month of the use, so the two cancel.
      select date_trunc(
               'month', coalesce(o.created_at, t.created_at) at time zone 'Europe/Zagreb'
             )::date as first_day,
             t.job_id, t.lot_id, -sum(t.quantity_change) as quantity
      from private.inventory_transactions t
      left join private.inventory_transactions o on o.id = t.reverses_id
      where t.job_id is not null
        and t.type in ('consumption', 'reversal')
      group by 1, 2, 3
      having -sum(t.quantity_change) > 0
    ),
    materials as (
      select u.first_day,
             coalesce(sum(round(u.quantity * c.unit_cost, 2)), 0) as total,
             bool_or(c.unit_cost is null) as incomplete
      from used u
      left join private.lot_costs c on c.lot_id = u.lot_id
      where u.first_day >= v_from and u.first_day < v_to
      group by 1
    ),
    salaries as (
      select s.month as first_day, sum(s.amount) as total, sum(s.paid_out) as paid
      from private.salary_records s
      where s.month >= v_from and s.month < v_to
      group by 1
    ),
    external as (
      select date_trunc('month', e.cost_date)::date as first_day, sum(e.amount) as total
      from private.external_costs e
      where e.cancelled_at is null
        and e.cost_date >= v_from and e.cost_date < v_to
      group by 1
    )
    select m.first_day,
           coalesce(i.total, 0)::numeric(14, 2),
           coalesce(c.total, 0)::numeric(14, 2),
           coalesce(mt.total, 0)::numeric(14, 2),
           coalesce(mt.incomplete, false),
           s.total::numeric(14, 2),
           s.paid::numeric(14, 2),
           coalesce(e.total, 0)::numeric(14, 2)
    from months m
    left join invoiced i on i.first_day = m.first_day
    left join collected c on c.first_day = m.first_day
    left join materials mt on mt.first_day = m.first_day
    left join salaries s on s.first_day = m.first_day
    left join external e on e.first_day = m.first_day
    order by m.first_day;
end
$function$;

CREATE OR REPLACE FUNCTION public.my_activity(p_limit integer DEFAULT 50)
 RETURNS TABLE(stage_id uuid, job_number text, stage_name text, completed_at timestamp with time zone, note text, materials jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.id, j.number, s.name, s.completed_at, s.note,
         coalesce(
           (
             select jsonb_agg(
               jsonb_build_object(
                 'material', m.name, 'lot', l.lot_number,
                 'quantity', -t.quantity_change, 'unit', m.unit
               )
               order by t.created_at, m.name, l.lot_number
             )
             from private.inventory_transactions t
             join private.material_lots l on l.id = t.lot_id
             join private.materials m on m.id = t.material_id
             where t.stage_id = s.id
               and t.type = 'consumption'
               and t.employee_id = (select auth.uid())
               and not exists (
                 select 1 from private.inventory_transactions r where r.reverses_id = t.id
               )
           ),
           '[]'::jsonb
         )
  from private.job_stages s
  join private.jobs j on j.id = s.job_id
  where s.completed_by = (select auth.uid())
    and s.status = 'completed'
    and (select private.active_role()) in ('owner', 'employee')
  order by s.completed_at desc, s.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$function$;

CREATE OR REPLACE FUNCTION public.overdue_invoices()
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.id
    from private.invoices i
    where i.source = 'created'
      and i.status = 'ready'
      and i.voided_at is null
      and i.due_date < private.today()
      and i.amount > coalesce(
        (
          select sum(a.amount)
          from private.invoice_items it
          join private.payment_allocations a on a.job_id = it.job_id
          where it.invoice_id = i.id and not it.voided
        ),
        0
      );
end
$function$;

CREATE OR REPLACE FUNCTION public.owner_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
  v_month date := date_trunc('month', private.today())::date;
  v_counts jsonb;
  v_stages jsonb;
  v_people jsonb;
  v_unread bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'active', count(*) filter (where o.in_production),
    'inquiries', count(*) filter (where o.status = 'inquiry' and not o.needs_info),
    'completed_this_month', count(*) filter (
      where o.status = 'done'
        and (o.completed_at at time zone 'Europe/Zagreb')::date >= v_month
    ),
    'overdue', count(*) filter (where o.in_production and o.deadline < v_today),
    'soon', count(*) filter (
      where o.in_production and o.deadline between v_today and v_today + v_days
    ),
    'corrections', count(*) filter (where o.status = 'correction' and not o.archived),
    'to_deliver', count(*) filter (
      where o.status = 'done' and not o.archived and o.delivery is distinct from 'delivered'
    )
  )
  into v_counts
  from (
    select
      j.status, j.needs_info, j.deadline, j.completed_at,
      j.archived_at is not null as archived,
      j.status in ('started', 'correction') and j.archived_at is null as in_production,
      dl.status as delivery
    from private.jobs j
    left join private.deliveries dl on dl.job_id = j.id and dl.is_current
    where j.closed_at is null
      and (j.archived_at is null or j.status = 'done')
  ) o;

  -- D22: jobs in production by the name of their current stage.
  select coalesce(jsonb_agg(
    jsonb_build_object('key', g.key, 'name', g.name, 'count', g.jobs)
    order by g.position, g.name
  ), '[]'::jsonb)
  into v_stages
  from (
    select
      private.stage_key(j.current_stage_name) as key,
      min(j.current_stage_name) as name,
      count(*) as jobs,
      avg(s.sequence) as position
    from private.jobs j
    left join private.job_stages s
      on s.job_id = j.id
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
    where j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
      and j.current_stage_name is not null
    group by 1
  ) g;

  -- Who holds how many stages. Every employee is listed, also with none.
  select coalesce(jsonb_agg(
    jsonb_build_object('id', w.id, 'name', w.full_name, 'count', w.stages)
    order by w.stages desc, w.full_name
  ), '[]'::jsonb)
  into v_people
  from (
    select p.id, p.full_name, count(h.id) as stages
    from private.profiles p
    left join (
      select s.id, s.assignee_id
      from private.job_stages s
      join private.jobs j on j.id = s.job_id
      where s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
        and j.status in ('started', 'correction')
        and j.archived_at is null
        and j.closed_at is null
    ) h on h.assignee_id = p.id
    where p.status = 'active' and p.role in ('employee', 'owner')
    group by p.id, p.full_name, p.role
    having p.role = 'employee' or count(h.id) > 0
  ) w;

  -- Conversations with a clinic that hold something the owner has not read.
  select count(*) into v_unread
  from (
    select c.job_id
    from private.external_comments c
    left join public.comment_reads r
      on r.job_id = c.job_id and r.channel = 'external' and r.profile_id = v_me
    where c.author_id <> v_me and c.seq > coalesce(r.last_seq, 0)
    group by c.job_id
  ) u;

  return v_counts || jsonb_build_object(
    'unread_conversations', v_unread,
    'warning_days', v_days,
    'by_stage', v_stages,
    'workload', v_people
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.owner_jobs(p_scope text DEFAULT 'active'::text, p_query text DEFAULT NULL::text, p_statuses public.job_status[] DEFAULT NULL::public.job_status[], p_clinic_id uuid DEFAULT NULL::uuid, p_work_type_id uuid DEFAULT NULL::uuid, p_assignee_id uuid DEFAULT NULL::uuid, p_priority public.job_priority DEFAULT NULL::public.job_priority, p_due text DEFAULT NULL::text, p_stage_key text DEFAULT NULL::text, p_delivery text DEFAULT NULL::text, p_completed_from date DEFAULT NULL::date, p_deadline_from date DEFAULT NULL::date, p_deadline_to date DEFAULT NULL::date, p_sort text DEFAULT 'default'::text, p_descending boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, number text, status public.job_status, priority public.job_priority, deadline date, received_date date, completed_at timestamp with time zone, archived_at timestamp with time zone, closed_reason public.job_closed_reason, needs_info boolean, current_stage_name text, stage_key text, stage_status public.stage_status, stage_sequence integer, assignee_id uuid, assignee_name text, clinic_id uuid, clinic_name text, dentist_name text, work_type_name text, delivery_status public.delivery_status, delivery_method public.delivery_method, total bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_direction text := case when p_descending then 'desc' else 'asc' end;
  -- A name without its marks, for sorting. $19 and $20 are the two lists of letters.
  v_fold constant text := 'lower(translate(%s, $19, $20))';
  -- private.stage_key written out: a function call for each of thousands of rows would
  -- take most of the time of a list.
  v_stage_key constant text :=
    'case when j.current_stage_name is null then '''' else lower(translate('
    || 'regexp_replace(btrim(j.current_stage_name), ''\s+'', '' '', ''g''), $19, $20)) end';
  v_order text;
  v_date date := private.search_date(p_query);
  v_patterns text[] := case
    when private.search_date(p_query) is null then private.search_patterns(p_query)
  end;
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- The column to sort by is chosen from this list and never taken from the caller's text.
  v_order := case coalesce(p_sort, 'default')
    when 'number' then format('length(j.number) %1$s, j.number %1$s', v_direction)
    when 'clinic' then format(v_fold || ' %s', 'c.name', v_direction)
    when 'dentist' then format(v_fold || ' %s', 'd.full_name', v_direction)
    when 'work_type' then format(v_fold || ' %s', 'w.name', v_direction)
    when 'status' then format('j.status %s', v_direction)
    when 'stage' then format(v_fold || ' %s nulls last', 'j.current_stage_name', v_direction)
    when 'assignee' then format(v_fold || ' %s nulls last', 'a.full_name', v_direction)
    when 'deadline' then format('j.deadline %s nulls last', v_direction)
    when 'priority' then format('j.priority %s', v_direction)
    when 'received' then format('j.received_date %s', v_direction)
    when 'completed' then format('j.completed_at %s nulls last', v_direction)
    when 'archived' then format('j.archived_at %s nulls last', v_direction)
    else 'j.priority desc, j.deadline asc nulls last'
  end;

  return query execute format(
    $list$
    select
      j.id, j.number, j.status, j.priority, j.deadline, j.received_date, j.completed_at,
      j.archived_at, j.closed_reason, j.needs_info, j.current_stage_name,
      %2$s, s.status, s.sequence, s.assignee_id,
      a.full_name, j.clinic_id, c.name, d.full_name, w.name, dl.status, dl.method,
      count(*) over ()
    from private.jobs j
    join private.clinics c on c.id = j.clinic_id
    join private.dentists d on d.id = j.dentist_id
    join private.work_types w on w.id = j.work_type_id
    left join private.job_patient_data p on p.job_id = j.id
    left join private.job_stages s
      on s.job_id = j.id
     and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused')
    left join private.profiles a on a.id = s.assignee_id
    left join private.deliveries dl on dl.job_id = j.id and dl.is_current
    -- What the search looks through, folded once per job and only when there is a search.
    -- translate() is written out here: a function call per row would take most of the time.
    cross join lateral (
      select case when $16::text[] is not null then lower(translate(
        concat_ws(
          ' ', j.number, c.name, d.full_name, w.name, j.description, p.patient_name,
          p.patient_reference
        ),
        $19, $20
      )) end as haystack
    ) h
    where
      case $1
        when 'active' then
          j.archived_at is null and j.closed_at is null and j.status <> 'inquiry'
        when 'open' then j.archived_at is null and j.closed_at is null
        when 'archived' then j.archived_at is not null
        else true
      end
      and ($2::public.job_status[] is null or j.status = any ($2))
      and ($3::uuid is null or j.clinic_id = $3)
      and ($4::uuid is null or j.work_type_id = $4)
      and ($5::uuid is null or s.assignee_id = $5)
      and ($6::public.job_priority is null or j.priority = $6)
      and case $7
        when 'overdue' then j.status in ('started', 'correction') and j.deadline < $8
        when 'soon' then
          j.status in ('started', 'correction') and j.deadline between $8 and $8 + $9
        when 'none' then j.deadline is null
        else true
      end
      and ($10::text is null or %2$s = $10)
      and case $11
        when 'waiting' then j.status = 'done' and dl.status is distinct from 'delivered'
        when 'delivered' then dl.status = 'delivered'
        else true
      end
      and (
        $12::date is null
        or (j.status = 'done' and (j.completed_at at time zone 'Europe/Zagreb')::date >= $12)
      )
      and ($13::date is null or j.deadline >= $13)
      and ($14::date is null or j.deadline <= $14)
      and (
        $15::date is null
        or j.received_date = $15
        or j.deadline = $15
        or (j.completed_at at time zone 'Europe/Zagreb')::date = $15
      )
      and (
        $16::text[] is null
        or h.haystack like all ($16)
        -- Not tied to the row: the matching LOTs are looked up once for the whole list.
        or j.id in (
          select t.job_id
          from private.material_lots l
          join private.inventory_transactions t on t.lot_id = l.id
          where t.job_id is not null
            and lower(translate(l.lot_number, $19, $20)) like all ($16)
        )
      )
    order by %1$s, j.created_at, j.id
    limit $17 offset $18
    $list$,
    v_order, v_stage_key
  )
  using
    coalesce(p_scope, 'active'), p_statuses, p_clinic_id, p_work_type_id, p_assignee_id,
    p_priority, p_due, v_today, v_days, nullif(p_stage_key, ''), p_delivery, p_completed_from,
    p_deadline_from, p_deadline_to, v_date, v_patterns,
    least(greatest(coalesce(p_limit, 50), 1), 500), greatest(coalesce(p_offset, 0), 0),
    private.fold_from(), private.fold_to();
end
$function$;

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
$function$;

CREATE OR REPLACE FUNCTION public.production_staff()
 RETURNS TABLE(id uuid, full_name text, role public.user_role, is_active boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.full_name, p.role, p.status = 'active'
  from private.profiles p
  where p.role in ('owner', 'employee')
    and p.status in ('active', 'deactivated')
    and not p.view_only
    and (select private.active_role()) in ('owner', 'employee')
$function$;

CREATE OR REPLACE FUNCTION public.reassign_stage(p_stage_id uuid, p_assignee_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_reason text := private.blank_to_null(p_reason);
  v_job public.jobs;
  v_stage public.job_stages;
  v_kind public.stage_assignment_kind;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from private.job_stages s where s.id = p_stage_id for update;
  if v_stage.status not in ('available', 'in_progress') or v_stage.kind <> 'production' then
    raise exception 'stage_not_assignable';
  end if;
  if p_assignee_id is not distinct from v_stage.assignee_id then
    raise exception 'stage_already_assigned';
  end if;
  if p_assignee_id is not null and not private.is_active_employee(p_assignee_id) then
    raise exception 'assignee_not_found';
  end if;
  if v_stage.assignee_id is not null then
    v_reason := private.stage_reason(p_reason);
  elsif char_length(v_reason) > 500 then
    raise exception 'reason_too_long';
  end if;

  v_kind := case
    when p_assignee_id is null then 'released'
    when v_stage.assignee_id is null then 'assigned'
    else 'reassigned'
  end;

  perform private.set_audit_action('stage.' || v_kind::text);
  if p_assignee_id is null then
    update private.job_stages
    set status = 'available', assignee_id = null, started_at = null
    where id = p_stage_id;
  elsif v_stage.assignee_id is null then
    update private.job_stages
    set status = 'in_progress', assignee_id = p_assignee_id, started_at = now()
    where id = p_stage_id;
  else
    update private.job_stages set assignee_id = p_assignee_id where id = p_stage_id;
  end if;

  perform private.record_assignment(
    v_job.id, p_stage_id, v_kind, v_stage.assignee_id, p_assignee_id, v_reason
  );
  perform private.add_job_event(
    v_job.id, 'stage.' || v_kind::text, jsonb_build_object('stage', v_stage.name), true, false
  );
  if p_assignee_id is not null then
    perform private.notify_about_job(
      p_assignee_id, 'stage_assigned', v_job.id,
      jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
    );
  end if;
  if v_stage.assignee_id is not null then
    perform private.notify_about_job(
      v_stage.assignee_id, 'stage_reassigned', v_job.id,
      jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
    );
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.receive_material(p_material_id uuid, p_lot_number text, p_quantity numeric, p_expiry_date date DEFAULT NULL::date, p_supplier text DEFAULT NULL::text, p_unit_price numeric DEFAULT NULL::numeric, p_purchase_date date DEFAULT NULL::date)
 RETURNS TABLE(received_lot_id uuid, recorded_purchase_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role := private.active_role();
  v_number text := private.short_text(p_lot_number, 60);
  v_quantity numeric;
  v_supplier text := private.short_text(p_supplier, 160);
  v_material public.materials;
  v_lot public.material_lots;
  v_transaction_id uuid;
  v_purchase_id uuid;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_material from private.materials m where m.id = p_material_id;
  if not found then
    raise exception 'material_not_found';
  end if;
  if not v_material.is_active then
    raise exception 'material_not_active'
      using detail = jsonb_build_object('material', v_material.name)::text;
  end if;
  if v_number is null then
    raise exception 'lot_number_required';
  end if;
  v_quantity := private.checked_quantity(p_quantity);

  if v_role = 'employee' then
    if v_supplier is not null or p_unit_price is not null or p_purchase_date is not null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  else
    if v_supplier is null then
      raise exception 'supplier_required';
    end if;
    if p_unit_price is null or p_unit_price < 0 or p_unit_price >= 10000000000
       or p_unit_price <> round(p_unit_price, 2) then
      raise exception 'price_invalid';
    end if;
    if p_purchase_date is null then
      raise exception 'purchase_date_required';
    end if;
    if p_purchase_date > private.today() then
      raise exception 'date_in_future';
    end if;
  end if;

  perform private.set_audit_action('material.received');

  -- Two receipts of a new LOT at the same moment make one LOT.
  insert into public.material_lots (material_id, lot_number, expiry_date)
  values (p_material_id, v_number, p_expiry_date)
  on conflict (material_id, lower(btrim(lot_number))) do nothing;

  select * into v_lot
  from private.material_lots l
  where l.material_id = p_material_id and lower(btrim(l.lot_number)) = lower(v_number)
  for update;

  update private.material_lots l
  set received_qty = l.received_qty + v_quantity,
      remaining_qty = l.remaining_qty + v_quantity,
      -- The owner's date replaces what is written; an employee's only fills a gap.
      expiry_date = case
        when v_role = 'owner' and p_expiry_date is not null then p_expiry_date
        else coalesce(l.expiry_date, p_expiry_date)
      end,
      needs_review = l.needs_review or v_role = 'employee',
      negative_allowed = l.negative_allowed and l.remaining_qty + v_quantity < 0
  where l.id = v_lot.id;

  insert into public.inventory_transactions (lot_id, material_id, type, quantity_change)
  values (v_lot.id, p_material_id, 'receipt', v_quantity)
  returning id into v_transaction_id;

  if v_role = 'owner' then
    insert into public.material_purchases
      (lot_id, transaction_id, supplier, quantity, unit_price, purchase_date)
    values (v_lot.id, v_transaction_id, v_supplier, v_quantity, p_unit_price, p_purchase_date)
    returning id into v_purchase_id;
    perform private.recalculate_lot_cost(v_lot.id);
  else
    perform private.notify_owners(
      'lot_needs_review',
      jsonb_build_object(
        'material', v_material.name, 'lot', v_number, 'material_id', p_material_id
      )
    );
  end if;

  perform private.set_audit_action('');
  return query select v_lot.id, v_purchase_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.record_payment(p_clinic_id uuid, p_amount numeric, p_method public.payment_method, p_paid_on date, p_allocations jsonb, p_request_key uuid, p_invoice_number text DEFAULT NULL::text, p_invoice_pending boolean DEFAULT NULL::boolean, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_payment uuid;
  v_number text := nullif(btrim(p_invoice_number), '');
  v_pending boolean := coalesce(p_invoice_pending, false);
  v_row record;
  v_allocated numeric := 0;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null or p_method is null or p_paid_on is null then
    raise exception 'value_required';
  end if;
  -- The clinic's row is held until the end: its payments are recorded one after another.
  perform 1 from private.clinics c where c.id = p_clinic_id for no key update;
  if not found then
    raise exception 'clinic_not_found';
  end if;
  select p.id into v_payment from private.payments p where p.request_key = p_request_key;
  if found then
    return v_payment;
  end if;

  if p_amount is null or p_amount <= 0 or not private.is_money(p_amount) then
    raise exception 'amount_invalid';
  end if;
  if p_paid_on > private.today() then
    raise exception 'finance_date_in_future';
  end if;
  if p_method = 'cash' then
    if (v_number is not null) = v_pending then
      raise exception 'invoice_choice_required';
    end if;
  else
    v_pending := false;
  end if;

  perform private.set_audit_action('payment.recorded');
  insert into public.payments (
    clinic_id, kind, amount, method, paid_on, invoice_number, invoice_pending, note, request_key
  )
  values (
    p_clinic_id, 'payment', p_amount, p_method, p_paid_on, v_number, v_pending,
    nullif(btrim(p_note), ''), p_request_key
  )
  returning id into v_payment;

  for v_row in select r.job_id, r.amount from private.allocation_rows(p_allocations) r loop
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount);
    insert into public.payment_allocations (payment_id, job_id, amount)
    values (v_payment, v_row.job_id, v_row.amount);
    v_allocated := v_allocated + v_row.amount;
    perform private.finance_event(v_row.job_id, 'finance.payment_recorded');
  end loop;
  perform private.set_audit_action('');

  if v_allocated > p_amount then
    raise exception 'allocations_over_amount';
  end if;
  return v_payment;
end
$function$;

CREATE OR REPLACE FUNCTION public.reject_dentist(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (private.is_owner() or private.is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('dentist.rejected');

  update private.profiles
  set status = 'rejected'
  where id = p_profile_id and role = 'dentist' and status = 'pending';
  if not found then
    raise exception 'profile_not_pending';
  end if;

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.reject_inquiry(p_job_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_text text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);
  v_text := private.inquiry_text(p_reason);

  perform private.set_audit_action('inquiry.rejected');

  update private.jobs
  set closed_reason = 'rejected', closed_at = now(), needs_info = false
  where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'rejection', v_text);

  perform private.add_job_event(p_job_id, 'inquiry.rejected', '{}'::jsonb, false, true);
  perform private.notify_job_dentist(
    'inquiry_rejected', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.remove_invoice_email_address(p_address_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invoice_email.address_removed');
  delete from private.invoice_email_addresses a where a.id = p_address_id;
  if not found then
    perform private.set_audit_action('');
    raise exception 'address_not_found';
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.remove_logo()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.logo_clinic();
begin
  perform private.lock_logo(v_clinic);
  perform private.set_audit_action('logo.removed');
  update private.logos l
  set is_current = false
  where l.is_current and l.clinic_id is not distinct from v_clinic;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.remove_statement_job(p_statement_id uuid, p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_line record;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from private.statements s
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
    select count(*) from private.statement_jobs sj
    where sj.statement_id = p_statement_id and sj.removed_at is null
  ) = 1 then
    raise exception 'statement_last_job';
  end if;

  perform private.set_audit_action('statement.job_removed');
  update private.statement_jobs sj
  set removed_at = now(), removed_by = v_me
  where sj.statement_id = p_statement_id and sj.job_id = p_job_id and sj.removed_at is null;
  perform private.set_audit_action('');

  perform private.finance_event(p_job_id, 'finance.statement_removed');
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

CREATE OR REPLACE FUNCTION public.request_correction(p_job_id uuid, p_description text, p_request_key uuid, p_source public.decision_source DEFAULT NULL::public.decision_source)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_source public.decision_source := private.decision_source(p_source);
  v_dentist uuid := private.current_dentist_id();
  v_job public.jobs;
  v_description text;
  v_stage public.job_stages;
  v_from public.stage_status;
  v_id uuid;
begin
  if p_request_key is null then
    raise exception 'value_required';
  end if;
  v_job := private.lock_job_for_clinic_side(p_job_id);

  -- The same request again (a double tap, a bad connection): already recorded.
  select c.id into v_id
  from private.correction_requests c
  where c.requested_by = v_me and c.request_key = p_request_key;
  if v_id is not null then
    return v_id;
  end if;

  perform private.check_job_open(v_job);
  v_description := private.required_text(p_description, 4000);

  perform private.set_audit_action('correction.requested');
  insert into public.correction_requests
    (job_id, clinic_id, description, source, dentist_id, requested_by, request_key)
  values (
    v_job.id, v_job.clinic_id, v_description, v_source,
    coalesce(v_dentist, v_job.dentist_id), v_me, p_request_key
  )
  returning id into v_id;

  if v_job.status <> 'correction' then
    update private.jobs
    set status = 'correction', correction_from = v_job.status
    where id = v_job.id;

    select * into v_stage
    from private.job_stages s
    where s.job_id = v_job.id
      and s.status in ('available', 'in_progress', 'awaiting_owner', 'awaiting_dentist')
    for update;
    if found then
      v_from := v_stage.status;
      if v_stage.status = 'awaiting_dentist' then
        -- The review is over; if the correction is declined the owner sends the
        -- prototype for approval again.
        update private.prototype_reviews
        set result = 'correction_requested', decided_at = now(), decided_by = v_me,
            source = v_source, dentist_id = coalesce(v_dentist, v_job.dentist_id),
            correction_id = v_id
        where job_id = v_job.id and result = 'pending';
        v_from := 'awaiting_owner';
      end if;
      update private.job_stages set status = 'paused', paused_from = v_from where id = v_stage.id;
      if v_stage.assignee_id is not null then
        perform private.notify_about_job(
          v_stage.assignee_id, 'stage_paused', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_stage.name)
        );
      end if;
    end if;
  end if;

  -- The entry says that a correction was asked for, never what it says.
  perform private.add_job_event(
    v_job.id, 'correction.requested', jsonb_build_object('source', v_source), true, true
  );
  if not v_owner then
    perform private.notify_owners_about_job(
      'correction_requested', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'clinic', (select c.name from private.clinics c where c.id = v_job.clinic_id),
        'dentist', (select d.full_name from private.dentists d where d.id = v_dentist)
      )
    );
  end if;
  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.request_inquiry_info(p_job_id uuid, p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_text text;
begin
  v_job := private.open_inquiry_for_owner(p_job_id);
  v_text := private.inquiry_text(p_message);

  perform private.set_audit_action('inquiry.info_requested');

  update private.jobs set needs_info = true where id = p_job_id;
  insert into public.job_inquiry_messages (job_id, kind, body)
  values (p_job_id, 'info_request', v_text);

  perform private.add_job_event(p_job_id, 'inquiry.info_requested', '{}'::jsonb, false, true);
  perform private.notify_job_dentist(
    'inquiry_info_requested', p_job_id, jsonb_build_object('number', v_job.number)
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.resolve_correction(p_correction_id uuid, p_decision text, p_explanation text DEFAULT NULL::text, p_stage_id uuid DEFAULT NULL::uuid, p_instruction text DEFAULT NULL::text, p_assignee_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_request public.correction_requests;
  v_job public.jobs;
  v_text text;
  v_target public.job_stages;
  v_active public.job_stages;
  v_lost public.job_stages;
  v_round integer;
  v_state public.stage_status;
  v_previous uuid;
  v_open_left integer;
  v_back public.job_status;
  v_requester_role public.user_role;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('return', 'decline') then
    raise exception 'value_required';
  end if;

  select * into v_request from private.correction_requests c where c.id = p_correction_id;
  if not found then
    raise exception 'correction_not_found';
  end if;
  select * into v_job from private.jobs j where j.id = v_request.job_id for update;
  select * into v_request
  from private.correction_requests c where c.id = p_correction_id for update;
  if v_request.status <> 'open' then
    raise exception 'correction_already_resolved';
  end if;

  if p_decision = 'decline' then
    v_text := private.required_text(p_explanation, 2000);
    perform private.set_audit_action('correction.declined');
    update private.correction_requests
    set status = 'declined', resolved_at = now(), resolved_by = v_me, decline_reason = v_text
    where id = p_correction_id;
    perform private.add_job_event(v_job.id, 'correction.declined', '{}'::jsonb, false, true);
  else
    v_text := private.required_text(p_instruction, 4000);
    if p_stage_id is null then
      raise exception 'stage_required';
    end if;
    -- The stage must be one of the job's plan: for every position the newest row that
    -- was not superseded.
    select s.* into v_target
    from private.job_stages s
    where s.id = p_stage_id
      and s.job_id = v_job.id
      and s.id in (
        select distinct on (p.sequence) p.id
        from private.job_stages p
        where p.job_id = v_job.id and p.status <> 'superseded'
        order by p.sequence, p.round desc
      )
    for update;
    if not found then
      raise exception 'stage_not_found';
    end if;
    if p_assignee_id is not null then
      if v_target.kind <> 'production' then
        raise exception 'handover_not_possible';
      end if;
      if not private.is_active_employee(p_assignee_id) then
        raise exception 'assignee_not_found';
      end if;
    end if;

    perform private.set_audit_action('correction.returned');
    if v_target.status = 'paused' then
      -- The paused stage itself: it resumes where it was, or with the person named.
      v_active := v_target;
      v_previous := v_target.assignee_id;
      v_state := case when p_assignee_id is not null then 'in_progress'
                      else v_target.paused_from end;
      if p_assignee_id is not null and p_assignee_id is distinct from v_previous then
        update private.job_stages
        set assignee_id = p_assignee_id, started_at = now(), paused_from = 'in_progress'
        where id = v_active.id;
      end if;
    else
      select coalesce(max(s.round), 1) + 1 into v_round
      from private.job_stages s where s.job_id = v_job.id;

      insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
      select v_job.id, v_round, p.sequence, p.name, p.description, p.kind, 'pending'
      from (
        select distinct on (s.sequence) s.sequence, s.name, s.description, s.kind
        from private.job_stages s
        where s.job_id = v_job.id and s.status <> 'superseded'
        order by s.sequence, s.round desc
      ) p
      where p.sequence >= v_target.sequence;

      -- Whoever had the stage that is given up is told.
      select * into v_lost
      from private.job_stages s
      where s.job_id = v_job.id and s.status = 'paused' and s.assignee_id is not null;
      if found then
        perform private.notify_about_job(
          v_lost.assignee_id, 'stage_superseded', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_lost.name)
        );
      end if;

      update private.job_stages s
      set status = 'superseded', paused_from = null
      where s.job_id = v_job.id
        and s.round < v_round
        and s.status in
          ('pending', 'available', 'in_progress', 'awaiting_owner', 'awaiting_dentist', 'paused');

      select * into v_active
      from private.job_stages s
      where s.job_id = v_job.id and s.round = v_round and s.sequence = v_target.sequence;
      v_previous := null;
      v_state := case
        when v_active.kind = 'prototype_approval' then 'awaiting_owner'
        when p_assignee_id is not null then 'in_progress'
        else 'available'
      end;
      -- Paused for now: it starts below, when no other request is waiting.
      update private.job_stages
      set status = 'paused', paused_from = v_state,
          assignee_id = p_assignee_id,
          started_at = case when p_assignee_id is not null then now() end
      where id = v_active.id;
    end if;

    if p_assignee_id is not null and p_assignee_id is distinct from v_previous then
      perform private.record_assignment(
        v_job.id, v_active.id,
        case when v_previous is null then 'assigned' else 'reassigned' end
          ::public.stage_assignment_kind,
        v_previous, p_assignee_id, null
      );
      perform private.notify_about_job(
        p_assignee_id, 'stage_assigned', v_job.id,
        jsonb_build_object('number', v_job.number, 'stage', v_active.name)
      );
      if v_previous is not null then
        perform private.notify_about_job(
          v_previous, 'stage_reassigned', v_job.id,
          jsonb_build_object('number', v_job.number, 'stage', v_active.name)
        );
      end if;
    end if;

    update private.correction_requests
    set status = 'returned', resolved_at = now(), resolved_by = v_me
    where id = p_correction_id;
    insert into public.correction_instructions (correction_id, job_id, stage_id, instruction)
    values (p_correction_id, v_job.id, v_active.id, v_text);

    -- From now on the job goes back to production, whatever it was before.
    update private.jobs
    set correction_from = 'started', current_stage_name = v_active.name, completed_at = null
    where id = v_job.id;

    perform private.add_job_event(
      v_job.id, 'correction.returned', jsonb_build_object('stage', v_active.name), true, true
    );
  end if;

  -- Whoever asked is told, and the dentist the job is for.
  select p.role into v_requester_role from private.profiles p where p.id = v_request.requested_by;
  perform private.notify_job_dentist(
    case when p_decision = 'decline' then 'correction_declined' else 'correction_accepted' end,
    v_job.id, jsonb_build_object('number', v_job.number)
  );
  if v_requester_role = 'dentist' and not exists (
    select 1 from private.dentists d
    where d.id = v_job.dentist_id and d.profile_id = v_request.requested_by
  ) then
    perform private.notify_about_job(
      v_request.requested_by,
      case when p_decision = 'decline' then 'correction_declined' else 'correction_accepted' end,
      v_job.id, jsonb_build_object('number', v_job.number)
    );
  end if;

  -- The last open request: the job leaves `correction`.
  select count(*) into v_open_left
  from private.correction_requests c
  where c.job_id = v_job.id and c.status = 'open';
  if v_open_left = 0 then
    select j.correction_from into v_back from private.jobs j where j.id = v_job.id;
    update private.jobs set status = v_back, correction_from = null where id = v_job.id;

    update private.job_stages s
    set status = s.paused_from, paused_from = null
    where s.job_id = v_job.id and s.status = 'paused'
    returning * into v_active;
    -- The person whose stage carries on is told, unless they were just given it.
    if v_active.id is not null
       and v_active.assignee_id is not null
       and v_active.assignee_id is distinct from p_assignee_id then
      perform private.notify_about_job(
        v_active.assignee_id, 'stage_resumed', v_job.id,
        jsonb_build_object('number', v_job.number, 'stage', v_active.name)
      );
    end if;
  end if;

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.restore_job(p_job_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  if v_job.archived_at is null then
    raise exception 'job_not_archived';
  end if;

  perform private.set_audit_action('job.restored');
  update private.jobs set archived_at = null where id = v_job.id;
  perform private.add_job_event(v_job.id, 'job.restored', '{}'::jsonb, false, false);
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.retention_overview()
 RETURNS TABLE(category public.retention_category, years integer, expired_count bigint, soon_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  select s.category, s.years, coalesce(n.expired, 0), coalesce(n.soon, 0)
  from private.retention_settings s
  left join lateral (
    select count(*) filter (where r.expired) as expired,
      count(*) filter (where not r.expired) as soon
    from public.retention_jobs(s.category) r
  ) n on true
  order by s.category;
end
$function$;

CREATE OR REPLACE FUNCTION public.reverse_inventory_transaction(p_transaction_id uuid, p_reason text, p_allow_negative boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_reason text;
  v_original public.inventory_transactions;
  v_lot public.material_lots;
  v_new numeric;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_reason := private.stage_reason(p_reason);

  select * into v_original
  from private.inventory_transactions t
  where t.id = p_transaction_id;
  if not found then
    raise exception 'transaction_not_found';
  end if;
  if v_original.type = 'reversal' then
    raise exception 'transaction_not_reversible';
  end if;

  -- Everything that changes one LOT waits here, so a second copy of this request finds
  -- the reversal made by the first.
  select * into v_lot from private.material_lots l where l.id = v_original.lot_id for update;
  if exists (
    select 1 from private.inventory_transactions r where r.reverses_id = p_transaction_id
  ) then
    raise exception 'transaction_already_reversed';
  end if;

  v_new := v_lot.remaining_qty - v_original.quantity_change;
  if v_new < 0 and not coalesce(p_allow_negative, false) then
    raise exception 'stock_would_be_negative';
  end if;

  perform private.set_audit_action('stock.reversed');
  update private.material_lots
  set remaining_qty = v_new,
      received_qty = case
        when v_original.type = 'receipt'
          then greatest(received_qty - v_original.quantity_change, 0)
        else received_qty
      end,
      negative_allowed = v_new < 0
  where id = v_lot.id;

  insert into public.inventory_transactions
    (lot_id, material_id, type, quantity_change, job_id, stage_id, employee_id, reason,
     reverses_id)
  values (
    v_original.lot_id, v_original.material_id, 'reversal', -v_original.quantity_change,
    v_original.job_id, v_original.stage_id, v_original.employee_id, v_reason, p_transaction_id
  );

  if v_original.type = 'receipt' then
    perform private.recalculate_lot_cost(v_lot.id);
  end if;
  if v_original.job_id is not null then
    perform private.add_job_event(
      v_original.job_id, 'material.reversed',
      jsonb_build_object(
        'stage', (select s.name from private.job_stages s where s.id = v_original.stage_id)
      ),
      true, false
    );
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.reverse_payment(p_payment_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_payment public.payments;
  v_reason text := nullif(btrim(p_reason), '');
  v_reversal uuid;
  v_row record;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'reason_required';
  end if;
  select * into v_payment from private.payments p where p.id = p_payment_id;
  if not found or v_payment.kind <> 'payment' then
    raise exception 'payment_not_found';
  end if;
  perform 1 from private.clinics c where c.id = v_payment.clinic_id for no key update;
  if exists (select 1 from private.payments r where r.reverses_id = p_payment_id) then
    raise exception 'payment_already_reversed';
  end if;

  perform private.set_audit_action('payment.reversed');
  insert into public.payments (clinic_id, kind, amount, method, paid_on, note, reverses_id)
  values (
    v_payment.clinic_id, 'reversal', -v_payment.amount, v_payment.method, private.today(),
    v_reason, p_payment_id
  )
  returning id into v_reversal;

  for v_row in
    select a.job_id, sum(a.amount) as amount
    from private.payment_allocations a
    where a.payment_id = p_payment_id
    group by a.job_id
    having sum(a.amount) <> 0
  loop
    insert into public.payment_allocations (payment_id, job_id, amount)
    values (p_payment_id, v_row.job_id, -v_row.amount);
    perform private.finance_event(v_row.job_id, 'finance.payment_reversed');
  end loop;
  perform private.set_audit_action('');
  return v_reversal;
end
$function$;

CREATE OR REPLACE FUNCTION public.revoke_invitation(p_invitation_id uuid)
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

  perform private.set_audit_action('invitation.revoked');

  update private.invitations i
  set revoked_at = now()
  where i.id = p_invitation_id and i.used_at is null and i.revoked_at is null
    and (v_admin or i.role <> 'owner');
  if not found then
    raise exception 'invitation_closed';
  end if;

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.run_deadline_check()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := private.today();
  v_days integer := least(private.setting_int('deadline_warning_days', 2), 30);
  v_count integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  with due as (
    select
      j.id, j.number, j.deadline,
      case when j.deadline < v_today then 'overdue' else 'approaching' end as kind
    from private.jobs j
    where j.status in ('started', 'correction')
      and j.archived_at is null
      and j.closed_at is null
      and j.deadline is not null
      and j.deadline <= v_today + v_days
  ),
  fresh as (
    insert into public.deadline_notices (job_id, kind, deadline)
    select d.id, d.kind, d.deadline from due d
    on conflict (job_id, kind) do nothing
    returning job_id, kind
  ),
  told as (
    insert into public.notifications (recipient_id, type, job_id, payload)
    select
      p.id,
      case when f.kind = 'overdue' then 'job_deadline_overdue' else 'job_deadline_approaching' end,
      d.id,
      jsonb_build_object('number', d.number, 'deadline', d.deadline)
    from fresh f
    join due d on d.id = f.job_id
    cross join private.profiles p
    where p.role = 'owner' and p.status = 'active'
    returning 1
  )
  select count(*) into v_count from fresh;

  return v_count;
end
$function$;

CREATE OR REPLACE FUNCTION public.salary_month(p_month date)
 RETURNS TABLE(employee_id uuid, full_name text, is_active boolean, amount numeric, working_hours numeric, paid_out numeric, note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_month date;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_month := private.salary_month(p_month);

  return query
    select p.id, p.full_name, p.status = 'active',
           s.amount, s.working_hours, s.paid_out, s.note
    from private.profiles p
    left join private.salary_records s on s.employee_id = p.id and s.month = v_month
    where p.role = 'employee'
      and (
        p.status = 'active'
        or s.id is not null
        or exists (
          select 1 from private.salary_records b
          where b.employee_id = p.id and b.month = (v_month - interval '1 month')::date
        )
      )
    order by p.full_name, p.id;
end
$function$;

CREATE OR REPLACE FUNCTION public.save_clinic_prices(p_clinic_id uuid, p_prices jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row record;
  v_price numeric;
  v_changed integer := 0;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_prices is null or jsonb_typeof(p_prices) <> 'array' then
    raise exception 'prices_invalid';
  end if;
  if not exists (select 1 from private.clinics c where c.id = p_clinic_id) then
    raise exception 'clinic_not_found';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_prices) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'work_type_id', '') !~ '^[0-9a-fA-F-]{36}$'
       or (e ->> 'price' is not null and e ->> 'price' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$')
  ) then
    raise exception 'prices_invalid';
  end if;

  perform private.set_audit_action('clinic.price_set');
  for v_row in
    select (e ->> 'work_type_id')::uuid as work_type_id, e ->> 'price' as price
    from jsonb_array_elements(p_prices) e
  loop
    if not exists (select 1 from private.work_types w where w.id = v_row.work_type_id) then
      raise exception 'work_type_not_found';
    end if;
    v_price := v_row.price::numeric;

    update private.clinic_prices p
    set price = v_price, updated_at = now(), updated_by = (select auth.uid())
    where p.clinic_id = p_clinic_id and p.work_type_id = v_row.work_type_id
      and p.price is distinct from v_price;
    if found then
      v_changed := v_changed + 1;
    elsif v_price is not null and not exists (
      select 1 from private.clinic_prices p
      where p.clinic_id = p_clinic_id and p.work_type_id = v_row.work_type_id
    ) then
      insert into public.clinic_prices (clinic_id, work_type_id, price, updated_by)
      values (p_clinic_id, v_row.work_type_id, v_price, (select auth.uid()));
      v_changed := v_changed + 1;
    end if;
  end loop;
  perform private.set_audit_action('');
  return v_changed;
end
$function$;

CREATE OR REPLACE FUNCTION public.save_invoice_email_address(p_email text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not private.email_shape_ok(v_email) then
    raise exception 'email_invalid';
  end if;

  select a.id into v_id from private.invoice_email_addresses a where a.email = v_email;
  if found then
    return v_id;
  end if;
  if (select count(*) from private.invoice_email_addresses) >= 50 then
    raise exception 'too_many_addresses';
  end if;

  perform private.set_audit_action('invoice_email.address_saved');
  insert into public.invoice_email_addresses (email, created_by)
  values (v_email, (select auth.uid()))
  returning id into v_id;
  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.save_job_stages(p_job_id uuid, p_stages jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_round integer;
  v_base integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from private.jobs where id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.status not in ('started', 'correction')
     or v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_not_editable';
  end if;
  perform private.check_stage_list(p_stages, 0);

  select coalesce(max(s.round), 1) into v_round from private.job_stages s where s.job_id = p_job_id;
  select coalesce(max(s.sequence), 0) into v_base
  from private.job_stages s
  where s.job_id = p_job_id and s.round = v_round and s.status <> 'pending';

  perform private.set_audit_action('job.stages_changed');

  delete from private.job_stages s
  where s.job_id = p_job_id and s.round = v_round and s.status = 'pending';

  insert into public.job_stages (job_id, round, sequence, name, description, kind, status)
  select
    p_job_id,
    v_round,
    v_base + s.ordinality::integer,
    btrim(s.value ->> 'name'),
    private.blank_to_null(s.value ->> 'description'),
    coalesce(s.value ->> 'kind', 'production')::public.stage_kind,
    'pending'
  from jsonb_array_elements(p_stages) with ordinality as s (value, ordinality);

  perform private.add_job_event(
    p_job_id, 'job.stages_changed',
    jsonb_build_object('pending', jsonb_array_length(p_stages)), true, false
  );

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.save_salary_month(p_month date, p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_month date;
  v_row jsonb;
  v_employee uuid;
  v_amount numeric;
  v_hours numeric;
  v_paid numeric;
  v_note text;
  v_seen uuid[] := '{}';
  v_changed integer := 0;
  v_count integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_month := private.salary_month(p_month);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'salary_rows_invalid';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'salary_rows_invalid';
    end if;
    begin
      v_employee := (v_row ->> 'employee_id')::uuid;
      v_amount := nullif(btrim(v_row ->> 'amount'), '')::numeric;
      v_hours := nullif(btrim(v_row ->> 'working_hours'), '')::numeric;
      v_paid := nullif(btrim(v_row ->> 'paid_out'), '')::numeric;
    exception when others then
      raise exception 'salary_rows_invalid';
    end;
    v_note := nullif(btrim(v_row ->> 'note'), '');

    if v_employee is null or v_employee = any (v_seen) then
      raise exception 'salary_rows_invalid';
    end if;
    v_seen := v_seen || v_employee;
    if not exists (
      select 1 from private.profiles p where p.id = v_employee and p.role = 'employee'
    ) then
      raise exception 'salary_employee_invalid';
    end if;
    if (v_amount is not null and not private.is_money(v_amount))
       or (v_paid is not null and not private.is_money(v_paid)) then
      raise exception 'amount_invalid';
    end if;
    if v_hours is not null and (v_hours < 0 or v_hours > 744 or v_hours <> round(v_hours, 1)) then
      raise exception 'salary_hours_invalid';
    end if;
    if char_length(v_note) > 500 then
      raise exception 'value_too_long';
    end if;

    if v_amount is null and v_hours is null and v_paid is null and v_note is null then
      perform private.set_audit_action('salary.removed');
      delete from private.salary_records s where s.employee_id = v_employee and s.month = v_month;
    else
      perform private.set_audit_action('salary.saved');
      insert into public.salary_records as s
        (employee_id, month, amount, working_hours, paid_out, note, updated_by)
      values (v_employee, v_month, v_amount, v_hours, v_paid, v_note, (select auth.uid()))
      on conflict (employee_id, month) do update
        set amount = excluded.amount,
            working_hours = excluded.working_hours,
            paid_out = excluded.paid_out,
            note = excluded.note,
            updated_by = excluded.updated_by
        where (s.amount, s.working_hours, s.paid_out, s.note)
              is distinct from
              (excluded.amount, excluded.working_hours, excluded.paid_out, excluded.note);
    end if;
    get diagnostics v_count = row_count;
    v_changed := v_changed + v_count;
    perform private.set_audit_action('');
  end loop;

  return v_changed;
end
$function$;

CREATE OR REPLACE FUNCTION public.save_template(p_template_id uuid DEFAULT NULL::uuid, p_name text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_stages jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := p_template_id;
  v_name text := private.blank_to_null(p_name);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'name_required';
  end if;
  perform private.check_stage_list(p_stages, 1);

  if exists (
    select 1
    from private.production_templates t
    where lower(btrim(t.name)) = lower(v_name) and (v_id is null or t.id <> v_id)
  ) then
    raise exception 'name_taken';
  end if;

  if v_id is null then
    perform private.set_audit_action('template.created');
    insert into public.production_templates (name, description)
    values (v_name, private.blank_to_null(p_description))
    returning id into v_id;
  else
    perform private.set_audit_action('template.saved');
    update private.production_templates
    set name = v_name, description = private.blank_to_null(p_description)
    where id = v_id;
    if not found then
      raise exception 'template_not_found';
    end if;
    delete from private.template_stages where template_id = v_id;
  end if;

  insert into public.template_stages (template_id, sequence, name, description, kind)
  select
    v_id,
    s.ordinality::integer,
    btrim(s.value ->> 'name'),
    private.blank_to_null(s.value ->> 'description'),
    coalesce(s.value ->> 'kind', 'production')::public.stage_kind
  from jsonb_array_elements(p_stages) with ordinality as s (value, ordinality);

  perform private.set_audit_action('');
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.send_external_comment(p_job_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_body text;
  v_id uuid;
  v_from_laboratory boolean := private.is_owner();
begin
  v_job := private.lock_job_for_clinic_side(p_job_id);
  perform private.check_job_open(v_job);
  v_body := private.required_text(p_body, 4000);

  insert into public.external_comments (job_id, clinic_id, body, from_laboratory, author_id)
  values (v_job.id, v_job.clinic_id, v_body, v_from_laboratory, (select auth.uid()))
  returning id into v_id;
  perform private.mark_comments_read(v_job.id, 'external');

  -- The notification names the job, never the text: a message can hold a patient's name.
  if v_from_laboratory then
    perform private.notify_job_dentist(
      'laboratory_comment', v_job.id, jsonb_build_object('number', v_job.number)
    );
  else
    perform private.notify_owners_about_job(
      'clinic_comment', v_job.id,
      jsonb_build_object(
        'number', v_job.number,
        'clinic', (select c.name from private.clinics c where c.id = v_job.clinic_id),
        'dentist', (
          select d.full_name from private.dentists d where d.id = private.current_dentist_id()
        )
      )
    );
  end if;
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.send_internal_comment(p_job_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_owner boolean := private.is_owner();
  v_job public.jobs;
  v_body text;
  v_id uuid;
  v_assignee uuid;
  v_payload jsonb;
begin
  if not (v_owner or private.has_role('employee')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id for update;
  -- To an employee a job that is not in production does not exist.
  if not found or (not v_owner and not private.job_in_production(p_job_id)) then
    raise exception 'job_not_found';
  end if;
  perform private.check_job_open(v_job);
  v_body := private.required_text(p_body, 4000);

  insert into public.internal_comments (job_id, body, author_id)
  values (v_job.id, v_body, v_me)
  returning id into v_id;
  perform private.mark_comments_read(v_job.id, 'internal');

  v_payload := jsonb_build_object('number', v_job.number, 'from', private.profile_name(v_me));
  if not v_owner then
    perform private.notify_owners_about_job('internal_comment', v_job.id, v_payload);
  end if;
  v_assignee := private.active_stage_assignee(v_job.id);
  if v_assignee is not null and v_assignee <> v_me then
    perform private.notify_about_job(v_assignee, 'internal_comment', v_job.id, v_payload);
  end if;
  return v_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.set_clinic_invoice_sharing(p_clinic_id uuid, p_shared boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shared is null then
    raise exception 'value_required';
  end if;
  perform private.set_audit_action('clinic.invoice_sharing_changed');
  update private.clinics c set shares_invoices = p_shared
  where c.id = p_clinic_id and c.shares_invoices is distinct from p_shared;
  perform private.set_audit_action('');
  if not exists (select 1 from private.clinics c where c.id = p_clinic_id) then
    raise exception 'clinic_not_found';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.set_deadline_warning_days(p_days integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_days is null or p_days < 0 or p_days > 30 then
    raise exception 'warning_days_invalid';
  end if;

  perform private.set_audit_action('settings.deadline_warning_changed');
  update private.settings set value = to_jsonb(p_days) where key = 'deadline_warning_days';
  if not found then
    insert into public.settings (key, value) values ('deadline_warning_days', to_jsonb(p_days));
  end if;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.set_delivery_status(p_job_id uuid, p_method public.delivery_method DEFAULT NULL::public.delivery_method, p_status public.delivery_status DEFAULT NULL::public.delivery_status)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_delivery public.deliveries;
  v_method public.delivery_method;
  v_status public.delivery_status;
begin
  v_job := private.lock_job_for_owner(p_job_id);
  perform private.check_job_open(v_job);
  if p_method is null and p_status is null then
    raise exception 'delivery_nothing_given';
  end if;
  if p_status = 'delivered' then
    raise exception 'delivery_status_invalid';
  end if;

  perform private.set_audit_action('delivery.changed');
  v_delivery := private.current_delivery(v_job);
  v_method := coalesce(p_method, v_delivery.method);
  v_status := coalesce(p_status, v_delivery.status);

  if p_status is not null then
    -- Until production is finished the status is "waiting" by itself.
    if v_job.status <> 'done' then
      raise exception 'job_not_finished';
    end if;
    if p_status = 'waiting' then
      raise exception 'delivery_status_invalid';
    end if;
    if p_status in ('ready_for_collection', 'out_for_delivery') and v_method is null then
      raise exception 'delivery_method_required';
    end if;
    if (p_status = 'ready_for_collection' and v_method <> 'collection')
       or (p_status = 'out_for_delivery' and v_method = 'collection') then
      raise exception 'delivery_status_invalid';
    end if;
  elsif (v_status = 'ready_for_collection' and v_method <> 'collection')
        or (v_status = 'out_for_delivery' and v_method = 'collection') then
    -- The method changed under a status that belongs to the other method.
    v_status := 'completed';
  end if;

  if v_method is distinct from v_delivery.method or v_status <> v_delivery.status then
    update private.deliveries d
    set method = v_method,
        status = v_status,
        delivered_at = case when v_status = 'delivered' then d.delivered_at end,
        confirmed_by = case when v_status = 'delivered' then d.confirmed_by end
    where d.id = v_delivery.id;
  end if;

  if v_method is distinct from v_delivery.method then
    perform private.add_job_event(
      v_job.id, 'delivery.method_changed', jsonb_build_object('method', v_method), false, false
    );
  end if;
  if v_status <> v_delivery.status then
    perform private.add_job_event(
      v_job.id, 'delivery.status_changed',
      jsonb_build_object('status', v_status, 'from', v_delivery.status),
      false, v_status in ('ready_for_collection', 'out_for_delivery')
    );
    -- SRS 15.3: the dentist is told that the work can be collected, or is on its way.
    if v_status = 'ready_for_collection' then
      perform private.notify_job_dentist(
        'job_ready_for_collection', v_job.id, jsonb_build_object('number', v_job.number)
      );
    elsif v_status = 'out_for_delivery' then
      perform private.notify_job_dentist(
        'job_out_for_delivery', v_job.id, jsonb_build_object('number', v_job.number)
      );
    end if;
  end if;

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.set_file_shared(p_file_id uuid, p_shared boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_file public.job_files;
  v_wanted public.file_visibility;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shared is null then
    raise exception 'value_required';
  end if;
  select * into v_file from private.job_files f where f.id = p_file_id for update;
  if not found then
    raise exception 'file_not_found';
  end if;

  v_wanted := case when p_shared then 'clinic' else 'private' end;
  if v_file.visibility = v_wanted then
    return;
  end if;
  if v_file.from_clinic then
    raise exception 'file_from_clinic';
  end if;

  perform private.set_audit_action(case when p_shared then 'file.shared' else 'file.unshared' end);
  update private.job_files f set visibility = v_wanted where f.id = v_file.id;
  perform private.add_job_event(
    v_file.job_id,
    case when p_shared then 'file.shared' else 'file.unshared' end,
    jsonb_build_object('category', v_file.category),
    false,
    false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_final_version(p_version_id uuid, p_final boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_version public.job_file_versions;
  v_file public.job_files;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_final is null then
    raise exception 'value_required';
  end if;
  select * into v_version from private.job_file_versions v where v.id = p_version_id;
  if not found then
    raise exception 'file_not_found';
  end if;
  select * into v_file from private.job_files f where f.id = v_version.file_id for update;
  if v_file.category <> 'stl' then
    raise exception 'file_has_no_versions';
  end if;
  if v_version.status <> 'ready' then
    raise exception 'upload_incomplete';
  end if;
  -- Read again now that the file is locked: another request may have just changed it.
  select * into v_version from private.job_file_versions v where v.id = p_version_id;
  if v_version.is_final = p_final then
    return;
  end if;

  perform private.set_audit_action(
    case when p_final then 'file.final_marked' else 'file.final_unmarked' end
  );
  update private.job_file_versions v
  set is_final = false
  where v.file_id = v_file.id and v.is_final;
  if p_final then
    update private.job_file_versions v set is_final = true where v.id = v_version.id;
  end if;
  perform private.add_job_event(
    v_file.job_id,
    case when p_final then 'file.final_marked' else 'file.final_unmarked' end,
    jsonb_build_object('category', v_file.category, 'version', v_version.version),
    false,
    false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_invoice_settings(p_issuer_name text, p_issuer_address text, p_issuer_oib text, p_issuer_iban text DEFAULT NULL::text, p_issuer_contact text DEFAULT NULL::text, p_footer_note text DEFAULT NULL::text, p_payment_days integer DEFAULT NULL::integer, p_number_format text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  update private.invoice_settings s
  set issuer_name = v_name,
      issuer_address = v_address,
      issuer_oib = v_oib,
      issuer_iban = v_iban,
      issuer_contact = v_contact,
      footer_note = v_footer,
      payment_days = p_payment_days,
      number_format = v_format,
      updated_at = now(),
      updated_by = (select auth.uid())
  where s.singleton;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.set_job_price(p_job_id uuid, p_price numeric DEFAULT NULL::numeric, p_due_date date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_financials public.job_financials;
  v_paid numeric;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.status = 'inquiry' then
    raise exception 'job_not_accepted';
  end if;
  if p_price is not null and not private.is_money(p_price) then
    raise exception 'price_invalid';
  end if;

  insert into public.job_financials (job_id, clinic_id, created_by)
  values (v_job.id, v_job.clinic_id, (select auth.uid()))
  on conflict (job_id) do nothing;
  select * into v_financials
  from private.job_financials f
  where f.job_id = p_job_id
  for update;

  select coalesce(sum(a.amount), 0) into v_paid
  from private.payment_allocations a
  where a.job_id = p_job_id;
  if v_paid > 0 and (p_price is null or p_price < v_paid) then
    raise exception 'price_below_paid'
      using detail = jsonb_build_object('paid', v_paid)::text;
  end if;

  if p_price is not distinct from v_financials.price
     and p_due_date is not distinct from v_financials.due_date then
    return;
  end if;

  perform private.set_audit_action('job.price_set');
  update private.job_financials f
  set price = p_price,
      price_source = case
        when p_price is null then null
        when p_price is distinct from v_financials.price then 'manual'::public.price_source
        else v_financials.price_source
      end,
      due_date = p_due_date,
      updated_at = now(),
      updated_by = (select auth.uid())
  where f.id = v_financials.id;
  perform private.set_audit_action('');

  if p_price is distinct from v_financials.price then
    perform private.finance_event(p_job_id, 'finance.price_changed');
  end if;
  if p_due_date is distinct from v_financials.due_date then
    perform private.finance_event(p_job_id, 'finance.due_date_changed');
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.set_lot_cost(p_lot_id uuid, p_unit_cost numeric, p_supplier text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_supplier text := private.short_text(p_supplier, 160);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from private.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;
  if p_unit_cost is null or p_unit_cost < 0 or p_unit_cost >= 100000000
     or p_unit_cost <> round(p_unit_cost, 4) then
    raise exception 'price_invalid';
  end if;
  if exists (
    select 1
    from private.material_purchases p
    where p.lot_id = p_lot_id
      and not exists (
        select 1 from private.inventory_transactions r where r.reverses_id = p.transaction_id
      )
  ) then
    raise exception 'lot_cost_from_purchases';
  end if;

  perform private.set_audit_action('lot.cost_set');
  insert into public.lot_costs (lot_id, supplier, unit_cost, from_purchases)
  values (p_lot_id, v_supplier, p_unit_cost, false)
  on conflict (lot_id) do update
  set supplier = excluded.supplier, unit_cost = excluded.unit_cost, from_purchases = false;
  update private.material_lots set needs_review = false where id = p_lot_id and needs_review;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.set_payment_invoice(p_payment_id uuid, p_invoice_number text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_payment public.payments;
  v_number text := nullif(btrim(p_invoice_number), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_number is null then
    raise exception 'value_required';
  end if;
  if char_length(v_number) > 40 then
    raise exception 'invoice_number_too_long';
  end if;
  select * into v_payment from private.payments p where p.id = p_payment_id for update;
  if not found or v_payment.kind <> 'payment' then
    raise exception 'payment_not_found';
  end if;
  if v_payment.method <> 'cash' then
    raise exception 'payment_not_cash';
  end if;
  if exists (select 1 from private.payments r where r.reverses_id = p_payment_id) then
    raise exception 'payment_already_reversed';
  end if;

  perform private.set_audit_action('payment.invoice_entered');
  update private.payments p
  set invoice_number = v_number, invoice_pending = false
  where p.id = p_payment_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.set_retention_period(p_category public.retention_category, p_years integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_category is null then
    raise exception 'value_required';
  end if;
  if p_years is not null and (p_years < 1 or p_years > 100) then
    raise exception 'retention_years_invalid';
  end if;

  perform private.set_audit_action('retention.period_set');
  update private.retention_settings s
  set years = p_years, updated_at = now(), updated_by = (select auth.uid())
  where s.category = p_category;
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

CREATE OR REPLACE FUNCTION public.start_file_upload(p_job_id uuid, p_category public.file_category, p_original_name text, p_size_bytes bigint, p_mime_type text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_file_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(version_id uuid, parent_file_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_file public.job_files;
  v_name text;
  v_extension text;
  v_file_id uuid;
  v_version_id uuid := gen_random_uuid();
  v_path text;
  v_from_clinic boolean := false;
begin
  if private.has_role('dentist') then
    v_from_clinic := true;
  elsif not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from private.jobs j where j.id = p_job_id;
  -- A job of another clinic is answered exactly like one that does not exist.
  if not found
     or (v_from_clinic and v_job.clinic_id is distinct from private.current_clinic_id()) then
    raise exception 'job_not_found';
  end if;
  if v_job.archived_at is not null then
    raise exception 'job_archived';
  end if;
  -- The clinic adds files while its inquiry is waiting, or while a correction it asked
  -- for is waiting; not to a job that is simply in production.
  if v_from_clinic
     and not (v_job.status = 'inquiry' and v_job.closed_at is null)
     and not exists (
       select 1 from private.correction_requests c
       where c.job_id = v_job.id and c.status = 'open'
     ) then
    raise exception 'inquiry_not_open';
  end if;

  -- Only the last part of a path counts as the name.
  v_name := btrim(regexp_replace(coalesce(p_original_name, ''), '^.*[/\\]', ''));
  if v_name = '' or length(v_name) > 200 or v_name ~ '[[:cntrl:]]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.file_extension_allowed(p_category, v_extension) then
    raise exception 'file_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > private.setting_int('max_file_size_mb', 100)::bigint * 1024 * 1024 then
    raise exception 'file_too_large';
  end if;

  -- Uploads that were abandoned are tidied whenever a new one starts.
  perform private.cleanup_unfinished_uploads();

  perform private.set_audit_action('file.upload_started');
  if p_file_id is null then
    insert into public.job_files (job_id, clinic_id, category, name, visibility, from_clinic)
    values (
      v_job.id, v_job.clinic_id, p_category, v_name,
      case when v_from_clinic then 'clinic' else 'private' end::public.file_visibility,
      v_from_clinic
    )
    returning id into v_file_id;
  else
    select * into v_file
    from private.job_files f
    where f.id = p_file_id and f.job_id = v_job.id
    for update;
    -- A dentist adds a version only to a file that came from the clinic.
    if not found or (v_from_clinic and not v_file.from_clinic) then
      raise exception 'file_not_found';
    end if;
    if v_file.category <> 'stl' or p_category <> 'stl' then
      raise exception 'file_has_no_versions';
    end if;
    v_file_id := v_file.id;
  end if;

  v_path := v_job.clinic_id::text || '/' || v_job.id::text || '/' || v_version_id::text;
  insert into public.job_file_versions
    (id, file_id, description, original_name, extension, mime_type, size_bytes,
     storage_path, uploaded_by)
  values (
    v_version_id,
    v_file_id,
    private.blank_to_null(p_description),
    v_name,
    v_extension,
    nullif(left(btrim(coalesce(p_mime_type, '')), 150), ''),
    p_size_bytes,
    v_path,
    (select auth.uid())
  );

  return query select v_version_id, v_file_id, 'clinic-files'::text, v_path;
end;
$function$;

CREATE OR REPLACE FUNCTION public.start_internal_file(p_job_id uuid, p_original_name text, p_size_bytes bigint, p_mime_type text DEFAULT NULL::text)
 RETURNS TABLE(file_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_owner boolean := private.is_owner();
  v_job public.jobs;
  v_name text;
  v_extension text;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if not (v_owner or private.has_role('employee')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from private.jobs j where j.id = p_job_id;
  if not found or (not v_owner and not private.job_in_production(p_job_id)) then
    raise exception 'job_not_found';
  end if;
  perform private.check_job_open(v_job);

  v_name := btrim(regexp_replace(coalesce(p_original_name, ''), '^.*[/\\]', ''));
  if v_name = '' or length(v_name) > 200 or v_name ~ '[[:cntrl:]]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.file_extension_allowed('attachment', v_extension) then
    raise exception 'file_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > private.setting_int('max_file_size_mb', 100)::bigint * 1024 * 1024 then
    raise exception 'file_too_large';
  end if;

  perform private.cleanup_unfinished_uploads();

  v_path := v_job.id::text || '/' || v_id::text;
  perform private.set_audit_action('internal_file.started');
  insert into public.internal_files
    (id, job_id, original_name, extension, size_bytes, mime_type, storage_path, uploaded_by)
  values (
    v_id, v_job.id, v_name, v_extension, p_size_bytes,
    nullif(left(btrim(coalesce(p_mime_type, '')), 150), ''), v_path, (select auth.uid())
  );
  perform private.set_audit_action('');
  return query select v_id, 'internal-files'::text, v_path;
end
$function$;

CREATE OR REPLACE FUNCTION public.start_invoice(p_clinic_id uuid, p_number text, p_issue_date date, p_amount numeric, p_original_name text, p_size_bytes bigint, p_due_date date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_mime_type text DEFAULT NULL::text)
 RETURNS TABLE(invoice_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select * into v_clinic from private.clinics c where c.id = p_clinic_id;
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
  delete from private.invoices i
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
$function$;

CREATE OR REPLACE FUNCTION public.start_invoice_email(p_request_key uuid, p_recipient text, p_invoice_ids uuid[], p_note text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, status text, made boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_recipient text := lower(btrim(coalesce(p_recipient, '')));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
  v_status text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'value_required';
  end if;

  select e.id, e.status into v_id, v_status
  from private.invoice_emails e where e.request_key = p_request_key;
  if found then
    return query select v_id, v_status, false;
    return;
  end if;

  if not private.email_shape_ok(v_recipient) then
    raise exception 'email_invalid';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'note_too_long';
  end if;
  if p_invoice_ids is null
     or cardinality(p_invoice_ids) not between 1 and 20
     or array_position(p_invoice_ids, null) is not null
     or cardinality(p_invoice_ids) <> (select count(distinct x) from unnest(p_invoice_ids) x) then
    raise exception 'invoice_email_invalid';
  end if;
  if (select count(*) from private.invoices i
      where i.id = any (p_invoice_ids)
        and i.kind = 'r1' and i.status = 'ready' and i.voided_at is null)
     <> cardinality(p_invoice_ids) then
    raise exception 'invoice_not_sendable';
  end if;

  perform private.set_audit_action('invoice_email.started');
  insert into public.invoice_emails (request_key, recipient, note, created_by)
  values (p_request_key, v_recipient, v_note, v_me)
  returning invoice_emails.id into v_id;
  insert into public.invoice_email_items (email_id, invoice_id)
  select v_id, x from unnest(p_invoice_ids) x;
  perform private.set_audit_action('');

  return query select v_id, 'pending'::text, true;
end
$function$;

CREATE OR REPLACE FUNCTION public.start_logo(p_size_bytes bigint)
 RETURNS TABLE(logo_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_clinic uuid := private.logo_clinic();
  v_id uuid := gen_random_uuid();
begin
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > 1048576 then
    raise exception 'file_too_large';
  end if;

  -- Tries of the same owner of a logo that never arrived, a day old or more.
  perform private.set_audit_action('logo.discarded');
  delete from private.logos l
  where l.status = 'pending'
    and l.clinic_id is not distinct from v_clinic
    and l.created_at < now() - interval '24 hours'
    and not exists (
      select 1 from storage.objects o where o.bucket_id = l.bucket and o.name = l.storage_path
    );

  perform private.set_audit_action('logo.started');
  insert into public.logos (id, clinic_id, size_bytes, storage_path, uploaded_by)
  values (v_id, v_clinic, p_size_bytes, v_id::text, (select auth.uid()));
  perform private.set_audit_action('');
  return query select v_id, 'logos'::text, v_id::text;
end
$function$;

CREATE OR REPLACE FUNCTION public.start_purchase_document(p_purchase_id uuid, p_original_name text, p_size_bytes bigint, p_mime_type text DEFAULT NULL::text)
 RETURNS TABLE(document_id uuid, bucket_name text, object_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name text := btrim(coalesce(p_original_name, ''));
  v_extension text;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from private.material_purchases p where p.id = p_purchase_id) then
    raise exception 'purchase_not_found';
  end if;
  if v_name = '' or char_length(v_name) > 200 or v_name ~ '[\x01-\x1f\x7f/\\]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.purchase_document_extension_allowed(v_extension) then
    raise exception 'document_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > 20971520 then
    raise exception 'document_too_large';
  end if;

  -- Uploads that were abandoned are tidied whenever a new one starts, as for a job's files.
  perform private.cleanup_unfinished_uploads();

  v_path := 'purchases/' || p_purchase_id::text || '/' || v_id::text;
  perform private.set_audit_action('purchase.document_started');
  insert into public.purchase_documents
    (id, purchase_id, original_name, extension, size_bytes, mime_type, storage_path, uploaded_by)
  values (
    v_id, p_purchase_id, v_name, v_extension, p_size_bytes,
    private.short_text(p_mime_type, 200), v_path, (select auth.uid())
  );
  perform private.set_audit_action('');
  return query select v_id, 'documents'::text, v_path;
end
$function$;

CREATE OR REPLACE FUNCTION public.statement_candidates(p_clinic_id uuid)
 RETURNS TABLE(job_id uuid, job_number text, work_type text, dentist_id uuid, dentist_name text, job_status public.job_status, price numeric, paid numeric, patient_name text, patient_key text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, d.id, d.full_name, j.status, f.price,
           coalesce(a.paid, 0)::numeric(12, 2), p.patient_name, private.job_patient_key(j.id)
    from private.jobs j
    join private.work_types w on w.id = j.work_type_id
    join private.dentists d on d.id = j.dentist_id
    left join private.job_financials f on f.job_id = j.id
    left join private.job_patient_data p on p.job_id = j.id
    left join lateral (
      select sum(x.amount) as paid from private.payment_allocations x where x.job_id = j.id
    ) a on true
    where j.clinic_id = p_clinic_id
      and j.status <> 'inquiry'
      and j.closed_at is null
      and (f.price is null or coalesce(a.paid, 0) < f.price)
      and not exists (
        select 1 from private.statement_jobs sj where sj.job_id = j.id and sj.removed_at is null
      )
      and not exists (
        select 1 from private.invoice_items it where it.job_id = j.id and not it.voided
      )
    order by j.created_at, j.number;
end
$function$;

CREATE OR REPLACE FUNCTION public.statement_detail(p_statement_id uuid)
 RETURNS TABLE(job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoice_id uuid, invoice_number text, patient_name text, patient_key text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select l.job_id, l.job_number, l.work_type, l.job_status, l.price, l.paid,
           l.invoice_id, l.invoice_number, p.patient_name, private.job_patient_key(l.job_id)
    from private.statement_lines() l
    join private.jobs j on j.id = l.job_id
    left join private.job_patient_data p on p.job_id = l.job_id
    where l.statement_id = p_statement_id
    order by j.created_at, j.number;
end
$function$;

CREATE OR REPLACE FUNCTION public.submit_inquiry(p_work_type_id uuid, p_description text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dentist public.dentists;
  v_clinic public.clinics;
  v_job_id uuid;
  v_number text;
begin
  if not private.has_role('dentist') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select d.* into v_dentist
  from private.dentists d
  where d.id = private.current_dentist_id();
  if not found then
    raise exception 'clinic_missing';
  end if;
  select c.* into v_clinic from private.clinics c where c.id = v_dentist.clinic_id;
  if not v_clinic.is_active then
    raise exception 'clinic_inactive';
  end if;

  if not exists (select 1 from private.work_types w where w.id = p_work_type_id and w.is_active) then
    raise exception 'work_type_not_found';
  end if;
  if p_requested_date < private.today() then
    raise exception 'date_in_past';
  end if;

  perform private.set_audit_action('inquiry.submitted');

  -- Last of the checks and first of the writes, as in create_job.
  v_number := private.job_number(private.next_counter('job'));

  insert into public.jobs (
    number, clinic_id, dentist_id, work_type_id, description, requested_date, status
  )
  values (
    v_number, v_dentist.clinic_id, v_dentist.id, p_work_type_id,
    private.blank_to_null(p_description), p_requested_date, 'inquiry'
  )
  returning id into v_job_id;

  insert into public.job_patient_data (job_id, patient_name, patient_reference, case_description)
  values (
    v_job_id,
    private.blank_to_null(p_patient_name),
    private.blank_to_null(p_patient_reference),
    private.blank_to_null(p_case_description)
  );

  -- Empty until the owner accepts the inquiry; the row exists so that update_job works on
  -- an inquiry exactly as on any other job.
  insert into public.job_lab_instructions (job_id, instruction) values (v_job_id, null);

  perform private.add_job_event(
    v_job_id, 'inquiry.submitted', jsonb_build_object('number', v_number), false, true
  );
  perform private.notify_owners_about_job(
    'inquiry_new', v_job_id,
    jsonb_build_object('number', v_number, 'clinic', v_clinic.name, 'dentist', v_dentist.full_name)
  );

  perform private.set_audit_action('');
  return v_job_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.take_over_stage(p_stage_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_reason text;
  v_job public.jobs;
  v_stage public.job_stages;
begin
  if not private.has_role('employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_reason := private.stage_reason(p_reason);
  v_job := private.lock_job_of_stage(p_stage_id);

  select * into v_stage from private.job_stages s where s.id = p_stage_id for update;
  if v_stage.status <> 'in_progress' or v_stage.kind <> 'production' then
    raise exception 'stage_not_in_progress';
  end if;
  if v_stage.assignee_id = v_me then
    raise exception 'stage_already_yours';
  end if;

  perform private.set_audit_action('stage.taken_over');
  update private.job_stages set assignee_id = v_me where id = p_stage_id;
  perform private.record_assignment(
    v_job.id, p_stage_id, 'taken_over', v_stage.assignee_id, v_me, v_reason
  );
  perform private.add_job_event(
    v_job.id, 'stage.taken_over', jsonb_build_object('stage', v_stage.name), true, false
  );
  perform private.notify_about_job(
    v_stage.assignee_id, 'stage_taken_over', v_job.id,
    jsonb_build_object(
      'number', v_job.number, 'stage', v_stage.name, 'by', private.profile_name(v_me)
    )
  );
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.take_stage(p_stage_id uuid)
 RETURNS TABLE(taken boolean, assignee_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_stage public.job_stages;
begin
  if not private.has_role('employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('stage.taken');

  update private.job_stages s
  set status = 'in_progress', assignee_id = v_me, started_at = now()
  where s.id = p_stage_id
    and s.status = 'available'
    and s.kind = 'production'
    and private.job_in_production(s.job_id)
  returning s.* into v_stage;

  if found then
    perform private.record_assignment(v_stage.job_id, v_stage.id, 'taken', null, v_me, null);
    perform private.add_job_event(
      v_stage.job_id, 'stage.taken', jsonb_build_object('stage', v_stage.name), true, false
    );
    perform private.set_audit_action('');
    return query select true, null::text;
    return;
  end if;
  perform private.set_audit_action('');

  select s.* into v_stage
  from private.job_stages s
  where s.id = p_stage_id and private.job_in_production(s.job_id);
  if not found then
    raise exception 'stage_not_found';
  end if;
  if v_stage.status = 'in_progress' and v_stage.assignee_id = v_me then
    -- A second tap, or a request sent twice: the stage is the caller's already.
    return query select true, null::text;
    return;
  end if;
  if v_stage.status = 'in_progress' then
    return query select false, private.profile_name(v_stage.assignee_id);
    return;
  end if;
  raise exception 'stage_not_available';
end
$function$;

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

CREATE OR REPLACE FUNCTION public.update_invoice(p_invoice_id uuid, p_number text, p_issue_date date, p_amount numeric, p_due_date date DEFAULT NULL::date, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_invoice public.invoices;
  v_number text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_invoice from private.invoices i where i.id = p_invoice_id for update;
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
  update private.invoices i
  set number = v_number,
      issue_date = p_issue_date,
      due_date = p_due_date,
      amount = p_amount,
      note = private.blank_to_null(p_note)
  where i.id = p_invoice_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.update_job(p_job_id uuid, p_dentist_id uuid, p_work_type_id uuid, p_description text DEFAULT NULL::text, p_lab_instruction text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT NULL::public.job_priority, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_job public.jobs;
  v_patient public.job_patient_data;
  v_instruction text;
  v_fields text[] := '{}';
  v_patient_changed boolean := false;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into v_job from private.jobs where id = p_job_id for update;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.archived_at is not null or v_job.closed_at is not null then
    raise exception 'job_closed';
  end if;

  if p_dentist_id is distinct from v_job.dentist_id and not exists (
    select 1
    from private.dentists d
    where d.id = p_dentist_id and d.clinic_id = v_job.clinic_id and d.is_active
  ) then
    raise exception 'dentist_not_found';
  end if;
  if p_work_type_id is distinct from v_job.work_type_id and not exists (
    select 1 from private.work_types w where w.id = p_work_type_id and w.is_active
  ) then
    raise exception 'work_type_not_found';
  end if;
  if p_priority is null then
    raise exception 'priority_required';
  end if;

  select * into v_patient from private.job_patient_data where job_id = p_job_id for update;
  select i.instruction into v_instruction
  from private.job_lab_instructions i where i.job_id = p_job_id for update;

  -- Names of what changed, for the history. Values are not copied there.
  if p_dentist_id is distinct from v_job.dentist_id then v_fields := array_append(v_fields, 'dentist'); end if;
  if p_work_type_id is distinct from v_job.work_type_id then
    v_fields := array_append(v_fields, 'work_type');
  end if;
  if private.blank_to_null(p_description) is distinct from v_job.description then
    v_fields := array_append(v_fields, 'description');
  end if;
  if private.blank_to_null(p_lab_instruction) is distinct from v_instruction then
    v_fields := array_append(v_fields, 'lab_instruction');
  end if;
  if p_requested_date is distinct from v_job.requested_date then
    v_fields := array_append(v_fields, 'requested_date');
  end if;
  if p_expected_date is distinct from v_job.expected_date then
    v_fields := array_append(v_fields, 'expected_date');
  end if;
  if p_priority is distinct from v_job.priority then v_fields := array_append(v_fields, 'priority'); end if;

  v_patient_changed :=
    private.blank_to_null(p_patient_name) is distinct from v_patient.patient_name
    or private.blank_to_null(p_patient_reference) is distinct from v_patient.patient_reference
    or private.blank_to_null(p_case_description) is distinct from v_patient.case_description;

  if cardinality(v_fields) = 0 and not v_patient_changed then
    return;
  end if;

  perform private.set_audit_action('job.updated');

  update private.jobs
  set dentist_id = p_dentist_id,
      work_type_id = p_work_type_id,
      description = private.blank_to_null(p_description),
      requested_date = p_requested_date,
      expected_date = p_expected_date,
      priority = p_priority
  where id = p_job_id;

  update private.job_lab_instructions
  set instruction = private.blank_to_null(p_lab_instruction)
  where job_id = p_job_id;

  update private.job_patient_data
  set patient_name = private.blank_to_null(p_patient_name),
      patient_reference = private.blank_to_null(p_patient_reference),
      case_description = private.blank_to_null(p_case_description)
  where job_id = p_job_id;

  if cardinality(v_fields) > 0 then
    -- Employees see that the job changed (a new deadline, a new priority).
    perform private.add_job_event(
      p_job_id, 'job.updated', jsonb_build_object('fields', to_jsonb(v_fields)), true, false
    );
  end if;
  if v_patient_changed then
    -- That patient data exists at all is not an employee's business.
    perform private.add_job_event(p_job_id, 'job.patient_updated', '{}'::jsonb, false, false);
  end if;

  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.update_lot(p_lot_id uuid, p_expiry_date date DEFAULT NULL::date, p_expired_use_allowed boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_lot public.material_lots;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_lot from private.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;

  perform private.set_audit_action(
    case
      when coalesce(p_expired_use_allowed, false) and not v_lot.expired_use_allowed
        then 'lot.expired_use_allowed'
      else 'lot.updated'
    end
  );
  update private.material_lots
  set expiry_date = p_expiry_date,
      expired_use_allowed = coalesce(p_expired_use_allowed, false)
  where id = p_lot_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.update_material(p_material_id uuid, p_name text, p_unit text, p_category text DEFAULT NULL::text, p_manufacturer text DEFAULT NULL::text, p_description text DEFAULT NULL::text, p_min_stock numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_name text := private.short_text(p_name, 120);
  v_manufacturer text := private.short_text(p_manufacturer, 120);
  v_material public.materials;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_material from private.materials m where m.id = p_material_id for update;
  if not found then
    raise exception 'material_not_found';
  end if;
  if v_name is null then
    raise exception 'name_required';
  end if;
  if p_unit is null or p_unit not in ('kom', 'g', 'kg', 'mg', 'ml', 'l', 'cm', 'm', 'pak') then
    raise exception 'unit_invalid';
  end if;
  if p_unit <> v_material.unit and exists (
    select 1 from private.inventory_transactions t where t.material_id = p_material_id
  ) then
    raise exception 'unit_in_use';
  end if;
  if p_min_stock is not null and (p_min_stock < 0 or p_min_stock <> round(p_min_stock, 3)) then
    raise exception 'quantity_invalid';
  end if;
  if exists (
    select 1 from private.materials m
    where m.id <> p_material_id
      and lower(btrim(m.name)) = lower(v_name)
      and lower(btrim(coalesce(m.manufacturer, ''))) = lower(coalesce(v_manufacturer, ''))
  ) then
    raise exception 'material_exists';
  end if;

  perform private.set_audit_action('material.updated');
  update private.materials
  set name = v_name,
      unit = p_unit,
      category = private.short_text(p_category, 80),
      manufacturer = v_manufacturer,
      description = private.short_text(p_description, 1000),
      min_stock = p_min_stock
  where id = p_material_id;
  perform private.set_audit_action('');
end
$function$;

CREATE OR REPLACE FUNCTION public.void_invoice(p_invoice_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  select * into v_invoice from private.invoices i where i.id = p_invoice_id for update;
  if not found or v_invoice.status <> 'ready' then
    raise exception 'invoice_not_found';
  end if;
  if v_invoice.voided_at is not null then
    raise exception 'invoice_already_voided';
  end if;

  perform private.set_audit_action('invoice.voided');
  update private.invoices i
  set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason
  where i.id = p_invoice_id;
  perform private.finance_event(it.job_id, 'finance.invoice_voided')
  from private.invoice_items it
  where it.invoice_id = p_invoice_id and not it.voided;
  update private.invoice_items it set voided = true
  where it.invoice_id = p_invoice_id and not it.voided;
  perform private.set_audit_action('');
end
$function$;

-- ---------------------------------------------------------------------------------------
-- Changed by hand
-- ---------------------------------------------------------------------------------------

-- "The owners" are the owners of one laboratory. Which one: the laboratory of whoever
-- acts (an employee whose material needs a look); for somebody of no laboratory (a new
-- login that waits), the one laboratory there is. With several laboratories such an
-- account is nobody's and nobody is told: part 4 gives it to the administrator.
-- These three read the tables themselves, on purpose: they ask about the job's
-- laboratory, whoever is asking.

CREATE OR REPLACE FUNCTION private.notify_owners(p_type text, p_payload jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
    and p.laboratory_id = coalesce(private.current_laboratory_id(), private.only_laboratory())
$function$;

-- About a job: the owners of the job's laboratory, whoever acts (a dentist does).

CREATE OR REPLACE FUNCTION private.notify_owners_about_job(p_type text, p_job_id uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, p_job_id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
    and p.laboratory_id = (select j.laboratory_id from public.jobs j where j.id = p_job_id)
$function$;

-- One person about a job: never somebody of another laboratory.

CREATE OR REPLACE FUNCTION private.notify_about_job(p_recipient uuid, p_type text, p_job_id uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.notifications (recipient_id, type, job_id, payload, created_by)
  select p.id, p_type, p_job_id, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.id = p_recipient and p.status = 'active'
    and (
      p.laboratory_id is null
      or p.laboratory_id = (select j.laboratory_id from public.jobs j where j.id = p_job_id)
    )
$function$;

-- A backup is the whole platform's: when one fails, every owner is told.
create function private.notify_every_owner(p_type text, p_payload jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (recipient_id, type, payload, created_by)
  select p.id, p_type, coalesce(p_payload, '{}'::jsonb), (select auth.uid())
  from public.profiles p
  where p.role = 'owner' and p.status = 'active'
$$;

revoke all on function private.notify_every_owner(text, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_backup_run(p_started_at timestamp with time zone, p_status text, p_table_count integer DEFAULT NULL::integer, p_row_count bigint DEFAULT NULL::bigint, p_file_count integer DEFAULT NULL::integer, p_byte_count bigint DEFAULT NULL::bigint, p_destination text DEFAULT NULL::text, p_error text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_error text := nullif(btrim(left(coalesce(p_error, ''), 500)), '');
begin
  if p_status not in ('ok', 'failed') then
    raise exception 'backup_status_invalid';
  end if;
  if p_started_at is null or p_started_at > now() + interval '5 minutes' then
    raise exception 'backup_time_invalid';
  end if;

  insert into public.backup_runs (
    started_at, finished_at, status, table_count, row_count, file_count, byte_count,
    destination, error
  )
  values (
    least(p_started_at, now()), now(), p_status, p_table_count, p_row_count, p_file_count,
    p_byte_count, nullif(btrim(left(coalesce(p_destination, ''), 200)), ''),
    case when p_status = 'failed' then coalesce(v_error, 'unknown') else v_error end
  )
  returning id into v_id;

  -- A failure is also said where the owner looks first. The notification says that it
  -- happened; the sentence of the error stays in the log.
  if p_status = 'failed' then
    perform private.notify_every_owner('backup_failed', '{}'::jsonb);
  end if;

  return v_id;
end
$function$;

-- Three functions hand a whole row to a helper that takes a row of the table. A row of
-- the view has the same columns and another name, so it is handed over as what it is.

CREATE OR REPLACE FUNCTION public.allocate_credit(p_clinic_id uuid, p_allocations jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_row record;
  v_payment record;
  v_need numeric;
  v_take numeric;
  v_any boolean := false;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from private.clinics c where c.id = p_clinic_id for no key update;
  if not found then
    raise exception 'clinic_not_found';
  end if;

  perform private.set_audit_action('payment.credit_used');
  for v_row in select r.job_id, r.amount from private.allocation_rows(p_allocations) r loop
    v_any := true;
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount);
    v_need := v_row.amount;
    for v_payment in
      select p.id, private.payment_remainder(row(p.*)::public.payments) as remainder
      from private.payments p
      where p.clinic_id = p_clinic_id and p.kind = 'payment'
        and private.payment_remainder(row(p.*)::public.payments) > 0
      order by p.paid_on, p.created_at, p.id
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_payment.remainder);
      insert into public.payment_allocations (payment_id, job_id, amount)
      values (v_payment.id, v_row.job_id, v_take);
      v_need := v_need - v_take;
    end loop;
    if v_need > 0 then
      raise exception 'credit_not_enough';
    end if;
    perform private.finance_event(v_row.job_id, 'finance.credit_used');
  end loop;
  perform private.set_audit_action('');
  if not v_any then
    raise exception 'allocations_invalid';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.clinic_payments(p_clinic_id uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE(payment_id uuid, paid_on date, method public.payment_method, amount numeric, unallocated numeric, invoice_number text, invoice_pending boolean, note text, reversed boolean, reversed_on date, reversal_reason text, job_numbers text[], created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, p.paid_on, p.method, p.amount,
           private.payment_remainder(row(p.*)::public.payments)::numeric(12, 2),
           p.invoice_number, p.invoice_pending, p.note,
           r.id is not null, r.paid_on, r.note,
           coalesce(
             (
               select array_agg(distinct j.number order by j.number)
               from private.payment_allocations a
               join private.jobs j on j.id = a.job_id
               where a.payment_id = p.id and a.amount > 0
             ),
             '{}'
           ),
           p.created_at
    from private.payments p
    left join private.payments r on r.reverses_id = p.id
    where p.clinic_id = p_clinic_id and p.kind = 'payment'
    order by p.paid_on desc, p.created_at desc, p.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$function$;

CREATE OR REPLACE FUNCTION public.retention_jobs(p_category public.retention_category)
 RETURNS TABLE(job_id uuid, job_number text, clinic_name text, closed_on date, expires_on date, expired boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_years integer;
  v_today date := private.today();
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select s.years into v_years from private.retention_settings s where s.category = p_category;
  if v_years is null then
    return;
  end if;

  return query
  select x.id, x.number, x.clinic, x.closed, x.expires, x.expires <= v_today
  from (
    select j.id, j.number, c.name as clinic, private.job_closed_on(row(j.*)::public.jobs) as closed,
      (private.job_closed_on(row(j.*)::public.jobs) + make_interval(years => v_years))::date as expires
    from private.jobs j
    join private.clinics c on c.id = j.clinic_id
    where j.status = 'done' or j.closed_at is not null
  ) x
  where x.expires <= v_today + private.retention_notice_days()
    and private.job_holds(x.id, p_category)
  order by x.expires, x.number
  limit 500;
end
$function$;

-- Giving up an upload of the laboratory's own files had no door of its own: for whoever
-- was not the owner or an employee it said "no such file" when the file was there and
-- nothing when it was not. An account that belongs nowhere finds no file through the
-- views, so it would be told nothing at all. It is refused, as everywhere else.

CREATE OR REPLACE FUNCTION public.cancel_internal_file(p_file_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (private.is_owner() or private.has_role('employee')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from private.internal_files f where f.id = p_file_id) then
    return;
  end if;
  if not private.may_settle_internal_file(p_file_id) then
    raise exception 'file_not_found';
  end if;
  perform private.set_audit_action('internal_file.discarded');
  delete from private.internal_files f where f.id = p_file_id and f.status = 'pending';
  perform private.set_audit_action('');
end
$function$;

-- Whoever accepts an invitation into a laboratory joins that laboratory, not "the one
-- there is". (An owner's invitation, which the administrator makes, names none yet:
-- while there is one laboratory the account's own trigger gives it that one.)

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
