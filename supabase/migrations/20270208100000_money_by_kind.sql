-- Money by kind of work.
--
-- The owner, 2027-01-02, about an obračun whose one job has three kinds of work: "it
-- shouldnt be 1 line saying allon4 allon5 allon6 it should have 3 lines. because he can
-- talk to dentist and then dentist says okay create invoice for allon4 and allon5 but
-- allon6 i will pay in cash. in that case owner goes to upisi uplatu, selects allon6 and
-- enters amount. After doing that payment he should see that allon6 is paid he clicks on
-- Izradi r1 and then r1 invoice is created with unpaid items (in this case allon4 and
-- allon5). After that invoice is made he can click on preuzmi izjavu and that izjava will
-- be filled only with items that are on the invoice".
--
-- So what is paid and what is invoiced is no longer a whole job: it is a PART of a job.
-- A job whose price is known kind by kind (job_financials.price_lines, while it counts)
-- has a part per kind of work; every other job has one part, itself. Nothing is stored
-- about a part: private.job_parts() reads them from the price, the payments and the
-- invoices, as a job's balance always was.
--
--   * A payment's allocation can name the kind it pays (payment_allocations.work_type_id).
--     One that names none pays the job, and on a job with parts is counted towards its
--     kinds in their order.
--   * An invoice's row of a job covers the kinds its printed lines name
--     (invoice_items.lines); a row without lines covers the job. A job can so be on
--     several invoices that stand, each with other kinds, and the rule "a job is on one
--     invoice" becomes "a kind of a job is on one invoice", kept by create_invoice.
--   * The declaration already has a row per printed line, so it holds what its invoice
--     holds. It gets a place and a day, which the owner can change as the number.

-- ---------------------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------------------

alter table public.payment_allocations
  add column work_type_id uuid references public.work_types (id);
comment on column public.payment_allocations.work_type_id is
  'The kind of work of the job that this amount pays. Null: the job as a whole.';

drop trigger laboratory_wall_links on public.payment_allocations;
create trigger laboratory_wall_links
  before insert or update of job_id, payment_id, work_type_id on public.payment_allocations
  for each row execute function
    private.laboratory_links('job_id', 'jobs', 'payment_id', 'payments', 'work_type_id', 'work_types');

alter table public.declarations
  add column place text
    constraint declarations_place_length check (place is null or char_length(place) between 1 and 80),
  add column issued_on date;
comment on column public.declarations.place is
  'The place written on the sheet. Null: the city of the laboratory''s address is proposed.';
comment on column public.declarations.issued_on is
  'The day written on the sheet. Null: the day it is drawn.';

-- A job can be on several invoices that stand, each with other kinds of it.
drop index public.invoice_items_one_live_invoice;
create index invoice_items_job_idx on public.invoice_items (job_id) where not voided;

select private.make_laboratory_view('payment_allocations');
select private.make_laboratory_view('declarations');

-- ---------------------------------------------------------------------------------------
-- 2. The parts of a job
-- ---------------------------------------------------------------------------------------

-- Whether an invoice's row of a job covers a kind of it. A row without printed lines (made
-- before kinds were kept) covers the job; so does any row for the job taken as a whole.
create function private.item_covers(p_lines jsonb, p_work_type_id uuid) returns boolean
language sql immutable set search_path = ''
as $$
  select p_lines is null
      or p_work_type_id is null
      or p_lines @> jsonb_build_array(
           jsonb_build_object(
             'kinds', jsonb_build_array(jsonb_build_object('work_type_id', p_work_type_id))
           )
         )
$$;

revoke all on function private.item_covers(jsonb, uuid)
from public, anon, authenticated, service_role;

