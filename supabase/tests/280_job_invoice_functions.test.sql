-- Phase 12 functions: the laboratory's details for an invoice, an invoice made from
-- finished jobs (number, copy of the details, lines), its PDF arriving, what keeps it as
-- it is, cancelling, what it has been paid, and a clinic's own view. Plain SQL only (no
-- psql commands): the file also runs through `npm run test:db:lite`. All data is invented.

begin;

select plan(116);

-- ---------------------------------------------------------------------------------------
-- Helpers and fixtures (rolled back at the end)
-- ---------------------------------------------------------------------------------------

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.login_as(p_user uuid) returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('role', 'authenticated', true);
end
$$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

create function tests.year() returns text
language sql stable
as $$ select to_char(tests.today(), 'YYYY') $$;

-- The code a call fails with, or null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end
$$;

-- The details of the error a call fails with.
create function tests.details(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v_detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail::jsonb;
end
$$;

-- An invoice is made from an obračun (20270116100000). The obračun the first of these jobs
-- is on, or a new one of all of them.
create function tests.statement_for(p_key text, p_jobs text[]) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  select sj.statement_id into v_id
  from public.statement_jobs sj
  where sj.job_id = tests.id(p_jobs[1]) and sj.removed_at is null;
  if v_id is null then
    v_id := public.create_statement(
      (select array_agg(tests.id(x)) from unnest(p_jobs) x), md5('statement ' || p_key)::uuid
    );
  end if;
  return v_id;
end
$$;

-- create_invoice with these jobs, as text to run. `p_on`: the jobs of the obračun, when
-- they are not the jobs of the invoice.
create function tests.invoice_sql(
  p_key text,
  p_jobs text[],
  p_due date default null,
  p_delivery date default null,
  p_on text[] default null
) returns text
language sql stable
as $$
  select format(
    'select public.create_invoice(tests.statement_for(%L, %L::text[]), %L::uuid[], %L, %L, %L)',
    p_key, coalesce(p_on, p_jobs),
    (select coalesce(array_agg(tests.id(x)), '{}') from unnest(p_jobs) x),
    md5(p_key)::uuid, p_due, p_delivery
  )
$$;

-- What a call would make, without keeping it: the call, a question about what it made,
-- and everything undone.
create function tests.undone(p_sql text, p_question text) returns text
language plpgsql
as $$
declare
  v_answer text;
begin
  begin
    execute p_sql;
    execute p_question into v_answer;
    raise exception using message = 'undo', errcode = 'TS001';
  exception when sqlstate 'TS001' then
    null;
  end;
  return v_answer;
end
$$;

-- Makes the invoice and remembers it under its key.
create function tests.make(p_key text, p_jobs text[], p_due date default null) returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_invoice(
    tests.statement_for(p_key, p_jobs),
    (select array_agg(tests.id(x)) from unnest(p_jobs) x),
    md5(p_key)::uuid, p_due
  );
  insert into tests.ids (label, id) values (p_key, v_id) on conflict (label) do nothing;
  return v_id;
end
$$;

-- What the tables themselves say, read without any function of the application.
create function tests.invoice(p_label text) returns public.invoices
language sql stable security definer
as $$ select i from public.invoices i where i.id = tests.id(p_label) $$;

create function tests.items(p_label text) returns text
language sql stable security definer
as $$
  select string_agg(
    format('%s:%s:%s:%s:%s', it.position, it.description, it.dentist_name, it.amount, it.voided),
    ' | ' order by it.position
  )
  from public.invoice_items it
  where it.invoice_id = tests.id(p_label)
$$;

create function tests.events(p_label text, p_type text) returns bigint
language sql stable security definer
as $$
  select count(*) from public.job_events e
  where e.job_id = tests.id(p_label) and e.type = p_type
$$;

create function tests.count(p_table text) returns bigint
language plpgsql stable security definer
as $$
declare
  v_count bigint;
begin
  execute format('select count(*) from public.%I', p_table) into v_count;
  return v_count;
end
$$;

-- The bytes of an invoice have arrived in Storage.
create function tests.arrive(p_label text, p_size integer default 20480) returns void
language sql security definer
as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  select i.bucket, i.storage_path, i.uploaded_by, jsonb_build_object('size', p_size)
  from public.invoices i
  where i.id = tests.id(p_label)
$$;

-- The jobs of clinic A an invoice can be made for, by their labels: finished, with a
-- price, on no invoice that stands; either still free or already on an obračun.
create function tests.free() returns text
language sql
as $$
  select coalesce(string_agg(i.label, ', ' order by i.label), '')
  from (
    select c.job_id
    from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') c
    where c.job_status = 'done' and c.price is not null
    union
    select d.job_id
    from public.statements s
    cross join lateral public.statement_detail(s.id) d
    where s.cancelled_at is null and d.invoice_id is null and d.job_status = 'done'
      and d.price is not null and d.paid = 0
  ) j
  join tests.ids i on i.id = j.job_id
$$;

create function tests.state(p_label text) returns text
language sql
as $$
  select format('%s:%s:%s:%s', s.paid, s.outstanding, s.payment_status, s.overdue)
  from public.invoice_payment_states(array[tests.id(p_label)]) s
$$;

-- a1 owner, a4 the dentist of clinic A, a5 the dentist of clinic B.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}');
update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');

