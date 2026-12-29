-- A clinic's purchase order ("narudžbenica") for an invoice (the owner, 2026-12-29: "when
-- R1 invoice is created on Vlasnik profile that invoice needs to be … downloadable from
-- Dentist profile, there should also be button Kreiraj Narudzbenicu and then it
-- automatically creates narudzbenica for dentist as he needs it for legal reasons").
--
--   * purchase_orders   one row per invoice at most: its number in the clinic's own series
--                       of the year ("N-1/2027") and the day of the order.
--
-- It is made by a dentist of the invoice's clinic with one press, for an invoice (R1) made
-- from jobs that stands and that the clinic may see. It says what the invoice says, the
-- other way round: the clinic orders from the laboratory the work on the invoice's lines.
-- Nothing of a patient is on it, because nothing of a patient is on the invoice.
--
-- The day of the order is the day the first of the invoice's jobs was received by the
-- laboratory: that is when the work was ordered. The PDF is drawn in the dentist's browser
-- from clinic_order_document(), every time from the same kept facts; no file is stored.
--
-- An invoice is downloadable from the dentist's side from the start: a clinic is shown its
-- invoices unless the owner switches that off for it (it was off until the owner switched
-- it on).

alter table public.clinics alter column shares_invoices set default true;
update public.clinics c set shares_invoices = true where not c.shares_invoices;

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique references public.invoices (id),
  clinic_id uuid not null references public.clinics (id),
  number text not null constraint purchase_orders_number_length
    check (char_length(number) between 1 and 40),
  order_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  unique (clinic_id, number)
);

create index purchase_orders_clinic_idx on public.purchase_orders (clinic_id);

comment on table public.purchase_orders is
  'A clinic''s purchase order for one invoice. Made by create_clinic_order alone; never changed or deleted.';

create trigger purchase_orders_keep_facts before update or delete on public.purchase_orders
  for each row execute function private.forbid_change();
create trigger purchase_orders_no_truncate before truncate on public.purchase_orders
  for each statement execute function private.forbid_change();
create trigger purchase_orders_audit after insert or update or delete on public.purchase_orders
  for each row execute function private.audit_row_change();

alter table public.purchase_orders enable row level security;

-- The owner reads them; a dentist comes through the functions below, as for invoices.
create policy purchase_orders_select_owner on public.purchase_orders
  for select to authenticated
  using ((select private.is_owner()));

revoke all on table public.purchase_orders from public, anon, authenticated;
grant select on table public.purchase_orders to authenticated;

-- The clinic's own series of the year: N-1/2027, N-2/2027, …
create function private.next_order_number(p_clinic_id uuid, p_date date) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_year text := to_char(p_date, 'YYYY');
  v_key text := 'order_' || p_clinic_id::text || '_' || to_char(p_date, 'YYYY');
begin
  insert into public.counters (key, value) values (v_key, 0) on conflict (key) do nothing;
  return 'N-' || private.next_counter(v_key)::text || '/' || v_year;
end
$$;

revoke all on function private.next_order_number(uuid, date)
from public, anon, authenticated, service_role;

-- "Kreiraj narudžbenicu": once per invoice. A second press gives the order that exists.
create function public.create_clinic_order(p_invoice_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
  v_invoice public.invoices;
  v_id uuid;
  v_day date;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  -- The invoice is held while the order is made, so two presses make one order.
  select i.* into v_invoice
  from public.invoices i
  join public.clinics c on c.id = i.clinic_id
  where i.id = p_invoice_id
    and i.clinic_id = v_clinic
    and c.shares_invoices
    and i.kind = 'r1'
    and i.source = 'created'
    and i.status = 'ready'
    and i.voided_at is null
  for no key update of i;
  if not found then
    raise exception 'invoice_not_found';
  end if;

  select o.id into v_id from public.purchase_orders o where o.invoice_id = v_invoice.id;
  if found then
    return v_id;
  end if;

  select coalesce(min(j.received_date), v_invoice.issue_date) into v_day
  from public.invoice_items it
  join public.jobs j on j.id = it.job_id
  where it.invoice_id = v_invoice.id;

  perform private.set_audit_action('order.created');
  insert into public.purchase_orders (invoice_id, clinic_id, number, order_date, created_by)
  values (
    v_invoice.id, v_clinic,
    private.next_order_number(v_clinic, (now() at time zone 'Europe/Zagreb')::date),
    least(v_day, v_invoice.issue_date), (select auth.uid())
  )
  returning id into v_id;
  return v_id;
end
$$;

-- What the order's PDF is drawn from: the order, and the invoice's own kept facts.
create function public.clinic_order_document(p_invoice_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
  v_invoice public.invoices;
  v_order public.purchase_orders;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select o.* into v_order
  from public.purchase_orders o
  where o.invoice_id = p_invoice_id and o.clinic_id = v_clinic;
  if not found then
    raise exception 'order_not_found';
  end if;
  select i.* into v_invoice from public.invoices i where i.id = v_order.invoice_id;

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
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'position', it.position,
            'job_number', it.job_number,
            'description', it.description,
            'dentist_name', it.dentist_name,
            'amount', it.amount
          )
          order by it.position
        )
        from public.invoice_items it
        where it.invoice_id = v_invoice.id
      ),
      '[]'::jsonb
    )
  );
end
$$;

-- The clinic's list says which invoice has its order. A new column, so it is made again.
drop function public.clinic_invoices();

create function public.clinic_invoices()
returns table (
  invoice_id uuid,
  number text,
  issue_date date,
  due_date date,
  amount numeric,
  voided boolean,
  file_name text,
  kind text,
  -- Null where nothing says what was paid: an uploaded invoice is not tied to jobs, and
  -- a cancelled one is owed nothing.
  paid numeric,
  outstanding numeric,
  payment_status text,
  overdue boolean,
  -- The number of the clinic's purchase order for this invoice, once it was made.
  order_number text,
  -- Whether one can be made: an invoice (R1) made from jobs that stands.
  can_order boolean
)
language plpgsql stable security definer set search_path = ''
as $$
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
           (select o.number from public.purchase_orders o where o.invoice_id = i.id),
           i.kind = 'r1' and i.source = 'created' and i.voided_at is null
    from public.invoices i
    join public.clinics c on c.id = i.clinic_id
    cross join lateral (select i.source = 'created' and i.voided_at is null as tied) s
    left join lateral (
      select sum(a.amount) as paid
      from public.invoice_items it
      join public.payment_allocations a on a.job_id = it.job_id
      where it.invoice_id = i.id and not it.voided
    ) p on true
    where i.clinic_id = v_clinic
      and (i.kind = 'cash' or c.shares_invoices)
      and i.status = 'ready'
    order by i.issue_date desc, i.created_at desc
    limit 500;
end
$$;

revoke execute on function
  public.clinic_invoices(), public.create_clinic_order(uuid), public.clinic_order_document(uuid)
from public, anon, service_role;
grant execute on function
  public.clinic_invoices(), public.create_clinic_order(uuid), public.clinic_order_document(uuid)
to authenticated;