-- The parts of the given jobs: what each is called, its amount, what was paid of it and
-- the invoice that stands with it on. A part per kind where the job's price is known kind
-- by kind, else the job itself (work_type_id null). The parts of a job add up to the job.
create function private.job_parts(p_job_ids uuid[])
returns table (
  job_id uuid, work_type_id uuid, ord integer, label text, amount numeric, paid numeric,
  invoice_id uuid, invoice_number text
)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select j.id as job_id, f.price,
           case when jsonb_array_length(s.lines) > 1 then s.lines end as split
    from private.jobs j
    left join private.job_financials f on f.job_id = j.id
    cross join lateral (select private.price_lines_of(j.id) as lines) s
    where j.id = any (p_job_ids)
  ),
  paid as (
    select a.job_id, a.work_type_id, sum(a.amount) as amount
    from private.payment_allocations a
    where a.job_id = any (p_job_ids)
    group by a.job_id, a.work_type_id
  ),
  kinds as (
    select b.job_id, k.work_type_id, k.position as ord,
           w.name || case when k.quantity > 1 then ' × ' || k.quantity::text else '' end
             as label,
           (l.line ->> 'amount')::numeric(12, 2) as amount,
           coalesce(p.amount, 0) as named
    from base b
    join private.job_work_types k on k.job_id = b.job_id
    join private.work_types w on w.id = k.work_type_id
    join lateral jsonb_array_elements(b.split) l (line)
      on (l.line ->> 'work_type_id')::uuid = k.work_type_id
    left join paid p on p.job_id = b.job_id and p.work_type_id = k.work_type_id
    where b.split is not null
  ),
  -- What was paid for the job without naming one of these kinds.
  loose as (
    select b.job_id,
           coalesce((select sum(p.amount) from paid p where p.job_id = b.job_id), 0)
           - coalesce((select sum(k.named) from kinds k where k.job_id = b.job_id), 0)
             as amount
    from base b
    where b.split is not null
  ),
  -- It is counted towards the kinds in their order, each up to what it still owes.
  shared as (
    select k.job_id, k.work_type_id, k.ord, k.label, k.amount, k.named,
           least(
             greatest(k.amount - k.named, 0),
             greatest(
               l.amount - coalesce(
                 sum(greatest(k.amount - k.named, 0)) over (
                   partition by k.job_id order by k.ord
                   rows between unbounded preceding and 1 preceding
                 ),
                 0
               ),
               0
             )
           ) as extra
    from kinds k
    join loose l on l.job_id = k.job_id
  ),
  parts as (
    select s.job_id, s.work_type_id, s.ord, s.label, s.amount,
           (s.named + s.extra)::numeric(12, 2) as paid
    from shared s
    union all
    select b.job_id, null::uuid, 1, private.job_work_label(b.job_id), b.price,
           coalesce((select sum(p.amount) from paid p where p.job_id = b.job_id), 0)::numeric(12, 2)
    from base b
    where b.split is null
  )
  select p.job_id, p.work_type_id, p.ord, p.label, p.amount, p.paid, i.id, i.number
  from parts p
  left join lateral (
    select inv.id, inv.number
    from private.invoice_items it
    join private.invoices inv on inv.id = it.invoice_id
    where it.job_id = p.job_id
      and not it.voided
      and private.item_covers(it.lines, p.work_type_id)
    order by inv.created_at, inv.id
    limit 1
  ) i on true
$$;

revoke all on function private.job_parts(uuid[])
from public, anon, authenticated, service_role;

-- What was paid of an invoice: of the parts its rows cover.
create function private.invoice_paid(p_invoice_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(p.paid), 0)::numeric(12, 2)
  from private.invoice_items it
  join lateral private.job_parts(array[it.job_id]) p
    on private.item_covers(it.lines, p.work_type_id)
  where it.invoice_id = p_invoice_id and not it.voided
$$;

revoke all on function private.invoice_paid(uuid)
from public, anon, authenticated, service_role;

-- The lines of an obračun: a line per part of each of its jobs. Given obračuni, or all.
drop function private.statement_lines();
create function private.statement_lines(p_statement_ids uuid[] default null)
returns table (
  statement_id uuid, job_id uuid, job_number text, work_type text,
  job_status public.job_status, price numeric, paid numeric, invoice_id uuid,
  invoice_number text, added_at timestamptz, work_type_id uuid, ord integer
)
language sql stable security definer set search_path = ''
as $$
  with on_them as (
    select sj.statement_id, sj.job_id, sj.added_at
    from private.statement_jobs sj
    where sj.removed_at is null
      and (p_statement_ids is null or sj.statement_id = any (p_statement_ids))
  )
  select o.statement_id, j.id, j.number, p.label, j.status, p.amount, p.paid,
         p.invoice_id, p.invoice_number, o.added_at, p.work_type_id, p.ord
  from on_them o
  join private.jobs j on j.id = o.job_id
  join private.job_parts((select array_agg(x.job_id) from on_them x)) p on p.job_id = j.id