insert into public.clinics (id, name, address, oib, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', 'Izmišljena 1, Zagreb', '12345678901', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', null, null, true);

-- A clinic is shown its invoices from the start (20270115100000). This file tells the
-- story from "not shown", so the owner's switch is off for the clinics to begin with.
update public.laboratory_clinics lc set shares_invoices = false where lc.shares_invoices;
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Most', true),
  ('00000000-0000-0000-0000-0000000000e3', 'Udlaga', true);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Jedina', 'production');

-- A job made by the owner in clinic A (or B) of a work type; `p_done` finishes it.
create function tests.job(
  p_label text,
  p_work_type text,
  p_done boolean default true,
  p_clinic text default 'c1'
) returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  v_id := public.create_job(
    ('00000000-0000-0000-0000-0000000000' || p_clinic)::uuid,
    ('00000000-0000-0000-0000-0000000000d' || right(p_clinic, 1))::uuid,
    ('00000000-0000-0000-0000-0000000000' || p_work_type)::uuid,
    '00000000-0000-0000-0000-0000000000f1',
    -- Every job of a clinic is the same invented patient's, so that several can go on one
    -- invoice; the tests of "one invoice, one patient" change that for a job of their own.
    p_patient_name => 'Ana Probna ' || p_clinic
  );
  insert into tests.ids (label, id) values (p_label, v_id);
  if p_done then
    perform public.complete_stage(
      (select s.id from public.job_stages s where s.job_id = v_id and s.sequence = 1),
      'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
    );
  end if;
end
$$;

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- Clinic A has a price for crowns (180) and bridges (540), none for splints.
select public.save_clinic_prices(
  '00000000-0000-0000-0000-0000000000c1',
  jsonb_build_array(
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e1', 'price', '180'),
    jsonb_build_object('work_type_id', '00000000-0000-0000-0000-0000000000e2', 'price', '540')
  )
);
select tests.job('j1', 'e1');
select tests.job('j2', 'e2');
select tests.job('j3', 'e1', false);
select tests.job('j4', 'e3');
select tests.job('j5', 'e1');
select tests.job('j6', 'e1');
select tests.job('j7', 'e1');
select tests.job('j8', 'e1');
select tests.job('j9', 'e1');
select tests.job('jb', 'e1', true, 'c2');
select public.set_job_price(tests.id('jb'), 100);

reset role;
create table tests.marks as
  select (select count(*) from public.notifications) as notifications;
grant select on tests.marks to authenticated;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- The laboratory's details
-- ---------------------------------------------------------------------------------------

