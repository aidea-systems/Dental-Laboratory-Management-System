-- Several kinds of work on one job (the owner, 2027-01-02):
--
--   "you need to make a change on novi posao, person needs to be able to select several
--    vrsta radova. 1 patient can need multiple vrsta radova for example … needs ALLON4,
--    Keramička krunica, Proteza. both dentist, owner and worker (who is allowed to create
--    jobs) need the ability to select multiple items. all that items should be on 1 job.
--    Owner can then choose phase accordingly (he will have template for all combinations)."
--
-- and the owner's answers of the same day:
--
--   * each kind has a quantity ("Keramička krunica × 3");
--   * the job keeps ONE amount, the sum of its kinds, for payments and the obračun;
--   * the invoice prints a line per kind, so each kind keeps its own amount, and
--     "Promijeni cijenu" of such a job has a field per kind;
--   * "worker when he takes a phase needs to be able to select vrsta rada hes working on
--     … and then those materials should be on izjava next to allon4": a stage says which
--     kind it was for (chosen on "Završi fazu", above the materials; "Sve vrste radova"
--     for a stage of the whole job), and the declaration has a row per kind with the
--     materials of its stages;
--   * a job with one kind is as it was: no list on "Završi fazu", one line, one row.
--
-- What is new in the database:
--
--   job_work_types            the kinds of a job, in order, each with its quantity. Every
--                             job has at least one; jobs.work_type_id stays, and is the
--                             first of them.
--   job_stages.work_type_id   the kind a stage was done for; empty: the whole job.
--   job_financials.price_lines  how the job's price splits over its kinds (the owner's
--                             alone, as the price is). Empty: the price is one amount.
--   invoice_items.lines       what was printed for the job: a line per kind, or one line.
--
-- The obračun, the purchase order and the payments are untouched: they see a job and its
-- one amount, and the job's kinds as one text ("ALLON4, Keramička krunica × 3").

-- ---------------------------------------------------------------------------------------
-- 1. The kinds of work of a job
-- ---------------------------------------------------------------------------------------

create table public.job_work_types (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  work_type_id uuid not null references public.work_types (id),
  -- The order they were chosen in: the first is also jobs.work_type_id.
  position integer not null constraint job_work_types_position_positive check (position > 0),
  quantity integer not null default 1
    constraint job_work_types_quantity_range check (quantity between 1 and 999),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  laboratory_id uuid not null default private.current_laboratory_id()
    references public.laboratories (id),
  -- A kind is on a job once; more of it is its quantity. The rule holds a column that
  -- points at a row of the laboratory, so it stays inside the laboratory.
  constraint job_work_types_once unique (job_id, work_type_id)
);

create index job_work_types_work_type_idx on public.job_work_types (work_type_id);

comment on table public.job_work_types is
  'The kinds of work of a job, each with its quantity. Written by the functions that create and change a job or an inquiry (private.save_job_work_types) and by the trigger that gives every new job its first kind.';

-- The jobs there are: each has the one kind it had, once. Before the triggers exist, so
-- nothing is stamped or checked for what the migration fills in.
insert into public.job_work_types
  (job_id, work_type_id, position, quantity, created_at, created_by, laboratory_id)
select j.id, j.work_type_id, 1, 1, j.created_at, j.created_by, j.laboratory_id
from public.jobs j;

create trigger job_work_types_created_by before insert on public.job_work_types
  for each row execute function private.stamp_created_by();
create trigger laboratory_from_parent before insert on public.job_work_types
  for each row execute function private.laboratory_from_job_id();
create trigger laboratory_wall before insert or update or delete on public.job_work_types
  for each row execute function private.laboratory_wall();
-- Both links stay inside the laboratory: the job, and the kind of work (so every kind of
-- a job is one of the laboratory the job is in).
create trigger laboratory_wall_links
  before insert or update of job_id, work_type_id on public.job_work_types
  for each row execute function
    private.laboratory_links('job_id', 'jobs', 'work_type_id', 'work_types');

alter table public.job_work_types enable row level security;

-- Whoever reads the job reads its kinds: the owner, an employee while the job is in
-- production, the dentists of its clinic.
create policy job_work_types_select_owner on public.job_work_types
  for select to authenticated
  using ((select private.is_owner()));

create policy job_work_types_select_employee on public.job_work_types
  for select to authenticated
  using ((select private.has_role('employee')) and private.job_in_production(job_id));

create policy job_work_types_select_dentist on public.job_work_types
  for select to authenticated
  using (private.job_clinic_id(job_id) = (select private.current_clinic_id()));

create policy job_work_types_laboratory_wall on public.job_work_types
  as restrictive for all to authenticated
  using (
    (select private.current_laboratory_id()) is null
    or laboratory_id = (select private.current_laboratory_id())
  );

revoke all on table public.job_work_types from public, anon, authenticated;
grant select on table public.job_work_types to authenticated;

select private.make_laboratory_view('job_work_types');

-- ---------------------------------------------------------------------------------------
-- 2. The three new columns
-- ---------------------------------------------------------------------------------------

