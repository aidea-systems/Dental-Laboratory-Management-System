-- Laboratories: the structure and the wall between laboratories (part 1,
-- 20270123100000), the views through which every function reads (part 2,
-- 20270124100000), each laboratory's own numbers, settings and names (part 3,
-- 20270125100000), and the one door that makes a laboratory (part 4, 20270126100000;
-- what the administrator does with it is in 380_system_admin).
--
-- The first half is the database as it stands: one laboratory, and everything that names
-- none belongs to it. For the second half the test makes a second laboratory by hand,
-- which nothing in the application can do yet, and looks at what the first one's rows
-- mean to its people: nothing to read, directly or through a function, and nothing to
-- write, by any road.
--
-- Every function, with every id of another laboratory, is the permission audit's
-- section E (900). The second laboratory of this file is still made by hand: the test is
-- about what its people reach, not about how it came to be.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(151);

-- ---------------------------------------------------------------------------------------
-- Helpers (rolled back at the end)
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

-- Nobody is signed in: the server's own work, or a login being made.
create function tests.nobody() returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'none', true);
end
$$;

-- As a function would write that forgot to look through the views: with its owner's
-- rights, past Row Level Security, on behalf of the person who is signed in. Nothing in
-- the database does this; it is how the test reaches the wall under the functions.
create function tests.inside_as(p_user uuid) returns void
language plpgsql
as $$
begin
  perform tests.login_as(p_user);
  perform set_config('role', 'none', true);
end
$$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- A short account id: 'a1' is 00000000-0000-0000-0000-0000000000a1.
create function tests.u(p_short text) returns uuid
language sql immutable
as $$ select ('00000000-0000-0000-0000-0000000000' || p_short)::uuid $$;

-- What a statement fails with; null when it does not fail. A broken link is named by
-- its rule, everything else by its code and its word.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
declare
  v_rule text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics v_rule = constraint_name;
  return case when sqlstate = '23503' then '23503 ' || v_rule else sqlstate || ' ' || sqlerrm end;
end
$$;

-- How many rows a write of the caller's changed; 0 also when it was refused.
create function tests.changed(p_sql text) returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute format('with done as (%s returning 1) select count(*) from done', p_sql)
  into v_count;
  return v_count;
exception when others then
  return 0;
end
$$;

-- The tables of a laboratory's work: each row of each is one laboratory's.
create table tests.walled (tbl text primary key);
grant select on tests.walled to authenticated;
insert into tests.walled values
  ('work_types'), ('production_templates'), ('template_stages'), ('note_phrases'),
  ('settings'), ('invoice_settings'), ('retention_settings'), ('clinic_prices'),
  ('materials'), ('material_lots'), ('lot_costs'), ('material_purchases'),
  ('purchase_documents'), ('inventory_transactions'),
  ('jobs'), ('job_patient_data'), ('job_lab_instructions'), ('job_stages'), ('job_events'),
  ('job_work_types'),
  ('job_files'), ('job_file_versions'), ('job_financials'), ('job_inquiry_messages'),
  ('external_comments'), ('internal_comments'), ('internal_files'),
  ('correction_requests'), ('correction_instructions'), ('prototype_reviews'),
  ('deliveries'), ('deadline_notices'), ('external_costs'), ('stage_assignments'),
  ('payments'), ('payment_allocations'), ('statements'), ('statement_jobs'),
  ('invoices'), ('invoice_items'), ('purchase_orders'), ('declarations'),
  ('invoice_emails'), ('invoice_email_items'), ('invoice_email_addresses'),
  ('salary_records');

-- How many rows of each of those tables the caller can read. A table the caller may not
-- ask at all counts as nothing read.
create function tests.sees() returns table (tbl text, n bigint)
language plpgsql
as $$
declare
  r record;
begin
  for r in select w.tbl from tests.walled w order by 1 loop
    tbl := r.tbl;
    begin
      execute format('select count(*) from public.%I', r.tbl) into n;
    exception when insufficient_privilege then
      n := 0;
    end;
    return next;
  end loop;
end
$$;

-- The same, of the rows of one laboratory.
create function tests.sees_of(p_laboratory uuid) returns bigint
language plpgsql
as $$
declare
  r record;
  v_one bigint;
  v_all bigint := 0;
begin
  for r in select w.tbl from tests.walled w order by 1 loop
    begin
      execute format('select count(*) from public.%I where laboratory_id = $1', r.tbl)
      into v_one using p_laboratory;
    exception when insufficient_privilege then
      v_one := 0;
    end;
    v_all := v_all + v_one;
  end loop;
  return v_all;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 1. The structure, as the catalogue has it
-- ---------------------------------------------------------------------------------------

select is(
  (select count(*) from public.laboratories), 1::bigint,
  'the migration leaves one laboratory: the one everything so far belongs to'
);
insert into tests.ids (label, id) select 'lab_a', l.id from public.laboratories l;