select is(
  tests.code(tests.invoice_sql('early', array['j1'])), 'invoice_settings_missing',
  'no invoice can be made before the laboratory''s details are entered'
);
select is(
  tests.code($$select public.set_invoice_settings('', 'Adresa 1', '11111111111')$$), 'value_required',
  'the name is required'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '1234')$$), 'oib_invalid',
  'an OIB has eleven digits'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '11111111111', 'HR12')$$),
  'iban_invalid', 'an IBAN must look like one'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '11111111111', p_payment_days => 400)$$),
  'payment_days_invalid', 'the days until payment have a limit'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '11111111111', p_number_format => 'R-{y}')$$),
  'invoice_format_invalid', 'the shape of the number must hold the number'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '11111111111', p_number_format => '{n}-{n}')$$),
  'invoice_format_invalid', 'and hold it once'
);
select is(
  tests.code($$select public.set_invoice_settings('Lab', 'Adresa 1', '11111111111', p_number_format => '{n}/{m}')$$),
  'invoice_format_invalid', 'with nothing else in braces'
);
select is(
  tests.code($$select public.set_invoice_settings(
    ' Dentalni laboratorij Proba ', 'Nepostojeća 5, Zagreb', '98765432109',
    'hr12 1001 0051 8630 0016 0', 'tel. 01 000 0000', 'PDV nije obračunat (proba).', 15
  )$$),
  null, 'the owner enters the details'
);
select is(
  (select row(s.issuer_name, s.issuer_iban, s.payment_days, s.number_format)::text
   from public.invoice_settings s),
  row('Dentalni laboratorij Proba', 'HR1210010051863000160', 15, '{n}/{y}')::text,
  'they are stored trimmed, the IBAN without spaces, and the number keeps its usual shape'
);
select is((select count(*) from public.invoice_settings), 1::bigint, 'there is one row of details');

-- ---------------------------------------------------------------------------------------
-- Which jobs can be invoiced, and what is refused
-- ---------------------------------------------------------------------------------------

select is(
  tests.free(), 'j1, j2, j5, j6, j7, j8, j9',
  'finished jobs with a price are offered: not the unfinished one, not the one without a price'
);
select is(
  tests.code(format(
    'select public.create_invoice(%L, %L::uuid[], null)',
    '00000000-0000-0000-0000-0000000000c1', array[tests.id('j1')]
  )),
  'value_required', 'the form''s key is required'
);
select is(
  tests.code(format(
    'select public.create_invoice(%L, %L::uuid[], %L)',
    gen_random_uuid(), array[tests.id('j1')], gen_random_uuid()
  )),
  'statement_not_found', 'an invoice is made from an obračun that exists'
);
select is(
  tests.code(tests.invoice_sql('none', array[]::text[], p_on => array['j1'])),
  'invoice_jobs_invalid', 'an invoice needs a job'
);
select is(
  tests.code(tests.invoice_sql('twice', array['j1', 'j1'], p_on => array['j1'])),
  'invoice_jobs_invalid', 'a job is on an invoice once'
);
select is(
  tests.code(tests.invoice_sql('other clinic', array['j1', 'jb'], p_on => array['j1'])),
  'job_not_on_statement', 'every job must be on the obračun the invoice is made from'
);
select is(
  tests.code(tests.invoice_sql('not on it', array['j1', 'j2'], p_on => array['j1'])),
  'job_not_on_statement', 'also a job of the same clinic and patient'
);
-- One invoice is one patient's (the owner, 2026-12-29). The name is compared without
-- regard to capitals, diacritics and spaces around it; without a name, the reference.
reset role;
update public.job_patient_data set patient_name = '  ANA PROBNA C1 ' where job_id = tests.id('j8');
update public.job_patient_data set patient_name = 'Đuro Drugi' where job_id = tests.id('j9');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select count(distinct j.patient_key)
   from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') j
   where j.job_id in (tests.id('j1'), tests.id('j8'))),
  1::bigint, 'the same name in other letters is the same patient'
);
select is(
  (select j.patient_name from public.statement_candidates('00000000-0000-0000-0000-0000000000c1') j
   where j.job_id = tests.id('j9')),
  'Đuro Drugi', 'the owner is told whose a job is'
);
select is(
  tests.code(tests.invoice_sql('two patients', array['j1', 'j9'])), 'statement_one_patient',
  'jobs of two patients are refused on one obračun, and so on one invoice'
);
-- As they were, for what follows.
reset role;
update public.job_patient_data set patient_name = 'Ana Probna c1'
  where job_id in (tests.id('j8'), tests.id('j9'));
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- The owner, 2027-01-01: an invoice is made for a job still in production as well. Tried
-- and undone, so that the numbers below stay as they are.
select is(
  tests.undone(
    tests.invoice_sql('unfinished', array['j1', 'j3']),
    $$select format('%s, %s lines', i.amount,
                    (select count(*) from public.invoice_items it where it.invoice_id = i.id))
      from public.invoices i where i.request_key = md5('unfinished')::uuid$$
  ),
  '360.00, 2 lines',
  'an invoice is made for a finished job and one that is not finished together'
);
select is(
  (select j.status::text from public.jobs j where j.id = tests.id('j3')), 'started',
  'the job that is not finished stays in production'
);
select is(
  tests.code(tests.invoice_sql('no price', array['j4'])), 'job_has_no_price',
  'a job without a price is refused'
);
select is(
  tests.code(tests.invoice_sql('late', array['j1'], tests.today() - 1)), 'invoice_due_before_issue',
  'the day of payment is not before the day of issue'
);
select is(
  tests.code(tests.invoice_sql('future', array['j1'], null, tests.today() + 1)),
  'invoice_delivery_in_future', 'the day of delivery is not in the future'
);
select is(
  tests.count('invoices') + tests.count('statements'), 0::bigint,
  'a refused invoice leaves nothing behind, no obračun either'
);