-- The kind a stage was done for. Empty: the whole job (every stage of a job with one
-- kind, and a stage of several kinds that is for all of them).
alter table public.job_stages
  add column work_type_id uuid references public.work_types (id);

comment on column public.job_stages.work_type_id is
  'The kind of work this stage was done for, said when the stage is completed. Empty: the whole job.';

drop trigger laboratory_wall_links on public.job_stages;
create trigger laboratory_wall_links
  before insert or update of job_id, work_type_id on public.job_stages
  for each row execute function
    private.laboratory_links('job_id', 'jobs', 'work_type_id', 'work_types');

-- How the price splits over the kinds: [{"work_type_id", "amount"}]. It is read only
-- while it still names exactly the job's kinds and adds up to the price
-- (private.price_lines_of); otherwise the price is one amount.
alter table public.job_financials
  add column price_lines jsonb
    constraint job_financials_price_lines_list
      check (price_lines is null or jsonb_typeof(price_lines) = 'array');

comment on column public.job_financials.price_lines is
  'The amount of each kind of work of the job, when the price is known kind by kind. The price itself stays the one figure payments are counted against.';

-- What the invoice prints for the job, as printed: [{"description", "amount", "kinds":
-- [{"work_type_id", "name", "quantity"}]}]. A line per kind, or one line for the job.
-- Empty on the lines of invoices made before: such a job is the one line the row says.
alter table public.invoice_items
  add column lines jsonb
    constraint invoice_items_lines_list
      check (lines is null or jsonb_typeof(lines) = 'array');

comment on column public.invoice_items.lines is
  'The printed lines of this job on the invoice, copied when the invoice was made: one per kind of work, or one for the whole job.';

select private.make_laboratory_view('job_stages');
select private.make_laboratory_view('job_financials');
select private.make_laboratory_view('invoice_items');

-- ---------------------------------------------------------------------------------------
-- 3. Reading and writing the kinds
-- ---------------------------------------------------------------------------------------

-- The kinds of a job as one text, in their order: "ALLON4, Keramička krunica × 3".
create function private.job_work_label(p_job_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select string_agg(
    w.name || case when k.quantity > 1 then ' × ' || k.quantity::text else '' end,
    ', ' order by k.position, w.name
  )
  from private.job_work_types k
  join private.work_types w on w.id = k.work_type_id
  where k.job_id = p_job_id
$$;

revoke all on function private.job_work_label(uuid)
from public, anon, authenticated, service_role;

-- The list a caller sent, checked: [{"work_type_id", "quantity"}], one to twenty kinds,
-- none twice, the first of them the kind the call names (p_first). No list at all means
-- that one kind, once: a caller that knows nothing of lists still makes a whole job.
create function private.read_work_types(p_first uuid, p_list jsonb)
returns table (work_type_id uuid, quantity integer, ord integer)
language plpgsql immutable set search_path = ''
as $$
declare
  v_item jsonb;
  v_seen uuid[] := '{}';
begin
  if p_list is null then
    work_type_id := p_first;
    quantity := 1;
    ord := 1;
    return next;
    return;
  end if;
  if jsonb_typeof(p_list) <> 'array' or jsonb_array_length(p_list) not between 1 and 20 then
    raise exception 'work_types_invalid';
  end if;
  ord := 0;
  for v_item in
    select x.item from jsonb_array_elements(p_list) with ordinality as x (item, n) order by x.n
  loop
    ord := ord + 1;
    begin
      work_type_id := (v_item ->> 'work_type_id')::uuid;
      quantity := coalesce((v_item ->> 'quantity')::integer, 1);
    exception when others then
      raise exception 'work_types_invalid';
    end;
    if work_type_id is null
       or quantity not between 1 and 999
       or work_type_id = any (v_seen)
       or (ord = 1 and work_type_id is distinct from p_first) then
      raise exception 'work_types_invalid';
    end if;
    v_seen := array_append(v_seen, work_type_id);
    return next;
  end loop;
end
$$;

revoke all on function private.read_work_types(uuid, jsonb)
from public, anon, authenticated, service_role;

-- Whether the list a caller sent differs from what the job has (a kind, a quantity or the
-- order), for the history entry.
create function private.job_work_types_differ(p_job_id uuid, p_first uuid, p_list jsonb)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    (
      select k.work_type_id, k.quantity, k.position
      from private.job_work_types k
      where k.job_id = p_job_id
      except
      select r.work_type_id, r.quantity, r.ord from private.read_work_types(p_first, p_list) r
    )
    union all
    (
      select r.work_type_id, r.quantity, r.ord from private.read_work_types(p_first, p_list) r
      except
      select k.work_type_id, k.quantity, k.position
      from private.job_work_types k
      where k.job_id = p_job_id
    )
  )
$$;

revoke all on function private.job_work_types_differ(uuid, uuid, jsonb)
from public, anon, authenticated, service_role;