select set_eq(
  $$select c.relname::text
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'laboratory_id'
      and a.attnotnull and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname <> 'laboratory_clinics'$$,
  'select tbl from tests.walled',
  'each of the 46 tables of a laboratory''s work says, on every row, whose it is'
);
select set_eq(
  $$select c.relname::text from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in (select tbl from tests.walled)$$,
  $$values ('audit_log'), ('backup_runs'), ('clinics'), ('comment_reads'),
           ('connection_attempts'), ('connection_codes'), ('counters'),
           ('dentists'), ('invitations'), ('laboratories'), ('laboratory_clinics'),
           ('login_attempts'), ('logos'), ('notifications'), ('profiles')$$,
  'every other table is named here as shared: a new table must be one or the other'
);
select is_empty(
  $$select w.tbl from tests.walled w
    where not exists (
      select 1 from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      where c.relnamespace = 'public'::regnamespace and c.relname = w.tbl
        and t.tgname = 'laboratory_wall' and t.tgenabled = 'O'
        -- A row trigger, before the write, on insert, delete and update.
        and (t.tgtype & 31) = 31
    )$$,
  'each has the wall as a trigger on every kind of write, which also runs inside functions'
);
select is_empty(
  $$select w.tbl from tests.walled w
    where not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = w.tbl
        and p.policyname = w.tbl || '_laboratory_wall'
        and p.permissive = 'RESTRICTIVE' and p.cmd = 'ALL' and p.roles = '{authenticated}'
    )$$,
  'and as a policy that only takes away, on every kind of direct access'
);
-- A trigger's arguments are kept as one text, each followed by a zero byte, which
-- encode() writes as \000.
select is_empty(
  $$select con.conname::text
    from pg_constraint con
    join pg_class child on child.oid = con.conrelid
    join pg_class parent on parent.oid = con.confrelid
    cross join lateral unnest(con.conkey, con.confkey) as k (attnum, fattnum)
    join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
    join pg_attribute fa on fa.attrelid = con.confrelid and fa.attnum = k.fattnum
    where con.contype = 'f' and con.connamespace = 'public'::regnamespace
      and fa.attname = 'id'
      and child.relname in (select tbl from tests.walled)
      and parent.relname in (select tbl from tests.walled)
      and not exists (
        select 1 from pg_trigger t
        where t.tgrelid = con.conrelid and t.tgname = 'laboratory_wall_links'
          and t.tgenabled = 'O'
          -- A row trigger, before the write, on insert and update.
          and (t.tgtype & 23) = 23
          and a.attnum = any (t.tgattr)
          and position(
            '\000' || a.attname || '\000' || parent.relname || '\000'
            in '\000' || encode(t.tgargs, 'escape')
          ) > 0
      )$$,
  'every link between two of them is watched: both ends are the same laboratory''s'
);
select is(
  (select count(*) from (
     select 1 from pg_constraint con
     join pg_class a on a.oid = con.conrelid
     join pg_class b on b.oid = con.confrelid
     cross join lateral unnest(con.conkey) as k (attnum)
     where con.contype = 'f' and con.connamespace = 'public'::regnamespace
       and a.relname in (select tbl from tests.walled)
       and b.relname in (select tbl from tests.walled)
     group by con.conrelid, con.confrelid, k.attnum
     having count(*) > 1
   ) twice),
  0::bigint,
  'and no link is there twice, which would make the joins of the Data API ambiguous'
);
select set_eq(
  $$select conrelid::regclass::text from pg_constraint where conname like '%\_clinic\_connected'$$,
  $$values ('jobs'), ('clinic_prices'), ('payments'), ('statements'), ('invoices')$$,
  'a job, a price, a payment, an obračun and an invoice can name only a clinic that is connected to the laboratory'
);
select is(
  (select count(*) from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.table_name in ('laboratories', 'laboratory_clinics')
     and g.grantee in ('anon', 'authenticated') and g.privilege_type <> 'SELECT'),
  0::bigint,
  'nobody has a right to write either new table: a laboratory is added by a migration alone'
);
select is(
  (select count(*) from pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relname in ('laboratories', 'laboratory_clinics') and c.relrowsecurity),
  2::bigint, 'both have Row Level Security on'
);

-- Part 4: one door makes a laboratory, and one more names a laboratory in a parameter.
select set_eq(
  $$select p.proname::text from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~* 'insert\s+into\s+public\.laboratories\M'$$,
  $$values ('create_laboratory')$$,
  'one function adds a laboratory: the administrator''s'
);
select is_empty(
  $$select g.grantee::text, g.privilege_type::text
    from information_schema.role_table_grants g
    where g.table_schema = 'public' and g.table_name = 'laboratories'
      and g.grantee in ('anon', 'authenticated', 'public')
      and g.privilege_type <> 'SELECT'$$,
  'and nobody who signs in can write the table of laboratories directly'
);
select set_eq(
  $$select p.proname::text
    from pg_proc p, unnest(p.proargnames[1:p.pronargs]) as a (name)
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and a.name ~ 'laborator'$$,
  $$values ('create_invitation'), ('rename_laboratory'), ('unlock_laboratory')$$,
  'nothing names a laboratory in a parameter but the administrator''s invitation, the renaming and the unlocking: whose a row is comes from the account'
);

select is_empty(
  $$select p.proname::text from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~* 'insert\s+into\s+public\.audit_log\M'
      and pg_get_functiondef(p.oid) !~* 'insert\s+into\s+public\.audit_log\s*\([^)]*laboratory_id'$$,
  'whatever writes the audit log says whose laboratory the entry is'
);

-- Part 3: whatever must not repeat, must not repeat within a laboratory.
select is_empty(
  $$select t.relname::text, i.relname::text
    from pg_index x
    join pg_class t on t.oid = x.indrelid
    join pg_class i on i.oid = x.indexrelid
    where x.indisunique and not x.indisprimary
      and t.relnamespace = 'public'::regnamespace
      and t.relname in (select w.tbl from tests.walled w)
      -- It names the laboratory,
      and not exists (
        select 1 from pg_attribute a
        where a.attrelid = t.oid and a.attname = 'laboratory_id' and a.attnum = any (x.indkey)
      )
      -- or a row of the laboratory that it hangs on (a job's stages, a material's LOTs),
      and not exists (
        select 1 from pg_constraint f
        join pg_class p on p.oid = f.confrelid
        where f.contype = 'f' and f.conrelid = t.oid
          and exists (select 1 from unnest(f.conkey) as k (attnum) where k.attnum = any (x.indkey))
          and p.relname in (select w.tbl from tests.walled w)
      )
      -- or it is one of these:
      and (t.relname, i.relname) not in (
        -- a job's own id, beside its clinic (what the files of a job point at);
        ('jobs', 'jobs_id_clinic_key'),
        -- a stored object's path is made of ids, and the buckets are everybody's;
        ('internal_files', 'internal_files_storage_path_key'),
        ('invoices', 'invoices_storage_path_key'),
        ('job_file_versions', 'job_file_versions_path_key'),
        ('purchase_documents', 'purchase_documents_storage_path_key'),
        -- a clinic's purchase orders are numbered in the clinic's own series;
        ('purchase_orders', 'purchase_orders_clinic_id_number_key'),
        -- one request per person and key, one record per employee and month: the
        -- person is a laboratory's or a clinic's.
        ('correction_requests', 'correction_requests_key'),
        ('salary_records', 'salary_records_one_per_month')
      )$$,
  'every rule of "only one" on a laboratory''s table names the laboratory or a row of it: a name, a number or a request key is taken within a laboratory, never in the whole platform'
);
select is(
  (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'counters_key_key'),
  'UNIQUE NULLS NOT DISTINCT (laboratory_id, key)',
  'a series of numbers is a laboratory''s (or nobody''s: a clinic''s own purchase orders)'
);

