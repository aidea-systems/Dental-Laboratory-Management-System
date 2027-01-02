-- A clinic's purchase order is made from a job, before the invoice.
--
-- The owner, 2027-01-02: "Dentist should have 'Kreiraj narudžbenicu' when he goes to
-- Poslovi and presses on Posao. He should be able to select items that will be in
-- narudzbenica (materials arent visible there). For example JOB-0003 he can select create
-- narudzbenica for poslovi ALLON6 and ALLON5. That narudzbenica should be downloadable for
-- Owner (laboratory) from his profile. He should see it under Poslovi-posao and then in
-- files. ... Dentist sends Upit, owner accepts it and starts working on it. Dentist creates
-- narudžbenica (for his selection of items) and owner creates obračun. Then owner creates
-- R1 for items matching narudžbenica and 'unesi uplatu' for jobs that are not in
-- narudzbenica when dentist pays him. After all that is done owner creates Izjava, izjava
-- should check if there are any Narudžbenica created and take narudzbenica number ... if
-- there are no Narudžbenica then patient name is there. Under mjesto/datum, mjesto is
-- always the same and always city lab is in ... but date should be modifiable."
--
-- Asked and answered the same day: the order lists items only, no prices; the button that
-- made an order from an invoice goes, and the orders made that way stay; a job can have
-- several orders, each kind of work on one of them, and the doctor can cancel an order
-- while none of its kinds is on an invoice; a job whose every part is on an invoice or
-- paid moves to the doctor's "Završeni poslovi".
--
--   * purchase_orders holds both: an old order hangs on its invoice, a new one on its job
--     and names the kinds of work it is for (items). Exactly one of the two.
--   * create_clinic_order (from an invoice) is gone. create_job_order, cancel_job_order,
--     job_orders and job_order_document take its place.
--   * An obračun's line says which orders hold it; the declaration's "radni nalog" is the
--     numbers of the orders that hold what its invoice holds.
--   * The declaration's place is the city of the laboratory's address, always: the column
--     that kept a typed place goes.

-- ---------------------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------------------

alter table public.purchase_orders
  alter column invoice_id drop not null,
  add column job_id uuid references public.jobs (id),
  add column items jsonb,
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references public.profiles (id),
  add constraint purchase_orders_one_parent
    check ((invoice_id is null) <> (job_id is null)),
  add constraint purchase_orders_items
    check (
      (job_id is null and items is null)
      or (job_id is not null and jsonb_typeof(items) = 'array'
          and jsonb_array_length(items) between 1 and 20)
    ),
  add constraint purchase_orders_cancelled
    check (
      (cancelled_at is null and cancelled_by is null)
      or (cancelled_at is not null and job_id is not null)
    );

create index purchase_orders_job_idx on public.purchase_orders (job_id)
  where job_id is not null;

comment on table public.purchase_orders is
  'A clinic''s purchase order: for kinds of work of one job (create_job_order), or, made before 2027-01-02, for one invoice. Never changed or deleted; one made from a job can be cancelled (cancel_job_order).';
comment on column public.purchase_orders.items is
  'The kinds of work of the job the order is for, as they were named that day: [{"work_type_id", "name", "quantity"}].';

-- Whose laboratory an order is: its job's, or its invoice's.
create function private.laboratory_from_order_parent() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.job_id is not null then
    select j.laboratory_id into new.laboratory_id from public.jobs j where j.id = new.job_id;
  else
    select i.laboratory_id into new.laboratory_id
    from public.invoices i where i.id = new.invoice_id;
  end if;
  return new;
end
$$;

revoke all on function private.laboratory_from_order_parent()
from public, anon, authenticated, service_role;

drop trigger laboratory_from_parent on public.purchase_orders;
create trigger laboratory_from_parent
  before insert on public.purchase_orders
  for each row execute function private.laboratory_from_order_parent();

drop trigger laboratory_wall_links on public.purchase_orders;
create trigger laboratory_wall_links
  before insert or update of invoice_id, job_id on public.purchase_orders
  for each row execute function
    private.laboratory_links('invoice_id', 'invoices', 'job_id', 'jobs');

