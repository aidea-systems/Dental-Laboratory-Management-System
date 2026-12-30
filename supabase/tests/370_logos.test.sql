-- Logos (20270120100000): the laboratory's logo for its invoices and a clinic's for its
-- purchase orders. The table, its bucket and its four functions, for every role.
-- Plain SQL only (no psql commands): the file also runs through `npm run test:db:lite`.
-- All data is invented.

begin;

select plan(52);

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
grant all on tests.ids to anon, authenticated, service_role;

create function tests.id(p_label text) returns uuid
language sql stable
as $$ select id from tests.ids where label = p_label $$;

-- The code a statement fails with; null when it does not fail.
create function tests.code(p_sql text) returns text
language plpgsql
as $$
begin
  execute p_sql;
  return null;
exception when others then
  return case when sqlstate = '42501' then '42501' else sqlerrm end;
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

-- The four functions, called by whoever is signed in: how many were refused for lack of
-- the role.
create function tests.refused() returns bigint
language sql
as $$
  select count(*) from (values
    (tests.code('select * from public.start_logo(1000)')),
    (tests.code(format('select public.finish_logo(%L)', gen_random_uuid()))),
    (tests.code('select public.remove_logo()')),
    (tests.code('select * from public.current_logo()'))
  ) as c (code)
  where c.code = '42501'
$$;

-- Every direct write to the table, tried by the caller: how many rows it changed.
create function tests.written() returns bigint
language sql
as $$
  select
    tests.changed(format(
      'insert into public.logos (size_bytes, storage_path, uploaded_by) values (10, %L, %L)',
      gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1'))
    + tests.changed('update public.logos set is_current = false where true')
    + tests.changed('delete from public.logos where true')
$$;

-- The caller's logo of the moment, or null.
create function tests.current() returns uuid
language sql
as $$ select logo_id from public.current_logo() $$;

-- Starts a logo as the caller, remembers it under a label and lets its bytes arrive when
-- asked to.
create function tests.start(p_label text, p_arrives boolean) returns void
language plpgsql
as $$
declare
  v_logo record;
begin
  select * into v_logo from public.start_logo(2000);
  insert into tests.ids values (p_label, v_logo.logo_id);
  if p_arrives then
    insert into storage.objects (bucket_id, name, owner, metadata)
    values (v_logo.bucket_name, v_logo.object_path, (select auth.uid()), '{"size": 1800}');
  end if;
end
$$;

-- What a logo says about itself, read without the application.
create function tests.logo(p_label text) returns text
language sql stable security definer
as $$
  select l.status || '|' || coalesce(l.clinic_id::text, 'laboratory') || '|' || l.is_current::text
         || '|' || l.size_bytes
  from public.logos l where l.id = tests.id(p_label)
$$;

-- a1 owner, a2 an employee, a4 the dentist of clinic A, a5 the dentist of clinic B, a8 the
-- accountant, a9 an account still waiting for approval.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'vlasnik@lab.test', '{"full_name": "Vlasnik Test"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana@lab.test', '{"full_name": "Ana Test"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'doktor.a@lab.test', '{"full_name": "Doktor A"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'doktor.b@lab.test', '{"full_name": "Doktor B"}'),
  ('00000000-0000-0000-0000-0000000000a8', 'racuni@lab.test', '{"full_name": "Racunovodja Test"}'),
  ('00000000-0000-0000-0000-0000000000a9', 'ceka@lab.test', '{"full_name": "Doktor Ceka"}');

update public.profiles set role = 'owner', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set role = 'employee', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a2';
update public.profiles set status = 'active'
  where id in ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5');
update public.profiles set role = 'accountant', status = 'active'
  where id = '00000000-0000-0000-0000-0000000000a8';

insert into public.clinics (id, name, is_active) values
  ('00000000-0000-0000-0000-0000000000c1', 'Ordinacija A', true),
  ('00000000-0000-0000-0000-0000000000c2', 'Ordinacija B', true);
insert into public.dentists (id, clinic_id, full_name, profile_id) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Doktor A',
   '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 'Doktor B',
   '00000000-0000-0000-0000-0000000000a5');

-- ---------------------------------------------------------------------------------------
-- The bucket
-- ---------------------------------------------------------------------------------------

select is(
  (select public::text || '|' || file_size_limit || '|' || array_to_string(allowed_mime_types, ',')
   from storage.buckets where id = 'logos'),
  'false|1048576|image/png',
  'the bucket of logos is private, takes 1 MB at most and PNG only'
);
select set_eq(
  $$select policyname::text, cmd::text from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'logos%'$$,
  $$values ('logos_insert_pending', 'INSERT'), ('logos_select_permitted', 'SELECT')$$,
  'a stored logo can be written once and read; no policy changes or deletes one'
);

-- ---------------------------------------------------------------------------------------
-- Who may call the functions
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(tests.refused(), 4::bigint, 'an employee is refused by all four functions');
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(tests.refused(), 4::bigint, 'the accountant is refused by all four');
select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(tests.refused(), 4::bigint, 'an account that waits for approval is refused by all four');
select tests.login_role('anon');
select is(tests.refused(), 4::bigint, 'a visitor who is not signed in is refused by all four');

-- ---------------------------------------------------------------------------------------
-- The laboratory's logo: the owner
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.current(), null, 'at first the laboratory has no logo');
select is(tests.code('select * from public.start_logo(null)'), 'file_empty', 'a logo has a size');
select is(tests.code('select * from public.start_logo(0)'), 'file_empty', 'an empty logo is refused');
select is(
  tests.code('select * from public.start_logo(1048577)'), 'file_too_large',
  'a logo over 1 MB is refused'
);
select lives_ok($$select tests.start('lab one', false)$$, 'the owner starts a logo');
select is(
  tests.logo('lab one'), 'pending|laboratory|false|2000',
  'it is the laboratory''s, it waits for its bytes and is not shown yet'
);
select is(tests.current(), null, 'a logo that has not arrived is not the logo');
select is(
  tests.code(format('select public.finish_logo(%L)', tests.id('lab one'))), 'upload_incomplete',
  'it cannot be finished before its bytes arrive'
);