-- Part 2: the views the functions read through.
select set_eq(
  $$select c.relname::text from pg_class c
    where c.relnamespace = 'private'::regnamespace and c.relkind = 'v'$$,
  $$select w.tbl from tests.walled w
    union all values ('clinics'), ('dentists'), ('profiles'), ('invitations'), ('logos')$$,
  'every table of a laboratory''s work has its view in private, five shared tables have one, and there is no other'
);
select is_empty(
  $$select t.relname
    from pg_class t
    join pg_class v on v.relnamespace = 'private'::regnamespace and v.relkind = 'v'
      and v.relname = t.relname
    where t.relnamespace = 'public'::regnamespace and t.relkind = 'r'
      and (select array_agg(a.attname || ' ' || a.atttypid::regtype order by a.attnum)
           from pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped)
          is distinct from
          (select array_agg(a.attname || ' ' || a.atttypid::regtype order by a.attnum)
           from pg_attribute a where a.attrelid = v.oid and a.attnum > 0)$$,
  'each view has exactly the columns of its table, in their order: a migration that adds a column makes the view again'
);
alter table public.note_phrases add column probe text;
select private.make_laboratory_view('note_phrases');
select is(
  (select count(*) from pg_attribute a
   where a.attrelid = 'private.note_phrases'::regclass and a.attname = 'probe'),
  1::bigint, 'private.make_laboratory_view brings a view up to date with its table'
);
select is_empty(
  $$select c.relname, r.rolname
    from pg_class c
    cross join pg_roles r
    where c.relnamespace = 'private'::regnamespace and c.relkind = 'v'
      and r.rolname in ('anon', 'authenticated', 'service_role')
      and has_table_privilege(r.oid, c.oid, 'select, insert, update, delete')$$,
  'nobody has a right to a view: only a function that runs with its owner''s rights reads one'
);
select set_eq(
  $$select p.proname::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prosecdef
      and p.proname not like 'laboratory\_from\_%'
      and p.prosrc ~* (
        '\m(from|join|update|using)\s+(only\s+)?public\.('
        || (select string_agg(x.tbl, '|') from (
              select w.tbl from tests.walled w
              union all
              select unnest(array['clinics', 'dentists', 'profiles', 'invitations', 'logos'])
            ) x)
        || ')\M')$$,
  $$values
    -- Who the caller is: asked on every request, about the caller's own row.
    ('active_role'), ('current_clinic_id'), ('current_dentist_id'), ('current_laboratory_id'),
    ('is_view_only'), ('keep_viewer_login'), ('handle_user_email_change'),
    -- The wall's own (and laboratory_from_..., which takes the laboratory of the row a new
    -- row hangs on).
    ('dentist_account_of_my_clinics'),
    -- Who is told: the owners of the job's laboratory, whoever acts.
    ('notify_owners'), ('notify_owners_about_job'), ('notify_about_job'), ('notify_every_owner'),
           ('notify_admins'),
    -- Part 5. Who is told when a clinic and a laboratory connect or part: the other
    -- side, which the one who acts may not read yet, or any more.
    ('notify_clinic'), ('notify_laboratory'),
    -- A clinic that comes to stand on its own loses the links a laboratory made into it,
    -- whichever laboratory made them.
    ('free_clinic')$$,
  'a function that runs with its owner''s rights reads, changes and removes a laboratory''s rows through the views; the few that do not are named here, each with its reason'
);
select is_empty(
  $$select p.proname::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and not p.prosecdef
      and p.prosrc ~* '\m(from|join|update|using)\s+(only\s+)?private\.[a-z_]+\M\s*(?!\()'
      and exists (
        select 1 from pg_class v
        where v.relnamespace = 'private'::regnamespace and v.relkind = 'v'
          and p.prosrc ~* ('\m(from|join|update|using)\s+(only\s+)?private\.' || v.relname || '\M')
      )$$,
  'a function that runs with its caller''s rights names no view: its caller has no right to one, and reads under Row Level Security'
);

-- ---------------------------------------------------------------------------------------
-- 2. One laboratory: whatever names none belongs to it
-- ---------------------------------------------------------------------------------------

