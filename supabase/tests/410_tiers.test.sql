-- The free tier (20270201100000): a partner laboratory is a laboratory without the paid
-- parts, and unlocking it changes one value.
--
-- The story: the administrator opens "Laboratorij Partner" on the free tier and its
-- owner accepts. The laboratory gets its one template. Its owner cannot invite an
-- employee, make a template, a material, a price list, a payment, an obračun or an
-- invoice, and a job of its has one step. It registers a job with a typed price, takes
-- the step, finishes it; it accepts a clinic's inquiry with a price. The clinic reads
-- the price on the job and owes nothing on its list. Then the administrator unlocks the
-- laboratory: the jobs and the owner stay, everything opens, and what was typed as a
-- price is now owed.
--
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(84);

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

create function tests.login_role(p_role text) returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', p_role, true);
end
$$;

-- Signed in, and writing with the rights of a function that runs as its owner: the way
-- to reach a trigger that no function of the application leads to.
create function tests.inside_as(p_user uuid) returns void
language plpgsql
as $$
begin
  perform tests.login_as(p_user);
  perform set_config('role', 'none', true);
end
$$;

-- A short id: 'a1' is 00000000-0000-0000-0000-0000000000a1.
create function tests.u(p_short text) returns uuid
language sql immutable
as $$ select ('00000000-0000-0000-0000-0000000000' || p_short)::uuid $$;

-- What a statement fails with; null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end
$$;

-- What the database holds, whoever is signed in: one value, read with the test's own
-- rights. The person signed in stays signed in.
create function tests.peek(p_sql text) returns text
language plpgsql security definer
as $$
declare
  v_value text;
begin
  execute p_sql into v_value;
  return v_value;
end
$$;

create function tests.code_of(p_party uuid) returns text
language sql stable security definer
as $$
  select c.code from public.connection_codes c
  where c.laboratory_id = p_party or c.clinic_id = p_party
$$;

create table tests.ids (label text primary key, id uuid not null);
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- ---------------------------------------------------------------------------------------
-- The people: a1 owner and a2 employee of laboratory A (the one the migrations leave,
-- full); a7 the administrator; f1 the owner of the free laboratory; d1 a doctor.
-- ---------------------------------------------------------------------------------------

insert into tests.ids (label, id) select 'lab_a', l.id from public.laboratories l;

insert into auth.users (id, email, raw_user_meta_data) values
  (tests.u('a1'), 'vlasnik@lab.test', '{"full_name": "Vlasnik Prvi"}'),
  (tests.u('a2'), 'zaposlenik@lab.test', '{"full_name": "Zaposlenik Prvi"}'),
  (tests.u('a7'), 'admin@lab.test', '{"full_name": "Administrator Sustava"}');
update public.profiles set role = 'owner', status = 'active' where id = tests.u('a1');
update public.profiles set role = 'employee', status = 'active' where id = tests.u('a2');
update public.profiles set role = 'admin', status = 'active' where id = tests.u('a7');

-- ---------------------------------------------------------------------------------------
-- 1. The tier, and who opens a laboratory on it
-- ---------------------------------------------------------------------------------------

select is(
  (select string_agg(l.tier, ',') from public.laboratories l), 'full',
  'the laboratory there was is a full one'
);
select is(
  (select count(*) from information_schema.column_privileges p
   where p.table_schema = 'public' and p.table_name = 'laboratories' and p.column_name = 'tier'
     and p.grantee in ('anon', 'authenticated', 'public') and p.privilege_type <> 'SELECT'),
  0::bigint, 'nobody who signs in writes a tier'
);

