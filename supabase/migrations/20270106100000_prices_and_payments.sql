-- Phase 11: prices, payments and balances (SRS 18.1, 18.2, 18.4 to 18.8, 16.2, 20.3).
--
-- Everything here is the owner's alone (BUILD_PHASES 4.8: "Prices, payments, costs,
-- salaries: owner all, everybody else no"). D2: Row Level Security hides rows, not
-- columns, so no price is added to `jobs` or `clinics`: money has tables of its own.
--
--   * clinic_prices        the price list of a clinic: one price per work type.
--   * job_financials       the selling price of a job and when it is due. The price is
--                          copied from the list when the job starts and never follows the
--                          list afterwards ("Changing a price list never changes existing
--                          jobs").
--   * external_costs       what a job cost outside the laboratory (SRS 20.3). Cancelled,
--                          never deleted.
--   * payments             money received from a clinic. A wrong payment is taken back
--                          with a reversal, a row of its own; nothing is edited or deleted.
--   * payment_allocations  which job a part of a payment pays. Append-only. What a payment
--                          has left over stays as the clinic's credit.
--
-- What a job still owes is never stored: it is its price minus the sum of its allocations
-- (`private.job_balances`), and every figure of a clinic and of the laboratory is a sum of
-- that. "Payment status is calculated from payments, never set by hand."
--
-- No function here writes a notification, and a history entry says only that something
-- happened: no amount is ever in `job_events` or `notifications`.

-- ---------------------------------------------------------------------------------------
-- 1. Types and tables
-- ---------------------------------------------------------------------------------------

create type public.payment_method as enum ('cash', 'bank_transfer');
create type public.payment_kind as enum ('payment', 'reversal');
create type public.price_source as enum ('price_list', 'manual');

create table public.clinic_prices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  work_type_id uuid not null references public.work_types (id),
  -- Empty: no price for this work type. Never read as zero.
  price numeric(12, 2) constraint clinic_prices_price_not_negative check (price >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  constraint clinic_prices_one_per_work_type unique (clinic_id, work_type_id)
);

comment on table public.clinic_prices is
  'The price list of a clinic (SRS 18.2). Owner only. Written by save_clinic_prices.';

create table public.job_financials (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null unique references public.jobs (id),
  -- A job never changes its clinic (update_job has no parameter for it).
  clinic_id uuid not null references public.clinics (id),
  -- Empty: no price yet. Such a job owes nothing and is listed as "without a price".
  price numeric(12, 2) constraint job_financials_price_not_negative check (price >= 0),
  -- Where the price came from: the clinic's list on the day the job started, or the owner.
  price_source public.price_source,
  -- Until when the clinic should pay. Empty: no term (Q11: the owner chooses).
  due_date date,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  constraint job_financials_source_with_price check ((price is null) = (price_source is null))
);
create index job_financials_clinic_idx on public.job_financials (clinic_id);

comment on table public.job_financials is
  'The selling price of a job (SRS 18.1). Owner only. Written by set_job_price.';

create table public.external_costs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id),
  description text not null
    constraint external_costs_description_length
    check (char_length(btrim(description)) between 1 and 300),
  amount numeric(12, 2) not null constraint external_costs_amount_positive check (amount > 0),
  -- The day the cost belongs to (Phase 14 groups costs by month).
  cost_date date not null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id),
  cancel_reason text
    constraint external_costs_reason_length
    check (char_length(btrim(cancel_reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  constraint external_costs_cancelled_together
    check ((cancelled_at is null) = (cancel_reason is null))
);
create index external_costs_job_idx on public.external_costs (job_id);

comment on table public.external_costs is
  'Costs of a job outside the laboratory (SRS 20.3). Owner only. Cancelled, never deleted.';

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  kind public.payment_kind not null default 'payment',
  -- Above zero for a payment, below zero for the reversal that takes it back.
  amount numeric(12, 2) not null,
  method public.payment_method not null,
  paid_on date not null,
  -- SRS 18.5: cash that came without an invoice made in the application names the invoice
  -- issued elsewhere, or says that none has been issued yet. The second kind is on a list
  -- for the owner until the number is entered.
  invoice_number text
    constraint payments_invoice_number_length
    check (char_length(btrim(invoice_number)) between 1 and 40),
  invoice_pending boolean not null default false,
  -- A note of the owner; for a reversal, why the payment was taken back.
  note text constraint payments_note_length check (char_length(btrim(note)) between 1 and 500),
  -- The payment a reversal takes back. A payment is taken back once at most.
  reverses_id uuid unique references public.payments (id),
  -- Made by the form: the same key twice records one payment (a double tap, a bad
  -- connection).
  request_key uuid unique,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  constraint payments_sign_matches_kind check (
    (kind = 'payment' and amount > 0 and reverses_id is null)
    or (kind = 'reversal' and amount < 0 and reverses_id is not null and note is not null)
  ),
  constraint payments_cash_names_its_invoice check (
    kind <> 'payment' or method <> 'cash' or ((invoice_number is not null) <> invoice_pending)
  ),
  constraint payments_only_cash_waits_for_invoice check (
    not invoice_pending or (kind = 'payment' and method = 'cash')
  )
);
create index payments_clinic_idx on public.payments (clinic_id, paid_on desc, created_at desc);
create index payments_invoice_pending_idx on public.payments (paid_on) where invoice_pending;

comment on table public.payments is
  'Money received from a clinic (SRS 18.4). Owner only. Taken back by a reversal row.';

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  job_id uuid not null references public.jobs (id),
  -- Above zero: the payment pays this much of the job. Below zero: that is taken back.
  amount numeric(12, 2) not null
    constraint payment_allocations_not_zero check (amount <> 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
create index payment_allocations_payment_idx on public.payment_allocations (payment_id);
create index payment_allocations_job_idx on public.payment_allocations (job_id);

comment on table public.payment_allocations is
  'Which job a part of a payment pays (SRS 18.7). Owner only. Append-only.';

-- ---------------------------------------------------------------------------------------
-- 2. Row Level Security, privileges, triggers
-- ---------------------------------------------------------------------------------------

alter table public.clinic_prices enable row level security;
alter table public.job_financials enable row level security;
alter table public.external_costs enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;

create policy clinic_prices_select_owner on public.clinic_prices
  for select to authenticated
  using ((select private.is_owner()));
create policy job_financials_select_owner on public.job_financials
  for select to authenticated
  using ((select private.is_owner()));
create policy external_costs_select_owner on public.external_costs
  for select to authenticated
  using ((select private.is_owner()));
create policy payments_select_owner on public.payments
  for select to authenticated
  using ((select private.is_owner()));
create policy payment_allocations_select_owner on public.payment_allocations
  for select to authenticated
  using ((select private.is_owner()));

-- Nobody writes these tables directly, the owner included: only the functions below.
revoke all on table
  public.clinic_prices, public.job_financials, public.external_costs,
  public.payments, public.payment_allocations
from public, anon, authenticated;
grant select on table
  public.clinic_prices, public.job_financials, public.external_costs,
  public.payments, public.payment_allocations
to authenticated;

create trigger clinic_prices_created_by before insert on public.clinic_prices
  for each row execute function private.stamp_created_by();
create trigger clinic_prices_audit after insert or update or delete on public.clinic_prices
  for each row execute function private.audit_row_change();

create trigger job_financials_audit after insert or update or delete on public.job_financials
  for each row execute function private.audit_row_change();

create trigger external_costs_created_by before insert on public.external_costs
  for each row execute function private.stamp_created_by();
create trigger external_costs_audit after insert or update or delete on public.external_costs
  for each row execute function private.audit_row_change();

create trigger payments_created_by before insert on public.payments
  for each row execute function private.stamp_created_by();
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function private.audit_row_change();
create trigger payments_no_truncate before truncate on public.payments
  for each statement execute function private.forbid_change();

create trigger payment_allocations_created_by before insert on public.payment_allocations
  for each row execute function private.stamp_created_by();
create trigger payment_allocations_audit
  after insert or update or delete on public.payment_allocations
  for each row execute function private.audit_row_change();
create trigger payment_allocations_append_only
  before update or delete on public.payment_allocations
  for each row execute function private.forbid_change();
create trigger payment_allocations_no_truncate before truncate on public.payment_allocations
  for each statement execute function private.forbid_change();

-- A payment keeps its clinic, kind, amount, method and day for ever. The one thing that
-- may be entered later is the number of the invoice (set_payment_invoice).
create function private.keep_payment_facts() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'append_only'
      using errcode = '42501', detail = 'payments is append-only';
  end if;
  if (to_jsonb(new) - 'invoice_number' - 'invoice_pending')
     <> (to_jsonb(old) - 'invoice_number' - 'invoice_pending') then
    raise exception 'append_only'
      using errcode = '42501', detail = 'a payment keeps what was recorded';
  end if;
  return new;
end
$$;

create trigger payments_keep_facts before update or delete on public.payments
  for each row execute function private.keep_payment_facts();

-- ---------------------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------------------

-- An amount of money as the application sends it: not negative, two decimals at most.
create function private.is_money(p_amount numeric) returns boolean
language sql immutable set search_path = ''
as $$
  select p_amount is not null
     and p_amount >= 0
     and p_amount <= 9999999999.99
     and p_amount = round(p_amount, 2)
$$;

-- What every priced job owes. Every sum on a screen is a sum of these rows, so the total
-- owed is always the prices minus the allocations (the phase's "Done when").
create function private.job_balances()
returns table (
  job_id uuid,
  clinic_id uuid,
  price numeric,
  paid numeric,
  outstanding numeric,
  due_date date
)
language sql stable security definer set search_path = ''
as $$
  select f.job_id, f.clinic_id, f.price,
         coalesce(a.paid, 0)::numeric(12, 2),
         (f.price - coalesce(a.paid, 0))::numeric(12, 2),
         f.due_date
  from public.job_financials f
  left join (
    select x.job_id, sum(x.amount) as paid
    from public.payment_allocations x
    group by x.job_id
  ) a on a.job_id = f.job_id
  where f.price is not null
$$;

-- SRS 18.4: unpaid, partially paid, paid. Worked out, never stored.
create function private.payment_status(p_price numeric, p_paid numeric) returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_price is null then null
    when p_paid >= p_price then 'paid'
    when p_paid > 0 then 'partial'
    else 'unpaid'
  end
$$;

-- What a payment has not been allocated yet. Nothing for a reversal or a reversed payment.
create function private.payment_remainder(p_payment public.payments) returns numeric
language sql stable security definer set search_path = ''
as $$
  select case
    when p_payment.kind <> 'payment' then 0
    when exists (select 1 from public.payments r where r.reverses_id = p_payment.id) then 0
    else p_payment.amount - coalesce(
      (select sum(a.amount) from public.payment_allocations a where a.payment_id = p_payment.id),
      0
    )
  end
$$;

-- An entry of the job's history that only the owner reads (D6). It never holds an amount.
create function private.finance_event(p_job_id uuid, p_type text) returns void
language sql security definer set search_path = ''
as $$
  insert into public.job_events (job_id, type, actor_id)
  values (p_job_id, p_type, (select auth.uid()))
$$;

-- Checks one row of "pay this much of this job" and records it. The caller holds the
-- clinic's row, so two payments of one clinic never look at the same balance together.
create function private.allocate(
  p_clinic_id uuid,
  p_job_id uuid,
  p_amount numeric
) returns numeric
language plpgsql security definer set search_path = ''
as $$
declare
  v_financials public.job_financials;
  v_paid numeric;
  v_number text;
begin
  if p_job_id is null or p_amount is null or p_amount <= 0 or not private.is_money(p_amount) then
    raise exception 'amount_invalid';
  end if;

  select * into v_financials
  from public.job_financials f
  where f.job_id = p_job_id and f.clinic_id = p_clinic_id
  for update;
  if not found then
    raise exception 'job_not_in_clinic';
  end if;
  select j.number into v_number from public.jobs j where j.id = p_job_id;
  if v_financials.price is null then
    raise exception 'job_has_no_price'
      using detail = jsonb_build_object('number', v_number)::text;
  end if;

  select coalesce(sum(a.amount), 0) into v_paid
  from public.payment_allocations a
  where a.job_id = p_job_id;
  if p_amount > v_financials.price - v_paid then
    raise exception 'allocation_over_outstanding'
      using detail = jsonb_build_object(
        'number', v_number, 'outstanding', v_financials.price - v_paid
      )::text;
  end if;
  return v_financials.price - v_paid;
end
$$;

-- The rows of a list of allocations, checked for shape: [{"job_id": ..., "amount": ...}],
-- each job once.
create function private.allocation_rows(p_allocations jsonb)
returns table (job_id uuid, amount numeric)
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
  ) then
    raise exception 'allocations_invalid';
  end if;
  if (select count(*) <> count(distinct e ->> 'job_id') from jsonb_array_elements(p_allocations) e)
  then
    raise exception 'allocations_invalid';
  end if;
  return query
    select (e ->> 'job_id')::uuid, (e ->> 'amount')::numeric
    from jsonb_array_elements(p_allocations) e
    order by 1;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. Prices
-- ---------------------------------------------------------------------------------------

-- The price list of a clinic, saved as a whole: [{"work_type_id": ..., "price": "100.00"}],
-- a price left out or null means "no price". Only what differs is written.
create function public.save_clinic_prices(p_clinic_id uuid, p_prices jsonb) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_row record;
  v_price numeric;
  v_changed integer := 0;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_prices is null or jsonb_typeof(p_prices) <> 'array' then
    raise exception 'prices_invalid';
  end if;
  if not exists (select 1 from public.clinics c where c.id = p_clinic_id) then
    raise exception 'clinic_not_found';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_prices) e
    where jsonb_typeof(e) <> 'object'
       or coalesce(e ->> 'work_type_id', '') !~ '^[0-9a-fA-F-]{36}$'
       or (e ->> 'price' is not null and e ->> 'price' !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$')
  ) then
    raise exception 'prices_invalid';
  end if;

  perform private.set_audit_action('clinic.price_set');
  for v_row in
    select (e ->> 'work_type_id')::uuid as work_type_id, e ->> 'price' as price
    from jsonb_array_elements(p_prices) e
  loop
    if not exists (select 1 from public.work_types w where w.id = v_row.work_type_id) then
      raise exception 'work_type_not_found';
    end if;
    v_price := v_row.price::numeric;

    update public.clinic_prices p
    set price = v_price, updated_at = now(), updated_by = (select auth.uid())
    where p.clinic_id = p_clinic_id and p.work_type_id = v_row.work_type_id
      and p.price is distinct from v_price;
    if found then
      v_changed := v_changed + 1;
    elsif v_price is not null and not exists (
      select 1 from public.clinic_prices p
      where p.clinic_id = p_clinic_id and p.work_type_id = v_row.work_type_id
    ) then
      insert into public.clinic_prices (clinic_id, work_type_id, price, updated_by)
      values (p_clinic_id, v_row.work_type_id, v_price, (select auth.uid()));
      v_changed := v_changed + 1;
    end if;
  end loop;
  perform private.set_audit_action('');
  return v_changed;
end
$$;

-- SRS 18.2: "When a new job is created, the system automatically suggests the price based
-- on the clinic's price list." A job gets its financial record when it becomes a job (made
-- by the owner, or an inquiry accepted), with the list's price of that day. The owner
-- changes it in the job's closed section; the list is never looked at again.
create function private.price_new_job() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_price numeric(12, 2);
  v_action text := current_setting('app.audit_action', true);