-- Makes the job's kinds what the caller sent. The caller has decided who may change the
-- job; this decides what a list may hold: a kind that is new on the job is one its
-- laboratory offers today, and a kind a stage was done for cannot be taken off.
create function private.save_job_work_types(p_job_id uuid, p_first uuid, p_list jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_laboratory uuid;
begin
  if not private.job_work_types_differ(p_job_id, p_first, p_list) then
    return;
  end if;
  select j.laboratory_id into v_laboratory from private.jobs j where j.id = p_job_id;

  if exists (
    select 1
    from private.read_work_types(p_first, p_list) r
    where not exists (
        select 1 from private.job_work_types k
        where k.job_id = p_job_id and k.work_type_id = r.work_type_id
      )
      and not exists (
        select 1 from private.work_types w
        where w.id = r.work_type_id and w.is_active and w.laboratory_id = v_laboratory
      )
  ) then
    raise exception 'work_type_not_found';
  end if;

  if exists (
    select 1
    from private.job_stages s
    where s.job_id = p_job_id
      and s.work_type_id is not null
      and s.work_type_id not in (
        select r.work_type_id from private.read_work_types(p_first, p_list) r
      )
  ) then
    raise exception 'work_type_used_on_stage';
  end if;

  delete from private.job_work_types k
  where k.job_id = p_job_id
    and k.work_type_id not in (
      select r.work_type_id from private.read_work_types(p_first, p_list) r
    );

  update private.job_work_types k
  set position = r.ord, quantity = r.quantity
  from private.read_work_types(p_first, p_list) r
  where k.job_id = p_job_id
    and k.work_type_id = r.work_type_id
    and (k.position <> r.ord or k.quantity <> r.quantity);

  insert into public.job_work_types (job_id, work_type_id, position, quantity)
  select p_job_id, r.work_type_id, r.ord, r.quantity
  from private.read_work_types(p_first, p_list) r
  where not exists (
    select 1 from private.job_work_types k
    where k.job_id = p_job_id and k.work_type_id = r.work_type_id
  );
end
$$;

revoke all on function private.save_job_work_types(uuid, uuid, jsonb)
from public, anon, authenticated, service_role;

-- Every job has the kind it names, from the moment it exists, whatever made it. The
-- trigger's name sorts before jobs_price_new, which reads the kinds.
create function private.first_job_work_type() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.job_work_types (job_id, work_type_id, position, quantity)
  values (new.id, new.work_type_id, 1, 1)
  on conflict on constraint job_work_types_once do nothing;
  return null;
end
$$;

revoke all on function private.first_job_work_type()
from public, anon, authenticated, service_role;

create trigger jobs_first_work_type after insert on public.jobs
  for each row execute function private.first_job_work_type();

-- ---------------------------------------------------------------------------------------
-- 4. The price of a job with several kinds
-- ---------------------------------------------------------------------------------------

-- What the clinic's price list says of a job: each kind's price times its quantity,
-- added up, and the same kind by kind. A kind without a price leaves the job without
-- one: never a sum of what happens to be known (D24).
create function private.job_list_price(
  p_job_id uuid,
  p_clinic_id uuid,
  out price numeric,
  out lines jsonb
)
language sql stable security definer set search_path = ''
as $$
  select
    case when bool_and(p.price is not null)
      then sum(p.price * k.quantity)::numeric(12, 2)
    end,
    case when bool_and(p.price is not null)
      then jsonb_agg(
        jsonb_build_object(
          'work_type_id', k.work_type_id,
          'amount', (p.price * k.quantity)::numeric(12, 2)
        )
        order by k.position
      )
    end
  from private.job_work_types k
  left join private.clinic_prices p
    on p.clinic_id = p_clinic_id and p.work_type_id = k.work_type_id
  where k.job_id = p_job_id
$$;

revoke all on function private.job_list_price(uuid, uuid)
from public, anon, authenticated, service_role;

-- create_job with a list: the job got its price when its row was written, from its first
-- kind alone. Now that all its kinds are there, it is priced from the list again. Only
-- for a job that is being created; nothing copies the list to a job later.
create function private.price_job_from_list(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid;
  v_price numeric;
  v_lines jsonb;
  v_action text := current_setting('app.audit_action', true);
begin
  select j.clinic_id into v_clinic from private.jobs j where j.id = p_job_id;
  select l.price, l.lines into v_price, v_lines
  from private.job_list_price(p_job_id, v_clinic) l;

  perform private.set_audit_action('job.price_from_list');
  update private.job_financials f
  set price = v_price,
      price_lines = v_lines,
      price_source = case when v_price is null then null else 'price_list'::public.price_source end
  where f.job_id = p_job_id
    and (f.price is distinct from v_price or f.price_lines is distinct from v_lines);
  perform private.set_audit_action(v_action);
end
$$;

revoke all on function private.price_job_from_list(uuid)
from public, anon, authenticated, service_role;

-- The amounts kind by kind, while they can be trusted: they name exactly the kinds the
-- job has now and add up to its price. Otherwise nothing: the price is one amount (a
-- price typed as one figure, or kinds changed after the price was set).
create function private.price_lines_of(p_job_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select f.price_lines
  from private.job_financials f
  where f.job_id = p_job_id
    and f.price is not null
    and f.price_lines is not null
    and f.price = (
      select coalesce(sum((l.line ->> 'amount')::numeric), 0)
      from jsonb_array_elements(f.price_lines) l (line)
    )
    and not exists (
      (
        select (l.line ->> 'work_type_id')::uuid
        from jsonb_array_elements(f.price_lines) l (line)
        except
        select k.work_type_id from private.job_work_types k where k.job_id = p_job_id
      )
      union all
      (
        select k.work_type_id from private.job_work_types k where k.job_id = p_job_id
        except
        select (l.line ->> 'work_type_id')::uuid
        from jsonb_array_elements(f.price_lines) l (line)
      )
    )
$$;

revoke all on function private.price_lines_of(uuid)
from public, anon, authenticated, service_role;

-- A job on an invoice that stands keeps its price, and now also how the price splits:
-- the invoice printed both.
create or replace function private.keep_invoiced_price() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_number text;
begin
  if new.price is distinct from old.price
     or new.price_lines is distinct from old.price_lines then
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
$$;

-- "Promijeni cijenu" of a job with several kinds: an amount for each kind, and the job's
-- price is their sum. Everything a price must obey is set_job_price's own (what is paid,
-- an invoice that stands, the history entry).
create function public.set_job_price_lines(
  p_job_id uuid,
  p_lines jsonb,
  p_due_date date default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lines jsonb;
  v_sum numeric;
  v_rows integer;
  v_count integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from private.jobs j where j.id = p_job_id) then
    raise exception 'job_not_found';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'price_lines_invalid';
  end if;

  -- In the order of the job's kinds, whatever order they were sent in.
  begin
    select
      jsonb_agg(
        jsonb_build_object('work_type_id', k.work_type_id, 'amount', x.amount)
        order by k.position
      ),
      sum(x.amount),
      count(*),
      count(distinct k.work_type_id)
    into v_lines, v_sum, v_rows, v_count
    from private.job_work_types k
    join (
      select (l.line ->> 'work_type_id')::uuid as work_type_id,
             (l.line ->> 'amount')::numeric as amount
      from jsonb_array_elements(p_lines) l (line)
    ) x on x.work_type_id = k.work_type_id
    where k.job_id = p_job_id;
  exception when others then
    raise exception 'price_lines_invalid';
  end;

  -- An amount for every kind of the job, and for nothing else.
  if v_rows is distinct from jsonb_array_length(p_lines)
     or v_count <> v_rows
     or v_count <> (select count(*) from private.job_work_types k where k.job_id = p_job_id) then
    raise exception 'price_lines_invalid';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_lines) l (line)
    where (l.line ->> 'amount') is null or not private.is_money((l.line ->> 'amount')::numeric)
  ) then
    raise exception 'price_invalid';
  end if;

  perform public.set_job_price(p_job_id, v_sum, p_due_date);

  perform private.set_audit_action('job.price_set');
  update private.job_financials f
  set price_lines = v_lines, updated_at = now(), updated_by = (select auth.uid())
  where f.job_id = p_job_id and f.price_lines is distinct from v_lines;
  perform private.set_audit_action('');