select tests.login_as(tests.u('a1'));
select is(
  tests.code($$select public.create_laboratory('Laboratorij Partner', 'partner@lab.test', 'Vlasnik Partner', repeat('a', 64), p_tier => 'free')$$),
  '42501 not_allowed', 'an owner opens no laboratory, free or full'
);
select tests.login_as(tests.u('a7'));
select is(
  left(tests.code($$select public.create_laboratory('Laboratorij Srebrni', 'srebrni@lab.test', 'Vlasnik Srebrni', repeat('9', 64), p_tier => 'silver')$$), 5),
  '23514', 'a tier that does not exist is refused'
);
select lives_ok(
  $$select public.create_laboratory('Laboratorij Partner', 'partner@lab.test', 'Vlasnik Partner', repeat('a', 64), p_tier => 'free')$$,
  'the administrator opens a laboratory on the free tier, with its owner''s invitation'
);
select lives_ok(
  $$select public.create_laboratory('Laboratorij Puni', 'puni@lab.test', 'Vlasnik Puni', repeat('b', 64))$$,
  'and one without saying a tier'
);
reset role;
insert into tests.ids (label, id)
select 'lab_f', l.id from public.laboratories l where l.name = 'Laboratorij Partner';
insert into tests.ids (label, id)
select 'lab_p', l.id from public.laboratories l where l.name = 'Laboratorij Puni';

select is(
  (select l.tier from public.laboratories l where l.id = tests.id('lab_f')), 'free',
  'the first is free'
);
select is(
  (select l.tier from public.laboratories l where l.id = tests.id('lab_p')), 'full',
  'the second is full: that is what a laboratory is unless it is said otherwise'
);
select is(
  (select string_agg(t.name || '/' || s.sequence || '/' || s.name || '/' || s.kind, ', ')
   from public.production_templates t
   join public.template_stages s on s.template_id = t.id
   where t.laboratory_id = tests.id('lab_f')),
  'Izrada/1/Izrada/production',
  'a free laboratory starts with one template of one step'
);
select is(
  (select count(*) from public.production_templates t where t.laboratory_id = tests.id('lab_p')),
  0::bigint, 'a full one with none: its owner makes them'
);
select is(
  (select i.role::text || '/' || i.laboratory_id::text from public.invitations i
   where i.email = 'partner@lab.test'),
  'owner/' || tests.id('lab_f')::text, 'the invitation makes an owner of the free laboratory'
);

-- Its owner accepts.
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  (tests.u('f1'), 'partner@lab.test', '{"full_name": "Vlasnik Partner"}', '{"onboarding": "invitation"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('a', 64), tests.u('f1')), 'owner'::public.user_role,
  'the invited person accepts and is an owner'
);
reset role;
select is(
  (select p.laboratory_id from public.profiles p where p.id = tests.u('f1')), tests.id('lab_f'),
  'of the free laboratory'
);

-- ---------------------------------------------------------------------------------------
-- 2. What a free laboratory cannot write
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('f1'));
select is(
  tests.code($$select public.create_invitation('radnik.partner@lab.test', 'employee', 'Radnik Partner', repeat('c', 64))$$),
  'P0001 full_tier_required', 'its owner invites no employee'
);
select is(
  tests.code($$select public.create_invitation('knjige.partner@lab.test', 'accountant', 'Knjige Partner', repeat('d', 64))$$),
  'P0001 full_tier_required', 'and no accountant'
);

-- Each paid part begins with a row in one of these. Written as a function would write
-- it, with nothing but the laboratory: the wall of the tier answers before anything else.
select tests.inside_as(tests.u('f1'));
select is(
  (select string_agg(t.tbl || ': ' || tests.code(format('insert into public.%I default values', t.tbl)), '; ' order by t.tbl)
   from unnest(array['materials', 'clinic_prices', 'payments', 'external_costs', 'statements',
                     'invoices', 'invoice_email_addresses', 'salary_records',
                     'declarations']) as t (tbl)),
  'clinic_prices: P0001 full_tier_required; declarations: P0001 full_tier_required; '
  || 'external_costs: P0001 full_tier_required; '
  || 'invoice_email_addresses: P0001 full_tier_required; invoices: P0001 full_tier_required; '
  || 'materials: P0001 full_tier_required; payments: P0001 full_tier_required; '
  || 'salary_records: P0001 full_tier_required; statements: P0001 full_tier_required',
  'no material, price list, payment, external cost, obračun, invoice, saved address, salary or declaration is written for a free laboratory'
);
select is(
  tests.code($$update public.invoice_settings set updated_at = now() where laboratory_id = private.current_laboratory_id()$$),
  'P0001 full_tier_required', 'its details for invoices are not changed'
);
select is(
  tests.code($$insert into public.production_templates (name) values ('Drugi predložak')$$),
  'P0001 full_tier_required', 'it makes no template'
);
select is(
  tests.code($$update public.production_templates set name = 'Drugo ime' where laboratory_id = private.current_laboratory_id()$$),
  'P0001 full_tier_required', 'and changes none: the one it was given stays as it is'
);
select is(
  tests.code($$delete from public.template_stages where laboratory_id = private.current_laboratory_id()$$),
  'P0001 full_tier_required', 'its one step included'
);
select is(
  tests.code($$insert into public.template_stages (template_id, sequence, name)
               select t.id, 2, 'Druga faza' from public.production_templates t
               where t.laboratory_id = private.current_laboratory_id()$$),
  'P0001 full_tier_required', 'to which it adds no second'
);