-- a1 owner, a2 employee, a3 accountant, a4 the dentist of clinic c1, a5 the dentist of
-- clinic c2, a7 the administrator, a8 an account that waits. b1 and b2, the people of the
-- second laboratory, are made when there is one.
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Prvi"}'),
  (tests.u('a2'), 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Prvi"}'),
  (tests.u('a3'), 'racunovodstvo@lab.test', '{"full_name": "Računovodstvo Prvo"}'),
  (tests.u('a4'), 'doktor.jedan@lab.test', '{"full_name": "Doktor Jedan"}'),
  (tests.u('a5'), 'doktor.dva@lab.test', '{"full_name": "Doktor Dva"}'),
  (tests.u('a7'), 'admin@lab.test', '{"full_name": "Administrator Sustava"}'),
  (tests.u('a8'), 'ceka@lab.test', '{"full_name": "Čeka Odobrenje"}');

update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a2');
update public.profiles set role = 'accountant', status = 'active' where id = tests.u('a3');
update public.profiles set status = 'active' where id in (tests.u('a4'), tests.u('a5'));
update public.profiles set role = 'admin', status = 'active' where id = tests.u('a7');

select is(
  (select count(*) from public.profiles p
   where p.id in (tests.u('a1'), tests.u('a2'), tests.u('a3'))
     and p.laboratory_id = tests.id('lab_a')),
  3::bigint,
  'an account that becomes an owner, an employee or an accountant belongs to the one laboratory'
);
select is(
  (select count(*) from public.profiles p
   where p.id in (tests.u('a4'), tests.u('a5'), tests.u('a7'), tests.u('a8'))
     and p.laboratory_id is null),
  4::bigint, 'a dentist, the administrator and an account that waits belong to none'
);
update public.profiles set laboratory_id = tests.id('lab_a') where id = tests.u('a4');
select is(
  (select p.laboratory_id from public.profiles p where p.id = tests.u('a4')), null,
  'and a dentist cannot be given one'
);

insert into public.clinics (id, name) values
  (tests.u('c1'), 'Ordinacija Jedan'),
  (tests.u('c2'), 'Ordinacija Dva');
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  (tests.u('d1'), tests.u('c1'), 'Doktor Jedan', tests.u('a4')),
  (tests.u('d2'), tests.u('c2'), 'Doktor Dva', tests.u('a5'));
select is(
  (select count(*) from public.laboratory_clinics lc
   where lc.laboratory_id = tests.id('lab_a')
     and lc.clinic_id in (tests.u('c1'), tests.u('c2')) and lc.disconnected_at is null),
  2::bigint, 'a new clinic works with the one laboratory from the start'
);

insert into public.work_types (id, name, is_active) values (tests.u('e1'), 'Krunica prva', true);
insert into public.production_templates (id, name, is_active) values
  (tests.u('f1'), 'Dvije faze prve', true);
insert into public.template_stages (template_id, sequence, name, kind) values
  (tests.u('f1'), 1, 'Priprema', 'production'),
  (tests.u('f1'), 2, 'Završna obrada', 'production');
insert into public.materials (id, name, unit) values (tests.u('91'), 'Cirkonij prvi', 'g');

-- The owner's work, through the application's own functions.
select tests.login_as(tests.u('a1'));

insert into public.note_phrases (body) values ('Gotovo bez primjedbi.');
select public.save_clinic_prices(
  c.id, jsonb_build_array(jsonb_build_object('work_type_id', tests.u('e1'), 'price', '100'))
)
from public.clinics c;
select public.receive_material(
  tests.u('91'), 'LOT-PRVI', 10, p_supplier => 'Dobavljač Primjer', p_purchase_date => current_date, p_unit_price => 5
);

insert into tests.ids (label, id)
select 'job_a', public.create_job(
  tests.u('c1'), tests.u('d1'), tests.u('e1'), tests.u('f1'),
  p_lab_instruction => 'Pazi na boju.', p_patient_name => 'Ana Primjer'
);
insert into tests.ids (label, id)
select 'job_a2', public.create_job(
  tests.u('c2'), tests.u('d2'), tests.u('e1'), tests.u('f1'), p_patient_name => 'Ivo Primjer'
);
insert into tests.ids (label, id)
select 'stage_a', s.id from public.job_stages s
where s.job_id = tests.id('job_a') and s.sequence = 1;
-- A stage nobody has taken: taking it would be a write.
insert into tests.ids (label, id)
select 'stage_a2', s.id from public.job_stages s
where s.job_id = tests.id('job_a2') and s.sequence = 1;

select public.send_internal_comment(tests.id('job_a'), 'Interna poruka.');
select public.send_external_comment(tests.id('job_a'), 'Poruka doktoru.');
select public.add_external_cost(tests.id('job_a'), 'Vanjska usluga', 10);
select public.record_payment(
  tests.u('c1'), 20, 'bank_transfer', current_date, '[]'::jsonb, gen_random_uuid()
);
select public.create_statement(array[tests.id('job_a')], gen_random_uuid());
select public.save_invoice_email_address('racuni@knjigovodstvo.test');
select public.record_payment(
  tests.u('c2'), 5, 'bank_transfer', current_date, '[]'::jsonb,
  '99999999-9999-4999-8999-999999999999'
);
select public.create_invitation(
  'novi.zaposlenik@lab.test', 'employee', 'Novi Zaposlenik', repeat('a', 64)
);
select public.start_logo(1000);

select tests.login_as(tests.u('a2'));
select public.take_stage(tests.id('stage_a'));
reset role;

select is(
  (select count(*) from tests.sees() s where s.n > 0) >= 25, true,
  'the first laboratory''s work now fills 25 of the tables or more'
);
select is(
  tests.sees_of(tests.id('lab_a')), (select sum(s.n)::bigint from tests.sees() s),
  'and every row of it carries the laboratory, though no function was told about one'
);
create table tests.filled as select s.tbl, s.n from tests.sees() s where s.n > 0;
grant select on tests.filled to authenticated;

select is(
  (select count(*) from public.audit_log a
   where a.entity_type in (select w.tbl from tests.walled w) and a.laboratory_id is null),
  0::bigint, 'every entry of the audit log about a laboratory''s work says whose it is'
);
select is(
  (select count(*) from public.audit_log a
   where a.actor_id in (tests.u('a1'), tests.u('a2')) and a.laboratory_id is null),
  0::bigint, 'and so does every entry of what its people did'
);
select is(
  (select i.laboratory_id from public.invitations i where i.email = 'novi.zaposlenik@lab.test'),
  tests.id('lab_a'), 'an invitation is for the laboratory of the owner who made it'
);
select is(
  (select l.laboratory_id from public.logos l where l.clinic_id is null),
  tests.id('lab_a'), 'the laboratory''s logo is that laboratory''s'
);

select tests.login_as(tests.u('a1'));
select set_eq(
  'select s.tbl from tests.sees() s where s.n > 0',
  $$select f.tbl from tests.filled f where f.tbl <> 'deadline_notices'$$,
  'the owner reads the own laboratory''s tables as before'
);
select set_eq(
  'select p.id from public.profiles p',
  $$select tests.u(x) from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a8']) x$$,
  'and the accounts as before: the laboratory''s people, the dentists, the one that waits; not the administrator'
);
select is(
  (select count(*) from public.laboratories), 1::bigint, 'the owner reads the own laboratory'
);

select tests.login_as(tests.u('a2'));
select is(
  (select count(*) from public.laboratories), 1::bigint, 'an employee reads the own laboratory'
);
select is(
  (select count(*) from public.laboratory_clinics), 0::bigint,
  'and not which clinics it works with'
);
select tests.login_as(tests.u('a8'));
select is(
  (select count(*) from public.laboratories) + (select count(*) from public.laboratory_clinics),
  0::bigint, 'an account that waits reads neither'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- 3. A second laboratory. Nothing is guessed any more
-- ---------------------------------------------------------------------------------------

insert into public.laboratories (id, name) values (tests.u('b0'), 'Laboratorij Drugi');
insert into tests.ids (label, id) values ('lab_b', tests.u('b0'));
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('b1'), 'vlasnik.drugi@lab.test', '{"full_name": "Vlasnik Drugi"}'),
  (tests.u('b2'), 'zaposlenik.drugi@lab.test', '{"full_name": "Zaposlenik Drugi"}');

select throws_ok(
  $$update public.profiles set role = 'owner', status = 'active' where id = tests.u('b1')$$,
  'P0001', 'laboratory_required',
  'with two laboratories an account cannot become an owner without one being named'
);
update public.profiles set role = 'owner', status = 'active', laboratory_id = tests.u('b0')
  where id = tests.u('b1');
update public.profiles set role = 'employee', status = 'active', laboratory_id = tests.u('b0')
  where id = tests.u('b2');
select throws_ok(
  format(
    'update public.profiles set laboratory_id = %L where id = %L',
    tests.id('lab_a'), tests.u('b1')
  ),
  'P0001', 'laboratory_fixed', 'and nobody moves from one laboratory to another'
);
select throws_ok(
  $$insert into public.work_types (name) values ('Rad bez laboratorija')$$,
  'P0001', 'laboratory_required', 'a row of work that would belong to no laboratory is refused'
);
select throws_ok(
  format(
    'update public.jobs set laboratory_id = %L where id = %L', tests.u('b0'), tests.id('job_a')
  ),
  'P0001', 'laboratory_fixed', 'a row never changes its laboratory, whoever asks'
);
insert into public.deadline_notices (job_id, kind, deadline, laboratory_id)
values (tests.id('job_a'), 'overdue', current_date, tests.u('b0'));
select is(
  (select n.laboratory_id from public.deadline_notices n where n.job_id = tests.id('job_a')),
  tests.id('lab_a'),
  'a row that hangs on a job is of the job''s laboratory, whatever it was sent with'
);

select is(
  (select count(*) from public.counters c where c.laboratory_id = tests.u('b0') and c.key = 'job')
  + (select count(*) from public.invoice_settings s where s.laboratory_id = tests.u('b0'))
  + (select count(*) from public.retention_settings s where s.laboratory_id = tests.u('b0')),
  4::bigint,
  'a laboratory starts with rows of its own: a series of job numbers, details for invoices, two retention periods'
);
select tests.inside_as(tests.u('a1'));
select is(
  tests.code($$insert into public.laboratories (name) values ('Laboratorij Treći')$$),
  '42501 other_laboratory', 'and somebody of one laboratory cannot make another, by any road'
);
select tests.login_as(tests.u('a8'));
reset role;

insert into public.clinics (id, name) values (tests.u('c3'), 'Ordinacija Ničija');
select is(
  (select count(*) from public.laboratory_clinics lc where lc.clinic_id = tests.u('c3')),
  0::bigint, 'a clinic added by nobody of a laboratory is connected to none'
);

-- The second laboratory's owner adds a clinic, a work type and (by hand, for the test) a
-- template; clinic c2 works with both laboratories.
select tests.login_as(tests.u('b1'));
insert into public.clinics (name) values ('Ordinacija Drugog');
insert into public.work_types (name) values ('Krunica druga');
reset role;
insert into tests.ids (label, id)
select 'clinic_b', c.id from public.clinics c where c.name = 'Ordinacija Drugog';
insert into tests.ids (label, id)
select 'work_b', w.id from public.work_types w where w.name = 'Krunica druga';
select is(
  (select lc.laboratory_id from public.laboratory_clinics lc
   where lc.clinic_id = tests.id('clinic_b')),
  tests.u('b0'), 'a clinic an owner adds is connected to that owner''s laboratory'
);
select is(
  (select w.laboratory_id from public.work_types w where w.id = tests.id('work_b')),
  tests.u('b0'), 'and what an owner writes directly is the own laboratory''s'
);
insert into public.production_templates (id, name, is_active, laboratory_id) values
  (tests.u('f2'), 'Jedna faza druga', true, tests.u('b0'));
insert into public.template_stages (template_id, sequence, name, kind) values
  (tests.u('f2'), 1, 'Jedina', 'production');
insert into public.laboratory_clinics (laboratory_id, clinic_id) values
  (tests.u('b0'), tests.u('c2'));

-- ---------------------------------------------------------------------------------------
-- 4. Reading: the first laboratory's rows are not there for the second
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('b1'));
select is(
  tests.sees_of(tests.id('lab_a')), 0::bigint,
  'the owner of the second laboratory reads no row of the first one''s work, in any of the 46 tables'
);
select set_eq(
  'select s.tbl from tests.sees() s where s.n > 0',
  $$values ('work_types'), ('production_templates'), ('template_stages'),
           ('invoice_settings'), ('retention_settings')$$,
  'only what is the second laboratory''s own'
);
select set_eq(
  'select p.id from public.profiles p',
  $$select tests.u(x) from unnest(array['b1', 'b2', 'a5']) x$$,
  'of accounts: the own people and the dentist of a clinic the laboratory works with'
);
select set_eq(
  'select c.name from public.clinics c',
  $$values ('Ordinacija Dva'), ('Ordinacija Drugog')$$,
  'of clinics: those the laboratory works with'
);
select set_eq(
  'select d.id from public.dentists d', $$values (tests.u('d2'))$$, 'and their dentists'
);
select set_eq(
  'select l.id from public.laboratories l', $$values (tests.u('b0'))$$,
  'of laboratories: the own'
);
select is(
  (select count(*) from public.laboratory_clinics lc where lc.laboratory_id <> tests.u('b0')),
  0::bigint, 'no connection of another laboratory'
);
select is(
  (select count(*) from public.invitations), 0::bigint, 'no invitation of another laboratory'
);
select is(
  (select count(*) from public.logos), 0::bigint, 'no logo of another laboratory'
);
select is(
  (select count(*) from public.audit_log a where a.laboratory_id is distinct from tests.u('b0')),
  0::bigint, 'and of the audit log only the own laboratory''s entries'
);
select is(
  (select count(*) from public.audit_log) > 0, true, 'which are there: its clinic and its work type'
);
select lives_ok(
  $$select public.record_export('jobs', '{"rows": 1}'::jsonb)$$,
  'an export of the second laboratory leaves its trace'
);
select is(
  (select a.laboratory_id from public.audit_log a
   where a.action = 'export.jobs' and a.actor_id = tests.u('b1')),
  tests.u('b0'), 'which is that laboratory''s, so its owner reads it'
);