end
$$;

revoke execute on function public.set_job_price_lines(uuid, jsonb, date)
from public, anon, authenticated, service_role;
grant execute on function public.set_job_price_lines(uuid, jsonb, date) to authenticated;

-- The owner's form of a price: the job's kinds, each with its amount (while the amounts
-- can be trusted) and with what the clinic's price list says of it.
create function public.job_price_lines(p_job_id uuid)
returns table (
  work_type_id uuid,
  name text,
  quantity integer,
  amount numeric,
  list_amount numeric
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_clinic uuid;
  v_lines jsonb;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select j.clinic_id into v_clinic from private.jobs j where j.id = p_job_id;
  if not found then
    raise exception 'job_not_found';
  end if;
  v_lines := private.price_lines_of(p_job_id);
  return query
    select k.work_type_id, w.name, k.quantity,
           (
             select (l.line ->> 'amount')::numeric(12, 2)
             from jsonb_array_elements(v_lines) l (line)
             where (l.line ->> 'work_type_id')::uuid = k.work_type_id
           ),
           (p.price * k.quantity)::numeric(12, 2)
    from private.job_work_types k
    join private.work_types w on w.id = k.work_type_id
    left join private.clinic_prices p
      on p.clinic_id = v_clinic and p.work_type_id = k.work_type_id
    where k.job_id = p_job_id
    order by k.position, w.name;
end
$$;

revoke execute on function public.job_price_lines(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.job_price_lines(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 5. What an invoice prints for a job
-- ---------------------------------------------------------------------------------------

-- A line per kind with its amount, while the job's price is known kind by kind; one line
-- with all its kinds and the job's price otherwise. Each line says which kinds it is
-- about, for the declaration.
create function private.invoice_lines_of(p_job_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with kinds as (
    select k.work_type_id, k.quantity, k.position, w.name,
           w.name || case when k.quantity > 1 then ' × ' || k.quantity::text else '' end
             as label,
           (
             select (l.line ->> 'amount')::numeric(12, 2)
             from jsonb_array_elements(private.price_lines_of(p_job_id)) l (line)
             where (l.line ->> 'work_type_id')::uuid = k.work_type_id
           ) as amount
    from private.job_work_types k
    join private.work_types w on w.id = k.work_type_id
    where k.job_id = p_job_id
  )
  select case
    when (select count(*) from kinds) > 1 and private.price_lines_of(p_job_id) is not null then (
      select jsonb_agg(
        jsonb_build_object(
          'description', left(c.label, 300),
          'amount', c.amount,
          'kinds', jsonb_build_array(
            jsonb_build_object(
              'work_type_id', c.work_type_id, 'name', c.name, 'quantity', c.quantity
            )
          )
        )
        order by c.position, c.name
      )
      from kinds c
    )
    else jsonb_build_array(
      jsonb_build_object(
        'description',
        left((select string_agg(c.label, ', ' order by c.position, c.name) from kinds c), 300),
        'amount', (select f.price from private.job_financials f where f.job_id = p_job_id),
        'kinds', (
          select jsonb_agg(
            jsonb_build_object(
              'work_type_id', c.work_type_id, 'name', c.name, 'quantity', c.quantity
            )
            order by c.position, c.name
          )
          from kinds c
        )
      )
    )
  end
$$;

revoke all on function private.invoice_lines_of(uuid)
from public, anon, authenticated, service_role;
-- ---------------------------------------------------------------------------------------
-- 6. The functions that create and change a job take the list
-- ---------------------------------------------------------------------------------------
--
-- Each keeps p_work_type_id, the first kind, and gets p_work_types: the whole list with
-- quantities, [{"work_type_id", "quantity"}], whose first entry is that kind. Left out,
-- the job has the one kind, once. What follows is each function as it was, with the list
-- added and nothing else changed.

-- create_job
drop function public.create_job(
  uuid, uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
);

CREATE OR REPLACE FUNCTION public.create_job(p_clinic_id uuid, p_dentist_id uuid, p_work_type_id uuid, p_template_id uuid, p_description text DEFAULT NULL::text, p_lab_instruction text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT 'normal'::public.job_priority, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text, p_work_types jsonb DEFAULT NULL::jsonb)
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
  -- The owner, or an employee the owner gave the right to.
  if not private.can_create_jobs() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if not exists (select 1 from private.clinics c where c.id = p_clinic_id and c.is_active) then
    raise exception 'clinic_not_found';
  end if;
  -- Part 5: no new job for a clinic that left.
  if not private.working_with(p_clinic_id) then
    raise exception 'clinic_not_connected';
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

  -- The row has its first kind and the price of that kind alone (two triggers). With a
  -- list it gets the rest, and its price from the clinic's list for all of them.
  if p_work_types is not null then
    perform private.save_job_work_types(v_job_id, p_work_type_id, p_work_types);
    perform private.price_job_from_list(v_job_id);
  end if;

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

revoke execute on function public.create_job(
  uuid, uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.create_job(
  uuid, uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text, jsonb
) to authenticated;

-- create_simple_job: the typed price is the job's one amount, whatever its kinds
drop function public.create_simple_job(
  uuid, uuid, uuid, numeric, text, text, date, date, public.job_priority, text, text, text
);

CREATE OR REPLACE FUNCTION public.create_simple_job(p_clinic_id uuid, p_dentist_id uuid, p_work_type_id uuid, p_price numeric, p_description text DEFAULT NULL::text, p_lab_instruction text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT 'normal'::public.job_priority, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text, p_work_types jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_template uuid;
  v_job uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_template := private.simple_template();
  if p_price is null then
    raise exception 'price_required';
  end if;

  -- Every check of a job and of a price is those functions' own.
  v_job := public.create_job(
    p_clinic_id => p_clinic_id,
    p_dentist_id => p_dentist_id,
    p_work_type_id => p_work_type_id,
    p_template_id => v_template,
    p_description => p_description,
    p_lab_instruction => p_lab_instruction,
    p_requested_date => p_requested_date,
    p_expected_date => p_expected_date,
    p_priority => p_priority,
    p_patient_name => p_patient_name,
    p_patient_reference => p_patient_reference,
    p_case_description => p_case_description,
    p_work_types => p_work_types
  );
  perform public.set_job_price(v_job, p_price);
  return v_job;
end
$function$;

revoke execute on function public.create_simple_job(
  uuid, uuid, uuid, numeric, text, text, date, date, public.job_priority, text, text, text, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.create_simple_job(
  uuid, uuid, uuid, numeric, text, text, date, date, public.job_priority, text, text, text, jsonb
) to authenticated;

-- update_job
drop function public.update_job(
  uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text
);

CREATE OR REPLACE FUNCTION public.update_job(p_job_id uuid, p_dentist_id uuid, p_work_type_id uuid, p_description text DEFAULT NULL::text, p_lab_instruction text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_expected_date date DEFAULT NULL::date, p_priority public.job_priority DEFAULT NULL::public.job_priority, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text, p_work_types jsonb DEFAULT NULL::jsonb)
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
  -- Another first kind, another kind among them, a quantity or their order.
  if p_work_type_id is distinct from v_job.work_type_id
     or private.job_work_types_differ(p_job_id, p_work_type_id, p_work_types) then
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

  perform private.save_job_work_types(p_job_id, p_work_type_id, p_work_types);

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

revoke execute on function public.update_job(
  uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text, jsonb
) from public, anon, authenticated, service_role;
grant execute on function public.update_job(
  uuid, uuid, uuid, text, text, date, date, public.job_priority, text, text, text, jsonb
) to authenticated;

-- submit_inquiry
drop function public.submit_inquiry(uuid, text, date, text, text, text);

CREATE OR REPLACE FUNCTION public.submit_inquiry(p_work_type_id uuid, p_description text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text, p_work_types jsonb DEFAULT NULL::jsonb)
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

  -- The inquiry goes to the laboratory of its first kind; the rest are that
  -- laboratory's too, or the list is refused.
  if p_work_types is not null then
    perform private.save_job_work_types(v_job_id, p_work_type_id, p_work_types);
  end if;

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

revoke execute on function public.submit_inquiry(uuid, text, date, text, text, text, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.submit_inquiry(uuid, text, date, text, text, text, jsonb)
to authenticated;

-- update_inquiry
drop function public.update_inquiry(uuid, uuid, text, date, text, text, text);

CREATE OR REPLACE FUNCTION public.update_inquiry(p_job_id uuid, p_work_type_id uuid, p_description text DEFAULT NULL::text, p_requested_date date DEFAULT NULL::date, p_patient_name text DEFAULT NULL::text, p_patient_reference text DEFAULT NULL::text, p_case_description text DEFAULT NULL::text, p_work_types jsonb DEFAULT NULL::jsonb)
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
      -- Part 5: a clinic with several laboratories reads the kinds of work of each. An
      -- inquiry stays where it was sent: another laboratory's kind of work is not there.
      and w.laboratory_id = v_job.laboratory_id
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
  if p_work_type_id is distinct from v_job.work_type_id
     or private.job_work_types_differ(p_job_id, p_work_type_id, p_work_types) then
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

  perform private.save_job_work_types(p_job_id, p_work_type_id, p_work_types);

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

revoke execute on function public.update_inquiry(uuid, uuid, text, date, text, text, text, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.update_inquiry(uuid, uuid, text, date, text, text, text, jsonb)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 7. A stage says which kind it was for
-- ---------------------------------------------------------------------------------------
--
-- complete_stage gets p_work_type_id: one of the job's kinds, or nothing for a stage of
-- the whole job. The materials of the stage are then that kind's on the declaration.

-- complete_stage
drop function public.complete_stage(uuid, text, uuid, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.complete_stage(p_stage_id uuid, p_note text, p_request_id uuid, p_next_assignee_id uuid DEFAULT NULL::uuid, p_materials jsonb DEFAULT NULL::jsonb, p_work_type_id uuid DEFAULT NULL::uuid)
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
  if p_work_type_id is not null and not exists (
    select 1 from private.job_work_types k
    where k.job_id = v_job.id and k.work_type_id = p_work_type_id
  ) then
    raise exception 'work_type_not_on_job';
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
      note = v_note, completion_key = p_request_id, work_type_id = p_work_type_id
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

revoke execute on function public.complete_stage(uuid, text, uuid, uuid, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.complete_stage(uuid, text, uuid, uuid, jsonb, uuid)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 8. The price
-- ---------------------------------------------------------------------------------------

-- The price a job starts with: the list's, for all its kinds
CREATE OR REPLACE FUNCTION private.price_new_job()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_price numeric(12, 2);
  v_lines jsonb;
  v_action text := current_setting('app.audit_action', true);
begin
  if new.status = 'inquiry' or new.closed_at is not null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'inquiry' then
    return null;
  end if;

  -- Every kind of the job times its quantity; a kind without a price leaves the job
  -- without one. (A job that is being created has its first kind alone here;
  -- create_job prices it again once the rest are written.)
  select l.price, l.lines into v_price, v_lines
  from private.job_list_price(new.id, new.clinic_id) l;

  perform private.set_audit_action('job.price_from_list');
  insert into public.job_financials
    (job_id, clinic_id, price, price_lines, price_source, created_by)
  values (
    new.id, new.clinic_id, v_price, v_lines,
    case when v_price is null then null else 'price_list'::public.price_source end,
    (select auth.uid())
  )
  on conflict (job_id) do nothing;
  perform private.set_audit_action(v_action);
  return null;
end
$function$;

-- set_job_price: a new figure for the whole job forgets the split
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
      -- One figure typed for the job: how it splits is no longer known.
      -- set_job_price_lines writes the split after calling this.
      price_lines = case
        when p_price is distinct from v_financials.price then null
        else f.price_lines
      end,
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

-- job_finance: what the list says is the sum for all the job's kinds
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
           (select l.price from private.job_list_price(j.id, j.clinic_id) l),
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

-- ---------------------------------------------------------------------------------------
-- 9. The invoice and the declaration
-- ---------------------------------------------------------------------------------------

-- create_invoice: the job's row names all its kinds and keeps the lines to print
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
    -- Finished or still in production: whatever is on the obračun (a cancelled job is
    -- not, and an inquiry never was).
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
    (invoice_id, job_id, position, job_number, description, dentist_name, amount, lines,
     created_by)
  select v_id, j.id, (row_number() over (order by j.created_at, j.number))::integer,
         j.number, left(private.job_work_label(j.id), 300), d.full_name, f.price,
         private.invoice_lines_of(j.id), v_me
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

-- invoice_document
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
    -- What is printed: a line per kind of work of each job, or the job's one line.
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'position', x.printed,
            'job_number', x.job_number,
            'description', x.description,
            'dentist_name', x.dentist_name,
            'amount', x.amount
          )
          order by x.printed
        )
        from (
          select (row_number() over (order by it.position, l.n))::integer as printed,
                 it.job_number, it.dentist_name,
                 coalesce(l.line ->> 'description', it.description) as description,
                 coalesce((l.line ->> 'amount')::numeric(12, 2), it.amount) as amount
          from private.invoice_items it
          left join lateral jsonb_array_elements(it.lines) with ordinality as l (line, n)
            on true
          where it.invoice_id = v_invoice.id
        ) x
      ),
      '[]'::jsonb
    )
  );
end
$function$;

-- clinic_order_document: the purchase order has the invoice's printed lines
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
    -- The lines the invoice prints: a line per kind of work of each job, or the job's
    -- one line. The order is for that invoice, so the two say the same.
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'position', x.printed,
            'job_number', x.job_number,
            'description', x.description,
            'dentist_name', x.dentist_name,
            'amount', x.amount
          )
          order by x.printed
        )
        from (
          select (row_number() over (order by it.position, l.n))::integer as printed,
                 it.job_number, it.dentist_name,
                 coalesce(l.line ->> 'description', it.description) as description,
                 coalesce((l.line ->> 'amount')::numeric(12, 2), it.amount) as amount
          from private.invoice_items it
          left join lateral jsonb_array_elements(it.lines) with ordinality as l (line, n)
            on true
          where it.invoice_id = v_invoice.id
        ) x
      ),
      '[]'::jsonb
    )
  );
end
$function$;

-- The declaration: a row per kind
create or replace function public.declaration_document(p_invoice_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_laboratory uuid := private.current_laboratory_id();
  v_invoice public.invoices;
begin
  if not private.is_owner() or v_laboratory is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_invoice := private.declaration_invoice(p_invoice_id);

  return jsonb_build_object(
    'invoice_id', v_invoice.id,
    'invoice_number', v_invoice.number,
    'number', (select d.number from private.declarations d where d.invoice_id = v_invoice.id),
    'proposed_number', coalesce(
      (
        select c.value
        from public.counters c
        where c.key = 'declaration' and c.laboratory_id = v_laboratory
      ),
      0
    ) + 1,
    'orderer', v_invoice.clinic_name,
    'order_number', (
      select o.number from private.purchase_orders o where o.invoice_id = v_invoice.id
    ),
    'laboratory_name', v_invoice.issuer_name,
    'laboratory_address', v_invoice.issuer_address,
    'patient', (
      select min(p.patient_name)
      from private.invoice_items it
      join private.job_patient_data p on p.job_id = it.job_id
      where it.invoice_id = v_invoice.id
        and nullif(btrim(p.patient_name), '') is not null
    ),
    -- A row per kind of work of each job, as the invoice printed them, with the materials
    -- of the stages done for that kind and of the stages done for the whole job. A job of
    -- an invoice made before kinds were kept is the one row it was.
    'products', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'job_number', x.job_number,
            'name', x.name,
            'materials', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object('name', used.name, 'lot', used.lot_number)
                  order by used.name, used.lot_number
                )
                from (
                  select m.name, l.lot_number
                  from private.inventory_transactions t
                  join private.material_lots l on l.id = t.lot_id
                  join private.materials m on m.id = l.material_id
                  left join private.job_stages s on s.id = t.stage_id
                  where t.job_id = x.job_id
                    and t.type in ('consumption', 'reversal')
                    and (
                      x.work_type_id is null
                      or s.work_type_id is null
                      or s.work_type_id = x.work_type_id
                    )
                  group by m.name, l.lot_number, t.lot_id
                  having -sum(t.quantity_change) > 0
                ) used
              ),
              '[]'::jsonb
            )
          )
          order by x.position, x.line_n, x.kind_n
        )
        from (
          select it.job_id, it.job_number, it.position,
                 coalesce(l.n, 1) as line_n, coalesce(k.n, 1) as kind_n,
                 case
                   when k.kind is null then it.description
                   else (k.kind ->> 'name')
                     || case
                          when (k.kind ->> 'quantity')::integer > 1
                            then ' × ' || (k.kind ->> 'quantity')
                          else ''
                        end
                 end as name,
                 (k.kind ->> 'work_type_id')::uuid as work_type_id
          from private.invoice_items it
          left join lateral jsonb_array_elements(it.lines) with ordinality as l (line, n)
            on true
          left join lateral jsonb_array_elements(l.line -> 'kinds') with ordinality as k (kind, n)
            on true
          where it.invoice_id = v_invoice.id
        ) x
      ),
      '[]'::jsonb
    )
  );