-- The same rows for a full laboratory are refused for what they lack, never for the tier.
select tests.inside_as(tests.u('a1'));
select is(
  (select count(*) from unnest(array['materials', 'clinic_prices', 'payments', 'external_costs',
                                     'statements', 'invoices', 'invoice_email_addresses',
                                     'salary_records', 'declarations']) as t (tbl)
   where tests.code(format('insert into public.%I default values', t.tbl)) like '%full_tier_required%'),
  0::bigint, 'a full laboratory is not asked about its tier'
);
select lives_ok(
  $$insert into public.production_templates (name) values ('Predložak Prvog')$$,
  'and makes its templates'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- 3. A clinic, a work type, and a job with one step and a typed price
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('a7'));
select lives_ok(
  $$select public.create_clinic('Ordinacija Partnerova', 'clinic', 'doktor.partnerov@lab.test', 'Doktor Partnerov', repeat('e', 64))$$,
  'the administrator opens a clinic with its doctor'
);
reset role;
insert into tests.ids (label, id)
select 'clinic', c.id from public.clinics c where c.name = 'Ordinacija Partnerova';
insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  (tests.u('d1'), 'doktor.partnerov@lab.test', '{"full_name": "Doktor Partnerov"}', '{"onboarding": "invitation"}');
select tests.login_role('service_role');
select is(
  public.redeem_invitation(repeat('e', 64), tests.u('d1')), 'dentist'::public.user_role,
  'the doctor accepts'
);
reset role;
insert into tests.ids (label, id)
select 'dentist', d.id from public.dentists d where d.profile_id = tests.u('d1');

select tests.login_as(tests.u('d1'));
select is(
  (select c.outcome from public.connect_by_code(tests.code_of(tests.id('lab_f'))) c),
  'connected', 'the doctor types the free laboratory''s code: a free laboratory works with clinics as any other'
);

select tests.login_as(tests.u('f1'));
select lives_ok(
  $$insert into public.work_types (name) values ('Krunica partnera')$$,
  'the free laboratory keeps its list of work types'
);
reset role;
insert into tests.ids (label, id)
select 'work', w.id from public.work_types w where w.name = 'Krunica partnera';

select tests.login_as(tests.u('f1'));
select is(
  tests.code(format(
    'select public.create_simple_job(%L, %L, %L, null, p_patient_name => %L)',
    tests.id('clinic'), tests.id('dentist'), tests.id('work'), 'Ivan Primjer')),
  'P0001 price_required', 'a job of a free laboratory is not registered without its price'
);
select is(
  tests.code(format(
    'select public.create_simple_job(%L, %L, %L, 120.005, p_patient_name => %L)',
    tests.id('clinic'), tests.id('dentist'), tests.id('work'), 'Ivan Primjer')),
  'P0001 price_invalid', 'nor with a price that is no amount of money'
);
select is(
  (select count(*) from public.jobs), 0::bigint, 'and a refused price leaves no job behind'
);
select lives_ok(
  format(
    'select public.create_simple_job(%L, %L, %L, 120.00, p_patient_name => %L)',
    tests.id('clinic'), tests.id('dentist'), tests.id('work'), 'Ivan Primjer'),
  'with a price it is registered'
);
reset role;
insert into tests.ids (label, id) select 'job', j.id from public.jobs j;