select tests.login_as(tests.u('b2'));
select is(
  tests.sees_of(tests.id('lab_a')), 0::bigint,
  'an employee of the second laboratory reads no row of the first, jobs in production included'
);

select tests.login_as(tests.u('a1'));
select is(
  tests.sees_of(tests.u('b0')), 0::bigint,
  'the first laboratory''s owner reads no row of the second one''s work'
);
select set_eq(
  'select p.id from public.profiles p',
  $$select tests.u(x) from unnest(array['a1', 'a2', 'a3', 'a4', 'a5']) x$$,
  'nor its people; and the account that waits is nobody''s now, so no owner reads it'
);
select set_eq(
  'select c.name from public.clinics c',
  $$values ('Ordinacija Jedan'), ('Ordinacija Dva')$$,
  'nor a clinic that works only with the other laboratory, or with none'
);
select set_eq(
  'select l.id from public.laboratories l', $$values (tests.id('lab_a'))$$,
  'nor the other laboratory itself'
);
select is(
  (select count(*) from public.audit_log a where a.laboratory_id is distinct from tests.id('lab_a')),
  0::bigint, 'nor an entry of its audit log'
);
select is(
  (select count(*) from public.audit_log a where a.action = 'export.jobs'),
  0::bigint, 'the trace of its export among them'
);

