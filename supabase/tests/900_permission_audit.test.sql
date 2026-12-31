-- The permission audit (BUILD_PHASES Phase 9): every table, every function and every bucket
-- of the application, tried as every role and account status, and compared with the matrix
-- of BUILD_PHASES 4.8.
--
-- The per-phase files (010 ... 180) test each rule in detail. This file is the net under
-- them: it takes its lists from the database's own catalog, so a table, a function, a
-- bucket or a grant that somebody adds later and does not enter here FAILS the audit.
--
-- How to read it. Eleven identities try everything:
--   owner, employee, dentist (of clinic A), accountant: active accounts
--   admin: the system administrator, who is nobody of the laboratory
--   owner_step1, admin_step1: the owner and the administrator before the second step
--   pending, rejected, deactivated: accounts that are not in use
--   anon: nobody signed in
-- For each table the audit records how much of it an identity can read:
--   all     every row there is
--   some    part of the rows (its own clinic, the jobs in production, its own rows)
--   none    the table can be asked, and answers with nothing
--   closed  the table cannot even be asked
-- and what it can write directly, without a function. For each function it records whether
-- the identity gets past the door ('in') or is refused. For each bucket: how much it sees
-- and whether it can write.
--
-- The expected values are written out below, one line per table and per function, each
-- table with the row of the matrix it belongs to. A difference is printed as the lines that
-- are extra and the lines that are missing.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(35);

-- The owner's second step has a switch (on again since 20270121100000_second_step_on.sql).
-- This file tests the rule as it works when switched on: it is switched on here, inside
-- this file's transaction, which is rolled back at the end. 310_second_step_off tests "off".
create or replace function private.second_step_required() returns boolean
language sql stable set search_path = ''
as $$ select true $$;

-- ---------------------------------------------------------------------------------------
-- Helpers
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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

create table tests.ids (label text primary key, id uuid not null);

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

create function tests.stage_id(p_label text, p_sequence integer) returns uuid
language sql stable security definer
as $$
  select s.id from public.job_stages s
  where s.job_id = tests.id(p_label) and s.sequence = p_sequence
  order by s.round desc
  limit 1
$$;

create function tests.today() returns date
language sql stable
as $$ select (now() at time zone 'Europe/Zagreb')::date $$;

-- The eight identities.
create table tests.who (label text primary key, user_id uuid, position integer not null);
insert into tests.who values
  ('owner', '00000000-0000-0000-0000-0000000000a1', 1),
  ('employee', '00000000-0000-0000-0000-0000000000a2', 2),
  ('dentist', '00000000-0000-0000-0000-0000000000a4', 3),
  ('accountant', '00000000-0000-0000-0000-0000000000a8', 4),
  ('pending', '00000000-0000-0000-0000-0000000000a9', 5),
  ('rejected', '00000000-0000-0000-0000-0000000000aa', 6),
  ('deactivated', '00000000-0000-0000-0000-0000000000a7', 7),
  ('anon', null, 8),
  -- The owner's own account with the password alone: the session has not passed the
  -- second step (Phase 10). It must be worth exactly as much as an account not in use.
  ('owner_step1', '00000000-0000-0000-0000-0000000000a1', 9),
  -- The system administrator (20270122110000): accounts and nothing of the laboratory's
  -- work. And the same account with the password alone, worth as little as the owner's.
  ('admin', '00000000-0000-0000-0000-0000000000ad', 10),
  ('admin_step1', '00000000-0000-0000-0000-0000000000ad', 11);

create function tests.become(p_who text) returns void
language plpgsql
as $$
declare
  v_user uuid := (select user_id from tests.who where label = p_who);
begin
  if v_user is null then
    perform tests.login_role('anon');
  elsif p_who in ('owner_step1', 'admin_step1') then
    -- What Supabase Auth writes into the token after a password and nothing else.
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_user, 'role', 'authenticated', 'aal', 'aal1')::text,
      true
    );
    perform set_config('request.jwt.claim.sub', v_user::text, true);
    perform set_config('role', 'authenticated', true);
  else
    perform tests.login_as(v_user);
  end if;
end
$$;

-- Runs a statement as the caller and undoes it. 'denied' when the database refuses for lack
-- of permission (a grant, or a row the policy does not allow); 'rows:N' when it ran and
-- touched N rows; 'error:...' when it got past the permissions and failed on something else.
create function tests.try(p_sql text) returns text
language plpgsql
as $$
declare
  v_rows bigint;
  v_detail text;
begin
  begin
    execute p_sql;
    get diagnostics v_rows = row_count;
    raise exception 'undo' using errcode = 'TX001', detail = v_rows::text;
  exception
    when sqlstate 'TX001' then
      get stacked diagnostics v_detail = pg_exception_detail;
      return 'rows:' || v_detail;
    when insufficient_privilege then
      return 'denied';
    when others then
      return 'error:' || sqlerrm;
  end;
end
$$;

-- The same for a statement that returns one number (how many rows a function gave).
create function tests.try_count(p_sql text) returns text
language plpgsql
as $$
declare
  v_rows bigint;
  v_detail text;
begin
  begin
    execute p_sql into v_rows;
    raise exception 'undo' using errcode = 'TX001', detail = v_rows::text;
  exception
    when sqlstate 'TX001' then
      get stacked diagnostics v_detail = pg_exception_detail;
      return 'rows:' || v_detail;
    when insufficient_privilege then
      return 'refused';
    when others then
      return 'error:' || sqlerrm;
  end;
end
$$;

-- Whether the Data API's first call (20270118100000) makes this identity's request
-- read-only. Asked as that identity, and answered as the test again.
create function tests.read_only_after_request(p_who text) returns boolean
language plpgsql
as $$
declare
  v_read_only boolean;
begin
  perform tests.become(p_who);
  perform public.before_request();
  v_read_only := current_setting('transaction_read_only') = 'on';
  perform set_config('role', 'postgres', true);
  return v_read_only;
end
$$;

-- What the audit collects.
create table tests.totals (tbl text primary key, total bigint not null, sample jsonb);
create table tests.seen (who text not null, tbl text not null, class text not null);
create table tests.wrote (who text not null, tbl text not null, what text not null);
create table tests.calls (fn text primary key, sql text not null);
create table tests.called (who text not null, fn text not null, outcome text not null);
create table tests.real_calls (fn text primary key, sql text not null);
create table tests.real_called (who text not null, fn text not null, outcome text not null);
create table tests.bucket_totals (bucket text primary key, total bigint not null);
create table tests.buckets_seen (who text not null, bucket text not null, class text not null, wrote text not null);
grant all on all tables in schema tests to anon, authenticated, service_role;

-- How much of a table the caller reads.
create function tests.read_class(p_table text) returns text
language plpgsql
as $$
declare
  v_count bigint;
  v_total bigint := (select total from tests.totals where tbl = p_table);
begin
  begin
    execute format('select count(*) from public.%I', p_table) into v_count;
  exception when insufficient_privilege then
    return 'closed';
  end;
  return case when v_count = 0 then 'none' when v_count = v_total then 'all' else 'some' end;
end
$$;