select is(
  (select j.status::text || '/' || j.current_stage_name || '/' || j.laboratory_id::text
   from public.jobs j where j.id = tests.id('job')),
  'started/Izrada/' || tests.id('lab_f')::text, 'the job is started, in the free laboratory'
);
select is(
  (select string_agg(s.sequence || '/' || s.name || '/' || s.status, ', ')
   from public.job_stages s where s.job_id = tests.id('job')),
  '1/Izrada/available', 'it has one step, which waits: "accepted"'
);
select is(
  (select f.price::text || '/' || f.price_source::text from public.job_financials f
   where f.job_id = tests.id('job')),
  '120.00/manual', 'and the price that was typed'
);

select tests.inside_as(tests.u('f1'));
select is(
  tests.code(format(
    $$insert into public.job_stages (job_id, round, sequence, name, kind, status)
      values (%L, 1, 2, 'Druga faza', 'production', 'pending')$$, tests.id('job'))),
  'P0001 full_tier_required', 'a job of a free laboratory gets no second step, by any road'
);
reset role;

-- Who may use the three doors.
select tests.login_as(tests.u('a1'));
select is(
  tests.code(format(
    'select public.create_simple_job(%L, %L, %L, 50.00, p_patient_name => %L)',
    tests.id('clinic'), tests.id('dentist'), tests.id('work'), 'Ivan Primjer')),
  'P0001 free_tier_only', 'a full laboratory registers its jobs from its own templates'
);
select is(
  tests.code(format('select public.start_work(%L)', tests.id('job'))),
  'P0001 free_tier_only', 'and its stages are taken by its employees'
);
select tests.login_as(tests.u('a2'));
select is(
  tests.code(format('select public.start_work(%L)', tests.id('job'))),
  '42501 not_allowed', 'an employee does not start a job''s work this way'
);
select tests.login_as(tests.u('d1'));
select is(
  tests.code(format('select public.accept_simple_inquiry(%L, 10.00)', tests.id('job'))),
  '42501 not_allowed', 'a doctor accepts no inquiry'
);

-- ---------------------------------------------------------------------------------------
-- 4. The four statuses
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('f1'));
select lives_ok(
  format('select public.start_work(%L)', tests.id('job')), 'the owner starts the work'
);
select is(
  (select s.status::text || '/' || s.assignee_id::text from public.job_stages s
   where s.job_id = tests.id('job')),
  'in_progress/' || tests.u('f1')::text, 'the step is the owner''s: "in work"'
);
select lives_ok(
  format('select public.start_work(%L)', tests.id('job')), 'pressed twice, it is the owner''s already'
);
select is(
  tests.code('select public.start_work(gen_random_uuid())'),
  'P0001 job_not_found', 'a job that does not exist is not found'
);
reset role;
select is(
  (select count(*) from public.stage_assignments a where a.job_id = tests.id('job') and a.kind = 'taken'),
  1::bigint, 'who has the step is recorded once'
);
select is(
  (select count(*) from public.job_events e where e.job_id = tests.id('job') and e.type = 'stage.taken'),
  1::bigint, 'and the history has its entry'
);

select tests.login_as(tests.u('f1'));
select lives_ok(
  format(
    $$select public.complete_stage(%L, 'Rad je završen.', gen_random_uuid(), null, '[]'::jsonb)$$,
    (select s.id from public.job_stages s where s.job_id = tests.id('job'))),
  'the owner finishes the step, with no material'
);
select is(
  (select j.status::text from public.jobs j where j.id = tests.id('job')), 'done',
  'the job is done: "finished"'
);
select is(
  (select d.status::text from public.deliveries d where d.job_id = tests.id('job') and d.is_current),
  'completed', 'its delivery record waits'
);
select lives_ok(
  format($$select public.mark_delivered(%L, 'owner_delivery')$$, tests.id('job')),
  'the owner marks it delivered'
);
select is(
  (select d.status::text from public.deliveries d where d.job_id = tests.id('job') and d.is_current),
  'delivered', '"delivered"'
);
select is(
  tests.code(format('select public.start_work(%L)', tests.id('job'))),
  'P0001 stage_not_available', 'a finished job has no work to start'
);