begin
  if new.status = 'inquiry' or new.closed_at is not null then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'inquiry' then
    return null;
  end if;

  select p.price into v_price
  from public.clinic_prices p
  where p.clinic_id = new.clinic_id and p.work_type_id = new.work_type_id;

  perform private.set_audit_action('job.price_from_list');
  insert into public.job_financials (job_id, clinic_id, price, price_source, created_by)
  values (
    new.id, new.clinic_id, v_price,
    case when v_price is null then null else 'price_list'::public.price_source end,
    (select auth.uid())
  )
  on conflict (job_id) do nothing;
  perform private.set_audit_action(v_action);
  return null;
end
$$;

create trigger jobs_price_new after insert or update of status on public.jobs
  for each row execute function private.price_new_job();

-- Jobs that exist already get a record without a price: no list is applied to the past.
insert into public.job_financials (job_id, clinic_id)
select j.id, j.clinic_id
from public.jobs j
where j.status <> 'inquiry'
on conflict (job_id) do nothing;

-- The owner enters or changes the price of a job and the day it is due. No price means
-- "not priced", which is possible only while nothing has been paid for the job.
create function public.set_job_price(
  p_job_id uuid,
  p_price numeric default null,
  p_due_date date default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_financials public.job_financials;
  v_paid numeric;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id;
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
  from public.job_financials f
  where f.job_id = p_job_id
  for update;

  select coalesce(sum(a.amount), 0) into v_paid
  from public.payment_allocations a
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
  update public.job_financials f
  set price = p_price,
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
$$;

-- ---------------------------------------------------------------------------------------
-- 5. External costs (SRS 20.3)
-- ---------------------------------------------------------------------------------------

create function public.add_external_cost(
  p_job_id uuid,
  p_description text,
  p_amount numeric,
  p_cost_date date default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.jobs;
  v_id uuid;
  v_description text := nullif(btrim(p_description), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id;
  if not found then
    raise exception 'job_not_found';
  end if;
  if v_job.status = 'inquiry' then
    raise exception 'job_not_accepted';
  end if;
  if v_description is null then
    raise exception 'value_required';
  end if;
  if p_amount is null or p_amount <= 0 or not private.is_money(p_amount) then
    raise exception 'amount_invalid';
  end if;
  if p_cost_date > private.today() then
    raise exception 'finance_date_in_future';
  end if;

  perform private.set_audit_action('job.external_cost_added');
  insert into public.external_costs (job_id, description, amount, cost_date)
  values (p_job_id, v_description, p_amount, coalesce(p_cost_date, private.today()))
  returning id into v_id;
  perform private.set_audit_action('');
  perform private.finance_event(p_job_id, 'finance.external_cost_added');
  return v_id;
end
$$;

create function public.cancel_external_cost(p_cost_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_cost public.external_costs;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'reason_required';
  end if;
  select * into v_cost from public.external_costs c where c.id = p_cost_id for update;
  if not found then
    raise exception 'cost_not_found';
  end if;
  if v_cost.cancelled_at is not null then
    raise exception 'cost_already_cancelled';
  end if;

  perform private.set_audit_action('job.external_cost_cancelled');
  update public.external_costs c
  set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = v_reason
  where c.id = p_cost_id;
  perform private.set_audit_action('');
  perform private.finance_event(v_cost.job_id, 'finance.external_cost_cancelled');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. Payments (SRS 18.4, 18.5, 18.7)
-- ---------------------------------------------------------------------------------------

-- Money received from a clinic, and which jobs it pays. The allocations may add up to
-- less than the amount: the rest stays as the clinic's credit. One row that cannot be
-- recorded undoes the whole payment.
create function public.record_payment(
  p_clinic_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_paid_on date,
  p_allocations jsonb,
  p_request_key uuid,
  p_invoice_number text default null,
  p_invoice_pending boolean default null,
  p_note text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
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
  perform 1 from public.clinics c where c.id = p_clinic_id for no key update;
  if not found then
    raise exception 'clinic_not_found';
  end if;
  select p.id into v_payment from public.payments p where p.request_key = p_request_key;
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

  for v_row in select r.job_id, r.amount from private.allocation_rows(p_allocations) r loop
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount);
    insert into public.payment_allocations (payment_id, job_id, amount)
    values (v_payment, v_row.job_id, v_row.amount);
    v_allocated := v_allocated + v_row.amount;
    perform private.finance_event(v_row.job_id, 'finance.payment_recorded');
  end loop;
  perform private.set_audit_action('');

  if v_allocated > p_amount then
    raise exception 'allocations_over_amount';
  end if;
  return v_payment;
end
$$;

-- Pays jobs from what the clinic has paid too much before. The oldest credit is used first.
create function public.allocate_credit(p_clinic_id uuid, p_allocations jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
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
  perform 1 from public.clinics c where c.id = p_clinic_id for no key update;
  if not found then
    raise exception 'clinic_not_found';
  end if;

  perform private.set_audit_action('payment.credit_used');
  for v_row in select r.job_id, r.amount from private.allocation_rows(p_allocations) r loop
    v_any := true;
    perform private.allocate(p_clinic_id, v_row.job_id, v_row.amount);
    v_need := v_row.amount;
    for v_payment in
      select p.id, private.payment_remainder(p) as remainder
      from public.payments p
      where p.clinic_id = p_clinic_id and p.kind = 'payment'
        and private.payment_remainder(p) > 0
      order by p.paid_on, p.created_at, p.id
    loop
      exit when v_need = 0;
      v_take := least(v_need, v_payment.remainder);
      insert into public.payment_allocations (payment_id, job_id, amount)
      values (v_payment.id, v_row.job_id, v_take);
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
$$;

-- "Cancellation by reversal": the payment stays, a row with the opposite amount is added,
-- and whatever the payment paid is owed again.
create function public.reverse_payment(p_payment_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = ''
as $$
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
  select * into v_payment from public.payments p where p.id = p_payment_id;
  if not found or v_payment.kind <> 'payment' then
    raise exception 'payment_not_found';
  end if;
  perform 1 from public.clinics c where c.id = v_payment.clinic_id for no key update;
  if exists (select 1 from public.payments r where r.reverses_id = p_payment_id) then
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
    select a.job_id, sum(a.amount) as amount
    from public.payment_allocations a
    where a.payment_id = p_payment_id
    group by a.job_id
    having sum(a.amount) <> 0
  loop
    insert into public.payment_allocations (payment_id, job_id, amount)
    values (p_payment_id, v_row.job_id, -v_row.amount);
    perform private.finance_event(v_row.job_id, 'finance.payment_reversed');
  end loop;
  perform private.set_audit_action('');
  return v_reversal;
end
$$;

-- The owner enters the number of the invoice that was issued elsewhere for a cash payment
-- (SRS 18.5): the payment leaves the list of those that wait for one.
create function public.set_payment_invoice(p_payment_id uuid, p_invoice_number text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_payment public.payments;
  v_number text := nullif(btrim(p_invoice_number), '');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_number is null then
    raise exception 'value_required';
  end if;
  if char_length(v_number) > 40 then
    raise exception 'invoice_number_too_long';
  end if;
  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if not found or v_payment.kind <> 'payment' then
    raise exception 'payment_not_found';
  end if;
  if v_payment.method <> 'cash' then
    raise exception 'payment_not_cash';
  end if;
  if exists (select 1 from public.payments r where r.reverses_id = p_payment_id) then
    raise exception 'payment_already_reversed';
  end if;

  perform private.set_audit_action('payment.invoice_entered');
  update public.payments p
  set invoice_number = v_number, invoice_pending = false
  where p.id = p_payment_id;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 7. What the owner reads. Each refuses anybody else.
-- ---------------------------------------------------------------------------------------

-- The closed financial section of a job.
create function public.job_finance(p_job_id uuid)
returns table (
  clinic_id uuid,
  price numeric,
  price_source public.price_source,
  list_price numeric,
  due_date date,
  paid numeric,
  outstanding numeric,
  payment_status text,
  overdue boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.clinic_id, f.price, f.price_source,
           (
             select p.price from public.clinic_prices p
             where p.clinic_id = j.clinic_id and p.work_type_id = j.work_type_id
           ),
           f.due_date,
           coalesce(a.paid, 0)::numeric(12, 2),
           (f.price - coalesce(a.paid, 0))::numeric(12, 2),
           private.payment_status(f.price, coalesce(a.paid, 0)),
           coalesce(f.due_date < private.today() and f.price > coalesce(a.paid, 0), false)
    from public.jobs j
    left join public.job_financials f on f.job_id = j.id
    left join lateral (
      select sum(x.amount) as paid from public.payment_allocations x where x.job_id = j.id
    ) a on true
    where j.id = p_job_id;
end
$$;

-- The payments that paid a job, one row per payment.
create function public.job_payments(p_job_id uuid)
returns table (
  payment_id uuid,
  paid_on date,
  method public.payment_method,
  amount numeric,
  reversed boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, p.paid_on, p.method,
           sum(a.amount) filter (where a.amount > 0)::numeric(12, 2),
           exists (select 1 from public.payments r where r.reverses_id = p.id)
    from public.payment_allocations a
    join public.payments p on p.id = a.payment_id
    where a.job_id = p_job_id
    group by p.id, p.paid_on, p.method, p.created_at
    order by p.paid_on, p.created_at;
end
$$;

-- SRS 18.6: the financial profile of a clinic. Nothing here is a cost or a margin, and
-- nothing is of another clinic: the owner shows this screen to the dentist.
create function public.clinic_finance(p_clinic_id uuid)
returns table (
  jobs_value numeric,
  invoiced numeric,
  paid numeric,
  outstanding numeric,
  overdue numeric,
  credit numeric,
  unpaid_jobs integer,
  unpriced_jobs integer
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with balances as (
      select b.* from private.job_balances() b where b.clinic_id = p_clinic_id
    ),
    money as (
      select coalesce(sum(p.amount), 0) as received
      from public.payments p
      where p.clinic_id = p_clinic_id
    ),
    allocated as (
      select coalesce(sum(a.amount), 0) as amount
      from public.payment_allocations a
      join public.payments p on p.id = a.payment_id
      where p.clinic_id = p_clinic_id
    )
    select coalesce((select sum(b.price) from balances b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(i.amount) from public.invoices i
               where i.clinic_id = p_clinic_id and i.status = 'ready'
             ),
             0
           )::numeric(12, 2),
           (select m.received from money m)::numeric(12, 2),
           coalesce((select sum(b.outstanding) from balances b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(b.outstanding) from balances b
               where b.outstanding > 0 and b.due_date < private.today()
             ),
             0
           )::numeric(12, 2),
           ((select m.received from money m) - (select a.amount from allocated a))::numeric(12, 2),
           (select count(*) from balances b where b.outstanding > 0)::integer,
           (
             select count(*)
             from public.job_financials f
             join public.jobs j on j.id = f.job_id
             where f.clinic_id = p_clinic_id and f.price is null and j.closed_at is null
           )::integer
    where exists (select 1 from public.clinics c where c.id = p_clinic_id);
end
$$;

-- The jobs of a clinic that are not paid in full, the ones due first.
create function public.clinic_open_jobs(p_clinic_id uuid)
returns table (
  job_id uuid,
  job_number text,
  work_type_name text,
  received_date date,
  status public.job_status,
  is_closed boolean,
  price numeric,
  paid numeric,
  outstanding numeric,
  due_date date,
  overdue boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, w.name, j.received_date, j.status, j.closed_at is not null,
           b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false)
    from private.job_balances() b
    join public.jobs j on j.id = b.job_id
    join public.work_types w on w.id = j.work_type_id
    where b.clinic_id = p_clinic_id and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number;
end
$$;

-- The payments of a clinic, the newest first, each with the jobs it paid.
create function public.clinic_payments(p_clinic_id uuid, p_limit integer default 100)
returns table (
  payment_id uuid,
  paid_on date,
  method public.payment_method,
  amount numeric,
  unallocated numeric,
  invoice_number text,
  invoice_pending boolean,
  note text,
  reversed boolean,
  reversed_on date,
  reversal_reason text,
  job_numbers text[],
  created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, p.paid_on, p.method, p.amount,
           private.payment_remainder(p)::numeric(12, 2),
           p.invoice_number, p.invoice_pending, p.note,
           r.id is not null, r.paid_on, r.note,
           coalesce(
             (
               select array_agg(distinct j.number order by j.number)
               from public.payment_allocations a
               join public.jobs j on j.id = a.job_id
               where a.payment_id = p.id and a.amount > 0
             ),
             '{}'
           ),
           p.created_at
    from public.payments p
    left join public.payments r on r.reverses_id = p.id
    where p.clinic_id = p_clinic_id and p.kind = 'payment'
    order by p.paid_on desc, p.created_at desc, p.id
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;

-- SRS 16.2: the figures of the closed section of the dashboard.
create function public.finance_overview()
returns table (
  outstanding numeric,
  overdue numeric,
  credit numeric,
  unpaid_jobs integer,
  overdue_jobs integer,
  unpriced_jobs integer,
  cash_without_invoice integer
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select coalesce((select sum(b.outstanding) from private.job_balances() b), 0)::numeric(12, 2),
           coalesce(
             (
               select sum(b.outstanding) from private.job_balances() b
               where b.outstanding > 0 and b.due_date < private.today()
             ),
             0
           )::numeric(12, 2),
           (
             coalesce((select sum(p.amount) from public.payments p), 0)
             - coalesce((select sum(a.amount) from public.payment_allocations a), 0)
           )::numeric(12, 2),
           (select count(*) from private.job_balances() b where b.outstanding > 0)::integer,
           (
             select count(*) from private.job_balances() b
             where b.outstanding > 0 and b.due_date < private.today()
           )::integer,
           (
             select count(*)
             from public.job_financials f
             join public.jobs j on j.id = f.job_id
             where f.price is null and j.closed_at is null
           )::integer,
           (
             select count(*) from public.payments p
             where p.invoice_pending
               and not exists (select 1 from public.payments r where r.reverses_id = p.id)
           )::integer;
end
$$;

-- Every clinic that owes something or has a credit, the overdue ones first.
create function public.finance_clinics()
returns table (
  clinic_id uuid,
  clinic_name text,
  outstanding numeric,
  overdue numeric,
  credit numeric,
  unpaid_jobs integer
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    with owed as (
      select b.clinic_id,
             sum(b.outstanding) as outstanding,
             coalesce(
               sum(b.outstanding) filter (where b.outstanding > 0 and b.due_date < private.today()),
               0
             ) as overdue,
             count(*) filter (where b.outstanding > 0) as unpaid_jobs
      from private.job_balances() b
      group by b.clinic_id
    ),
    received as (
      select p.clinic_id, sum(p.amount) as amount
      from public.payments p
      group by p.clinic_id
    ),
    allocated as (
      select p.clinic_id, sum(a.amount) as amount
      from public.payment_allocations a
      join public.payments p on p.id = a.payment_id
      group by p.clinic_id
    )
    select c.id, c.name,
           coalesce(o.outstanding, 0)::numeric(12, 2),
           coalesce(o.overdue, 0)::numeric(12, 2),
           (coalesce(r.amount, 0) - coalesce(a.amount, 0))::numeric(12, 2),
           coalesce(o.unpaid_jobs, 0)::integer
    from public.clinics c
    left join owed o on o.clinic_id = c.id
    left join received r on r.clinic_id = c.id
    left join allocated a on a.clinic_id = c.id
    where (coalesce(o.outstanding, 0) <> 0 or coalesce(r.amount, 0) - coalesce(a.amount, 0) <> 0)
    order by 4 desc, 3 desc, c.name;
end
$$;

-- SRS 18.5: cash payments for which no invoice has been issued yet, the oldest first.
create function public.cash_without_invoice()
returns table (
  payment_id uuid,
  clinic_id uuid,
  clinic_name text,
  paid_on date,
  amount numeric,
  job_numbers text[]
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select p.id, c.id, c.name, p.paid_on, p.amount,
           coalesce(
             (
               select array_agg(distinct j.number order by j.number)
               from public.payment_allocations a
               join public.jobs j on j.id = a.job_id
               where a.payment_id = p.id and a.amount > 0
             ),
             '{}'
           )
    from public.payments p
    join public.clinics c on c.id = p.clinic_id
    where p.invoice_pending
      and not exists (select 1 from public.payments r where r.reverses_id = p.id)
     
    order by p.paid_on, p.created_at
    limit 500;
end
$$;

-- Jobs that are being made or are finished and have no price yet.
create function public.jobs_without_price()
returns table (
  job_id uuid,
  job_number text,
  clinic_name text,
  work_type_name text,
  received_date date
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select j.id, j.number, c.name, w.name, j.received_date
    from public.job_financials f
    join public.jobs j on j.id = f.job_id
    join public.clinics c on c.id = j.clinic_id
    join public.work_types w on w.id = j.work_type_id
    where f.price is null and j.closed_at is null
    order by j.received_date, j.number
    limit 500;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 8. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on function
  private.keep_payment_facts(),
  private.is_money(numeric),
  private.job_balances(),
  private.payment_status(numeric, numeric),
  private.payment_remainder(public.payments),
  private.finance_event(uuid, text),
  private.allocate(uuid, uuid, numeric),
  private.allocation_rows(jsonb),
  private.price_new_job()
from public, anon, authenticated, service_role;

revoke all on function
  public.save_clinic_prices(uuid, jsonb),
  public.set_job_price(uuid, numeric, date),
  public.add_external_cost(uuid, text, numeric, date),
  public.cancel_external_cost(uuid, text),
  public.record_payment(uuid, numeric, public.payment_method, date, jsonb, uuid, text, boolean, text),
  public.allocate_credit(uuid, jsonb),
  public.reverse_payment(uuid, text),
  public.set_payment_invoice(uuid, text),
  public.job_finance(uuid),
  public.job_payments(uuid),
  public.clinic_finance(uuid),
  public.clinic_open_jobs(uuid),
  public.clinic_payments(uuid, integer),
  public.finance_overview(),
  public.finance_clinics(),
  public.cash_without_invoice(),
  public.jobs_without_price()
from public, anon, authenticated, service_role;

grant execute on function
  public.save_clinic_prices(uuid, jsonb),
  public.set_job_price(uuid, numeric, date),
  public.add_external_cost(uuid, text, numeric, date),
  public.cancel_external_cost(uuid, text),
  public.record_payment(uuid, numeric, public.payment_method, date, jsonb, uuid, text, boolean, text),
  public.allocate_credit(uuid, jsonb),
  public.reverse_payment(uuid, text),
  public.set_payment_invoice(uuid, text),
  public.job_finance(uuid),
  public.job_payments(uuid),
  public.clinic_finance(uuid),
  public.clinic_open_jobs(uuid),
  public.clinic_payments(uuid, integer),
  public.finance_overview(),
  public.finance_clinics(),
  public.cash_without_invoice(),
  public.jobs_without_price()
to authenticated;
