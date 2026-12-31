-- Laboratories, part 3: each laboratory's own numbers, settings and names.
--
-- Parts 1 and 2 made every row and every answer one laboratory's. What was still one
-- for the whole platform is what a single laboratory never had to share:
--
--   * the series of numbers (jobs, invoices, obračuni, records of cash): one counter per
--     series. Two laboratories would have taken numbers from each other's series, and a
--     number, unique in the whole table, could be used by one of them only;
--   * the settings, the details for invoices and the retention periods: one row each;
--   * names that must not repeat (a work type, a template, a material, a quick note, a
--     saved e-mail address): unique in the whole table, so the second laboratory to want
--     "Cirkonska krunica" was told that it exists;
--   * request keys (the same key twice makes one payment, one obračun, one invoice):
--     unique in the whole table.
--
-- Here each becomes one per laboratory, and a laboratory that is added starts with rows
-- of its own. Nothing changes for the laboratory there is: every rule below holds for
-- its rows exactly when the old one did.
--
-- The permission audit's section E named two functions after part 2
-- (save_invoice_email_address, set_deadline_warning_days). With this migration it names
-- none.

-- ---------------------------------------------------------------------------------------
-- 1. The series of numbers
-- ---------------------------------------------------------------------------------------

-- A series is a laboratory's. One kind is not: the purchase orders a clinic makes are
-- numbered in the clinic's own series (N-1/2027), whichever laboratory the invoice came
-- from; its key holds the clinic.
alter table public.counters add column laboratory_id uuid references public.laboratories (id);

comment on column public.counters.laboratory_id is
  'Whose series this is. Empty for a clinic''s own series of purchase orders, whose key names the clinic.';

-- The series that exist are the one laboratory's. Nobody did this, so the row keeps its
-- time of change.
do $do$
declare
  v_laboratory uuid;
begin
  select (array_agg(l.id))[1] into v_laboratory from public.laboratories l having count(*) = 1;
  if v_laboratory is null then
    raise exception 'this migration expects exactly one laboratory';
  end if;
  alter table public.counters disable trigger counters_touch;
  update public.counters c set laboratory_id = v_laboratory where c.key not like 'order\_%';
  alter table public.counters enable trigger counters_touch;
end
$do$;

alter table public.counters drop constraint counters_key_key;
alter table public.counters
  add constraint counters_key_key unique nulls not distinct (laboratory_id, key),
  add constraint counters_whose check ((key like 'order\_%') = (laboratory_id is null));

-- The next number of a series. Whose series it is comes from the function that asks:
-- the laboratory of the owner who makes the job or the invoice, the laboratory an
-- inquiry is sent to, nobody's for a clinic's orders. A series that was never started is
-- still an error, not a silent start.
drop function private.next_counter(text);

create function private.next_counter(p_key text, p_laboratory_id uuid) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
  v_value bigint;
begin
  update public.counters c
  set value = c.value + 1
  where c.key = p_key and c.laboratory_id is not distinct from p_laboratory_id
  returning c.value into v_value;
  if not found then
    raise exception 'counter_missing';
  end if;
  return v_value;
end
$$;

revoke all on function private.next_counter(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Settings, details for invoices, retention periods: a row per laboratory
-- ---------------------------------------------------------------------------------------

alter table public.settings drop constraint settings_key_key;
alter table public.settings add constraint settings_key_key unique (laboratory_id, key);

alter table public.invoice_settings drop constraint invoice_settings_singleton_key;
alter table public.invoice_settings
  add constraint invoice_settings_one_per_laboratory unique (laboratory_id);

alter table public.retention_settings drop constraint retention_settings_category_key;
alter table public.retention_settings
  add constraint retention_settings_category_key unique (laboratory_id, category);

-- A setting is read for the caller's own laboratory. Somebody of no laboratory (a
-- dentist who uploads a file, the administrator who invites, the server) gets the value
-- every laboratory starts with: no screen changes the two settings they ask for (the
-- largest file, the days an invitation is valid), so today that is the same number.
create or replace function private.setting_int(p_key text, p_default integer) returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select (s.value #>> '{}')::integer
      from private.settings s
      where s.key = p_key
        and s.laboratory_id = private.current_laboratory_id()
        and (s.value #>> '{}') ~ '^[0-9]{1,6}$'
    ),
    p_default
  )
$$;

-- What a laboratory starts with: its series of job numbers, an empty row of details for
-- invoices, and a row for each retention category with no period. (Its settings need no
-- rows: a setting that is not there has the value every laboratory starts with.) The
-- wall stands here too: somebody of one laboratory cannot make another.
create function private.start_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.counters (key, laboratory_id, value) values ('job', new.id, 0);
  insert into public.invoice_settings (laboratory_id) values (new.id);
  insert into public.retention_settings (laboratory_id, category)
  select new.id, c.category
  from unnest(enum_range(null::public.retention_category)) as c (category);
  return new;
end
$$;

revoke all on function private.start_laboratory() from public, anon, authenticated;

create trigger laboratories_start
  after insert on public.laboratories
  for each row execute function private.start_laboratory();

-- ---------------------------------------------------------------------------------------
-- 3. Names and numbers that must not repeat: within a laboratory
-- ---------------------------------------------------------------------------------------

drop index public.work_types_name_key;
create unique index work_types_name_key
  on public.work_types (laboratory_id, lower(btrim(name)));

drop index public.production_templates_name_key;
create unique index production_templates_name_key
  on public.production_templates (laboratory_id, lower(btrim(name)));

