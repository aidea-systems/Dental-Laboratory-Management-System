-- Laboratories, part 1: the structure and the wall.
--
-- The owner, 2026-12-31: "I will have multiple dentists, multiple laboratories this isnt
-- one off project it will be SaaS", and: "1 clinic is usually connected to several
-- laboratories and 1 laboratory is connected to several clinics. Clinic should have 1
-- account and see all jobs from all labs from 1 account."
--
-- Until now the database held one laboratory and said so nowhere. This migration:
--
--   1. makes `laboratories`, with one row: the laboratory that everything so far belongs to;
--   2. says of every owner, employee and accountant which laboratory they belong to
--      (`profiles.laboratory_id`; a dentist and the administrator belong to none);
--   3. makes `laboratory_clinics`: which clinic works with which laboratory. A clinic is no
--      longer "the laboratory's": it is connected to it, and can be connected to several;
--   4. gives every table of a laboratory's work (44 of them) a column `laboratory_id`,
--      filled by the database itself: from the row's parent (a stage is of its job's
--      laboratory, always), else from whoever writes. No function and no page names a
--      laboratory;
--   5. ties the rows together: a row can point only at rows of its own laboratory (a
--      trigger on every link between two of these tables), and at a clinic only when that
--      clinic is connected to the laboratory (a foreign key of two columns). This is
--      structure, not a check somebody can forget;
--   6. builds the wall. One trigger on each of the 44 tables refuses a write by a
--      laboratory's person to a row of another laboratory. A trigger also runs inside the
--      functions that are allowed to write, so all of them are behind the wall at once. One
--      restrictive policy on each table hides other laboratories' rows from every direct
--      read.
--
-- Why the links are watched by a trigger and not by a second foreign key
-- (job_id, laboratory_id): the Data API reads every foreign key as a way to join two
-- tables, and two keys between the same two tables make every such join ambiguous. A
-- trigger is as strict here, because a row never changes its laboratory (below): once a
-- link is good it stays good.
--
-- NOT in this migration, and the reason nobody can make a second laboratory yet: the
-- functions that READ on a caller's behalf (lists, figures, names, the storage rules) do
-- not ask about the laboratory, nor do the numbers, the settings, the invoice details and
-- the logo have one each. Those follow. There is no function and no right to add a row
-- to `laboratories`: only a migration can.
--
-- WHILE THERE IS EXACTLY ONE LABORATORY, WHATEVER NAMES NONE BELONGS TO IT
-- (`private.only_laboratory()`): a profile that becomes an owner, a clinic the
-- administrator adds, an account that waits for approval. With a second laboratory
-- nothing is guessed any more: such a thing belongs to nobody until it is said.

-- ---------------------------------------------------------------------------------------
-- 1. Laboratories
-- ---------------------------------------------------------------------------------------

create table public.laboratories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint laboratories_name_length check (char_length(btrim(name)) between 1 and 160)
);

comment on table public.laboratories is
  'A dental laboratory that works on this platform. Its people are the profiles that name it; its clinics are in laboratory_clinics.';

alter table public.laboratories enable row level security;
revoke all on public.laboratories from public, anon, authenticated;
grant select on public.laboratories to authenticated;

create trigger laboratories_touch before update on public.laboratories
  for each row execute function private.touch_updated_at();

-- The laboratory that everything so far belongs to. Its name is the one on its invoices,
-- where the owner has entered one.
insert into public.laboratories (name)
select coalesce(
  (select nullif(btrim(s.issuer_name), '') from public.invoice_settings s limit 1),
  'Laboratorij'
);

-- From here on, not for the row above: the audit log says who did what, and nobody did
-- that. The same holds for everything this migration fills in below.
create trigger laboratories_audit after insert or update or delete on public.laboratories
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 2. Who belongs to which laboratory
-- ---------------------------------------------------------------------------------------

-- The one laboratory there is, or nothing when there are several (or none).
create function private.only_laboratory() returns uuid
language sql stable security definer set search_path = ''
as $$
  select (array_agg(l.id))[1] from public.laboratories l having count(*) = 1
$$;

alter table public.profiles add column laboratory_id uuid references public.laboratories (id);

-- Not an UPDATE that would run the audit trigger over every account: the audit says who
-- did what, and nobody did this.
alter table public.profiles disable trigger profiles_audit;
alter table public.profiles disable trigger profiles_touch;
update public.profiles
set laboratory_id = private.only_laboratory()
where role in ('owner', 'employee', 'accountant');
alter table public.profiles enable trigger profiles_touch;
alter table public.profiles enable trigger profiles_audit;