end
$$;

-- ---------------------------------------------------------------------------------------
-- 10. Whatever names a job's kind of work names all of them
-- ---------------------------------------------------------------------------------------

-- The jobs of an obračun
CREATE OR REPLACE FUNCTION private.statement_lines()
 RETURNS TABLE(statement_id uuid, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoice_id uuid, invoice_number text, added_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select sj.statement_id, j.id, j.number, private.job_work_label(j.id), j.status, f.price,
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

-- The jobs that can go on an obračun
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
    select j.id, j.number, private.job_work_label(j.id), d.id, d.full_name, j.status, f.price,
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

-- What a clinic owes, job by job
CREATE OR REPLACE FUNCTION public.clinic_debt()
 RETURNS TABLE(job_id uuid, job_number text, work_type_name text, price numeric, paid numeric, outstanding numeric, due_date date, overdue boolean, laboratory_name text)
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
    select j.id, j.number, private.job_work_label(j.id), b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false),
           (select lab.name from public.laboratories lab where lab.id = j.laboratory_id)
    from private.job_balances() b
    join private.jobs j on j.id = b.job_id
    join private.work_types w on w.id = j.work_type_id
    where b.clinic_id = v_clinic and b.outstanding > 0
      and not private.laboratory_is_free(j.laboratory_id)
    order by b.due_date nulls last, j.received_date, j.number
    limit 500;