-- The administrator: every laboratory and every connection, and nothing of the work.
select tests.login_as(tests.u('a7'));
select is(
  (select count(*) from public.laboratories), 2::bigint,
  'the administrator reads every laboratory'
);
select is(
  (select count(*) from public.laboratory_clinics), 4::bigint, 'and every connection'
);
select is(
  (select count(*) from public.profiles where id = tests.u('a8')), 1::bigint,
  'and the account that waits'
);
select is(
  (select coalesce(sum(s.n), 0)::bigint from tests.sees() s), 0::bigint,
  'and still nothing of any laboratory''s work'
);

-- A clinic: its own laboratories, and only their work types.
select tests.login_as(tests.u('a4'));
select set_eq(
  'select l.id from public.laboratories l', $$values (tests.id('lab_a'))$$,
  'a dentist reads the laboratory the clinic works with'
);
select set_eq(
  'select w.name from public.work_types w', $$values ('Krunica prva')$$,
  'and its work types, not another laboratory''s'
);
select is(
  (select count(*) from public.laboratory_clinics), 1::bigint, 'and the clinic''s own connection'
);
select tests.login_as(tests.u('a5'));
select is(
  (select count(*) from public.laboratories), 2::bigint,
  'the dentist of a clinic that works with two laboratories reads both'
);
select set_eq(
  'select w.name from public.work_types w', $$values ('Krunica prva'), ('Krunica druga')$$,
  'and the work types of both'
);

-- ---------------------------------------------------------------------------------------
-- 5. Writing: by no road into another laboratory's rows
-- ---------------------------------------------------------------------------------------

-- Directly: the row is not there.
select tests.login_as(tests.u('b1'));
select is(
  tests.changed(format(
    $$update public.work_types set name = 'Preuzeto' where id = %L$$, tests.u('e1')
  )),
  0::bigint, 'the second owner''s direct write to the first laboratory''s work type changes nothing'
);
select is(
  tests.changed(format(
    $$update public.clinics set name = 'Preuzeta' where id = %L$$, tests.u('c1')
  )),
  0::bigint, 'nor to a clinic the laboratory does not work with'
);

-- Through the functions, which read past Row Level Security: they read through the views
-- of the caller's laboratory, so the row is not there for them either.
select is(
  tests.code(format(
    'select public.update_job(%L, %L, %L, p_priority => %L, p_patient_name => %L)',
    tests.id('job_a'), tests.u('d1'), tests.u('e1'), 'normal', 'Netko Drugi'
  )),
  'P0001 job_not_found', 'for the second owner a job of the first laboratory is not there to change'
);
select is(
  tests.code(format('select public.set_job_price(%L, 1)', tests.id('job_a'))),
  'P0001 job_not_found', 'nor to give a price'
);
select is(
  tests.code(format(
    $$select public.add_external_cost(%L, 'Tuđi trošak', 5)$$, tests.id('job_a')
  )),
  'P0001 job_not_found', 'nor to add a cost to'
);
select is(
  tests.code(format(
    $$select public.send_internal_comment(%L, 'Tuđa poruka.')$$, tests.id('job_a')
  )),
  'P0001 job_not_found', 'nor to write into its conversation'
);
select is(
  tests.code(format(
    $$select public.receive_material(
        %L, 'LOT-TUDJI', 1, p_supplier => 'Dobavljač Primjer', p_unit_price => 5,
        p_purchase_date => current_date)$$,
    tests.u('91')
  )),
  'P0001 material_not_found', 'nor is its material there to receive a LOT of'
);
select is(
  tests.code(format(
    $$select public.record_payment(%L, 5, 'bank_transfer', current_date, '[]'::jsonb, gen_random_uuid())$$,
    tests.u('c1')
  )),
  'P0001 clinic_not_found',
  'nor is a clinic the laboratory does not work with there to record a payment of'
);
select is(
  tests.code(format(
    'select public.create_job(%L, %L, %L, %L, p_patient_name => %L)',
    tests.u('c1'), tests.u('d1'), tests.id('work_b'), tests.u('f2'), 'Netko Treći'
  )),
  'P0001 clinic_not_found', 'nor to open a job for'
);
select is(
  tests.code(format(
    'select public.create_job(%L, %L, %L, %L, p_patient_name => %L)',
    tests.u('c2'), tests.u('d2'), tests.u('e1'), tests.u('f2'), 'Netko Treći'
  )),
  'P0001 work_type_not_found',
  'nor, for a clinic it does work with, is the other laboratory''s work type there for a job'
);
select is(
  tests.code(format(
    'select public.create_statement(array[%L]::uuid[], gen_random_uuid())', tests.id('job_a2')
  )),
  'P0001 job_not_found',
  'nor the other laboratory''s job of that clinic, to put on an obračun of its own'
);
select is(
  tests.code(format(
    'select public.save_clinic_prices(%L, %L)',
    tests.id('clinic_b'),
    jsonb_build_array(jsonb_build_object('work_type_id', tests.u('e1'), 'price', '1'))
  )),
  'P0001 work_type_not_found',
  'nor the other laboratory''s work type, to price for a clinic of its own'
);

select tests.login_as(tests.u('b2'));
select is(
  tests.code(format('select public.take_stage(%L)', tests.id('stage_a2'))),
  'P0001 stage_not_found', 'for an employee of the second laboratory a free stage of the first is not there to take'
);
-- Before part 2 this one answered with the name of whoever had the stage.
select is(
  tests.code(format('select public.take_stage(%L)', tests.id('stage_a'))),
  'P0001 stage_not_found', 'nor a stage somebody has: the function does not say who'
);

-- Under the functions: the wall. It is reached only by a function that forgot the views.
select tests.inside_as(tests.u('b1'));
select is(
  tests.code(format(
    $$update public.jobs set priority = 'urgent' where id = %L$$, tests.id('job_a')
  )),
  '42501 other_laboratory',
  'under the functions the wall stands: on behalf of the second owner no row of the first laboratory is changed'
);
select is(
  tests.code(format('delete from public.deadline_notices where job_id = %L', tests.id('job_a'))),
  '42501 other_laboratory', 'nor removed'
);
select is(
  tests.code(format(
    $$insert into public.deadline_notices (job_id, kind, deadline)
      values (%L, 'approaching', current_date)$$,
    tests.id('job_a')
  )),
  '42501 other_laboratory', 'nor is a row added under one'
);
select is(
  tests.code(format(
    'insert into public.clinic_prices (clinic_id, work_type_id, price) values (%L, %L, 1)',
    tests.id('clinic_b'), tests.u('e1')
  )),
  '42501 other_laboratory', 'nor does a row of its own point at one'
);
select is(
  tests.code(format(
    'insert into public.clinic_prices (clinic_id, work_type_id, price) values (%L, %L, 1)',
    tests.u('c1'), tests.id('work_b')
  )),
  '23503 clinic_prices_clinic_connected', 'nor name a clinic the laboratory does not work with'
);
reset role;
select is(
  (select d.patient_name from public.job_patient_data d where d.job_id = tests.id('job_a')),
  'Ana Primjer', 'after all that the job''s patient is who it was'
);
select is(
  (select f.price from public.job_financials f where f.job_id = tests.id('job_a')),
  100::numeric, 'its price is what it was'
);
select is(
  (select s.status::text || ' ' || coalesce(s.assignee_id::text, 'nobody')
   from public.job_stages s where s.id = tests.id('stage_a2')),
  'available nobody', 'and the stage is still free'
);
-- Plus one: the notice the test itself added above, by hand.
select is(
  tests.sees_of(tests.id('lab_a')), (select sum(f.n)::bigint + 1 from tests.filled f),
  'the first laboratory''s rows are exactly what they were'
);