alter table public.profiles add constraint profiles_laboratory_by_role check (
  (role in ('owner', 'employee', 'accountant')) = (laboratory_id is not null)
);

create index profiles_laboratory_idx on public.profiles (laboratory_id)
  where laboratory_id is not null;

comment on column public.profiles.laboratory_id is
  'The laboratory an owner, an employee or an accountant belongs to. Empty for a dentist and for the administrator.';

-- A profile gets its laboratory when it becomes one of the laboratory's people, loses it
-- when it stops being one, and never moves from one laboratory to another.
create function private.keep_profile_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role in ('owner', 'employee', 'accountant') then
    if new.laboratory_id is null then
      new.laboratory_id := private.only_laboratory();
    end if;
    if new.laboratory_id is null then
      raise exception 'laboratory_required' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' and old.laboratory_id is not null
       and new.laboratory_id <> old.laboratory_id then
      raise exception 'laboratory_fixed' using errcode = 'P0001';
    end if;
  else
    new.laboratory_id := null;
  end if;
  return new;
end
$$;

create trigger profiles_laboratory before insert or update on public.profiles
  for each row execute function private.keep_profile_laboratory();

-- The laboratory of whoever is asking. No word about being active or about the second
-- step: this is what the wall is built on, and the wall stands for everybody.
create function private.current_laboratory_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.laboratory_id from public.profiles p where p.id = (select auth.uid())
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Which clinic works with which laboratory
-- ---------------------------------------------------------------------------------------

create table public.laboratory_clinics (
  id uuid primary key default gen_random_uuid(),
  laboratory_id uuid not null references public.laboratories (id),
  clinic_id uuid not null references public.clinics (id),
  connected_at timestamptz not null default now(),
  connected_by uuid references public.profiles (id),
  disconnected_at timestamptz,
  disconnected_by uuid references public.profiles (id),
  constraint laboratory_clinics_once unique (laboratory_id, clinic_id)
);

comment on table public.laboratory_clinics is
  'A clinic works with a laboratory. One row per pair, kept after they part (disconnected_at), because the jobs they did together stay.';

create index laboratory_clinics_clinic_idx on public.laboratory_clinics (clinic_id);

alter table public.laboratory_clinics enable row level security;
revoke all on public.laboratory_clinics from public, anon, authenticated;
grant select on public.laboratory_clinics to authenticated;

-- Every clinic there is works with the one laboratory there is.
insert into public.laboratory_clinics (laboratory_id, clinic_id, connected_at)
select private.only_laboratory(), c.id, c.created_at
from public.clinics c;

create trigger laboratory_clinics_audit after insert or update or delete on public.laboratory_clinics
  for each row execute function private.audit_row_change();

-- Whether a clinic is, or once was, connected to the asker's laboratory.
create function private.connected_clinic(p_clinic_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.laboratory_clinics lc
    where lc.clinic_id = p_clinic_id
      and lc.laboratory_id = private.current_laboratory_id()
  )
$$;

-- The laboratories the asker's clinic works with today.
create function private.clinic_laboratories() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select lc.laboratory_id
  from public.laboratory_clinics lc
  where lc.clinic_id = private.current_clinic_id()
    and lc.disconnected_at is null
$$;

-- A clinic added by a laboratory's person is that laboratory's clinic from the start.
create function private.connect_new_clinic() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_laboratory uuid := coalesce(private.current_laboratory_id(), private.only_laboratory());
begin
  if v_laboratory is not null then
    insert into public.laboratory_clinics (laboratory_id, clinic_id, connected_by)
    values (v_laboratory, new.id, (select auth.uid()))
    on conflict (laboratory_id, clinic_id) do nothing;
  end if;
  return null;
end
$$;

create trigger clinics_connect after insert on public.clinics
  for each row execute function private.connect_new_clinic();

-- ---------------------------------------------------------------------------------------
-- 4. to 6. The 44 tables of a laboratory's work
-- ---------------------------------------------------------------------------------------