drop index public.materials_name_key;
create unique index materials_name_key
  on public.materials (laboratory_id, lower(btrim(name)), lower(btrim(coalesce(manufacturer, ''))));

drop index public.note_phrases_body_key;
create unique index note_phrases_body_key
  on public.note_phrases (laboratory_id, lower(btrim(body)));

alter table public.invoice_email_addresses drop constraint invoice_email_addresses_email_key;
alter table public.invoice_email_addresses
  add constraint invoice_email_addresses_email_key unique (laboratory_id, email);

alter table public.jobs drop constraint jobs_number_key;
alter table public.jobs add constraint jobs_number_key unique (laboratory_id, number);

alter table public.statements drop constraint statements_number_key;
alter table public.statements
  add constraint statements_number_key unique (laboratory_id, number);

drop index public.invoices_number_unique;
create unique index invoices_number_unique
  on public.invoices (laboratory_id, lower(number)) where status = 'ready';

-- ---------------------------------------------------------------------------------------
-- 4. Request keys: the same key twice makes one, within a laboratory
-- ---------------------------------------------------------------------------------------

-- A function looks for its key through the view of the caller's laboratory. With the
-- key unique in the whole table, a key another laboratory had used was "not there" and
-- then could not be written.
alter table public.statements drop constraint statements_request_key_key;
alter table public.statements
  add constraint statements_request_key_key unique (laboratory_id, request_key);

alter table public.payments drop constraint payments_request_key_key;
alter table public.payments
  add constraint payments_request_key_key unique (laboratory_id, request_key);

alter table public.invoices drop constraint invoices_request_key_key;
alter table public.invoices
  add constraint invoices_request_key_key unique (laboratory_id, request_key);

alter table public.invoice_emails drop constraint invoice_emails_request_key_key;
alter table public.invoice_emails
  add constraint invoice_emails_request_key_key unique (laboratory_id, request_key);

drop index public.job_stages_completion_key_key;
create unique index job_stages_completion_key_key
  on public.job_stages (laboratory_id, completion_key) where completion_key is not null;

-- ---------------------------------------------------------------------------------------
-- 5. The functions that take a number: each says whose series
-- ---------------------------------------------------------------------------------------
--
-- As the database prints them, with the series named. An invoice, an obračun and a
-- record of cash are made by an owner: the owner's laboratory.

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
  insert into public.counters (key, laboratory_id, value)
  values (v_key, private.current_laboratory_id(), 0)
  on conflict (laboratory_id, key) do nothing;
  loop
    v_number := replace(
      replace(v_format, '{n}', private.next_counter(v_key, private.current_laboratory_id())::text), '{y}', v_year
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

CREATE OR REPLACE FUNCTION private.next_statement_number(p_date date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_year text := to_char(p_date, 'YYYY');
  v_key text := 'statement_' || to_char(p_date, 'YYYY');
begin
  insert into public.counters (key, laboratory_id, value)
  values (v_key, private.current_laboratory_id(), 0)
  on conflict (laboratory_id, key) do nothing;
  return 'O-' || private.next_counter(v_key, private.current_laboratory_id())::text || '/' || v_year;
end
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
  insert into public.counters (key, laboratory_id, value)
  values (v_key, private.current_laboratory_id(), 0)
  on conflict (laboratory_id, key) do nothing;
  loop
    v_number := 'G-' || private.next_counter(v_key, private.current_laboratory_id())::text || '/' || v_year;
    -- A number an uploaded invoice already carries is passed over.
    exit when not exists (
      select 1 from private.invoices i
      where lower(i.number) = lower(v_number) and (i.status = 'ready' or i.source = 'created')
    );
  end loop;
  return v_number;
end
$function$;

-- A clinic's purchase orders: the clinic's own series, nobody's laboratory.

CREATE OR REPLACE FUNCTION private.next_order_number(p_clinic_id uuid, p_date date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_year text := to_char(p_date, 'YYYY');
  v_key text := 'order_' || p_clinic_id::text || '_' || to_char(p_date, 'YYYY');
begin
  insert into public.counters (key, laboratory_id, value) values (v_key, null, 0)
  on conflict (laboratory_id, key) do nothing;
  return 'N-' || private.next_counter(v_key, null)::text || '/' || v_year;
end
$function$;

-- A job the owner opens: the owner's laboratory.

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

-- An inquiry goes to the laboratory whose work type it names: the dentist chooses the
-- work, and the work is a laboratory's. That laboratory must be one the clinic works
-- with today. The job says so itself, so it no longer depends on there being one
-- laboratory, and its number comes from that laboratory's series.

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
  v_laboratory uuid;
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

  select w.laboratory_id into v_laboratory
  from private.work_types w
  where w.id = p_work_type_id and w.is_active
    and w.laboratory_id in (select private.clinic_laboratories());
  if not found then
    raise exception 'work_type_not_found';
  end if;
  if p_requested_date < private.today() then
    raise exception 'date_in_past';
  end if;

  perform private.set_audit_action('inquiry.submitted');

  -- Last of the checks and first of the writes, as in create_job.
  v_number := private.job_number(private.next_counter('job', v_laboratory));

  insert into public.jobs (
    laboratory_id, number, clinic_id, dentist_id, work_type_id, description, requested_date, status
  )
  values (
    v_laboratory, v_number, v_dentist.clinic_id, v_dentist.id, p_work_type_id,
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