-- What the caller can write to a table directly: 'insert', 'update(columns)', 'delete', or
-- nothing. An insert is tried with a copy of an existing row, on the columns the caller is
-- granted; an update on every granted column, one by one; a delete on every row.
create function tests.write_class(p_table text) returns text
language plpgsql
as $$
declare
  v_relation regclass := format('public.%I', p_table)::regclass;
  v_columns text;
  v_column record;
  v_result text;
  v_updated text[] := '{}';
  v_done text[] := '{}';
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_columns
  from pg_attribute a
  where a.attrelid = v_relation and a.attnum > 0 and not a.attisdropped
    and a.attgenerated = '' and a.attidentity <> 'a'
    and has_column_privilege(current_user, a.attrelid, a.attnum, 'INSERT');
  if v_columns is not null then
    v_result := tests.try(format(
      'insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, %L::jsonb)',
      p_table, v_columns, v_columns, p_table,
      (select sample from tests.totals where tbl = p_table)
    ));
    if v_result <> 'denied' then
      v_done := v_done || 'insert'::text;
    end if;
  end if;

  for v_column in
    select a.attname
    from pg_attribute a
    where a.attrelid = v_relation and a.attnum > 0 and not a.attisdropped
      and has_column_privilege(current_user, a.attrelid, a.attnum, 'UPDATE')
    order by a.attname
  loop
    v_result := tests.try(format(
      'update public.%I set %I = %I', p_table, v_column.attname, v_column.attname
    ));
    if v_result not in ('denied', 'rows:0') then
      v_updated := v_updated || v_column.attname::text;
    end if;
  end loop;
  if v_updated <> '{}' then
    v_done := v_done || ('update(' || array_to_string(v_updated, ',') || ')');
  end if;

  if has_table_privilege(current_user, v_relation, 'DELETE') then
    v_result := tests.try(format('delete from public.%I', p_table));
    if v_result not in ('denied', 'rows:0') then
      v_done := v_done || 'delete'::text;
    end if;
  end if;
  return array_to_string(v_done, ' ');
end
$$;

-- A value to call a function with, by the type of the parameter. The id is one that names
-- nothing: an identity that is let in fails on "not found", one that is not is refused.
create function tests.dummy(p_type oid) returns text
language sql stable
as $$
  select case
    when t.typname = 'uuid' then '''ffffffff-ffff-4fff-8fff-ffffffffffff''::uuid'
    when t.typname in ('text', 'varchar') then '''x'''
    when t.typname in ('int2', 'int4', 'int8', 'numeric') then '1'
    when t.typname = 'bool' then 'true'
    when t.typname = 'date' then 'current_date'
    when t.typname = 'jsonb' then '''[]''::jsonb'
    when t.typname = '_uuid' then 'array[''ffffffff-ffff-4fff-8fff-ffffffffffff'']::uuid[]'
    when t.typtype = 'e' then format(
      '%L::%s',
      (select e.enumlabel from pg_enum e where e.enumtypid = t.oid order by e.enumsortorder limit 1),
      p_type::regtype
    )
    else format('null::%s', p_type::regtype)
  end
  from pg_type t where t.oid = p_type
$$;

-- How much of a bucket the caller sees, and whether a direct write gets through.
create function tests.bucket_class(p_bucket text) returns text
language plpgsql
as $$
declare
  v_count bigint;
  v_total bigint := (select total from tests.bucket_totals where bucket = p_bucket);
begin
  begin
    select count(*) into v_count from storage.objects where bucket_id = p_bucket;
  exception when insufficient_privilege then
    return 'closed';
  end;
  return case when v_count = 0 then 'none' when v_count = v_total then 'all' else 'some' end;
end
$$;

create function tests.bucket_writes(p_bucket text) returns text
language plpgsql
as $$
declare
  v_done text[] := '{}';
  v_result text;
begin
  v_result := tests.try(format(
    $w$insert into storage.objects (bucket_id, name, owner, metadata)
       values (%L, 'audit/' || gen_random_uuid()::text, (select auth.uid()), '{"size": 1}')$w$,
    p_bucket
  ));
  if v_result <> 'denied' then v_done := v_done || 'insert'::text; end if;
  v_result := tests.try(format(
    $w$update storage.objects set metadata = '{"size": 2}' where bucket_id = %L$w$, p_bucket
  ));
  if v_result not in ('denied', 'rows:0') then v_done := v_done || 'update'::text; end if;
  v_result := tests.try(format('delete from storage.objects where bucket_id = %L', p_bucket));
  if v_result not in ('denied', 'rows:0') then v_done := v_done || 'delete'::text; end if;
  return array_to_string(v_done, ' ');
end
$$;

-- Everything, as whoever is signed in.
create function tests.collect(p_who text) returns void
language plpgsql
as $$
begin
  insert into tests.seen select p_who, t.tbl, tests.read_class(t.tbl) from tests.totals t;
  insert into tests.wrote select p_who, t.tbl, tests.write_class(t.tbl) from tests.totals t;
  insert into tests.called select p_who, c.fn, tests.try_count(c.sql) from tests.calls c;
  insert into tests.real_called select p_who, c.fn, tests.try_count(c.sql) from tests.real_calls c;
  insert into tests.buckets_seen
  select p_who, b.bucket, tests.bucket_class(b.bucket), tests.bucket_writes(b.bucket)
  from tests.bucket_totals b;
end
$$;

-- ---------------------------------------------------------------------------------------
-- The fixture: at least one row in every table, and in every table that is shared a row
-- that each restricted identity must not see.
-- ---------------------------------------------------------------------------------------