-- An order keeps what it says. The one change there is: an order made from a job is
-- cancelled, once.
create function private.keep_order_facts() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.job_id is not null
     and old.cancelled_at is null
     and new.cancelled_at is not null
     and (to_jsonb(new) - 'cancelled_at' - 'cancelled_by')
         = (to_jsonb(old) - 'cancelled_at' - 'cancelled_by') then
    return new;
  end if;
  raise exception 'append_only'
    using errcode = '42501', detail = format('%I is append-only', tg_table_name);
end
$$;

revoke all on function private.keep_order_facts()
from public, anon, authenticated, service_role;

drop trigger purchase_orders_keep_facts on public.purchase_orders;
create trigger purchase_orders_keep_facts
  before update or delete on public.purchase_orders
  for each row execute function private.keep_order_facts();

select private.make_laboratory_view('purchase_orders');

-- The place a declaration names is the laboratory's city, always: nothing is kept.
drop view private.declarations;
alter table public.declarations drop column place;
select private.make_laboratory_view('declarations');

comment on column public.declarations.issued_on is
  'The day written on the sheet. Null: the day it is drawn. The place is never kept: it is the city of the laboratory''s address.';

-- ---------------------------------------------------------------------------------------
-- 2. Which orders hold a part of a job
-- ---------------------------------------------------------------------------------------