-- ---------------------------------------------------------------------------------------
-- An invoice from two jobs
-- ---------------------------------------------------------------------------------------

select isnt(tests.make('inv1', array['j2', 'j1'], tests.today() + 15), null, 'the owner makes an invoice from two jobs');
select is(
  (tests.invoice('inv1')).number, '1/' || tests.year(),
  'it has the first number of the year: the refused tries used none'
);
select is(
  (select row(i.source, i.status, i.issue_date, i.delivery_date, i.due_date, i.amount)::text
   from tests.invoice('inv1') i),
  row('created', 'pending', tests.today(), tests.today(), tests.today() + 15, 720.00)::text,
  'it is dated today, its total is the sum of the jobs, and it waits for its PDF'
);
select is(
  (select row(i.issuer_name, i.issuer_address, i.issuer_oib, i.issuer_iban, i.footer_note)::text
   from tests.invoice('inv1') i),
  row('Dentalni laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109',
      'HR1210010051863000160', 'PDV nije obračunat (proba).')::text,
  'it keeps the laboratory as it is named today'
);
select is(
  (select row(i.clinic_name, i.customer_address, i.customer_oib)::text from tests.invoice('inv1') i),
  row('Ordinacija A', 'Izmišljena 1, Zagreb', '12345678901')::text,
  'and the clinic as it is today'
);
select is(
  (tests.invoice('inv1')).original_name, 'Racun-1-' || tests.year() || '.pdf',
  'its file is named after its number'
);
select is(
  tests.items('inv1'),
  '1:Krunica:Doktor A:180.00:f | 2:Most:Doktor A:540.00:f',
  'its lines are the jobs in the order they were made, with the work, the dentist and the price'
);
select is(
  (select count(*) from public.invoice_items it
   join public.jobs j on j.id = it.job_id and j.number = it.job_number
   where it.invoice_id = tests.id('inv1')),
  2::bigint, 'each line carries the number of its job'
);
select is(
  (select count(*) from public.job_financials f
   where f.job_id in (tests.id('j1'), tests.id('j2')) and f.due_date = tests.today() + 15),
  2::bigint, 'the jobs are to be paid by the day the invoice says'
);
select is(
  tests.events('j1', 'finance.invoice_created') + tests.events('j2', 'finance.invoice_created'),
  2::bigint, 'the history of each job says that it was invoiced'
);
select is(
  tests.make('inv1', array['j2', 'j1'], tests.today() + 15), tests.id('inv1'),
  'the same form sent twice makes one invoice'
);
select is(tests.count('invoices'), 1::bigint, 'only one');
select is(tests.free(), 'j5, j6, j7, j8, j9', 'the two jobs are no longer offered');
select is(
  tests.code(tests.invoice_sql('again', array['j1', 'j5'])), 'job_already_invoiced',
  'a job on an invoice cannot go on another'
);