$$;

revoke all on function private.statement_lines(uuid[])
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 3. A payment can name the kind it pays
-- ---------------------------------------------------------------------------------------

-- [{"job_id", "amount"}] as before, each with an optional "work_type_id". A job is named
-- once as a whole and once per kind.
drop function private.allocation_rows(jsonb);
create function private.allocation_rows(p_allocations jsonb)
returns table (job_id uuid, work_type_id uuid, amount numeric)
language plpgsql stable set search_path = ''
as $$
begin
  if p_allocations is null then
    return;
  end if;
  if jsonb_typeof(p_allocations) <> 'array' then
    raise exception 'allocations_invalid';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_allocations) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'job_id', '') !~ '^[0-9a-fA-F-]{36}$'
       or coalesce(e ->> 'amount', '') !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$'
       or coalesce(e ->> 'work_type_id', '00000000-0000-0000-0000-000000000000')
            !~ '^[0-9a-fA-F-]{36}$'
  ) then
    raise exception 'allocations_invalid';
  end if;
  if (
    select count(*) <> count(distinct lower(e ->> 'job_id') || ':' || lower(coalesce(e ->> 'work_type_id', '')))
    from jsonb_array_elements(p_allocations) e
  ) then
    raise exception 'allocations_invalid';
  end if;
  return query
    select (e ->> 'job_id')::uuid, (e ->> 'work_type_id')::uuid, (e ->> 'amount')::numeric
    from jsonb_array_elements(p_allocations) e
    order by 1, 2 nulls first;
end
$$;

revoke all on function private.allocation_rows(jsonb)
from public, anon, authenticated, service_role;

-- Checks one allocation: the job is the clinic's and priced, the amount is no more than
-- the job owes, and, where a kind is named, no more than that kind owes.
drop function private.allocate(uuid, uuid, numeric);
create function private.allocate(
  p_clinic_id uuid, p_job_id uuid, p_amount numeric, p_work_type_id uuid default null
) returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_financials public.job_financials;
  v_paid numeric;
  v_number text;
  v_left numeric;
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

  if p_work_type_id is not null then
    select p.amount - p.paid into v_left
    from private.job_parts(array[p_job_id]) p
    where p.work_type_id = p_work_type_id;
    -- The job's price is no longer known kind by kind, or the kind is not its.
    if not found then
      raise exception 'allocation_kind_unknown'
        using detail = jsonb_build_object('number', v_number)::text;
    end if;
    if p_amount > v_left then
      raise exception 'allocation_over_outstanding'
        using detail = jsonb_build_object('number', v_number, 'outstanding', v_left)::text;
    end if;
  end if;
  return v_financials.price - v_paid;
end
$$;

revoke all on function private.allocate(uuid, uuid, numeric, uuid)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 4. What an invoice prints for a job, or for some of its kinds
-- ---------------------------------------------------------------------------------------

-- As before, with the kinds the invoice covers: a line per kind of them while the job's
-- price is known kind by kind; one line for the whole job otherwise (p_kinds is then
-- nothing).
drop function private.invoice_lines_of(uuid);
create function private.invoice_lines_of(p_job_id uuid, p_kinds uuid[] default null)
returns jsonb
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
      where p_kinds is null or c.work_type_id = any (p_kinds)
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

revoke all on function private.invoice_lines_of(uuid, uuid[])
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 5. The declaration's place
-- ---------------------------------------------------------------------------------------

-- The city of an address written as "Ulica 1, 21000 Split": what follows the postal
-- code, else what follows the last comma. Nothing when the address has neither.
create function private.city_of(p_address text) returns text
language sql immutable set search_path = ''
as $$
  select nullif(
    left(
      btrim(
        coalesce(
          substring(p_address from '\m[0-9]{5}\s+([^,]+)'),
          case when position(',' in p_address) > 0 then
            substring(p_address from ',\s*([^,]+)$')
          end
        )
      ),
      80
    ),
    ''
  )
$$;

revoke all on function private.city_of(text)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 6. Payments: an allocation keeps the kind it names
-- ---------------------------------------------------------------------------------------