-- The wall itself. A row written by a laboratory's person arrives with that laboratory
-- (the column's default); one written by somebody of no laboratory (a dentist's inquiry)
-- gets the one laboratory there is, while there is one.
create function private.laboratory_wall() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_mine uuid := private.current_laboratory_id();
begin
  if tg_op = 'INSERT' then
    if new.laboratory_id is null then
      new.laboratory_id := coalesce(v_mine, private.only_laboratory());
    end if;
    if new.laboratory_id is null then
      raise exception 'laboratory_required' using errcode = 'P0001';
    end if;
    if v_mine is not null and new.laboratory_id <> v_mine then
      raise exception 'other_laboratory' using errcode = '42501';
    end if;
    return new;
  end if;

  if v_mine is not null and old.laboratory_id <> v_mine then
    raise exception 'other_laboratory' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.laboratory_id is distinct from old.laboratory_id then
    raise exception 'laboratory_fixed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

-- A link between two rows of a laboratory's work: both are the same laboratory's. The
-- trigger is told the links of its table as pairs: a column, the table it points at. It
-- is named to run after the wall, when the row has its laboratory.
create function private.laboratory_links() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_target uuid;
  v_same boolean;
  i integer := 0;
begin
  while i < tg_nargs loop
    v_target := (v_new ->> tg_argv[i])::uuid;
    if v_target is not null
       and (v_old is null or (v_old ->> tg_argv[i])::uuid is distinct from v_target) then
      execute format(
        'select exists (select 1 from public.%I p where p.id = $1 and p.laboratory_id = $2)',
        tg_argv[i + 1]
      ) into v_same using v_target, new.laboratory_id;
      if not v_same then
        raise exception 'other_laboratory' using errcode = '42501';
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end
$$;

do $do$
declare
  v_laboratory uuid := private.only_laboratory();
  v_tables text[];
  r record;