end
$function$;

-- A clinic's open jobs, for a payment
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
    select j.id, j.number, private.job_work_label(j.id), j.received_date, j.status, j.closed_at is not null,
           b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false)
    from private.job_balances() b
    join private.jobs j on j.id = b.job_id
    join private.work_types w on w.id = j.work_type_id
    where b.clinic_id = p_clinic_id and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number;
end
$function$;

-- Jobs without a price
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
    select j.id, j.number, c.name, private.job_work_label(j.id), j.received_date
    from private.job_financials f
    join private.jobs j on j.id = f.job_id
    join private.clinics c on c.id = j.clinic_id
    join private.work_types w on w.id = j.work_type_id
    where f.price is null and j.closed_at is null
    order by j.received_date, j.number
    limit 500;
end
$function$;

-- The owner's list: all the kinds in the column and in the search; the filter finds a job
-- under each of its kinds; the order by kind of work is by the first
CREATE OR REPLACE FUNCTION public.owner_jobs(p_scope text DEFAULT 'active'::text, p_query text DEFAULT NULL::text, p_statuses public.job_status[] DEFAULT NULL::public.job_status[], p_clinic_id uuid DEFAULT NULL::uuid, p_work_type_id uuid DEFAULT NULL::uuid, p_assignee_id uuid DEFAULT NULL::uuid, p_priority public.job_priority DEFAULT NULL::public.job_priority, p_due text DEFAULT NULL::text, p_stage_key text DEFAULT NULL::text, p_delivery text DEFAULT NULL::text, p_completed_from date DEFAULT NULL::date, p_deadline_from date DEFAULT NULL::date, p_deadline_to date DEFAULT NULL::date, p_sort text DEFAULT 'default'::text, p_descending boolean DEFAULT false, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, number text, status public.job_status, priority public.job_priority, deadline date, received_date date, completed_at timestamp with time zone, archived_at timestamp with time zone, closed_reason public.job_closed_reason, needs_info boolean, current_stage_name text, stage_key text, stage_status public.stage_status, stage_sequence integer, assignee_id uuid, assignee_name text, clinic_id uuid, clinic_name text, dentist_name text, work_type_name text, delivery_status public.delivery_status, delivery_method public.delivery_method, total bigint, patient_name text)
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
    when 'patient' then format(v_fold || ' %s nulls last', 'p.patient_name', v_direction)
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
      a.full_name, j.clinic_id, c.name, d.full_name,
      (select string_agg(kw.name || case when k.quantity > 1 then ' × ' || k.quantity::text else '' end, ', ' order by k.position, kw.name) from private.job_work_types k join private.work_types kw on kw.id = k.work_type_id where k.job_id = j.id),
      dl.status, dl.method,
      count(*) over (), p.patient_name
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
          ' ', j.number, c.name, d.full_name,
          (select string_agg(kw.name || case when k.quantity > 1 then ' × ' || k.quantity::text else '' end, ', ' order by k.position, kw.name) from private.job_work_types k join private.work_types kw on kw.id = k.work_type_id where k.job_id = j.id),
          j.description, p.patient_name,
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
      -- A job is found under each of its kinds.
      and (
        $4::uuid is null
        or j.work_type_id = $4
        or exists (
          select 1 from private.job_work_types k
          where k.job_id = j.id and k.work_type_id = $4
        )
      )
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