-- Storage lets the bytes in only where the caller's own pending logo points.
select is(
  tests.changed(format(
    $w$insert into storage.objects (bucket_id, name, owner, metadata)
       values ('logos', %L, (select auth.uid()), '{"size": 1800}')$w$, gen_random_uuid())),
  0::bigint, 'the owner cannot store an object where no pending logo points'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  tests.changed(format(
    $w$insert into storage.objects (bucket_id, name, owner, metadata)
       values ('logos', %L, (select auth.uid()), '{"size": 1800}')$w$, tests.id('lab one'))),
  0::bigint, 'a dentist cannot send bytes for the owner''s pending logo'
);
select is(
  tests.code(format('select public.finish_logo(%L)', tests.id('lab one'))), 'logo_not_found',
  'nor finish it: the laboratory''s logo is not a dentist''s'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.changed(format(
    $w$insert into storage.objects (bucket_id, name, owner, metadata)
       values ('logos', %L, (select auth.uid()), '{"size": 1800}')$w$, tests.id('lab one'))),
  1::bigint, 'the owner''s bytes arrive at the owner''s pending logo'
);
select lives_ok(
  format('select public.finish_logo(%L)', tests.id('lab one')), 'and the logo is finished'
);
select is(
  tests.logo('lab one'), 'ready|laboratory|true|1800',
  'it is ready, it is the one shown, and its size is what arrived'
);
select is(tests.current(), tests.id('lab one'), 'the owner''s documents carry it now');
select lives_ok(
  format('select public.finish_logo(%L)', tests.id('lab one')),
  'finishing a finished logo again is not an error'
);

-- A new logo takes the place of the old one.
select tests.start('lab two', true);
select is(tests.current(), tests.id('lab one'), 'a second logo changes nothing until it is finished');
select public.finish_logo(tests.id('lab two'));
select is(tests.current(), tests.id('lab two'), 'once finished it is the laboratory''s logo');
select is(
  tests.logo('lab one'), 'ready|laboratory|false|1800',
  'the one before it stays stored and is no longer shown'
);