begin
  if v_laboratory is null then
    raise exception 'expected exactly one laboratory';
  end if;

  create temp table laboratory_tables (tbl text primary key, parent text, col text) on commit drop;
  insert into laboratory_tables values
    -- What a laboratory sets up for itself.
    ('work_types', null, null),
    ('production_templates', null, null),
    ('template_stages', 'production_templates', 'template_id'),
    ('note_phrases', null, null),
    ('settings', null, null),
    ('invoice_settings', null, null),
    ('retention_settings', null, null),
    ('clinic_prices', null, null),
    -- Materials.
    ('materials', null, null),
    ('material_lots', 'materials', 'material_id'),
    ('lot_costs', 'material_lots', 'lot_id'),
    ('material_purchases', 'material_lots', 'lot_id'),
    ('purchase_documents', 'material_purchases', 'purchase_id'),
    ('inventory_transactions', 'material_lots', 'lot_id'),
    -- A job and everything that hangs on it.
    ('jobs', null, null),
    ('job_patient_data', 'jobs', 'job_id'),
    ('job_lab_instructions', 'jobs', 'job_id'),
    ('job_stages', 'jobs', 'job_id'),
    ('job_events', 'jobs', 'job_id'),
    ('job_files', 'jobs', 'job_id'),
    ('job_file_versions', 'job_files', 'file_id'),
    ('job_financials', 'jobs', 'job_id'),
    ('job_inquiry_messages', 'jobs', 'job_id'),
    ('external_comments', 'jobs', 'job_id'),
    ('internal_comments', 'jobs', 'job_id'),
    ('internal_files', 'jobs', 'job_id'),
    ('correction_requests', 'jobs', 'job_id'),
    ('correction_instructions', 'jobs', 'job_id'),
    ('prototype_reviews', 'jobs', 'job_id'),
    ('deliveries', 'jobs', 'job_id'),
    ('deadline_notices', 'jobs', 'job_id'),
    ('external_costs', 'jobs', 'job_id'),
    ('stage_assignments', 'jobs', 'job_id'),
    -- Money and documents.
    ('payments', null, null),
    ('payment_allocations', 'payments', 'payment_id'),
    ('statements', null, null),
    ('statement_jobs', 'statements', 'statement_id'),
    ('invoices', null, null),
    ('invoice_items', 'invoices', 'invoice_id'),
    ('purchase_orders', 'invoices', 'invoice_id'),
    ('invoice_emails', null, null),
    ('invoice_email_items', 'invoice_emails', 'email_id'),
    ('invoice_email_addresses', null, null),
    ('salary_records', null, null);

  select array_agg(tbl) into v_tables from laboratory_tables;

  -- One function per kind of parent: a row takes the laboratory of the row it hangs on,
  -- whatever it arrived with. Whose a stage is follows from its job and is never chosen.
  for r in select distinct parent, col from laboratory_tables where parent is not null loop
    execute format(
      $f$
        create function private.%I() returns trigger
        language plpgsql security definer set search_path = ''
        as $body$
        begin
          select p.laboratory_id into new.laboratory_id from public.%I p where p.id = new.%I;
          return new;
        end
        $body$
      $f$,
      'laboratory_from_' || r.col, r.parent, r.col
    );
    execute format(
      'revoke all on function private.%I() from public, anon, authenticated',
      'laboratory_from_' || r.col
    );
  end loop;

  for r in select * from laboratory_tables order by tbl loop
    -- The column. A constant default fills the rows that exist without an UPDATE, so no
    -- trigger runs and no append-only table objects. From then on the default is the
    -- writer's own laboratory, so nothing that writes has to name one.
    execute format(
      'alter table public.%I add column laboratory_id uuid not null default %L::uuid references public.laboratories (id)',
      r.tbl, v_laboratory
    );
    execute format(
      'alter table public.%I alter column laboratory_id set default private.current_laboratory_id()',
      r.tbl
    );

    -- "laboratory_from_parent" comes before "laboratory_wall" in the alphabet, which is
    -- the order in which the database runs them.
    if r.parent is not null then
      execute format(
        'create trigger laboratory_from_parent before insert on public.%I for each row execute function private.%I()',
        r.tbl, 'laboratory_from_' || r.col
      );
    end if;
    execute format(
      'create trigger laboratory_wall before insert or update or delete on public.%I for each row execute function private.laboratory_wall()',
      r.tbl
    );

    -- What a direct read or write sees. A dentist and the administrator belong to no
    -- laboratory: for them this policy says nothing and the table's own policies decide.
    execute format(
      $f$
        create policy %I on public.%I as restrictive for all to authenticated
        using (
          (select private.current_laboratory_id()) is null
          or laboratory_id = (select private.current_laboratory_id())
        )
      $f$,
      r.tbl || '_laboratory_wall', r.tbl
    );
  end loop;

  -- A row points only at rows of its own laboratory: every foreign key between two of
  -- these tables is watched, when the row is written and when the link is changed.
  for r in
    select
      links.tbl,
      string_agg(format('%I', links.col), ', ' order by links.col) as cols,
      string_agg(format('%L, %L', links.col, links.parent), ', ' order by links.col) as pairs
    from (
      select distinct child.relname as tbl, parent.relname as parent, a.attname as col
      from pg_constraint con
      join pg_class child on child.oid = con.conrelid
      join pg_class parent on parent.oid = con.confrelid
      cross join lateral unnest(con.conkey, con.confkey) as k (attnum, fattnum)
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
      join pg_attribute fa on fa.attrelid = con.confrelid and fa.attnum = k.fattnum
      where con.contype = 'f'
        and con.connamespace = 'public'::regnamespace
        and fa.attname = 'id'
        and child.relname = any (v_tables)
        and parent.relname = any (v_tables)
    ) links
    group by links.tbl
    order by links.tbl
  loop
    execute format(
      'create trigger laboratory_wall_links before insert or update of %s on public.%I for each row execute function private.laboratory_links(%s)',
      r.cols, r.tbl, r.pairs
    );
  end loop;

  -- And at a clinic only when the clinic is connected to the laboratory. The tables that
  -- hang on a job carry the job's clinic already (their own foreign key says so).
  for r in
    select tbl from laboratory_tables
    where tbl in ('jobs', 'clinic_prices', 'payments', 'statements', 'invoices')
    order by tbl
  loop
    execute format(
      'alter table public.%I add constraint %I foreign key (laboratory_id, clinic_id) references public.laboratory_clinics (laboratory_id, clinic_id)',
      r.tbl, r.tbl || '_clinic_connected'
    );
  end loop;
end
$do$;

-- ---------------------------------------------------------------------------------------
-- The tables that are not one laboratory's
-- ---------------------------------------------------------------------------------------

-- A logo is a laboratory's or a clinic's, never both and never neither.
alter table public.logos add column laboratory_id uuid references public.laboratories (id);

alter table public.logos disable trigger logos_audit;
update public.logos set laboratory_id = private.only_laboratory() where clinic_id is null;
alter table public.logos enable trigger logos_audit;

alter table public.logos add constraint logos_one_holder check (
  (clinic_id is null) <> (laboratory_id is null)
);

drop index public.logos_one_current_laboratory;
create unique index logos_one_current_laboratory on public.logos (laboratory_id)
  where is_current and clinic_id is null;