-- ---------------------------------------------------------------------------------------
-- 6. And each laboratory goes on working
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('b1'));
select lives_ok(
  format(
    'insert into tests.ids (label, id) select %L, public.create_job(%L, %L, %L, %L, p_patient_name => %L)',
    'job_b', tests.u('c2'), tests.u('d2'), tests.id('work_b'), tests.u('f2'), 'Eva Primjer'
  ),
  'the second owner opens a job for a clinic both laboratories work with'
);
select is(
  (select count(*) from public.jobs), 1::bigint, 'and reads that one job'
);
select lives_ok(
  $$select public.create_invitation(
      'drugi.zaposlenik@lab.test', 'employee', 'Drugi Zaposlenik', repeat('b', 64))$$,
  'and invites an employee'
);
select is(
  (select count(*) from public.invitations), 1::bigint, 'and reads that one invitation'
);
select lives_ok('select public.start_logo(1000)', 'and starts a logo of its own');

-- Its own numbers, names and settings (part 3).
select is(
  (select j.number from public.jobs j where j.id = tests.id('job_b')), 'JOB-0001',
  'the second laboratory''s first job has the first number of its own series, as the first laboratory''s first job has of its'
);
select lives_ok(
  $$insert into public.work_types (name) values ('Krunica prva')$$,
  'a name the other laboratory uses is free'
);
select is(
  tests.code($$insert into public.work_types (name) values ('KRUNICA PRVA ')$$),
  '23505 duplicate key value violates unique constraint "work_types_name_key"',
  'and taken within the own laboratory, whatever its capitals'
);
select lives_ok('select public.set_deadline_warning_days(5)', 'it sets its own days of warning');
select lives_ok(
  $$select public.save_invoice_email_address('racuni@knjigovodstvo.test')$$,
  'saves an address for invoices that the other laboratory has saved too'
);
select lives_ok(
  $$select public.set_invoice_settings(
      'Laboratorij Drugi d.o.o.', 'Druga ulica 2, Split', '12345678903', p_number_format => 'R-{n}/{y}')$$,
  'enters its own details for invoices'
);
select lives_ok(
  $$select public.set_retention_period('patient_data', 5)$$, 'and its own retention period'
);
select is(
  public.record_payment(
    tests.u('c2'), 7, 'bank_transfer', current_date, '[]'::jsonb,
    '99999999-9999-4999-8999-999999999999'
  ) is not null,
  true, 'a request key the other laboratory has used makes a payment of its own'
);

select tests.inside_as(tests.u('b1'));
select is(
  private.next_invoice_number(current_date), 'R-1/' || to_char(current_date, 'YYYY'),
  'its invoices are numbered in its own series, in its own shape'
);
select is(
  private.next_statement_number(current_date), 'O-1/' || to_char(current_date, 'YYYY'),
  'and its obračuni from one, though the first laboratory has an O-1 of the same year'
);
select tests.login_as(tests.u('b1'));

-- What the functions give the second owner: the own laboratory's, where the first one
-- has rows of the same kind.
select set_eq(
  'select j.id from public.owner_jobs() j', $$values (tests.id('job_b'))$$,
  'the list of jobs is the own laboratory''s'
);
select is(
  (select count(*) from public.job_finance(tests.id('job_a'))), 0::bigint,
  'the figures of another laboratory''s job are not there'
);
select set_eq(
  'select s.id from public.production_staff() s',
  $$values (tests.u('b1')), (tests.u('b2'))$$,
  'the people of production are the own laboratory''s'
);
select is(
  (select count(*) from public.clinic_open_jobs(tests.u('c2')) o
   where o.job_id = tests.id('job_a2')),
  0::bigint,
  'of a clinic that works with both, the unpaid jobs do not include the other laboratory''s'
);
select set_eq(
  'select m.employee_id from public.salary_month(date_trunc(''month'', current_date)::date) m',
  $$values (tests.u('b2'))$$,
  'the month of salaries lists the own employees'
);

select tests.login_as(tests.u('b2'));
select lives_ok(
  $$select public.create_material('Cirkonij drugi', 'g')$$,
  'an employee of the second laboratory adds a material'
);

reset role;
select is(
  (select j.laboratory_id from public.jobs j where j.id = tests.id('job_b')),
  tests.u('b0'), 'the job is the second laboratory''s'
);
select is(
  (select count(*) from public.job_stages s
   where s.job_id = tests.id('job_b') and s.laboratory_id = tests.u('b0'))
  + (select count(*) from public.job_patient_data d
     where d.job_id = tests.id('job_b') and d.laboratory_id = tests.u('b0'))
  + (select count(*) from public.job_events e
     where e.job_id = tests.id('job_b') and e.laboratory_id is distinct from tests.u('b0')),
  2::bigint, 'and so are its stage, its patient and every entry of its history, taken from the job'
);
select is(
  (select i.laboratory_id from public.invitations i where i.email = 'drugi.zaposlenik@lab.test'),
  tests.u('b0'), 'the invitation is the second laboratory''s'
);
select is(
  (select count(*) from public.logos l where l.clinic_id is null and l.laboratory_id = tests.u('b0')),
  1::bigint, 'and so is the logo'
);

select set_eq(
  $$select n.recipient_id from public.notifications n where n.type = 'material_needs_review'$$,
  $$values (tests.u('b1'))$$,
  'and the owner who is told about it is that laboratory''s, not every owner'
);

-- Nobody is signed in: the server's own work.
select tests.nobody();
insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('b5'), 'drugi.zaposlenik@lab.test', '{"full_name": "Drugi Zaposlenik"}'),
  (tests.u('b6'), 'ceka.drugi@lab.test', '{"full_name": "Čeka Drugi"}');