-- What the PDF is drawn from.
select is(
  (select row(d ->> 'number', d ->> 'amount', jsonb_array_length(d -> 'items'),
              d -> 'issuer' ->> 'name', d -> 'customer' ->> 'oib', d -> 'items' -> 1 ->> 'description')::text
   from public.invoice_document(tests.id('inv1')) d),
  row('1/' || tests.year(), '720.00', 2, 'Dentalni laboratorij Proba', '12345678901', 'Most')::text,
  'the owner reads what the invoice says, to draw it'
);
select is(
  public.invoice_document(tests.id('inv1'))::text ~* 'patient|pacijent', false,
  'nothing of a patient is in it'
);

-- The PDF arrives.
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('inv1'))), 'upload_incomplete',
  'the invoice is not listed before its PDF is there'
);
select tests.arrive('inv1', 20480);
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('inv1'))), null,
  'once the PDF is there it is'
);
select is(
  (select row(i.status, i.size_bytes)::text from tests.invoice('inv1') i),
  row('ready', 20480)::text, 'listed, with the size of what arrived'
);
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('inv1'))), null,
  'confirming twice is not an error'
);

-- ---------------------------------------------------------------------------------------
-- An invoice that was made keeps what it says
-- ---------------------------------------------------------------------------------------

select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 1)', tests.id('inv1'), 'X-1', tests.today()
  )),
  'invoice_issued', 'its data cannot be corrected'
);
select is(
  tests.code(format('select public.cancel_invoice(%L)', tests.id('inv1'))), 'invoice_issued',
  'it cannot be given up like an upload'
);
select is(
  tests.code(format('select public.set_job_price(%L, 200)', tests.id('j1'))), 'job_invoiced',
  'the price of a job on it cannot change'
);
select is(
  tests.details(format('select public.set_job_price(%L, 200)', tests.id('j1'))) ->> 'invoice',
  '1/' || tests.year(), 'and the refusal names the invoice'
);
select is(
  tests.code(format('select public.set_job_price(%L, 180, %L)', tests.id('j1'), tests.today() + 20)),
  null, 'the day by which the job is to be paid can still be moved'
);