-- record_payment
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

  for v_row in
    select r.job_id, r.work_type_id, r.amount from private.allocation_rows(p_allocations) r
  loop
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount, v_row.work_type_id);
    insert into public.payment_allocations (payment_id, job_id, work_type_id, amount)
    values (v_payment, v_row.job_id, v_row.work_type_id, v_row.amount);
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

-- allocate_credit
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
  for v_row in
    select r.job_id, r.work_type_id, r.amount from private.allocation_rows(p_allocations) r
  loop
    v_any := true;
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount, v_row.work_type_id);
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
      insert into public.payment_allocations (payment_id, job_id, work_type_id, amount)
      values (v_payment.id, v_row.job_id, v_row.work_type_id, v_take);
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

-- reverse_payment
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
    select a.job_id, a.work_type_id, sum(a.amount) as amount
    from private.payment_allocations a
    where a.payment_id = p_payment_id
    group by a.job_id, a.work_type_id
    having sum(a.amount) <> 0
  loop
    -- Taken back from the kind it paid.
    insert into public.payment_allocations (payment_id, job_id, work_type_id, amount)
    values (p_payment_id, v_row.job_id, v_row.work_type_id, -v_row.amount);
    perform private.finance_event(v_row.job_id, 'finance.payment_reversed');
  end loop;
  perform private.set_audit_action('');
  return v_reversal;
end
$function$;

-- clinic_open_jobs: what a payment can pay, a row per part of a job that still owes
drop function public.clinic_open_jobs(uuid);