select set_eq(
  format(
    $$select n.recipient_id from public.notifications n
      where n.type = 'dentist_pending' and n.payload ->> 'profile_id' = %L$$, tests.u('b6')),
  $$select p.id from public.profiles p where p.role = 'admin' and p.status = 'active'$$,
  'with two laboratories a login that waits is no laboratory''s: the administrator is told about it, and no owner'
);
select is(
  public.redeem_invitation(repeat('b', 64), tests.u('b5'))::text, 'employee',
  'the invited employee accepts'
);
select is(
  (select p.laboratory_id from public.profiles p where p.id = tests.u('b5')),
  tests.u('b0'), 'and belongs to the laboratory that invited, not to "the one there is"'
);
select public.record_backup_run(now(), 'failed', p_error => 'proba');
select set_eq(
  $$select n.recipient_id from public.notifications n where n.type = 'backup_failed'$$,
  $$values (tests.u('a1')), (tests.u('b1'))$$,
  'a backup is the whole platform''s: when one fails, every laboratory''s owner is told'
);

select tests.login_as(tests.u('a1'));
select is(
  (select count(*) from public.jobs), 2::bigint,
  'the first owner still reads the first laboratory''s two jobs and no third'
);
select set_eq(
  'select j.id from public.owner_jobs() j',
  $$values (tests.id('job_a')), (tests.id('job_a2'))$$,
  'and is given those two by the list of jobs'
);
select is(
  (select count(*) from public.job_finance(tests.id('job_a'))), 1::bigint,
  'and the figures of its own job'
);
select is(
  (select array[
     (select (s.value #>> '{}') from public.settings s where s.key = 'deadline_warning_days'),
     (select coalesce(s.issuer_name, 'empty') || ' ' || s.number_format from public.invoice_settings s),
     (select coalesce(s.years::text, 'none') from public.retention_settings s where s.category = 'patient_data'),
     (select count(*)::text from public.invoice_email_addresses),
     (select count(*)::text from public.payments p
      where p.request_key = '99999999-9999-4999-8999-999999999999')
   ]),
  array['2', 'empty {n}/{y}', 'none', '1', '1'],
  'its own days of warning, details for invoices, retention period, saved address and payment are what they were, and it reads no other'
);
select tests.inside_as(tests.u('a1'));
select is(
  private.next_statement_number(current_date), 'O-2/' || to_char(current_date, 'YYYY'),
  'and its series go on from where they were'
);
select tests.login_as(tests.u('a1'));
select is(
  (select count(*) from public.clinic_open_jobs(tests.u('c2')) o
   where o.job_id = tests.id('job_a2')),
  1::bigint, 'with its unpaid job of the clinic that works with both'
);
select is(
  (select count(*) from public.invitations), 1::bigint, 'and the first laboratory''s one invitation'
);
select lives_ok(
  format(
    'select public.update_job(%L, %L, %L, p_priority => %L, p_patient_name => %L)',
    tests.id('job_a'), tests.u('d1'), tests.u('e1'), 'urgent', 'Ana Primjer'
  ),
  'and changes its own job as before'
);

-- Nobody is signed in here: it is the link that is refused, not the person.
reset role;
select is(
  tests.code(format(
    'update public.deadline_notices set job_id = %L where job_id = %L',
    tests.id('job_b'), tests.id('job_a')
  )),
  '42501 other_laboratory',
  'a row cannot be moved under a row of another laboratory, whoever asks'
);

-- A dentist of the clinic that works with both reads the clinic's jobs at both.
select tests.login_as(tests.u('a5'));
select set_eq(
  'select j.id from public.jobs j',
  $$values (tests.id('job_a2')), (tests.id('job_b'))$$,
  'one sign-in of a clinic shows its jobs at every laboratory it works with'
);
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('job_a2'))) > 0
  and (select count(*) from public.job_history_for_dentist(tests.id('job_b'))) > 0,
  true, 'and the functions give that dentist the history of both'
);
select lives_ok(
  format(
    'insert into tests.ids (label, id) select %L, public.submit_inquiry(%L, p_patient_name => %L)',
    'inquiry_b', tests.id('work_b'), 'Iva Primjer'
  ),
  'that dentist sends an inquiry for a work type of the second laboratory'
);
select lives_ok(
  format(
    'insert into tests.ids (label, id) select %L, public.submit_inquiry(%L, p_patient_name => %L)',
    'inquiry_a', tests.u('e1'), 'Iva Primjer'
  ),
  'and one for a work type of the first'
);
reset role;
select is(
  (select array[j.laboratory_id::text, j.number] from public.jobs j where j.id = tests.id('inquiry_b')),
  array[tests.u('b0')::text, 'JOB-0002'],
  'an inquiry goes to the laboratory whose work type it names, with a number of that laboratory''s series'
);
select is(
  (select array[j.laboratory_id::text, j.number] from public.jobs j where j.id = tests.id('inquiry_a')),
  array[tests.id('lab_a')::text, 'JOB-0003'],
  'and the other to the other, with a number of its series'
);
select set_eq(
  format(
    $$select n.recipient_id from public.notifications n
      where n.type = 'inquiry_new' and n.job_id = %L$$, tests.id('inquiry_b')),
  $$values (tests.u('b1'))$$,
  'the owner who is told about an inquiry is that laboratory''s'
);

select tests.login_as(tests.u('a4'));
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('job_b'))), 0::bigint,
  'for a dentist of a clinic that works with one laboratory, a job at the other is not there'
);

-- The clinic and the first laboratory part. What they did together stays the clinic's.
reset role;
update public.laboratory_clinics set disconnected_at = now()
where laboratory_id = tests.id('lab_a') and clinic_id = tests.u('c2');
select tests.login_as(tests.u('a5'));
select is(
  (select count(*) from public.laboratories), 2::bigint,
  'after a clinic and a laboratory part, the dentist still reads that laboratory''s name: it is on the jobs that stay'
);
select is(
  (select count(*) from public.work_types w where w.laboratory_id = tests.id('lab_a')) > 0,
  true, 'and the names of its work types, for the same reason'
);
select is(
  (select count(*) from public.job_history_for_dentist(tests.id('job_a2'))) > 0,
  true, 'and still reads the history of the job it did there'
);
select is(
  tests.code(format(
    'select public.submit_inquiry(%L, p_patient_name => %L)', tests.u('e1'), 'Iva Primjer'
  )),
  'P0001 work_type_not_found', 'but cannot send that laboratory a new inquiry'
);

select * from finish();
rollback;