-- a1 owner; a2 Ana and a7 Cvita (employees; Cvita's account is switched off at the end);
-- a4 the dentist of clinic A, a5 the dentist of clinic B; a8 the accountant; a9 a dentist
-- still waiting for approval; aa a dentist who was rejected.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a7', 'cvita@lab.test', '{"full_name": "Cvita Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}'),
  ('00000000-0000-0000-0000-0000000000aa', 'odbijen@lab.test', '{"full_name": "Doktor Odbijen"}'),
  ('00000000-0000-0000-0000-0000000000ad', 'admin@lab.test', '{"full_name": "Administrator Test"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a7');
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';
update public.profiles set status = 'rejected'
  where id = '00000000-0000-0000-0000-0000000000aa';
update public.profiles set role = 'admin', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000ad';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');
insert into public.work_types (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000e1', 'Krunica', true),
  ('00000000-0000-0000-0000-0000000000e2', 'Stara vrsta rada', false);
insert into public.production_templates (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000f1', 'S probom', true),
  ('00000000-0000-0000-0000-0000000000f3', 'Jedna faza', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  ('00000000-0000-0000-0000-0000000000f1', 1, 'Priprema', 'production'),
  ('00000000-0000-0000-0000-0000000000f1', 2, 'Proba', 'prototype_approval'),
  ('00000000-0000-0000-0000-0000000000f1', 3, 'Izrada', 'production'),
  ('00000000-0000-0000-0000-0000000000f3', 1, 'Jedina', 'production');
insert into public.note_phrases (body, is_active) values
  ('Sve u redu.', true),
  ('Stara napomena.', false);

select tests.login_as('00000000-0000-0000-0000-0000000000a1');

-- Clinic A: 'a_live' (Ana works on it; a correction was asked and returned), 'a_proto'
-- (its prototype waits for the dentist), 'a_done' (finished, delivered and archived).
-- Clinic B: 'b_proto' (its prototype waits), 'b_corr' (a correction waits for the owner),
-- 'b_done' (finished). Every job has a patient and an instruction for the laboratory.
insert into tests.ids (label, id)
select v.label, public.create_job(
  v.clinic::uuid, v.dentist::uuid, '00000000-0000-0000-0000-0000000000e1', v.template::uuid,
  'Opis rada', 'Uputa samo za laboratorij', null, tests.today() + 1, 'normal',
  'Pacijent ' || v.label, 'K-' || v.label, 'Opis slučaja'
)
from (values
  ('a_live', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f1'),
  ('a_proto', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f1'),
  ('a_done', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1',
   '00000000-0000-0000-0000-0000000000f3'),
  ('b_proto', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000f1'),
  ('b_corr', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000f3'),
  ('b_done', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d2',
   '00000000-0000-0000-0000-0000000000f3')
) as v (label, clinic, dentist, template);

-- A material with a purchased LOT, its price, and a document of the purchase.
insert into tests.ids values ('zr', public.create_material('Cirkon disk', 'g', 'Cirkon', 'Proizvođač A'));
with received as (
  select * from public.receive_material(
    tests.id('zr'), 'L1', 100, null, 'Dental opskrba d.o.o.', 2.50, current_date - 1
  )
)
insert into tests.ids
select 'l1', received_lot_id from received
union all
select 'purchase', recorded_purchase_id from received;
insert into tests.ids
select 'purchase document', document_id
from public.start_purchase_document(tests.id('purchase'), 'nabava.pdf', 1000);

-- Three invoices: two that arrived (clinic A, clinic B) and one still on its way.
insert into tests.ids (label, id)
select v.label, i.invoice_id
from (values
  ('invoice a', '00000000-0000-0000-0000-0000000000c1', 'R-1', 120.50),
  ('invoice b', '00000000-0000-0000-0000-0000000000c2', 'R-2', 80.00),
  ('invoice pending', '00000000-0000-0000-0000-0000000000c1', 'R-3', 15.25)
) as v (label, clinic, number, amount),
lateral public.start_invoice(
  v.clinic::uuid, v.number, tests.today() - 10, v.amount, v.number || '.pdf', 1000
) as i;

-- Files of the clinics: a shared model and a private photograph on 'a_live', a shared
-- model on 'b_proto'.
insert into tests.ids (label, id)
select v.label, f.version_id
from (values
  ('file a shared', 'a_live', 'stl', 'model.stl'),
  ('file a private', 'a_live', 'photo', 'zagriz.jpg'),
  ('file b shared', 'b_proto', 'stl', 'model-b.stl')
) as v (label, job, category, name),
lateral public.start_file_upload(
  tests.id(v.job), v.category::public.file_category, v.name, 1000
) as f;

-- The laboratory's own files: one on a job in production, one on a finished job.
insert into tests.ids select 'internal live', file_id
  from public.start_internal_file(tests.id('a_live'), 'skica.pdf', 1000);
insert into tests.ids select 'internal done', file_id
  from public.start_internal_file(tests.id('a_done'), 'zavrsna.pdf', 1000);

-- Both conversations, on both clinics.
select public.send_external_comment(tests.id('a_live'), 'Laboratorij: kada dolazite?');
select public.send_external_comment(tests.id('b_proto'), 'Laboratorij: poruka ordinaciji B.');
select public.send_internal_comment(tests.id('a_live'), 'Vlasnik: pazite na rub.');
select public.send_internal_comment(tests.id('a_done'), 'Vlasnik: dobro odrađeno.');
select public.mark_external_comments_read(tests.id('a_live'));

-- An invitation that waits, and the setting.
select public.create_invitation('nova@lab.test', 'employee', 'Nova Osoba', repeat('b', 64));
-- And one that makes an owner, which only the administrator can make and read.
select tests.login_as('00000000-0000-0000-0000-0000000000ad');
select public.create_invitation('drugi.vlasnik@lab.test', 'owner', 'Drugi Vlasnik', repeat('c', 64));
-- A notification of the administrator's own: the one it gets when an invitation of its
-- is accepted. Written by hand, because accepting needs a login of the invited person.
reset role;
insert into public.notifications (recipient_id, type, payload)
values (
  '00000000-0000-0000-0000-0000000000ad', 'invitation_accepted',
  '{"full_name": "Pozvana Osoba", "role": "employee"}'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.set_deadline_warning_days(3);

-- Prototypes that wait for the two clinics.
select public.complete_stage(
  tests.stage_id('a_proto', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.complete_stage(
  tests.stage_id('b_proto', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
insert into tests.ids
select 'review a', public.mark_prototype_ready(tests.stage_id('a_proto', 2), 'Pogledajte boju.');
insert into tests.ids
select 'review b', public.mark_prototype_ready(tests.stage_id('b_proto', 2), 'Pogledajte oblik.');

-- The bytes arrive.
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'clinic-files', v.storage_path, '{"size": 1000}'
from public.job_file_versions v;
insert into storage.objects (bucket_id, name, metadata)
select 'internal-files', f.storage_path, '{"size": 1000}'
from public.internal_files f;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', d.storage_path, '{"size": 1000}'
from public.purchase_documents d;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', i.storage_path, '{"size": 1000}'
from public.invoices i
where i.id in (tests.id('invoice a'), tests.id('invoice b'));

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.finish_file_upload(tests.id('file a shared'));
select public.finish_file_upload(tests.id('file a private'));
select public.finish_file_upload(tests.id('file b shared'));
select public.set_file_shared(v.file_id, true)
from public.job_file_versions v
where v.id in (tests.id('file a shared'), tests.id('file b shared'));
select public.finish_internal_file(tests.id('internal live'));
select public.finish_internal_file(tests.id('internal done'));
select public.finish_purchase_document(tests.id('purchase document'));
select public.finish_invoice(tests.id('invoice a'));
select public.finish_invoice(tests.id('invoice b'));

-- Ana: takes two stages, finishes one job with material, reads the internal conversation.
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select public.take_stage(tests.stage_id('a_live', 1));
select public.take_stage(tests.stage_id('a_done', 1));
select public.complete_stage(
  tests.stage_id('a_done', 1), 'Gotovo.', gen_random_uuid(),
  p_materials => jsonb_build_array(jsonb_build_object('lot_id', tests.id('l1'), 'quantity', 2))
);
select public.send_internal_comment(tests.id('a_live'), 'Ana: rub je tanak.');
select public.mark_internal_comments_read(tests.id('a_live'));
-- Her upload that has not arrived yet.
insert into tests.ids select 'internal pending', file_id
  from public.start_internal_file(tests.id('a_live'), 'u-tijeku.pdf', 1000);

-- Cvita: has a stage of clinic B's job.
select tests.login_as('00000000-0000-0000-0000-0000000000a7');
select public.take_stage(tests.stage_id('b_corr', 1));

-- The owner gives that stage to Ana: an assignment from one person to another.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.reassign_stage(
  tests.stage_id('b_corr', 1), '00000000-0000-0000-0000-0000000000a2', 'Ana preuzima izradu.'
);

-- The dentists: an inquiry each, a message, a read mark, a request for a correction each.
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
insert into tests.ids
select 'a_inquiry', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Upit A', p_patient_name => $p$Pacijent Test$p$);
select public.send_external_comment(tests.id('a_live'), 'Doktor A: u petak.');
select public.mark_external_comments_read(tests.id('a_live'));
insert into tests.ids
select 'correction a', public.request_correction(
  tests.id('a_live'), 'Boja je presvijetla.', gen_random_uuid()
);

select tests.login_as('00000000-0000-0000-0000-0000000000a5');
insert into tests.ids
select 'b_inquiry', public.submit_inquiry('00000000-0000-0000-0000-0000000000e1', 'Upit B', p_patient_name => $p$Pacijent Test$p$);
insert into tests.ids
select 'correction b', public.request_correction(
  tests.id('b_corr'), 'Ordinacija B: rub smeta.', gen_random_uuid()
);

-- The owner: questions about both inquiries, the first correction returned with an
-- instruction, a job finished, delivered and archived, another one finished, the
-- deadlines checked.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select public.request_inquiry_info(tests.id('a_inquiry'), 'Koja boja zuba?');
select public.request_inquiry_info(tests.id('b_inquiry'), 'Koji materijal?');
select public.resolve_correction(
  tests.id('correction a'), 'return',
  p_stage_id => tests.stage_id('a_live', 1), p_instruction => 'Vlasnik: stavite tamniju nijansu.'
);
select public.mark_delivered(tests.id('a_done'), 'collection');
select public.archive_job(tests.id('a_done'));
select public.complete_stage(
  tests.stage_id('b_done', 1), 'Gotovo.', gen_random_uuid(), p_materials => jsonb_build_array()
);
select public.run_deadline_check();
-- Phase 11: a price list, a price, a cost and a payment of clinic A, so that no table of
-- money is empty and "the dentist of clinic A reads none of it" means something.
select public.save_clinic_prices(
  '00000000-0000-0000-0000-0000000000c1',
  jsonb_build_array(jsonb_build_object(
    'work_type_id', (select j.work_type_id from public.jobs j where j.id = tests.id('a_live')),
    'price', '100.00'
  ))
);
select public.set_job_price(tests.id('a_live'), 100);
select public.add_external_cost(tests.id('a_live'), 'Vanjska usluga', 20);
select public.record_payment(
  '00000000-0000-0000-0000-0000000000c1', 60, 'bank_transfer', tests.today(),
  jsonb_build_array(jsonb_build_object('job_id', tests.id('a_live'), 'amount', '40')),
  gen_random_uuid()
);
-- Phase 12: the laboratory's details and an invoice made from a finished job of clinic A,
-- so that the lines of invoices are not empty.
select public.set_invoice_settings('Laboratorij Proba', 'Nepostojeća 5, Zagreb', '98765432109');
select public.set_job_price(tests.id('a_done'), 80);
-- An invoice is made from an obračun (20270116100000), so those two tables hold rows too.
select public.create_invoice(
  public.create_statement(array[tests.id('a_done')], gen_random_uuid()),
  array[tests.id('a_done')], gen_random_uuid()
);
-- Phase 14: the salary of the employee who is asked below, so that "reads nothing" is
-- said about a table that holds that very person's record.
select public.save_salary_month(
  tests.today(),
  '[{"employee_id": "00000000-0000-0000-0000-0000000000a2", "amount": "1200", "working_hours": "168", "paid_out": "1200"}]'
);

reset role;
-- The purchase order of clinic A for that invoice, so that the table is not empty.
insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
select i.id, i.clinic_id, 'N-1/2027', i.issue_date
from public.invoices i where i.source = 'created';
-- A saved address and a message that left with that invoice, so that the three tables of
-- e-mailed invoices are not empty.
insert into public.invoice_email_addresses (email) values ('racuni@knjigovodstvo.test');
with message as (
  insert into public.invoice_emails (request_key, recipient, status, finished_at)
  values (gen_random_uuid(), 'racuni@knjigovodstvo.test', 'sent', now())
  returning id
)
insert into public.invoice_email_items (email_id, invoice_id)
select m.id, i.id from message m, public.invoices i where i.source = 'created';
-- Logos, each with its stored picture: the laboratory's and one of every clinic, so that
-- a dentist has one to read and others not to.
with made as (
  insert into public.logos
    (clinic_id, size_bytes, storage_path, status, is_current, uploaded_by, completed_at)
  select c.id, 1000, gen_random_uuid()::text, 'ready', true,
         '00000000-0000-0000-0000-0000000000a1', now()
  from (select id from public.clinics union all select null) as c
  returning storage_path
)
insert into storage.objects (bucket_id, name, metadata)
select 'logos', m.storage_path, '{"size": 1000}' from made m;
-- Phase 10: a backup that reported back, so the log is not empty.
select public.record_backup_run(now(), 'ok', 40, 100, 6, 4096, 'audit');
-- Phase 10: an attempt to sign in, so the counter is not empty.
select public.record_login_attempt('password', repeat('a', 64), repeat('b', 64), false);
update public.profiles set status = 'deactivated' where id = '00000000-0000-0000-0000-0000000000a7';

-- ---------------------------------------------------------------------------------------
-- What there is to audit, taken from the catalog
-- ---------------------------------------------------------------------------------------

do $$
declare
  v_table text;
  v_total bigint;
  v_sample jsonb;
begin
  for v_table in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    order by c.relname
  loop
    execute format('select count(*) from public.%I', v_table) into v_total;
    execute format('select to_jsonb(t) from public.%I t limit 1', v_table) into v_sample;
    insert into tests.totals values (v_table, v_total, v_sample);
  end loop;
end
$$;

insert into tests.calls
select
  p.proname,
  format(
    'select count(*) from (select * from public.%I(%s)) as answer',
    p.proname,
    coalesce(
      (select string_agg(tests.dummy(a.type), ', ' order by a.position)
       from unnest(p.proargtypes::oid[]) with ordinality as a (type, position)),
      ''
    )
  )
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  -- Not a door: the Data API itself calls it at the start of every request, also of a
  -- visitor's and of the server's (20270118100000). It has assertions of its own below.
  and p.proname <> 'before_request';

-- Calls with ids that exist. A helper tells whether a pending file is gone afterwards.
create function tests.internal_file_gone(p_file uuid) returns bigint
language sql stable security definer
as $$ select 1 - count(*) from public.internal_files where id = p_file $$;

create function tests.cancel_then_look(p_file uuid) returns bigint
language plpgsql
as $$
begin
  perform public.cancel_internal_file(p_file);
  return tests.internal_file_gone(p_file);
end
$$;

insert into tests.real_calls values
  ('job_names: every job',
   format('select count(*) from public.job_names(%L::uuid[])', (select array_agg(id) from public.jobs))),
  ('production_staff', 'select count(*) from public.production_staff()'),
  ('external_conversations', 'select count(*) from public.external_conversations()'),
  ('job_material_costs: the job that used material',
   format('select count(*) from public.job_material_costs(%L)', tests.id('a_done'))),
  ('job_history_for_dentist: a job of clinic A',
   format('select count(*) from public.job_history_for_dentist(%L)', tests.id('a_live'))),
  ('job_history_for_dentist: a job of clinic B',
   format('select count(*) from public.job_history_for_dentist(%L)', tests.id('b_corr'))),
  ('my_activity', 'select count(*) from public.my_activity(100)'),
  ('invoice_clinics', 'select count(*) from public.invoice_clinics()'),
  ('mark_external_comments_read: a job of clinic A',
   format('select count(*) from (select public.mark_external_comments_read(%L)) as answer', tests.id('a_live'))),
  ('mark_internal_comments_read: a job in production',
   format('select count(*) from (select public.mark_internal_comments_read(%L)) as answer', tests.id('a_live'))),
  ('finish_internal_file: a file that has not arrived',
   format('select count(*) from (select public.finish_internal_file(%L)) as answer', tests.id('internal pending'))),
  ('cancel_internal_file: an employee''s file that has not arrived (1 = it is gone)',
   format('select tests.cancel_then_look(%L)', tests.id('internal pending'))),
  -- What is sent decides: a price and a supplier are the owner's to give (D2, D23).
  ('receive_material: with a price and a supplier',
   format(
     $c$select count(*) from public.receive_material(%L, 'L-AUDIT-1', 5, null, 'Dobavljač', 1.25, current_date)$c$,
     tests.id('zr')
   )),
  ('receive_material: without a price or a supplier',
   format($c$select count(*) from public.receive_material(%L, 'L-AUDIT-2', 5)$c$, tests.id('zr'))),
  -- A dentist decides without naming a source; the owner entering it must name one (D15).
  ('approve_prototype: no source, the review of clinic A',
   format('select count(*) from (select public.approve_prototype(%L)) as answer', tests.id('review a'))),
  ('approve_prototype: no source, the review of clinic B',
   format('select count(*) from (select public.approve_prototype(%L)) as answer', tests.id('review b'))),
  ('approve_prototype: by phone, the review of clinic A',
   format($c$select count(*) from (select public.approve_prototype(%L, 'phone')) as answer$c$, tests.id('review a'))),
  ('request_correction: no source, a job of clinic A',
   format(
     $c$select count(*) from (select public.request_correction(%L, 'Prekratko', %L)) as answer$c$,
     tests.id('a_proto'), gen_random_uuid()
   )),
  ('request_correction: no source, a job of clinic B',
   format(
     $c$select count(*) from (select public.request_correction(%L, 'Prekratko', %L)) as answer$c$,
     tests.id('b_proto'), gen_random_uuid()
   ));

insert into tests.bucket_totals
select b.id, (select count(*) from storage.objects o where o.bucket_id = b.id)
from storage.buckets b;

select is(
  (select array_agg(tbl order by tbl) from tests.totals where total = 0), null,
  'the fixture leaves no table empty: every table can show whether it is read'
);
select is(
  (select array_agg(bucket order by bucket) from tests.bucket_totals where total < 2), null,
  'and every bucket holds at least two objects'
);

-- ---------------------------------------------------------------------------------------
-- The audit itself: everything, as each identity
-- ---------------------------------------------------------------------------------------

select tests.become('owner');
select tests.collect('owner');
select tests.become('employee');
select tests.collect('employee');
select tests.become('dentist');
select tests.collect('dentist');
select tests.become('accountant');
select tests.collect('accountant');
select tests.become('pending');
select tests.collect('pending');
select tests.become('rejected');
select tests.collect('rejected');
select tests.become('deactivated');
select tests.collect('deactivated');
select tests.become('anon');
select tests.collect('anon');
select tests.become('owner_step1');
select tests.collect('owner_step1');
select tests.become('admin');
select tests.collect('admin');
select tests.become('admin_step1');
select tests.collect('admin_step1');
reset role;

-- ---------------------------------------------------------------------------------------
-- A. Reading: BUILD_PHASES 4.8, table by table
-- ---------------------------------------------------------------------------------------

-- One line per table: the row of the matrix it belongs to, and what the owner, an
-- employee, a dentist and the accountant read of it.
create table tests.matrix (
  tbl text primary key,
  matrix_row text not null,
  owner text not null,
  employee text not null,
  dentist text not null,
  accountant text not null
);
insert into tests.matrix values
  -- "Jobs, basic data": owner all; employee started and correction, not archived; dentist
  -- own clinic; accountant no.
  ('jobs', 'Jobs, basic data', 'all', 'some', 'some', 'none'),
  ('deliveries', 'Jobs, basic data', 'all', 'none', 'some', 'none'),
  -- The names of the kinds of work, also of one that is no longer offered: an old job
  -- still shows what it is.
  ('work_types', 'Jobs, basic data', 'all', 'all', 'all', 'none'),
  ('clinics', 'Jobs, basic data', 'all', 'none', 'some', 'none'),
  ('dentists', 'Jobs, basic data', 'all', 'none', 'some', 'none'),
  -- "Patient data": owner all; employee no; dentist own clinic; accountant no.
  ('job_patient_data', 'Patient data', 'all', 'none', 'some', 'none'),
  -- "Stages, notes, assignments": owner all; employee active jobs; dentist no (the name of
  -- the stage only, which is a column of jobs); accountant no.
  ('job_stages', 'Stages, notes, assignments', 'all', 'some', 'none', 'none'),
  ('stage_assignments', 'Stages, notes, assignments', 'all', 'some', 'none', 'none'),
  ('job_events', 'Stages, notes, assignments', 'all', 'some', 'none', 'none'),
  ('note_phrases', 'Stages, notes, assignments', 'all', 'some', 'none', 'none'),
  ('prototype_reviews', 'Stages, notes, assignments', 'all', 'none', 'some', 'none'),
  -- "Clinic files": owner all; employee NO; dentist own clinic, shared only; accountant no.
  ('job_files', 'Clinic files', 'all', 'none', 'some', 'none'),
  ('job_file_versions', 'Clinic files', 'all', 'none', 'some', 'none'),
  -- "Internal files and comments": owner all; employee active jobs; dentist NO; accountant no.
  ('internal_files', 'Internal files and comments', 'all', 'some', 'none', 'none'),
  ('internal_comments', 'Internal files and comments', 'all', 'some', 'none', 'none'),
  ('job_lab_instructions', 'Internal files and comments', 'all', 'some', 'none', 'none'),
  -- The fixture has one instruction, on a job in production: the employee's part is all of it.
  ('correction_instructions', 'Internal files and comments', 'all', 'all', 'none', 'none'),
  -- "External comments": owner all; employee NO; dentist own clinic; accountant no.
  ('external_comments', 'External comments', 'all', 'none', 'some', 'none'),
  ('job_inquiry_messages', 'External comments', 'all', 'none', 'some', 'none'),
  ('correction_requests', 'External comments', 'all', 'none', 'some', 'none'),
  -- "Materials, LOTs, stock": owner all; employee yes, without cost or supplier; dentist
  -- no; accountant no.
  ('materials', 'Materials, LOTs, stock', 'all', 'all', 'none', 'none'),
  ('material_lots', 'Materials, LOTs, stock', 'all', 'all', 'none', 'none'),
  -- Narrower than the matrix asks: an employee reads their own entries and those of jobs
  -- in production, not the whole history of the stock.
  ('inventory_transactions', 'Materials, LOTs, stock', 'all', 'some', 'none', 'none'),
  -- "Prices, payments, costs, salaries": owner all; everybody else NO.
  ('lot_costs', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('material_purchases', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('purchase_documents', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  -- Phase 11: price lists, the price of a job, external costs, payments and what they pay.
  ('clinic_prices', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('job_financials', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('external_costs', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('payments', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  ('payment_allocations', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  -- Phase 14: salaries, working time and what was paid out.
  ('salary_records', 'Prices, payments, costs', 'all', 'none', 'none', 'none'),
  -- "Invoices": owner all; employee NO; dentist own clinic, if enabled (Phase 12: not
  -- enabled, so no); accountant read only, and only an invoice whose PDF has arrived.
  ('invoices', 'Invoices', 'all', 'none', 'none', 'some'),
  -- Phase 12: the lines of an invoice made here are the owner's (everybody else has the
  -- PDF), and so are the laboratory's details for an invoice. A dentist reads a clinic's
  -- invoices through two functions, never the tables, and only when the owner allows it.
  ('invoice_items', 'Invoices', 'all', 'none', 'none', 'none'),
  ('invoice_settings', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  -- A clinic's purchase order for an invoice: the owner sees that it was made; the
  -- dentists make and read it through two functions, never the table.
  ('purchase_orders', 'Invoices', 'all', 'none', 'none', 'none'),
  -- Logos (20270120100000): the laboratory's for its invoices, a clinic's for its
  -- purchase orders. The owner all; a dentist the own clinic's.
  ('logos', 'Invoices', 'all', 'none', 'some', 'none'),
  -- An obračun (the jobs of one patient, before they are invoiced or paid) and its jobs:
  -- the owner's; the dentists read their clinic's through a function, never the tables;
  -- the accountant and the employees nothing.
  ('statements', 'Invoices', 'all', 'none', 'none', 'none'),
  ('statement_jobs', 'Invoices', 'all', 'none', 'none', 'none'),
  -- Invoices sent by e-mail (20270119100000): the addresses the owner saved and the record
  -- of what was sent where. The owner's alone, the accountant included.
  ('invoice_email_addresses', 'Invoices', 'all', 'none', 'none', 'none'),
  ('invoice_emails', 'Invoices', 'all', 'none', 'none', 'none'),
  ('invoice_email_items', 'Invoices', 'all', 'none', 'none', 'none'),
  -- "Users, audit log, settings": owner all; everybody else no. Of the accounts, everybody
  -- reads one row, their own ("nothing except its own status").
  -- The owner reads every account but the platform's administrators, and every
  -- invitation but one that makes an owner (20270122110000).
  ('profiles', 'Users, audit log, settings', 'some', 'some', 'some', 'some'),
  ('invitations', 'Users, audit log, settings', 'some', 'none', 'none', 'none'),
  ('audit_log', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  ('settings', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  -- The log of backups (Phase 10): the owner; nobody else has a use for it.
  ('backup_runs', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  -- How long each category is kept (Phase 10): the owner's decision and nobody else's.
  ('retention_settings', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  -- The counter of sign-in attempts (Phase 10): the server alone. Nobody reads it, the
  -- owner included.
  ('login_attempts', 'Users, audit log, settings', 'closed', 'closed', 'closed', 'closed'),
  ('production_templates', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  ('template_stages', 'Users, audit log, settings', 'all', 'none', 'none', 'none'),
  -- Personal: each person reads their own rows and nobody else's, the owner included.
  ('notifications', 'Personal: own rows only', 'some', 'some', 'some', 'none'),
  ('comment_reads', 'Personal: own rows only', 'some', 'some', 'some', 'none'),
  -- Laboratories (20270123100000), which BUILD_PHASES 4.8 does not know: the people of a
  -- laboratory read their own laboratory, a dentist the laboratories the clinic works
  -- with. Which clinic works with which laboratory: the laboratory's owner and the
  -- clinic's dentists. With one laboratory "their own" is all there is.
  ('laboratories', 'Laboratories', 'all', 'all', 'all', 'all'),
  ('laboratory_clinics', 'Laboratories', 'all', 'none', 'some', 'none'),
  -- The database's own bookkeeping: closed to everybody, read only inside functions.
  ('counters', 'Internal bookkeeping', 'closed', 'closed', 'closed', 'closed'),
  ('deadline_notices', 'Internal bookkeeping', 'closed', 'closed', 'closed', 'closed');

-- The system administrator is in no row of BUILD_PHASES 4.8: accounts, clinics, their
-- dentists and invitations, whole, and nothing of a laboratory's work. A table nobody
-- may ask is closed to it as to everybody.
alter table tests.matrix add column admin text;
update tests.matrix
set admin = case
  when tbl in ('profiles', 'clinics', 'dentists', 'invitations') then 'all'
  -- The platform's own lists: which laboratories there are and who works with whom.
  when tbl in ('laboratories', 'laboratory_clinics') then 'all'
  -- Its own, as everybody's: an invitation of its was accepted.
  when tbl = 'notifications' then 'some'
  when owner = 'closed' then 'closed'
  else 'none'
end
where true;

select set_eq(
  'select tbl from tests.totals',
  'select tbl from tests.matrix',
  'every table of the application has a line in the matrix, and the matrix names no other'
);

select set_eq(
  $$select tbl, class from tests.seen where who = 'admin'$$,
  'select tbl, admin from tests.matrix',
  'the administrator reads accounts, clinics, dentists, invitations, the laboratories with their clinics and its own notifications, and nothing else'
);

select set_eq(
  $$select tbl, class from tests.seen where who = 'owner'$$,
  'select tbl, owner from tests.matrix',
  'owner reads what the matrix says'
);
select set_eq(
  $$select tbl, class from tests.seen where who = 'employee'$$,
  'select tbl, employee from tests.matrix',
  'employee reads what the matrix says'
);
select set_eq(
  $$select tbl, class from tests.seen where who = 'dentist'$$,
  'select tbl, dentist from tests.matrix',
  'dentist reads what the matrix says'
);
select set_eq(
  $$select tbl, class from tests.seen where who = 'accountant'$$,
  'select tbl, accountant from tests.matrix',
  'accountant reads what the matrix says'
);

-- "An account that is pending, rejected or deactivated can read nothing except its own
-- status. This is checked in the policies, not only at login."
select set_eq(
  $$select who, tbl, class from tests.seen
    where who in ('pending', 'rejected', 'deactivated', 'owner_step1', 'admin_step1')
      and class not in ('none', 'closed')$$,
  $$values ('pending', 'profiles', 'some'), ('rejected', 'profiles', 'some'),
           ('deactivated', 'profiles', 'some'), ('owner_step1', 'profiles', 'some'),
           ('admin_step1', 'profiles', 'some')$$,
  'an account that is not in use, and the owner and the administrator before the second step, read nothing except their own account'
);
select is(
  (select count(*) from tests.seen where who = 'anon' and class <> 'closed'), 0::bigint,
  'nobody signed in: every table is closed'
);

-- "Its own account" is exactly one row, the caller's.
create function tests.own_profile_only() returns boolean
language sql
as $$ select count(*) = 1 and bool_and(id = (select auth.uid())) from public.profiles $$;

create table tests.own (who text, ok boolean);
grant all on tests.own to authenticated;
select tests.become('employee');
insert into tests.own select 'employee', tests.own_profile_only();
select tests.become('dentist');
insert into tests.own select 'dentist', tests.own_profile_only();
select tests.become('accountant');
insert into tests.own select 'accountant', tests.own_profile_only();
select tests.become('pending');
insert into tests.own select 'pending', tests.own_profile_only();
select tests.become('rejected');
insert into tests.own select 'rejected', tests.own_profile_only();
select tests.become('deactivated');
insert into tests.own select 'deactivated', tests.own_profile_only();
select tests.become('owner_step1');
insert into tests.own select 'owner_step1', tests.own_profile_only();
select tests.become('admin_step1');
insert into tests.own select 'admin_step1', tests.own_profile_only();
reset role;
select is(
  (select count(*) from tests.own where ok), 8::bigint,
  'everybody but the owner and the administrator reads exactly one account: their own'
);

-- ---------------------------------------------------------------------------------------
-- B. Writing a table directly
-- ---------------------------------------------------------------------------------------

-- State changes go through functions (BUILD_PHASES 4.1). What can still be written
-- directly is listed here, all of it: the owner's catalogues and switches, and for
-- everybody their own name and phone and the "read" mark of their own notifications.
select set_eq(
  $$select who, tbl, what from tests.wrote where what <> ''$$,
  $$values
    ('owner', 'clinics', 'insert update(address,email,is_active,kind,name,oib,phone)'),
    ('owner', 'dentists', 'insert update(email,full_name,is_active,phone)'),
    ('owner', 'work_types', 'insert update(is_active,name)'),
    ('owner', 'note_phrases', 'insert update(body,is_active)'),
    ('owner', 'production_templates', 'update(is_active)'),
    ('owner', 'materials', 'update(is_active,needs_review)'),
    ('owner', 'material_lots', 'update(needs_review)'),
    ('owner', 'settings', 'update(value)'),
    ('owner', 'profiles', 'update(full_name,phone)'),
    ('owner', 'notifications', 'update(read_at)'),
    ('employee', 'profiles', 'update(full_name,phone)'),
    ('employee', 'notifications', 'update(read_at)'),
    ('dentist', 'profiles', 'update(full_name,phone)'),
    ('dentist', 'notifications', 'update(read_at)'),
    ('accountant', 'profiles', 'update(full_name,phone)'),
    -- The administrator adds a clinic for a dentist's account to belong to; changing one
    -- stays the owner's.
    ('admin', 'clinics', 'insert'),
    ('admin', 'profiles', 'update(full_name,phone)'),
    ('admin', 'notifications', 'update(read_at)')$$,
  'direct writes: exactly the listed ones, and none for an account that is not in use'
);

-- The same, from the catalog: what is granted at all.
select is(
  (select count(*) from information_schema.role_table_grants
   where table_schema = 'public' and grantee in ('anon', 'PUBLIC')),
  0::bigint, 'no table is granted to a visitor who is not signed in'
);
select is(
  (select count(*) from information_schema.column_privileges
   where table_schema = 'public' and grantee in ('anon', 'PUBLIC')),
  0::bigint, 'and no column either'
);
select is_empty(
  $$select table_name::text, privilege_type::text
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee = 'authenticated' and privilege_type <> 'SELECT'$$,
  'signed-in accounts are granted no whole-table write on any table'
);
select set_eq(
  $$select c.table_name::text, c.privilege_type::text,
           string_agg(c.column_name::text, ',' order by c.column_name::text)
    from information_schema.column_privileges c
    where c.table_schema = 'public' and c.grantee = 'authenticated'
      and c.privilege_type <> 'SELECT'
    group by 1, 2$$,
  $$values
    ('clinics', 'INSERT', 'address,email,kind,name,oib,phone'),
    ('clinics', 'UPDATE', 'address,email,is_active,kind,name,oib,phone'),
    ('dentists', 'INSERT', 'clinic_id,email,full_name,phone'),
    ('dentists', 'UPDATE', 'email,full_name,is_active,phone'),
    ('material_lots', 'UPDATE', 'needs_review'),
    ('materials', 'UPDATE', 'is_active,needs_review'),
    ('note_phrases', 'INSERT', 'body'),
    ('note_phrases', 'UPDATE', 'body,is_active'),
    ('notifications', 'UPDATE', 'read_at'),
    ('production_templates', 'UPDATE', 'is_active'),
    ('profiles', 'UPDATE', 'full_name,phone'),
    ('settings', 'UPDATE', 'value'),
    ('work_types', 'INSERT', 'name'),
    ('work_types', 'UPDATE', 'is_active,name')$$,
  'the columns a signed-in account may write are exactly the listed ones'
);
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0::bigint, 'Row Level Security is on for every table'
);
select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('v', 'm', 'f')),
  0::bigint, 'there is no view: a view would read past Row Level Security'
);
select is(
  (select count(*) from pg_policies
   where schemaname = 'public' and not (roles = array['authenticated']::name[])),
  0::bigint, 'every policy is written for signed-in accounts only'
);

-- ---------------------------------------------------------------------------------------
-- C. Functions
-- ---------------------------------------------------------------------------------------

-- One line per function: who gets past its door when it is called with an id that names
-- nothing. 'role': the function looks at the caller's role first and refuses everybody
-- else. 'row': the function has no such door; it answers by what the caller may read, and
-- is tried again below with real ids.
create table tests.doors (fn text primary key, opens_for text not null, door text not null);
insert into tests.doors
select fn, 'owner', 'role'
from unnest(array[
  'accept_inquiry', 'add_stage_material', 'adjust_stock', 'approve_dentist', 'approve_prototype',
  'archive_job', 'backup_status', 'cancel_invoice', 'delete_expired_job_files',
  'delete_expired_patient_data', 'retention_jobs', 'retention_overview', 'set_retention_period', 'cancel_purchase_document', 'create_invitation', 'create_job',
  'duplicate_template', 'finish_invoice', 'finish_purchase_document', 'mark_delivered',
  'mark_prototype_ready', 'owner_dashboard', 'record_export', 'owner_jobs', 'reassign_stage', 'reject_dentist',
  'reject_inquiry', 'renew_invitation', 'request_correction', 'request_inquiry_info',
  'resolve_correction', 'restore_job', 'reverse_inventory_transaction', 'revoke_invitation',
  'run_deadline_check', 'save_job_stages', 'save_template', 'set_deadline_warning_days',
  'set_delivery_status', 'set_file_shared', 'set_final_version', 'set_lot_cost',
  'set_user_active', 'start_invoice', 'start_purchase_document', 'update_invoice', 'update_job',
  'update_lot', 'update_material',
  -- Phase 11: money is the owner's alone, to write and to read.
  'save_clinic_prices', 'set_job_price', 'add_external_cost', 'cancel_external_cost',
  'record_payment', 'allocate_credit', 'reverse_payment', 'set_payment_invoice',
  'job_finance', 'job_payments', 'clinic_finance', 'clinic_open_jobs', 'clinic_payments',
  'finance_overview', 'finance_clinics', 'cash_without_invoice', 'jobs_without_price',
  -- Phase 12: making, cancelling and reading invoices and their money.
  'set_invoice_settings', 'create_invoice', 'invoice_document',
  -- The obračun: made, changed, cancelled and read by the owner.
  'create_statement', 'add_statement_jobs', 'remove_statement_job', 'cancel_statement',
  'statement_candidates', 'owner_statements', 'statement_detail',
  -- Invoices by e-mail: the saved addresses, a message recorded and marked, its history.
  'save_invoice_email_address', 'remove_invoice_email_address', 'start_invoice_email',
  'finish_invoice_email', 'fail_invoice_email', 'invoice_email_history',
  'void_invoice', 'job_invoices', 'invoice_payment_states', 'overdue_invoices',
  'set_clinic_invoice_sharing',
  -- Phase 14: salaries and the monthly result.
  'salary_month', 'save_salary_month', 'monthly_results'
]) as fn;
insert into tests.doors values
  -- An employee completes a stage, writes to the laboratory, adds its own files, and adds a
  -- material or a LOT that is missing (D23).
  ('complete_stage', 'owner,employee', 'role'),
  ('create_material', 'owner,employee', 'role'),
  ('receive_material', 'owner,employee', 'role'),
  ('send_internal_comment', 'owner,employee', 'role'),
  ('start_internal_file', 'owner,employee', 'role'),
  -- A dentist writes to the laboratory and adds files to an open inquiry or correction.
  ('send_external_comment', 'owner,dentist', 'role'),
  ('start_file_upload', 'owner,dentist', 'role'),
  ('finish_file_upload', 'owner,dentist', 'role'),
  ('cancel_file_upload', 'owner,dentist', 'role'),
  -- Only an employee takes a stage; the owner assigns instead.
  ('take_stage', 'employee', 'role'),
  ('take_over_stage', 'employee', 'role'),
  -- Only a dentist sends, corrects and answers an inquiry.
  ('submit_inquiry', 'dentist', 'role'),
  ('update_inquiry', 'dentist', 'role'),
  ('answer_inquiry_info', 'dentist', 'role'),
  -- Only a dentist reads the invoices of the clinic (and nothing while sharing is off).
  ('clinic_invoices', 'dentist', 'role'),
  -- and what the own clinic owes, job by job (the owner's words of 2026-12-29).
  ('clinic_debt', 'dentist', 'role'),
  ('clinic_invoice_file', 'dentist', 'role'),
  -- and makes the clinic's purchase order for an invoice, and reads it back.
  -- and the clinic's own obračuni.
  ('clinic_statements', 'dentist', 'role'),
  ('create_clinic_order', 'dentist', 'role'),
  ('clinic_order_document', 'dentist', 'role'),
  -- A logo: the owner's call is about the laboratory's, a dentist's about the clinic's.
  ('start_logo', 'owner,dentist', 'role'),
  ('finish_logo', 'owner,dentist', 'role'),
  ('remove_logo', 'owner,dentist', 'role'),
  ('current_logo', 'owner,dentist', 'role'),
  -- The server's own key only (invitations and the first owner).
  ('bootstrap_owner', '', 'role'),
  -- `npm run setup:admin`: the server's key alone, like the first owner.
  ('bootstrap_admin', '', 'role'),
  ('get_invitation', '', 'role'),
  ('redeem_invitation', '', 'role'),
  -- The backup script reports a run with the same key (Phase 10: a scheduled job).
  ('record_backup_run', '', 'role'),
  -- The sign-in form's limit (Phase 10): counted by the server for a visitor who is not
  -- signed in yet.
  ('login_wait', '', 'role'),
  ('record_login_attempt', '', 'role'),
  -- and the demo seed makes the view-only account of the demo with it.
  ('make_demo_viewer', '', 'role'),
  -- Whether the request can write: asked by the application after the demo's sign-in.
  ('request_is_read_only', 'owner,employee,dentist,accountant', 'role'),
  -- No door of their own: tried with real ids below.
  ('job_names', 'owner,employee,dentist,accountant', 'row'),
  ('production_staff', 'owner,employee,dentist,accountant', 'row'),
  ('external_conversations', 'owner,employee,dentist,accountant', 'row'),
  ('job_material_costs', 'owner,employee,dentist,accountant', 'row'),
  ('job_history_for_dentist', 'owner,employee,dentist,accountant', 'row'),
  ('my_activity', 'owner,employee,dentist,accountant', 'row'),
  ('invoice_clinics', 'owner,employee,dentist,accountant', 'row'),
  ('mark_external_comments_read', 'owner,employee,dentist,accountant', 'row'),
  ('mark_internal_comments_read', 'owner,employee,dentist,accountant', 'row'),
  ('finish_internal_file', 'owner,employee,dentist,accountant', 'row'),
  ('cancel_internal_file', 'owner,employee,dentist,accountant', 'row');

select set_eq(
  'select fn from tests.calls',
  'select fn from tests.doors',
  'every function of the application has a line here, and the list names no other'
);
select is(
  (select count(*) from (select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                         where n.nspname = 'public' group by proname having count(*) > 1) twice),
  0::bigint, 'no function has two forms: each name is one door'
);

select set_eq(
  $$select c.fn,
           coalesce(string_agg(c.who, ',' order by w.position)
                    filter (where c.outcome <> 'refused'), '')
    from tests.called c join tests.who w on w.label = c.who
    where c.who in ('owner', 'employee', 'dentist', 'accountant')
    group by c.fn$$,
  'select fn, opens_for from tests.doors',
  'each function lets in exactly the roles listed'
);

select is_empty(
  $$select c.who, c.fn, c.outcome from tests.called c
    join tests.doors d on d.fn = c.fn and d.door = 'role'
    where c.who in ('pending', 'rejected', 'deactivated', 'owner_step1', 'admin_step1')
      and c.outcome <> 'refused'$$,
  'an account that is not in use, and the owner and the administrator before the second step, are refused by every function that has a door'
);
-- The administrator: the six functions of accounts, and no other door of the application.
-- (And, like every active account, the question whether its own request is read-only.)
select set_eq(
  $$select c.fn from tests.called c
    join tests.doors d on d.fn = c.fn and d.door = 'role'
    where c.who = 'admin' and c.outcome <> 'refused'$$,
  $$values ('approve_dentist'), ('reject_dentist'), ('set_user_active'),
           ('create_invitation'), ('renew_invitation'), ('revoke_invitation'),
           ('request_is_read_only')$$,
  'the administrator gets past the doors of the six functions of accounts, and of no other'
);
select is(
  (select count(*) from tests.called where who = 'anon' and outcome <> 'refused'), 0::bigint,
  'nobody signed in: every function refuses'
);

-- The functions without a door of their own, and the ones whose answer depends on what is
-- sent, called with what is really there. Listed is everybody who gets something; everybody
-- else is refused, is told "not found", or gets an empty answer.
select set_eq(
  $$select fn, who, outcome from tests.real_called
    where outcome not in ('refused', 'rows:0')
      and outcome not like 'error:%\_not\_found'$$,
  $$values
    -- Names of clinics and dentists for the jobs in production: employees only (the owner
    -- reads the tables themselves). Four of the eight jobs are in production.
    ('job_names: every job', 'employee', 'rows:4'),
    -- Who works in the laboratory: the laboratory only, never a dentist (D5).
    ('production_staff', 'owner', 'rows:3'),
    ('production_staff', 'employee', 'rows:3'),
    -- Conversations with clinics: the owner both, the dentist the clinic's own, no employee.
    ('external_conversations', 'owner', 'rows:2'),
    ('external_conversations', 'dentist', 'rows:1'),
    -- What a job's materials cost: the owner only (D2).
    ('job_material_costs: the job that used material', 'owner', 'rows:1'),
    -- The history without the laboratory's names: the dentist of that clinic only.
    ('job_history_for_dentist: a job of clinic A', 'dentist', 'rows:3'),
    -- One's own finished stages.
    ('my_activity', 'owner', 'rows:3'),
    ('my_activity', 'employee', 'rows:1'),
    -- The clinics on the invoices: the owner and the accountant.
    ('invoice_clinics', 'owner', 'rows:2'),
    ('invoice_clinics', 'accountant', 'rows:2'),
    -- A read mark only on a conversation one may read.
    ('mark_external_comments_read: a job of clinic A', 'owner', 'rows:1'),
    ('mark_external_comments_read: a job of clinic A', 'dentist', 'rows:1'),
    ('mark_internal_comments_read: a job in production', 'owner', 'rows:1'),
    ('mark_internal_comments_read: a job in production', 'employee', 'rows:1'),
    -- The laboratory's own files: the laboratory only. (Its bytes have not arrived, so the
    -- two who are let in are told so.)
    ('finish_internal_file: a file that has not arrived', 'owner', 'error:upload_incomplete'),
    ('finish_internal_file: a file that has not arrived', 'employee', 'error:upload_incomplete'),
    ('cancel_internal_file: an employee''s file that has not arrived (1 = it is gone)', 'owner', 'rows:1'),
    ('cancel_internal_file: an employee''s file that has not arrived (1 = it is gone)', 'employee', 'rows:1'),
    -- A price and a supplier are the owner's to give, and the owner must give them; an
    -- employee adds a LOT that is missing without either (D2, D23).
    ('receive_material: with a price and a supplier', 'owner', 'rows:1'),
    ('receive_material: without a price or a supplier', 'owner', 'error:supplier_required'),
    ('receive_material: without a price or a supplier', 'employee', 'rows:1'),
    -- A dentist decides for the own clinic and names no source; the owner entering a
    -- dentist's decision must name one (D15).
    ('approve_prototype: no source, the review of clinic A', 'dentist', 'rows:1'),
    ('approve_prototype: no source, the review of clinic A', 'owner', 'error:source_required'),
    ('approve_prototype: no source, the review of clinic B', 'owner', 'error:source_required'),
    ('approve_prototype: by phone, the review of clinic A', 'owner', 'rows:1'),
    ('request_correction: no source, a job of clinic A', 'dentist', 'rows:1'),
    ('request_correction: no source, a job of clinic A', 'owner', 'error:source_required'),
    ('request_correction: no source, a job of clinic B', 'owner', 'error:source_required')$$,
  'with real ids: each function answers only the roles the matrix allows'
);
select set_eq(
  'select distinct fn from tests.real_called',
  'select fn from tests.real_calls',
  'every real call was made'
);

select set_eq(
  $$select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (has_function_privilege('anon', p.oid, 'execute')
           or has_function_privilege('public', p.oid, 'execute'))$$,
  $$values ('before_request')$$,
  'no function may be called without signing in, but the one the Data API calls before every request'
);
-- That one does nothing for anybody here: no identity of the audit is a view-only account.
select is(
  (select string_agg(w.label, ',' order by w.position)
   from tests.who w
   where tests.read_only_after_request(w.label)),
  null, 'before_request leaves the request of every identity of the audit writable'
);
-- BUILD_PHASES 3.1: the secret key is for account administration only.
select set_eq(
  $$select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'execute')$$,
  $$values ('bootstrap_owner'), ('bootstrap_admin'), ('get_invitation'), ('redeem_invitation'),
    ('record_backup_run'), ('login_wait'), ('record_login_attempt'), ('make_demo_viewer'),
    ('before_request')$$,
  'the server''s own key may call the functions of invitations, of the first owner and of an administrator, report a backup, count sign-in attempts and make the demo''s view-only account (and, like every request, the Data API''s first call): no other'
);
select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not coalesce(p.proconfig::text like '%search_path=%', false)),
  0::bigint, 'every function that runs with the owner''s rights has a fixed search path'
);

-- ---------------------------------------------------------------------------------------
-- D. Buckets (BUILD_PHASES 4.7)
-- ---------------------------------------------------------------------------------------

select set_eq(
  'select id::text, public from storage.buckets',
  $$values ('clinic-files', false), ('internal-files', false), ('documents', false),
           ('logos', false)$$,
  'four buckets, all private'
);

select set_eq(
  $$select who, bucket, class from tests.buckets_seen where class <> 'none'$$,
  $$values
    ('owner', 'clinic-files', 'all'),
    ('owner', 'internal-files', 'all'),
    ('owner', 'documents', 'all'),
    ('employee', 'internal-files', 'some'),
    ('dentist', 'clinic-files', 'some'),
    -- A clinic is shown its own invoices unless the owner switches that off (2026-12-29).
    ('dentist', 'documents', 'some'),
    ('accountant', 'documents', 'some'),
    -- Logos: the owner all, a dentist the own clinic's.
    ('owner', 'logos', 'all'),
    ('dentist', 'logos', 'some')$$,
  'stored files: the owner all; an employee the laboratory''s own files of jobs in production; a dentist the shared files, the invoices and the logo of the clinic; the accountant the invoices; nobody else anything'
);
select is(
  (select count(*) from tests.buckets_seen where wrote <> ''), 0::bigint,
  'nobody writes, replaces or deletes a stored object except where a pending upload of their own points'
);
select set_eq(
  -- Policies that let something through. The restrictive ones only take away (the demo's
  -- view-only account, 20270118100000: 350_demo_viewer).
  $$select cmd::text from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and permissive = 'PERMISSIVE'$$,
  $$values ('INSERT'), ('SELECT'), ('DELETE')$$,
  'stored objects have policies for adding and reading, and one for deleting (a file whose retention period has passed: 230_retention); none for replacing'
);

select * from finish();
rollback;