-- ---------------------------------------------------------------------------------------
-- A clinic's logo: its dentist
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.current(), null, 'the laboratory''s logo is not a clinic''s: clinic A has none');
select tests.start('clinic a', true);
select is(
  tests.logo('clinic a'), 'pending|00000000-0000-0000-0000-0000000000c1|false|2000',
  'a dentist''s logo is the logo of the dentist''s own clinic'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(
  tests.code(format('select public.finish_logo(%L)', tests.id('clinic a'))), 'logo_not_found',
  'the owner does not finish a clinic''s logo'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(
  tests.code(format('select public.finish_logo(%L)', tests.id('clinic a'))), 'logo_not_found',
  'nor does a dentist of another clinic'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select public.finish_logo(tests.id('clinic a'));
select is(tests.current(), tests.id('clinic a'), 'clinic A has its logo');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.current(), tests.id('lab two'), 'and the laboratory still has its own');
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(tests.current(), null, 'clinic B has none');

-- ---------------------------------------------------------------------------------------
-- Who reads what
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from public.logos), 3::bigint, 'the owner reads every logo');
select is(
  (select count(*) from storage.objects where bucket_id = 'logos'), 3::bigint,
  'and every stored one'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(
  (select array_agg(id) from public.logos), array[tests.id('clinic a')],
  'a dentist reads the logo of the own clinic and no other'
);
select is(
  (select array_agg(name) from storage.objects where bucket_id = 'logos'),
  array[tests.id('clinic a')::text], 'and its stored picture and no other'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a5');
select is(
  (select count(*) from public.logos)
  + (select count(*) from storage.objects where bucket_id = 'logos'),
  0::bigint, 'a dentist of another clinic reads none'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(
  (select count(*) from public.logos)
  + (select count(*) from storage.objects where bucket_id = 'logos'),
  0::bigint, 'an employee reads none'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a8');
select is(
  (select count(*) from public.logos)
  + (select count(*) from storage.objects where bucket_id = 'logos'),
  0::bigint, 'the accountant reads none'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a9');
select is(
  (select count(*) from public.logos)
  + (select count(*) from storage.objects where bucket_id = 'logos'),
  0::bigint, 'an account that waits for approval reads none'
);

-- ---------------------------------------------------------------------------------------
-- Nobody writes the table or changes a stored logo directly
-- ---------------------------------------------------------------------------------------

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.written(), 0::bigint, 'the owner writes nothing to the table directly');
select is(
  tests.changed($w$update storage.objects set metadata = '{"size": 5}' where bucket_id = 'logos'$w$)
  + tests.changed($w$delete from storage.objects where bucket_id = 'logos'$w$),
  0::bigint, 'and changes or deletes no stored logo'
);
select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(tests.written(), 0::bigint, 'a dentist writes nothing to the table directly');
select is(
  tests.changed($w$update storage.objects set metadata = '{"size": 5}' where bucket_id = 'logos'$w$)
  + tests.changed($w$delete from storage.objects where bucket_id = 'logos'$w$),
  0::bigint, 'and changes or deletes no stored logo'
);

-- ---------------------------------------------------------------------------------------
-- Taking a logo off
-- ---------------------------------------------------------------------------------------

select lives_ok('select public.remove_logo()', 'the dentist takes the clinic''s logo off');
select is(tests.current(), null, 'the clinic has none now');
select is(
  tests.logo('clinic a'), 'ready|00000000-0000-0000-0000-0000000000c1|false|1800',
  'the picture stays stored and is shown nowhere'
);
select lives_ok('select public.remove_logo()', 'taking off a logo that is not there is not an error');
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select is(tests.current(), tests.id('lab two'), 'the laboratory''s logo was not touched by it');

-- ---------------------------------------------------------------------------------------
-- One logo at a time, tries that never arrived, and the audit log
-- ---------------------------------------------------------------------------------------

reset role;
select throws_ok(
  format('update public.logos set is_current = true where id = %L', tests.id('lab one')),
  '23505', null, 'the laboratory cannot have two logos at once'
);

-- Two tries of the owner's from two days ago: one whose bytes never came, one whose bytes
-- are there. The next start tidies the first away and leaves the second.
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.start('never came', false);
select tests.start('came', true);
reset role;
update public.logos set created_at = now() - interval '2 days'
where id in (tests.id('never came'), tests.id('came'));
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select tests.start('fresh', false);
reset role;
select is(
  (select array_agg(l.id order by l.id) from public.logos l
   where l.id in (tests.id('never came'), tests.id('came'), tests.id('fresh'))),
  (select array_agg(i.id order by i.id) from tests.ids i where i.label in ('came', 'fresh')),
  'an old try whose bytes never arrived is tidied away by the next start; one with bytes stays'
);

select is(
  (select array_agg(distinct a.action order by a.action) from public.audit_log a
   where a.entity_type = 'logos' and a.action like 'logo.%'),
  array['logo.added', 'logo.discarded', 'logo.removed', 'logo.replaced', 'logo.started'],
  'the audit log names every step of a logo'
);

select * from finish();
rollback;