-- ---------------------------------------------------------------------------------------
-- 5. A clinic's inquiry, accepted with a price
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('d1'));
select lives_ok(
  format('select public.submit_inquiry(%L, p_patient_name => %L)', tests.id('work'), 'Iva Primjer'),
  'the doctor sends the free laboratory an inquiry'
);
reset role;
insert into tests.ids (label, id) select 'inquiry', j.id from public.jobs j where j.status = 'inquiry';

select tests.login_as(tests.u('f1'));
select is(
  tests.code(format('select public.accept_simple_inquiry(%L, null)', tests.id('inquiry'))),
  'P0001 price_required', 'it is not accepted without a price'
);
select lives_ok(
  format('select public.accept_simple_inquiry(%L, 90.00)', tests.id('inquiry')),
  'with one it is'
);
reset role;
select is(
  (select j.status::text || '/' || s.status::text || '/' || f.price::text
   from public.jobs j
   join public.job_stages s on s.job_id = j.id
   join public.job_financials f on f.job_id = j.id
   where j.id = tests.id('inquiry')),
  'started/available/90.00', 'the inquiry is a job with one step and its price'
);

-- ---------------------------------------------------------------------------------------
-- 6. What the clinic reads of the price
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('d1'));
select is(
  public.clinic_job_price(tests.id('job')), 120.00::numeric,
  'the doctor reads the price of the clinic''s job at the free laboratory'
);
select is(
  public.clinic_job_price(tests.id('inquiry')), 90.00::numeric, 'of each job'
);
select is(
  (select count(*) from public.clinic_debt()), 0::bigint,
  'and nothing of a free laboratory is on the list of what the clinic owes: nobody records a payment there'
);
select is(
  public.clinic_job_price(gen_random_uuid()), null::numeric, 'a job that does not exist has no price'
);
-- A free laboratory makes no invoice and records no payment, so a job of its is among the
-- clinic's finished jobs once it is delivered (20270209100000).
select is(
  (select array_agg(s) from public.clinic_settled_jobs() s), array[tests.id('job')],
  'the delivered job is among the clinic''s finished jobs; the one still in work is not'
);
select tests.login_as(tests.u('f1'));
select is(
  tests.code(format('select public.clinic_job_price(%L)', tests.id('job'))),
  '42501 not_allowed', 'the function is the clinic''s: an owner reads the price where an owner reads it'
);
select is(
  tests.code(format(
    $$select public.record_payment(
        p_clinic_id => %L, p_amount => 120.00, p_method => 'cash', p_paid_on => current_date,
        p_request_key => gen_random_uuid(),
        p_allocations => jsonb_build_array(jsonb_build_object('job_id', %L, 'amount', 120.00)),
        p_invoice_pending => true)$$,
    tests.id('clinic'), tests.id('job'))),
  'P0001 full_tier_required', 'the free laboratory records no payment'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- 6b. A correction: the clinic asks, and the one step is done again
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('d1'));
select lives_ok(
  format('select public.request_correction(%L, %L, gen_random_uuid())', tests.id('job'), 'Rub je previsok.'),
  'the doctor asks the free laboratory for a correction of the delivered job'
);
select tests.login_as(tests.u('f1'));
select is(
  (select j.status::text from public.jobs j where j.id = tests.id('job')), 'correction',
  'the job is in correction'
);
select lives_ok(
  format(
    $$select public.resolve_correction(%L, 'return', p_stage_id => %L, p_instruction => 'Stanjiti rub.')$$,
    (select c.id from public.correction_requests c where c.job_id = tests.id('job')),
    (select s.id from public.job_stages s where s.job_id = tests.id('job'))),
  'the owner returns it to the work'
);
select is(
  (select j.status::text || '/' || string_agg(s.round::text || ':' || s.sequence::text || ':' || s.status::text, ',' order by s.round)
   from public.jobs j join public.job_stages s on s.job_id = j.id
   where j.id = tests.id('job') group by j.status),
  'started/1:1:completed,2:1:available',
  'the finished step stays, and the same one step waits again: "accepted"'
);
select lives_ok(
  format('select public.start_work(%L)', tests.id('job')), 'the work starts again'
);
select lives_ok(
  format(
    $$select public.complete_stage(%L, 'Rad je završen.', gen_random_uuid(), null, '[]'::jsonb)$$,
    (select s.id from public.job_stages s where s.job_id = tests.id('job') and s.round = 2)),
  'and is finished again'
);
select is(
  (select j.status::text from public.jobs j where j.id = tests.id('job')), 'done',
  'the job is done once more'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- 7. Unlocking
-- ---------------------------------------------------------------------------------------

select tests.login_as(tests.u('f1'));
select is(
  tests.code(format('select public.unlock_laboratory(%L)', tests.id('lab_f'))),
  '42501 not_allowed', 'a free laboratory does not unlock itself'
);
select tests.login_as(tests.u('a1'));
select is(
  tests.code(format('select public.unlock_laboratory(%L)', tests.id('lab_f'))),
  '42501 not_allowed', 'and no other owner unlocks it'
);
select tests.login_as(tests.u('a7'));
select is(
  tests.code('select public.unlock_laboratory(gen_random_uuid())'),
  'P0001 laboratory_not_found', 'a laboratory that does not exist is not found'
);
select lives_ok(
  format('select public.unlock_laboratory(%L)', tests.id('lab_f')), 'the administrator unlocks it'
);
select lives_ok(
  format('select public.unlock_laboratory(%L)', tests.id('lab_f')), 'twice changes nothing'
);
reset role;

select is(
  (select l.tier from public.laboratories l where l.id = tests.id('lab_f')), 'full', 'it is a full laboratory'
);
select is(
  (select count(*) from public.audit_log a
   where a.action = 'laboratory.unlocked' and a.actor_id = tests.u('a7')),
  1::bigint, 'the unlocking is in the audit log once, under the administrator''s name'
);
select is(
  (select array[(select count(*) from public.jobs j where j.laboratory_id = tests.id('lab_f')),
                (select count(*) from public.profiles p
                 where p.laboratory_id = tests.id('lab_f') and p.role = 'owner' and p.status = 'active')]),
  array[2, 1]::bigint[], 'its jobs stay, and its person is its owner'
);

select tests.login_as(tests.u('f1'));
select lives_ok(
  $$select public.create_invitation('radnik.partner@lab.test', 'employee', 'Radnik Partner', repeat('c', 64))$$,
  'now its owner invites an employee'
);
select is(
  tests.code(format('select public.start_work(%L)', tests.id('inquiry'))),
  'P0001 free_tier_only', 'and the simple doors are closed: it works as a full laboratory does'
);
select tests.inside_as(tests.u('f1'));
select lives_ok(
  $$insert into public.production_templates (name) values ('Predložak s fazama')$$,
  'it makes templates'
);
select is(
  (select count(*) from unnest(array['materials', 'payments', 'statements', 'invoices']) as t (tbl)
   where tests.code(format('insert into public.%I default values', t.tbl)) like '%full_tier_required%'),
  0::bigint, 'and the wall of the tier is gone from the paid parts'
);
reset role;

select tests.login_as(tests.u('d1'));
select is(
  (select string_agg(d.price::text, ', ' order by d.price) from public.clinic_debt() d),
  '90.00, 120.00', 'what was typed as a price is now on the list of what the clinic owes'
);
select is(
  public.clinic_job_price(tests.id('job')), null::numeric,
  'and the price beside the job is left to that list'
);
select is(
  (select count(*) from public.clinic_settled_jobs()), 0::bigint,
  'a full laboratory''s job is finished for the clinic once it is invoiced or paid, not when delivered'
);
reset role;

select * from finish();
rollback;