create function private.keep_logo_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_mine uuid := private.current_laboratory_id();
begin
  if tg_op = 'INSERT' then
    if new.clinic_id is null and new.laboratory_id is null then
      new.laboratory_id := coalesce(v_mine, private.only_laboratory());
    end if;
    if new.laboratory_id is not null and v_mine is not null and new.laboratory_id <> v_mine then
      raise exception 'other_laboratory' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.laboratory_id is not null and v_mine is not null and old.laboratory_id <> v_mine then
    raise exception 'other_laboratory' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.laboratory_id is distinct from old.laboratory_id then
    raise exception 'laboratory_fixed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger laboratory_wall before insert or update or delete on public.logos
  for each row execute function private.keep_logo_laboratory();

-- An invitation is made by somebody of a laboratory, for that laboratory.
alter table public.invitations add column laboratory_id uuid references public.laboratories (id);

alter table public.invitations disable trigger invitations_audit;
update public.invitations set laboratory_id = private.only_laboratory() where role <> 'owner';
alter table public.invitations enable trigger invitations_audit;

create function private.keep_invitation_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.laboratory_id is null then
    new.laboratory_id := private.current_laboratory_id();
  end if;
  return new;
end
$$;

create trigger invitations_laboratory before insert on public.invitations
  for each row execute function private.keep_invitation_laboratory();

-- The audit log says whose laboratory an entry is about: the row's own when it has one,
-- else that of whoever acted. The entries so far are all the one laboratory's (a constant
-- default fills them: the log itself refuses an UPDATE).
do $do$
begin
  execute format(
    'alter table public.audit_log add column laboratory_id uuid default %L::uuid references public.laboratories (id)',
    private.only_laboratory()
  );
  alter table public.audit_log alter column laboratory_id drop default;
end
$do$;

create index audit_log_laboratory_idx on public.audit_log (laboratory_id, created_at desc);

create or replace function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_action text := nullif(current_setting('app.audit_action', true), '');
  v_before jsonb;
  v_after jsonb;
  v_id uuid;
begin
  if tg_op = 'INSERT' then
    v_after := to_jsonb(new) - 'token_hash';
    v_id := new.id;
  elsif tg_op = 'UPDATE' then
    v_before := to_jsonb(old) - 'token_hash';
    v_after := to_jsonb(new) - 'token_hash';
    v_id := new.id;
    if (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
      return null;
    end if;
  else
    v_before := to_jsonb(old) - 'token_hash';
    v_id := old.id;
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after, laboratory_id)
  values (
    (select auth.uid()),
    coalesce(v_action, tg_table_name || '.' || lower(tg_op)),
    tg_table_name,
    v_id,
    v_before,
    v_after,
    coalesce(
      (coalesce(v_after, v_before) ->> 'laboratory_id')::uuid,
      private.current_laboratory_id()
    )
  );
  return null;
end
$$;

-- ---------------------------------------------------------------------------------------
-- Who reads the shared tables
-- ---------------------------------------------------------------------------------------

-- A laboratory: its own people, the clinics that work with it, the administrator.
create policy laboratories_select_member on public.laboratories
  for select to authenticated
  using (id = (select private.current_laboratory_id()) and (select private.is_active()));

create policy laboratories_select_clinic on public.laboratories
  for select to authenticated
  using (id in (select private.clinic_laboratories()));

create policy laboratories_select_admin on public.laboratories
  for select to authenticated
  using ((select private.is_admin()));

-- A connection: the laboratory's owner, the clinic's dentists, the administrator.
create policy laboratory_clinics_select_owner on public.laboratory_clinics
  for select to authenticated
  using ((select private.is_owner()) and laboratory_id = (select private.current_laboratory_id()));

create policy laboratory_clinics_select_clinic on public.laboratory_clinics
  for select to authenticated
  using (clinic_id = (select private.current_clinic_id()));

create policy laboratory_clinics_select_admin on public.laboratory_clinics
  for select to authenticated
  using ((select private.is_admin()));

-- An owner reads and changes the clinics of the own laboratory, no longer every clinic.
-- A clinic the owner has just added is read through "created_by": its connection is made
-- right after the row, and the row must be readable the moment it is written.
drop policy clinics_select_owner on public.clinics;
create policy clinics_select_owner on public.clinics
  for select to authenticated
  using (
    (select private.is_owner())
    and (private.connected_clinic(id) or created_by = (select auth.uid()))
  );