reset role;
select is(
  tests.code(format('update public.invoices set amount = 1 where id = %L', tests.id('inv1'))),
  'append_only', 'not even the database''s own administrator changes its total'
);
select is(
  tests.code(format('update public.invoices set clinic_name = %L where id = %L', 'Drugo', tests.id('inv1'))),
  'append_only', 'or its customer'
);
select is(
  tests.code(format('delete from public.invoices where id = %L', tests.id('inv1'))),
  'append_only', 'or deletes it'
);
select is(
  tests.code(format('update public.invoice_items set amount = 1 where invoice_id = %L', tests.id('inv1'))),
  'append_only', 'or changes a line'
);
select is(
  tests.code(format('delete from public.invoice_items where invoice_id = %L', tests.id('inv1'))),
  'append_only', 'or removes one'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- What an invoice has been paid (the payments of Phase 11, allocated to its jobs)
-- ---------------------------------------------------------------------------------------

select is(tests.state('inv1'), '0.00:720.00:unpaid:f', 'a new invoice is unpaid and not overdue');
select public.record_payment(
  '00000000-0000-0000-0000-0000000000c1', 180, 'bank_transfer', tests.today(),
  jsonb_build_array(jsonb_build_object('job_id', tests.id('j1'), 'amount', '180')),
  md5('pay j1')::uuid
);
select is(
  tests.state('inv1'), '180.00:540.00:partial:f',
  'a payment of one of its jobs makes it partly paid: issuing the invoice paid nothing'
);
select is(
  (select count(*) from public.overdue_invoices()), 0::bigint, 'nothing is overdue yet'
);

-- Three weeks later (the dates of an invoice are facts, so the test moves them by hand).
reset role;
alter table public.invoices disable trigger invoices_keep_facts;
update public.invoices
set issue_date = issue_date - 21, delivery_date = delivery_date - 21, due_date = tests.today() - 6
where id = tests.id('inv1');
alter table public.invoices enable trigger invoices_keep_facts;
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

select is(
  tests.state('inv1'), '180.00:540.00:partial:t',
  'past its day of payment with something owed, it is overdue'
);
select is(
  (select array_agg(x) from public.overdue_invoices() x), array[tests.id('inv1')],
  'and it is on the list of overdue invoices'
);
select public.record_payment(
  '00000000-0000-0000-0000-0000000000c1', 540, 'cash', tests.today(),
  jsonb_build_array(jsonb_build_object('job_id', tests.id('j2'), 'amount', '540')),
  md5('pay j2')::uuid, p_invoice_number => '1/' || tests.year()
);
select is(tests.state('inv1'), '720.00:0.00:paid:f', 'paid in full, it is no longer overdue');
select is((select count(*) from public.overdue_invoices()), 0::bigint, 'and the list is empty again');

select is(
  (select string_agg(format('%s:%s:%s:%s', i.number, i.amount, i.ready, i.voided), ', ')
   from public.job_invoices(tests.id('j1')) i),
  format('1/%s:720.00:t:f', tests.year()),
  'the job''s card finds its invoice'
);

-- ---------------------------------------------------------------------------------------
-- Cancelling
-- ---------------------------------------------------------------------------------------

select isnt(tests.make('inv2', array['j5']), null, 'a second invoice');
select is((tests.invoice('inv2')).number, '2/' || tests.year(), 'has the second number');
select is((tests.invoice('inv2')).due_date, null, 'and no day of payment when none was given');
select is(
  tests.code(format('select public.void_invoice(%L, %L)', tests.id('inv2'), 'Krivi posao.')),
  'invoice_not_found', 'an invoice that is not listed yet cannot be cancelled'
);
select tests.arrive('inv2');
select public.finish_invoice(tests.id('inv2'));
select is(
  tests.code(format('select public.void_invoice(%L, %L)', tests.id('inv2'), '  ')),
  'reason_required', 'a cancellation needs a reason'
);
select is(
  tests.code(format('select public.void_invoice(%L, %L)', tests.id('inv2'), 'Krivi posao.')),
  null, 'the owner cancels the invoice'
);
select is(
  (select row(i.status, i.voided_at is not null, i.voided_by, i.void_reason, i.number)::text
   from tests.invoice('inv2') i),
  row('ready', true, '00000000-0000-0000-0000-0000000000a1'::uuid, 'Krivi posao.', '2/' || tests.year())::text,
  'it stays, marked, with who and why, and keeps its number'
);
select is(tests.items('inv2'), '1:Krunica:Doktor A:180.00:t', 'its line is marked too');
select is(tests.events('j5', 'finance.invoice_voided'), 1::bigint, 'the history of the job says so');
select is(
  tests.code(format('select public.void_invoice(%L, %L)', tests.id('inv2'), 'Opet.')),
  'invoice_already_voided', 'a cancelled invoice is not cancelled again'
);
select is(tests.state('inv2'), null, 'a cancelled invoice has no state of payment');
select is(tests.free(), 'j5, j6, j7, j8, j9', 'its job is offered again');
select is(
  tests.code(format('select public.set_job_price(%L, 150)', tests.id('j5'))), null,
  'and the price of the job can change again'
);
select isnt(tests.make('inv3', array['j5']), null, 'the job goes on a new invoice');
select is(
  (select row(i.number, i.amount)::text from tests.invoice('inv3') i),
  row('3/' || tests.year(), 150.00)::text,
  'with the next number (a cancelled one is not used again) and the new price'
);
select is(
  (select string_agg(format('%s:%s:%s', i.number, i.ready, i.voided), ', ' order by i.number)
   from public.job_invoices(tests.id('j5')) i),
  format('2/%s:t:t, 3/%s:f:f', tests.year(), tests.year()),
  'the job''s card shows both, the cancelled one and the one still waiting for its PDF'
);

reset role;
select is(
  tests.code(format('update public.invoices set voided_at = null, void_reason = null where id = %L', tests.id('inv2'))),
  'append_only', 'a cancellation cannot be taken back'
);
select is(
  tests.code(format('update public.invoice_items set voided = false where invoice_id = %L', tests.id('inv2'))),
  'append_only', 'nor the mark on its line'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- ---------------------------------------------------------------------------------------
-- Numbers, and the invoices uploaded beside them
-- ---------------------------------------------------------------------------------------

select public.set_invoice_settings(
  'Dentalni laboratorij Proba', 'Nova adresa 9, Zagreb', '98765432109', p_number_format => 'R-{y}-{n}'
);
select tests.make('inv4', array['j6']);
select is(
  (tests.invoice('inv4')).number, 'R-' || tests.year() || '-4',
  'a new shape of number goes on with the same series of the year'
);
select is(
  (select row(i.issuer_address, i.issuer_iban, i.footer_note)::text from tests.invoice('inv4') i),
  row('Nova adresa 9, Zagreb', null::text, null::text)::text,
  'a new invoice carries the details as they are now'
);
select is(
  (tests.invoice('inv1')).issuer_address, 'Nepostojeća 5, Zagreb',
  'and an earlier one keeps the details of its day'
);

-- A shape without the year: a series of its own, which runs on.
select public.set_invoice_settings(
  'Dentalni laboratorij Proba', 'Nova adresa 9, Zagreb', '98765432109', p_number_format => '{n}/1/1'
);
select tests.make('inv5', array['j7']);
select is((tests.invoice('inv5')).number, '1/1/1', 'a shape without the year starts its own series');

-- The owner uploads an invoice issued elsewhere that carries the next number.
insert into tests.ids (label, id)
select 'up1', s.invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c1', '2/1/1', tests.today(), 55, 'racun.pdf', 1000
) s;
select tests.arrive('up1', 1000);
select public.finish_invoice(tests.id('up1'));
select tests.make('inv6', array['j8']);
select is(
  (tests.invoice('inv6')).number, '3/1/1',
  'a number an uploaded invoice carries is passed over'
);
select is(
  tests.code(format(
    'select public.start_invoice(%L, %L, %L, 10, %L, 1000)',
    '00000000-0000-0000-0000-0000000000c1', '3/1/1', tests.today(), 'drugi.pdf'
  )),
  'invoice_number_taken',
  'and an upload cannot take the number of an invoice made here, also while its PDF is on its way'
);

-- An uploaded invoice can be cancelled too, and is then no longer corrected.
select is(
  tests.code(format('select public.void_invoice(%L, %L)', tests.id('up1'), 'Krivi PDF.')), null,
  'an uploaded invoice can be cancelled'
);
select is(
  tests.code(format(
    'select public.update_invoice(%L, %L, %L, 55)', tests.id('up1'), '2/1/1', tests.today()
  )),
  'invoice_already_voided', 'and its data are then left alone'
);
select is(
  tests.state('up1'), null, 'an uploaded invoice is tied to no job and has no state of payment'
);

-- ---------------------------------------------------------------------------------------
-- The daily clean-up
-- ---------------------------------------------------------------------------------------

-- inv3, inv4, inv5, inv6 wait for their PDFs. Two days pass; the PDF of inv4 did arrive.
insert into tests.ids (label, id)
select 'up2', s.invoice_id
from public.start_invoice(
  '00000000-0000-0000-0000-0000000000c1', 'STARI-1', tests.today(), 10, 'stari.pdf', 1000
) s;
select tests.arrive('inv4');
reset role;
alter table public.invoices disable trigger invoices_keep_facts;
update public.invoices set created_at = now() - interval '2 days' where status = 'pending';
alter table public.invoices enable trigger invoices_keep_facts;
select is(
  (select private.cleanup_unfinished_uploads()), 2,
  'the clean-up lists the invoice whose PDF arrived and drops the abandoned upload'
);
select is((tests.invoice('inv4')).status::text, 'ready', 'the invoice with its PDF is listed');
select is(
  (select count(*) from public.invoices where id = tests.id('up2')), 0::bigint,
  'the upload that was never finished is gone'
);
select is(
  (select string_agg(i.number, ', ' order by i.number)
   from public.invoices i where i.status = 'pending'),
  '1/1/1, 3/1/1, 3/' || tests.year(),
  'an invoice that was made is never dropped: it keeps its number and waits for the owner'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  (select d ->> 'status' from public.invoice_document(tests.id('inv5')) d), 'pending',
  'the owner can still read what it says, to draw it again'
);
select tests.arrive('inv5');
select is(
  tests.code(format('select public.finish_invoice(%L)', tests.id('inv5'))), null,
  'and finish it days later'
);
select is(
  tests.code(format('select public.invoice_document(%L)', tests.id('up1'))), 'invoice_not_found',
  'an uploaded invoice has nothing to draw'
);

-- ---------------------------------------------------------------------------------------
-- A clinic's own invoices
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from public.clinic_invoices()), 0::bigint,
  'a dentist sees no invoice while the owner has not switched it on'
);
select is(
  tests.code(format('select public.clinic_invoice_file(%L)', tests.id('inv1'))), 'invoice_not_found',
  'and reaches no PDF'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.code(format('select public.set_clinic_invoice_sharing(%L, true)', gen_random_uuid())),
  'clinic_not_found', 'sharing is switched on for a clinic that exists'
);
select is(
  tests.code($$select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', null)$$),
  'value_required', 'on or off must be said'
);
select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', true);
select is(
  (select lc.shares_invoices from public.laboratory_clinics lc
   where lc.clinic_id = '00000000-0000-0000-0000-0000000000c1'),
  true, 'the owner switches it on for clinic A'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select string_agg(format('%s:%s:%s', i.number, i.amount, i.voided), ', ' order by i.number)
   from public.clinic_invoices() i),
  format('1/1/1:180.00:f, 1/%s:720.00:f, 2/1/1:55.00:t, 2/%s:180.00:t, R-%s-4:180.00:f',
         tests.year(), tests.year(), tests.year()),
  'the dentist now sees the clinic''s listed invoices, the cancelled ones marked, and none that still waits'
);
select is(
  (select f.object_path from public.clinic_invoice_file(tests.id('inv1')) f),
  'invoices/' || tests.id('inv1')::text, 'and reaches the PDF of one of them'
);
select is(
  tests.code(format('select public.clinic_invoice_file(%L)', tests.id('inv3'))), 'invoice_not_found',
  'but not of one that is not listed yet'
);
select is(
  tests.code(format('select public.invoice_document(%L)', tests.id('inv1'))), 'not_allowed',
  'what the laboratory reads to draw an invoice stays closed'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(
  (select count(*) from public.clinic_invoices()), 0::bigint,
  'the dentist of another clinic sees none of them'
);
select is(
  tests.code(format('select public.clinic_invoice_file(%L)', tests.id('inv1'))), 'invoice_not_found',
  'and reaches no PDF of clinic A'
);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_clinic_invoice_sharing('00000000-0000-0000-0000-0000000000c1', false);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select count(*) from public.clinic_invoices()), 0::bigint,
  'switched off again, the dentist sees nothing'
);

-- ---------------------------------------------------------------------------------------
-- What the history and the notifications hold
-- ---------------------------------------------------------------------------------------

reset role;
select is(
  (select count(*) from public.job_events e
   where e.type like 'finance.invoice%' and (e.details <> '{}'::jsonb or e.visible_to_dentist or e.visible_to_employees)),
  0::bigint, 'the history entries about invoices hold no value and are the owner''s alone'
);
select is(
  (select count(*) from public.notifications), (select m.notifications from tests.marks m),
  'nothing about an invoice is a notification'
);
select is(
  (select count(*) from public.audit_log a where a.action = 'invoice.created'),
  (select count(*) from public.invoices i where i.source = 'created')
    + (select count(*) from public.invoice_items),
  'the audit log has every invoice that was made and every line of it'
);
select is(
  (select value from public.counters where key = 'invoice_' || tests.year()), 4::bigint,
  'the series of the year stands at the last number given'
);
select is(
  (select value from public.counters where key = 'invoice'), 3::bigint,
  'and the series without a year at its own'
);

select * from finish();
rollback;