create function public.clinic_open_jobs(p_clinic_id uuid)
returns table (
  job_id uuid, job_number text, work_type_name text, received_date date,
  status public.job_status, is_closed boolean, price numeric, paid numeric,
  outstanding numeric, due_date date, overdue boolean, work_type_id uuid
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with owing as materialized (
      select b.job_id, b.due_date
      from private.job_balances() b
      where b.clinic_id = p_clinic_id and b.outstanding > 0
    )
    select j.id, j.number, p.label, j.received_date, j.status, j.closed_at is not null,
           p.amount, p.paid, (p.amount - p.paid)::numeric(12, 2), o.due_date,
           coalesce(o.due_date < private.today(), false), p.work_type_id
    from owing o
    join private.jobs j on j.id = o.job_id
    join private.job_parts((select array_agg(x.job_id) from owing x)) p on p.job_id = j.id
    where p.amount - p.paid > 0
    order by o.due_date nulls last, j.received_date, j.number, p.ord;
end
$$;

revoke execute on function public.clinic_open_jobs(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.clinic_open_jobs(uuid) to authenticated;

-- set_job_price_lines
CREATE OR REPLACE FUNCTION public.set_job_price_lines(p_job_id uuid, p_lines jsonb, p_due_date date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- A kind's amount is never less than what was paid for that kind.
  if exists (
    select 1
    from jsonb_array_elements(v_lines) l (line)
    join (
      select a.work_type_id, sum(a.amount) as paid
      from private.payment_allocations a
      where a.job_id = p_job_id and a.work_type_id is not null
      group by a.work_type_id
    ) p on p.work_type_id = (l.line ->> 'work_type_id')::uuid
    where (l.line ->> 'amount')::numeric < p.paid
  ) then
    raise exception 'price_below_paid'
      using detail = jsonb_build_object(
        'paid', (
          select max(p.paid)
          from (
            select sum(a.amount) as paid
            from private.payment_allocations a
            where a.job_id = p_job_id and a.work_type_id is not null
            group by a.work_type_id
          ) p
        )
      )::text;
  end if;

  perform public.set_job_price(p_job_id, v_sum, p_due_date);

  perform private.set_audit_action('job.price_set');
  update private.job_financials f
  set price_lines = v_lines, updated_at = now(), updated_by = (select auth.uid())
  where f.job_id = p_job_id and f.price_lines is distinct from v_lines;
  perform private.set_audit_action('');
end
$function$;

-- save_job_work_types: the kinds of a job on an invoice that stands do not change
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
-- 7. The obračun: a line per part
-- ---------------------------------------------------------------------------------------

-- owner_statements: a job is open, payable or invoiceable while one of its parts is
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
    with lines as materialized (select * from private.statement_lines())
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
      select count(distinct x.job_id) as jobs,
             count(distinct x.job_id) filter (
               where x.invoice_id is null and (x.price is null or x.paid < x.price)
             ) as open,
             count(distinct x.job_id) filter (
               where x.invoice_id is null and x.price is not null and x.paid < x.price
             ) as payable,
             count(distinct x.job_id) filter (
               where x.invoice_id is null and x.price is not null and x.paid = 0
             ) as invoiceable
      from lines x
      where x.statement_id = s.id
    ) l on true
    where (p_clinic_id is null or s.clinic_id = p_clinic_id)
      and (p_scope = 'all' or (s.cancelled_at is null and coalesce(l.open, 0) > 0))
    order by s.created_at desc, s.number desc
    limit 300;
end
$function$;

-- statement_detail: a row per part, with the kind it is (nothing: the whole job)
drop function public.statement_detail(uuid);

create function public.statement_detail(p_statement_id uuid)
returns table (
  job_id uuid, job_number text, work_type text, job_status public.job_status,
  price numeric, paid numeric, invoice_id uuid, invoice_number text, patient_name text,
  patient_key text, work_type_id uuid
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select l.job_id, l.job_number, l.work_type, l.job_status, l.price, l.paid,
           l.invoice_id, l.invoice_number, p.patient_name, private.job_patient_key(l.job_id),
           l.work_type_id
    from private.statement_lines(array[p_statement_id]) l
    join private.jobs j on j.id = l.job_id
    left join private.job_patient_data p on p.job_id = l.job_id
    order by j.created_at, j.number, l.ord;
end
$$;

revoke execute on function public.statement_detail(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.statement_detail(uuid) to authenticated;

-- clinic_statements: the clinic reads a row per part as well
drop function public.clinic_statements();

CREATE OR REPLACE FUNCTION public.clinic_statements()
 RETURNS TABLE(statement_id uuid, number text, created_on date, dentist_name text, patient_name text, job_id uuid, job_number text, work_type text, job_status public.job_status, price numeric, paid numeric, invoiced boolean, invoice_number text, laboratory_name text, work_type_id uuid)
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
           l.work_type_id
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

-- remove_statement_job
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

  -- The job's parts together: none of them may be on an invoice or paid.
  select min(l.job_number) as job_number, min(l.invoice_id::text) as invoice_id,
         coalesce(sum(l.paid), 0) as paid, count(*) as parts
  into v_line
  from private.statement_lines(array[p_statement_id]) l
  where l.job_id = p_job_id;
  if v_line.parts = 0 then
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

-- cancel_statement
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
    select 1 from private.statement_lines(array[p_statement_id]) l
    where l.invoice_id is not null or l.paid > 0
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

-- ---------------------------------------------------------------------------------------
-- 8. The invoice: some parts of its jobs
-- ---------------------------------------------------------------------------------------
--
-- p_job_ids stays. Alone, it means every part of those jobs that is on no invoice and of
-- which nothing is paid (so a job of one part is what it was). With p_parts,
-- [{"job_id", "work_type_id"}] (no kind: the job as a whole), exactly those parts, which
-- must be parts of exactly those jobs.

-- create_invoice
drop function public.create_invoice(uuid, uuid[], uuid, date, date, text);

CREATE OR REPLACE FUNCTION public.create_invoice(p_statement_id uuid, p_job_ids uuid[], p_request_key uuid, p_due_date date DEFAULT NULL::date, p_delivery_date date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_parts jsonb DEFAULT NULL::jsonb)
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
  v_chosen jsonb := '[]'::jsonb;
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

  if p_parts is not null then
    if jsonb_typeof(p_parts) <> 'array' then
      raise exception 'invoice_jobs_invalid';
    end if;
    if jsonb_array_length(p_parts) not between 1 and 500
       or exists (
         select 1
         from jsonb_array_elements(p_parts) e
         where jsonb_typeof(e) <> 'object'
            or coalesce(e ->> 'job_id', '') !~ '^[0-9a-fA-F-]{36}$'
            or coalesce(e ->> 'work_type_id', '00000000-0000-0000-0000-000000000000')
                 !~ '^[0-9a-fA-F-]{36}$'
       ) then
      raise exception 'invoice_jobs_invalid';
    end if;
    -- Each part once, and the parts are of exactly the jobs named.
    if (
         select count(*) <> count(
           distinct lower(e ->> 'job_id') || ':' || lower(coalesce(e ->> 'work_type_id', ''))
         )
         from jsonb_array_elements(p_parts) e
       )
       or exists (
         select (e ->> 'job_id')::uuid from jsonb_array_elements(p_parts) e
         except
         select x from unnest(p_job_ids) x
       )
       or exists (
         select x from unnest(p_job_ids) x
         except
         select (e ->> 'job_id')::uuid from jsonb_array_elements(p_parts) e
       ) then
      raise exception 'invoice_jobs_invalid';
    end if;
  end if;

  -- Every part is checked before anything is written, and the total is theirs. Finished
  -- or still in production: whatever is on the obračun (a cancelled job is not, and an
  -- inquiry never was).
  for v_line in
    select l.*
    from private.statement_lines(array[v_statement.id]) l
    join private.jobs j on j.id = l.job_id
    where l.job_id = any (p_job_ids)
    order by j.created_at, j.number, l.ord
  loop
    if v_line.price is null then
      raise exception 'job_has_no_price'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end if;
    if p_parts is null then
      -- What is on an invoice already, or paid in part or in full, is left out.
      continue when v_line.invoice_id is not null or v_line.paid > 0;
    else
      continue when not exists (
        select 1
        from jsonb_array_elements(p_parts) e
        where (e ->> 'job_id')::uuid = v_line.job_id
          and (e ->> 'work_type_id')::uuid is not distinct from v_line.work_type_id
      );
      if v_line.invoice_id is not null then
        raise exception 'job_already_invoiced'
          using detail = jsonb_build_object('number', v_line.job_number)::text;
      end if;
      if v_line.paid > 0 then
        raise exception 'job_already_paid'
          using detail = jsonb_build_object('number', v_line.job_number)::text;
      end if;
    end if;
    v_total := v_total + v_line.price;
    v_chosen := v_chosen || jsonb_build_object(
      'job_id', v_line.job_id, 'work_type_id', v_line.work_type_id, 'ord', v_line.ord,
      'label', v_line.work_type, 'amount', v_line.price
    );
  end loop;

  if p_parts is null then
    -- A job with nothing left to invoice is refused as it always was, and before a job
    -- that is not on the obračun is: the order the answers always had.
    for v_line in
      select min(l.job_number) as job_number,
             bool_or(l.invoice_id is null and l.paid > 0) as paid
      from private.statement_lines(array[v_statement.id]) l
      join private.jobs j on j.id = l.job_id
      where l.job_id = any (p_job_ids)
        and not exists (
          select 1 from jsonb_array_elements(v_chosen) e
          where (e ->> 'job_id')::uuid = l.job_id
        )
      group by l.job_id, j.created_at, j.number
      order by j.created_at, j.number
    loop
      if v_line.paid then
        raise exception 'job_already_paid'
          using detail = jsonb_build_object('number', v_line.job_number)::text;
      end if;
      raise exception 'job_already_invoiced'
        using detail = jsonb_build_object('number', v_line.job_number)::text;
    end loop;
  end if;

  select count(distinct l.job_id) into v_found
  from private.statement_lines(array[v_statement.id]) l
  where l.job_id = any (p_job_ids);
  if v_found <> cardinality(p_job_ids) then
    raise exception 'job_not_on_statement';
  end if;

  -- A part that is not there any more: the job's price is no longer known kind by kind,
  -- or is now.
  if p_parts is not null and jsonb_array_length(v_chosen) <> jsonb_array_length(p_parts) then
    raise exception 'invoice_parts_changed';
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
  -- One row per job: what it says and what it amounts to are of the parts taken; its
  -- printed lines name the kinds it covers.
  select v_id, j.id, (row_number() over (order by j.created_at, j.number))::integer,
         j.number,
         left(case when c.whole then private.job_work_label(j.id) else c.label end, 300),
         d.full_name, c.amount,
         private.invoice_lines_of(j.id, case when c.whole then null else c.kinds end),
         v_me
  from (
    select (e ->> 'job_id')::uuid as job_id,
           bool_or((e ->> 'work_type_id') is null) as whole,
           array_agg((e ->> 'work_type_id')::uuid order by (e ->> 'ord')::integer) as kinds,
           string_agg(e ->> 'label', ', ' order by (e ->> 'ord')::integer) as label,
           sum((e ->> 'amount')::numeric)::numeric(12, 2) as amount
    from jsonb_array_elements(v_chosen) e
    group by 1
  ) c
  join private.jobs j on j.id = c.job_id
  join private.dentists d on d.id = j.dentist_id;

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

revoke execute on function public.create_invoice(uuid, uuid[], uuid, date, date, text, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.create_invoice(uuid, uuid[], uuid, date, date, text, jsonb) to authenticated;

-- invoice_payment_states: what was paid of the parts the invoice covers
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
    cross join lateral (select private.invoice_paid(i.id) as paid) p
    where i.id = any (p_invoice_ids)
      and i.source = 'created'
      and i.status = 'ready'
      and i.voided_at is null;
end
$function$;

-- clinic_invoices
CREATE OR REPLACE FUNCTION public.clinic_invoices()
 RETURNS TABLE(invoice_id uuid, number text, issue_date date, due_date date, amount numeric, voided boolean, file_name text, kind text, paid numeric, outstanding numeric, payment_status text, overdue boolean, order_number text, can_order boolean, laboratory_name text)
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
           i.kind = 'r1' and i.source = 'created' and i.voided_at is null,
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

-- overdue_invoices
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
      and i.amount > private.invoice_paid(i.id);
end
$function$;

-- ---------------------------------------------------------------------------------------
-- 9. The declaration: its place and its day
-- ---------------------------------------------------------------------------------------
--
-- Its rows are the invoice's printed lines, so a declaration of an invoice that covers
-- some kinds of a job has those kinds. The place is the city of the laboratory's address
-- as the invoice names it, the day is today, until the owner saves others.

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
    'order_number', (
      select o.number from private.purchase_orders o where o.invoice_id = v_invoice.id
    ),
    'laboratory_name', v_invoice.issuer_name,
    'laboratory_address', v_invoice.issuer_address,
    'place', coalesce(
      (select d.place from private.declarations d where d.invoice_id = v_invoice.id),
      private.city_of(v_invoice.issuer_address)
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

-- save_declaration: the number, and the place and the day when they are given
drop function public.save_declaration(uuid, integer);

create function public.save_declaration(
  p_invoice_id uuid, p_number integer, p_place text default null, p_issued_on date default null
) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_laboratory uuid := private.current_laboratory_id();
  v_invoice public.invoices;
  v_old public.declarations;
  v_place text;
  v_day date;
begin
  if not private.is_owner() or v_laboratory is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_invoice := private.declaration_invoice(p_invoice_id);
  if p_number is null or p_number < 1 or p_number > 999999 then
    raise exception 'declaration_number_invalid';
  end if;
  if char_length(btrim(coalesce(p_place, ''))) > 80 then
    raise exception 'declaration_place_invalid';
  end if;
  if p_issued_on is not null and p_issued_on not between date '2000-01-01' and date '2100-12-31' then
    raise exception 'declaration_date_invalid';
  end if;

  select d.* into v_old from private.declarations d where d.invoice_id = v_invoice.id;
  -- A place or a day that is not given stays as it is.
  v_place := coalesce(nullif(btrim(p_place), ''), v_old.place);
  v_day := coalesce(p_issued_on, v_old.issued_on);

  -- The same again changes nothing and leaves no trace.
  if v_old.id is not null
     and v_old.number = p_number
     and v_old.place is not distinct from v_place
     and v_old.issued_on is not distinct from v_day then
    return p_number;
  end if;

  if v_old.id is null then
    perform private.set_audit_action('declaration.created');
    insert into public.declarations (invoice_id, number, place, issued_on, created_by, updated_by)
    values (v_invoice.id, p_number, v_place, v_day, v_me, v_me)
    on conflict (invoice_id) do update
    set number = excluded.number, place = excluded.place, issued_on = excluded.issued_on,
        updated_at = now(), updated_by = v_me;
  else
    perform private.set_audit_action(
      case when v_old.number = p_number then 'declaration.changed' else 'declaration.renumbered' end
    );
    update private.declarations d
    set number = p_number, place = v_place, issued_on = v_day, updated_at = now(),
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
$$;

revoke execute on function public.save_declaration(uuid, integer, text, date)
from public, anon, authenticated, service_role;
grant execute on function public.save_declaration(uuid, integer, text, date) to authenticated;