-- The numbers of the orders that stand and hold a kind of work of a job; for a job asked
-- about as a whole, of every order of it that stands.
create function private.part_orders(p_job_id uuid, p_work_type_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select string_agg(o.number, ', ' order by o.order_date, o.created_at, o.number)
  from private.purchase_orders o
  where o.job_id = p_job_id
    and o.cancelled_at is null
    and (
      p_work_type_id is null
      or exists (
        select 1 from jsonb_array_elements(o.items) e
        where (e ->> 'work_type_id')::uuid = p_work_type_id
      )
    )
$$;

revoke all on function private.part_orders(uuid, uuid)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 3. An order is made from a job, and cancelled
-- ---------------------------------------------------------------------------------------

drop function public.create_clinic_order(uuid);

create function public.create_job_order(p_job_id uuid, p_work_type_ids uuid[]) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
  v_job public.jobs;
  v_items jsonb;
  v_count integer;
  v_id uuid;
  v_taken text;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_work_type_ids is null
     or cardinality(p_work_type_ids) not between 1 and 20
     or array_position(p_work_type_ids, null) is not null
     or (select count(distinct x) from unnest(p_work_type_ids) x) <> cardinality(p_work_type_ids)
  then
    raise exception 'order_items_invalid';
  end if;

  -- The job is held while the order is made, so two presses make one order.
  select j.* into v_job
  from private.jobs j
  where j.id = p_job_id and j.clinic_id = v_clinic
  for no key update of j;
  if not found then
    raise exception 'job_not_found';
  end if;
  -- The laboratory has accepted the work, and did not close it without doing it.
  if v_job.status = 'inquiry' or v_job.closed_reason is not null then
    raise exception 'order_job_not_accepted';
  end if;

  select jsonb_agg(
           jsonb_build_object(
             'work_type_id', k.work_type_id, 'name', w.name, 'quantity', k.quantity
           )
           order by k.position
         ),
         count(*)
  into v_items, v_count
  from private.job_work_types k
  join private.work_types w on w.id = k.work_type_id
  where k.job_id = v_job.id and k.work_type_id = any (p_work_type_ids);
  if v_count <> cardinality(p_work_type_ids) then
    raise exception 'order_items_invalid';
  end if;

  -- The same kinds again: the order there is.
  select o.id into v_id
  from private.purchase_orders o
  where o.job_id = v_job.id
    and o.cancelled_at is null
    and jsonb_array_length(o.items) = v_count
    and not exists (
      select 1 from jsonb_array_elements(o.items) e
      where (e ->> 'work_type_id')::uuid <> all (p_work_type_ids)
    );
  if found then
    return v_id;
  end if;

  -- A kind of work is on one order.
  select min(o.number) into v_taken
  from private.purchase_orders o
  cross join lateral jsonb_array_elements(o.items) e
  where o.job_id = v_job.id
    and o.cancelled_at is null
    and (e ->> 'work_type_id')::uuid = any (p_work_type_ids);
  if v_taken is not null then
    raise exception 'order_item_taken'
      using detail = jsonb_build_object('order', v_taken)::text;
  end if;

  perform private.set_audit_action('order.created');
  insert into public.purchase_orders (job_id, clinic_id, number, order_date, items, created_by)
  values (
    v_job.id, v_clinic,
    private.next_order_number(v_clinic, private.today()),
    private.today(), v_items, (select auth.uid())
  )
  returning id into v_id;
  perform private.set_audit_action('');
  return v_id;
end
$$;

revoke execute on function public.create_job_order(uuid, uuid[])
from public, anon, authenticated, service_role;
grant execute on function public.create_job_order(uuid, uuid[]) to authenticated;

-- The doctor takes an order back while the laboratory has invoiced none of what it is for.
-- It keeps its number and stays on the job's list, marked.
create function public.cancel_job_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
  v_order public.purchase_orders;
  v_invoice text;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select o.* into v_order
  from private.purchase_orders o
  where o.id = p_order_id and o.clinic_id = v_clinic and o.job_id is not null
  for no key update of o;
  if not found then
    raise exception 'order_not_found';
  end if;
  if v_order.cancelled_at is not null then
    return;
  end if;

  select min(i.number) into v_invoice
  from private.invoice_items it
  join private.invoices i on i.id = it.invoice_id
  where it.job_id = v_order.job_id
    and not it.voided
    and exists (
      select 1 from jsonb_array_elements(v_order.items) e
      where private.item_covers(it.lines, (e ->> 'work_type_id')::uuid)
    );
  if v_invoice is not null then
    raise exception 'order_item_invoiced'
      using detail = jsonb_build_object('invoice', v_invoice)::text;
  end if;

  perform private.set_audit_action('order.cancelled');
  update private.purchase_orders o
  set cancelled_at = now(), cancelled_by = (select auth.uid())
  where o.id = v_order.id;
  perform private.set_audit_action('');
end
$$;

revoke execute on function public.cancel_job_order(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.cancel_job_order(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. Who reads the orders of a job: the doctors of its clinic and the owner of its
--    laboratory
-- ---------------------------------------------------------------------------------------

-- Whether the caller may read the orders of this job. Null when there is no such job for
-- the caller.
create function private.order_reader(p_job_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from private.jobs j
    where j.id = p_job_id
      and (
        (private.is_owner() and j.laboratory_id = private.current_laboratory_id())
        or (private.has_role('dentist') and j.clinic_id = private.current_clinic_id())
      )
  )
$$;

revoke all on function private.order_reader(uuid)
from public, anon, authenticated, service_role;

create function public.job_orders(p_job_id uuid)
returns table (
  order_id uuid,
  number text,
  order_date date,
  cancelled boolean,
  items text,
  work_type_ids uuid[]
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not private.order_reader(p_job_id) then
    return;
  end if;
  return query
    select o.id, o.number, o.order_date, o.cancelled_at is not null,
           (
             select string_agg(
                      (e.item ->> 'name')
                      || case
                           when (e.item ->> 'quantity')::integer > 1
                             then ' × ' || (e.item ->> 'quantity')
                           else ''
                         end,
                      ', ' order by e.n
                    )
             from jsonb_array_elements(o.items) with ordinality as e (item, n)
           ),
           array(
             select (e.item ->> 'work_type_id')::uuid
             from jsonb_array_elements(o.items) with ordinality as e (item, n)
             order by e.n
           )
    from private.purchase_orders o
    where o.job_id = p_job_id
    order by o.order_date, o.created_at, o.number;
end
$$;

revoke execute on function public.job_orders(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.job_orders(uuid) to authenticated;

-- What an order's PDF is drawn from: who orders, from whom, and the kinds of work. No
-- amount, no material and nothing of a patient.
create function public.job_order_document(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_order public.purchase_orders;
  v_job public.jobs;
begin
  if not (private.is_owner() or private.has_role('dentist')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select o.* into v_order
  from private.purchase_orders o
  where o.id = p_order_id and o.job_id is not null and o.cancelled_at is null;
  if not found or not private.order_reader(v_order.job_id) then
    raise exception 'order_not_found';
  end if;
  select j.* into v_job from private.jobs j where j.id = v_order.job_id;

  return jsonb_build_object(
    'order_id', v_order.id,
    'clinic_id', v_order.clinic_id,
    'number', v_order.number,
    'order_date', v_order.order_date,
    'job_number', v_job.number,
    'dentist_name', (select d.full_name from private.dentists d where d.id = v_job.dentist_id),
    'buyer', (
      select jsonb_build_object('name', c.name, 'address', c.address, 'oib', c.oib)
      from private.clinics c where c.id = v_order.clinic_id
    ),
    -- The laboratory as its invoices name it; its name alone while it has not said more.
    'supplier', (
      select jsonb_build_object(
        'name', coalesce(nullif(btrim(s.issuer_name), ''), lab.name),
        'address', nullif(btrim(s.issuer_address), ''),
        'oib', nullif(btrim(s.issuer_oib), '')
      )
      from public.laboratories lab
      left join private.invoice_settings s on s.laboratory_id = lab.id
      where lab.id = v_job.laboratory_id
    ),
    'items', (
      select jsonb_agg(
        jsonb_build_object(
          'position', e.n, 'name', e.item ->> 'name', 'quantity', (e.item ->> 'quantity')::integer
        )
        order by e.n
      )
      from jsonb_array_elements(v_order.items) with ordinality as e (item, n)
    )
  );
end
$$;

revoke execute on function public.job_order_document(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.job_order_document(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 5. The doctor's "Završeni poslovi": the clinic's jobs with nothing left to invoice or pay
-- ---------------------------------------------------------------------------------------

-- A job is settled once every part of it is on an invoice that stands or paid in full. A
-- free laboratory records no payment and makes no invoice: its job is settled once it is
-- delivered.
create function public.clinic_settled_jobs() returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with mine as (
      select j.id, private.laboratory_is_free(j.laboratory_id) as free
      from private.jobs j
      where j.clinic_id = v_clinic
        and j.status <> 'inquiry'
        and j.closed_reason is null
    ),
    parts as (
      select p.job_id,
             bool_and(
               p.invoice_id is not null or (p.amount > 0 and p.paid >= p.amount)
             ) as settled
      from private.job_parts((select array_agg(m.id) from mine m where not m.free)) p
      group by p.job_id
    )
    select m.id
    from mine m
    where case
            when m.free then exists (
              select 1 from private.deliveries d
              where d.job_id = m.id and d.is_current and d.status = 'delivered'
            )
            else coalesce((select p.settled from parts p where p.job_id = m.id), false)
          end;
end
$$;

revoke execute on function public.clinic_settled_jobs()
from public, anon, authenticated, service_role;
grant execute on function public.clinic_settled_jobs() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 6. A kind of work that is on an order stays on the job
-- ---------------------------------------------------------------------------------------

-- save_job_work_types
CREATE OR REPLACE FUNCTION private.save_job_work_types(p_job_id uuid, p_first uuid, p_list jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_laboratory uuid;
begin
  if not private.job_work_types_differ(p_job_id, p_first, p_list) then
    return;
  end if;
  select j.laboratory_id into v_laboratory from private.jobs j where j.id = p_job_id;

  -- An invoice that stands says which kinds it is for: they stay as they are.
  if exists (
    select 1 from private.invoice_items it where it.job_id = p_job_id and not it.voided
  ) then
    raise exception 'job_kinds_invoiced'
      using detail = jsonb_build_object(
        'invoice', (
          select i.number
          from private.invoice_items it
          join private.invoices i on i.id = it.invoice_id
          where it.job_id = p_job_id and not it.voided
          order by i.created_at, i.id
          limit 1
        )
      )::text;
  end if;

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

  -- The clinic's order names the kind: it is cancelled before the kind is taken off.
  if exists (
    select 1
    from private.purchase_orders o
    cross join lateral jsonb_array_elements(o.items) e
    where o.job_id = p_job_id
      and o.cancelled_at is null
      and (e ->> 'work_type_id')::uuid not in (
        select r.work_type_id from private.read_work_types(p_first, p_list) r
      )
  ) then
    raise exception 'work_type_ordered'
      using detail = jsonb_build_object(
        'order', (
          select min(o.number)
          from private.purchase_orders o
          cross join lateral jsonb_array_elements(o.items) e
          where o.job_id = p_job_id
            and o.cancelled_at is null
            and (e ->> 'work_type_id')::uuid not in (
              select r.work_type_id from private.read_work_types(p_first, p_list) r
            )
        )
      )::text;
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
$function$;

-- ---------------------------------------------------------------------------------------
-- 7. An obračun's line says which orders hold it
-- ---------------------------------------------------------------------------------------

-- statement_detail
drop function public.statement_detail(uuid);

CREATE OR REPLACE FUNCTION public.statement_detail(p_statement_id uuid)
 RETURNS TABLE(job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoice_id uuid, invoice_number text, patient_name text, patient_key text, work_type_id uuid, order_numbers text)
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
           l.invoice_id, l.invoice_number, p.patient_name, private.job_patient_key(l.job_id),
           l.work_type_id, private.part_orders(l.job_id, l.work_type_id)
    from private.statement_lines(array[p_statement_id]) l
    join private.jobs j on j.id = l.job_id
    left join private.job_patient_data p on p.job_id = l.job_id
    order by j.created_at, j.number, l.ord;
end
$function$;

revoke execute on function public.statement_detail(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.statement_detail(uuid) to authenticated;

-- clinic_statements
drop function public.clinic_statements();

CREATE OR REPLACE FUNCTION public.clinic_statements()
 RETURNS TABLE(statement_id uuid, number text, created_on date, dentist_name text, patient_name text, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoiced boolean, invoice_number text, laboratory_name text, work_type_id uuid, order_numbers text)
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
           case when private.shares_invoices(s.laboratory_id, s.clinic_id) then l.invoice_number end,
           (select lab.name from public.laboratories lab where lab.id = s.laboratory_id),
           l.work_type_id, private.part_orders(l.job_id, l.work_type_id)
    from private.statements s
    join private.clinics c on c.id = s.clinic_id
    join private.dentists d on d.id = s.dentist_id
    join private.statement_lines(
      (
        select array_agg(x.id) from private.statements x
        where x.clinic_id = v_clinic and x.cancelled_at is null
      )
    ) l on l.statement_id = s.id
    join private.jobs j on j.id = l.job_id
    left join private.job_patient_data p on p.job_id = l.job_id
    where s.clinic_id = v_clinic and s.cancelled_at is null
    order by s.created_at desc, s.number desc, j.created_at, j.number, l.ord
    limit 2000;
end
$function$;

revoke execute on function public.clinic_statements()
from public, anon, authenticated, service_role;
grant execute on function public.clinic_statements() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 8. The clinic's invoices: no order is made from an invoice any more
-- ---------------------------------------------------------------------------------------

-- clinic_invoices: an order made from the invoice before is still named
drop function public.clinic_invoices();

CREATE OR REPLACE FUNCTION public.clinic_invoices()
 RETURNS TABLE(invoice_id uuid, number text, issue_date date, due_date date, amount numeric, voided boolean, file_name text, kind text, paid numeric, outstanding numeric, payment_status text, overdue boolean, order_number text, laboratory_name text)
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
           (select lab.name from public.laboratories lab where lab.id = i.laboratory_id)
    from private.invoices i
    join private.clinics c on c.id = i.clinic_id
    cross join lateral (select i.source = 'created' and i.voided_at is null as tied) s
    cross join lateral (select private.invoice_paid(i.id) as paid) p
    where i.clinic_id = v_clinic
      and (i.kind = 'cash' or private.shares_invoices(i.laboratory_id, i.clinic_id))
      and i.status = 'ready'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$function$;

revoke execute on function public.clinic_invoices()
from public, anon, authenticated, service_role;
grant execute on function public.clinic_invoices() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 9. The declaration: the orders that hold what the invoice holds; the place is the
--    laboratory's city
-- ---------------------------------------------------------------------------------------

-- declaration_document
CREATE OR REPLACE FUNCTION public.declaration_document(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    -- "Redni broj radnog naloga": the clinic's orders for the kinds of work this invoice
    -- holds (an order made from the invoice itself, before 2027-01-02, among them).
    'order_number', (
      select string_agg(x.number, ', ' order by x.order_date, x.created_at, x.number)
      from (
        select o.number, o.order_date, o.created_at
        from private.purchase_orders o
        where o.invoice_id = v_invoice.id
        union
        select o.number, o.order_date, o.created_at
        from private.invoice_items it
        join private.purchase_orders o on o.job_id = it.job_id and o.cancelled_at is null
        where it.invoice_id = v_invoice.id
          and exists (
            select 1 from jsonb_array_elements(o.items) e
            where private.item_covers(it.lines, (e ->> 'work_type_id')::uuid)
          )
      ) x
    ),
    'laboratory_name', v_invoice.issuer_name,
    'laboratory_address', v_invoice.issuer_address,
    -- The laboratory's city, always: from the address the invoice names, else from the
    -- address the laboratory has today.
    'place', coalesce(
      private.city_of(v_invoice.issuer_address),
      (
        select private.city_of(s.issuer_address)
        from private.invoice_settings s
        where s.laboratory_id = v_laboratory
      )
    ),
    'issued_on', coalesce(
      (select d.issued_on from private.declarations d where d.invoice_id = v_invoice.id),
      private.today()
    ),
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
$function$;

-- save_declaration: the number and the day
drop function public.save_declaration(uuid, integer, text, date);

CREATE OR REPLACE FUNCTION public.save_declaration(p_invoice_id uuid, p_number integer, p_issued_on date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_laboratory uuid := private.current_laboratory_id();
  v_invoice public.invoices;
  v_old public.declarations;
  v_day date;
begin
  if not private.is_owner() or v_laboratory is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_invoice := private.declaration_invoice(p_invoice_id);
  if p_number is null or p_number < 1 or p_number > 999999 then
    raise exception 'declaration_number_invalid';
  end if;
  if p_issued_on is not null and p_issued_on not between date '2000-01-01' and date '2100-12-31' then
    raise exception 'declaration_date_invalid';
  end if;

  select d.* into v_old from private.declarations d where d.invoice_id = v_invoice.id;
  -- A day that is not given stays as it is.
  v_day := coalesce(p_issued_on, v_old.issued_on);

  -- The same again changes nothing and leaves no trace.
  if v_old.id is not null
     and v_old.number = p_number
     and v_old.issued_on is not distinct from v_day then
    return p_number;
  end if;

  if v_old.id is null then
    perform private.set_audit_action('declaration.created');
    insert into public.declarations (invoice_id, number, issued_on, created_by, updated_by)
    values (v_invoice.id, p_number, v_day, v_me, v_me)
    on conflict (invoice_id) do update
    set number = excluded.number, issued_on = excluded.issued_on,
        updated_at = now(), updated_by = v_me;
  else
    perform private.set_audit_action(
      case when v_old.number = p_number then 'declaration.changed' else 'declaration.renumbered' end
    );
    update private.declarations d
    set number = p_number, issued_on = v_day, updated_at = now(),
        updated_by = v_me
    where d.invoice_id = v_invoice.id;
  end if;
  perform private.set_audit_action('');

  -- The laboratory's series: it holds the number used last, whatever it was.
  if v_old.id is null or v_old.number <> p_number then
    insert into public.counters (key, value, laboratory_id)
    values ('declaration', p_number, v_laboratory)
    on conflict on constraint counters_key_key do update set value = excluded.value;
  end if;

  return p_number;
end
$function$;

revoke execute on function public.save_declaration(uuid, integer, date)
from public, anon, authenticated, service_role;
grant execute on function public.save_declaration(uuid, integer, date) to authenticated;