drop policy clinics_update_owner on public.clinics;
create policy clinics_update_owner on public.clinics
  for update to authenticated
  using ((select private.is_owner()) and private.connected_clinic(id))
  with check ((select private.is_owner()) and private.connected_clinic(id));

drop policy dentists_select_owner on public.dentists;
create policy dentists_select_owner on public.dentists
  for select to authenticated
  using ((select private.is_owner()) and private.connected_clinic(clinic_id));

drop policy dentists_insert_owner on public.dentists;
create policy dentists_insert_owner on public.dentists
  for insert to authenticated
  with check ((select private.is_owner()) and private.connected_clinic(clinic_id));

drop policy dentists_update_owner on public.dentists;
create policy dentists_update_owner on public.dentists
  for update to authenticated
  using ((select private.is_owner()) and private.connected_clinic(clinic_id))
  with check ((select private.is_owner()) and private.connected_clinic(clinic_id));

-- An owner reads the accounts of the own laboratory and of the dentists of its clinics.
-- An account that is nobody's (one that waits for approval, one that was rejected) is the
-- one laboratory's while there is one, and afterwards the administrator's alone.
create function private.dentist_account_of_my_clinics(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.dentists d
    where d.profile_id = p_profile_id and private.connected_clinic(d.clinic_id)
  )
  or (
    private.only_laboratory() is not null
    and not exists (select 1 from public.dentists d where d.profile_id = p_profile_id)
  )
$$;

drop policy profiles_select_owner on public.profiles;
create policy profiles_select_owner on public.profiles
  for select to authenticated
  using (
    (select private.is_owner())
    and role <> 'admin'
    and (
      laboratory_id = (select private.current_laboratory_id())
      or (role = 'dentist' and private.dentist_account_of_my_clinics(id))
    )
  );

drop policy invitations_select_owner on public.invitations;
create policy invitations_select_owner on public.invitations
  for select to authenticated
  using (
    (select private.is_owner())
    and role <> 'owner'
    and coalesce(laboratory_id, private.only_laboratory()) = (select private.current_laboratory_id())
  );

drop policy audit_log_select_owner on public.audit_log;
create policy audit_log_select_owner on public.audit_log
  for select to authenticated
  using (
    (select private.is_owner())
    and coalesce(laboratory_id, private.only_laboratory()) = (select private.current_laboratory_id())
  );

drop policy logos_select_owner on public.logos;
create policy logos_select_owner on public.logos
  for select to authenticated
  using (
    (select private.is_owner())
    and (
      laboratory_id = (select private.current_laboratory_id())
      or (clinic_id is not null and private.connected_clinic(clinic_id))
    )
  );

-- A dentist reads the work types of the laboratories the clinic works with, not of all.
drop policy work_types_select_lab_and_dentists on public.work_types;
create policy work_types_select_lab_and_dentists on public.work_types
  for select to authenticated
  using (
    (select private.active_role()) in ('owner', 'employee')
    or (
      (select private.active_role()) = 'dentist'
      and laboratory_id in (select private.clinic_laboratories())
    )
  );

-- ---------------------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------------------

revoke all on function private.only_laboratory() from public, anon;
revoke all on function private.current_laboratory_id() from public, anon;
revoke all on function private.connected_clinic(uuid) from public, anon;
revoke all on function private.clinic_laboratories() from public, anon;
revoke all on function private.dentist_account_of_my_clinics(uuid) from public, anon;
-- The policies above are read as whoever asks, so the functions they name are open to
-- signed-in accounts (as private.is_owner() is). Each answers about the asker only.
grant execute on function private.only_laboratory() to authenticated;
-- The server's key too: the function is the default of a column.
grant execute on function private.current_laboratory_id() to authenticated, service_role;
grant execute on function private.connected_clinic(uuid) to authenticated;
grant execute on function private.clinic_laboratories() to authenticated;
grant execute on function private.dentist_account_of_my_clinics(uuid) to authenticated;

revoke all on function private.keep_profile_laboratory() from public, anon, authenticated;
revoke all on function private.connect_new_clinic() from public, anon, authenticated;
revoke all on function private.laboratory_wall() from public, anon, authenticated;
revoke all on function private.laboratory_links() from public, anon, authenticated;
revoke all on function private.keep_logo_laboratory() from public, anon, authenticated;
revoke all on function private.keep_invitation_laboratory() from public, anon, authenticated;
