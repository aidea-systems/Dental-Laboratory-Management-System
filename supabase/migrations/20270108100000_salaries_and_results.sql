-- Phase 14: salaries and the monthly result (SRS 20).
--
-- The owner's instruction of 2026-12-28: "owner needs to have Employees window and there he
-- can configure salary, their working time and amount paid out, he will enter values
-- manually each month." So:
--
--   * salary_records   one row per employee and month: the salary, the working time in
--                      hours and what was paid out, each typed by the owner. Nothing in
--                      it is calculated: not from stages, not from anything an employee
--                      did (SRS 20: no time tracking). Owner only (matrix 4.8, D2).
--   * monthly_results  the simplified result of each month of a year (SRS 20.4): revenue
--                      invoiced and revenue collected, the cost of the materials used,
--                      salaries, external costs. The screen subtracts; this function adds
--                      up. It is an internal estimate, not accounting.
--
-- No overhead categories (rent, electricity) and no calculation of working time
-- (BUILD_PHASES Phase 14, SRS 20).

-- ---------------------------------------------------------------------------------------
-- 1. Salary records
-- ---------------------------------------------------------------------------------------

create table public.salary_records (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id),
  -- The first day of the month the record is about.
  month date not null
    constraint salary_records_month_is_first_day
    check (month = date_trunc('month', month)::date),
  -- What the employee's salary is for the month. Empty: not entered, never zero (D24).
  amount numeric(12, 2)
    constraint salary_records_amount_range check (amount >= 0 and amount <= 9999999999.99),
  -- Hours worked in the month, as the owner typed them. No month has more than 744.
  working_hours numeric(5, 1)
    constraint salary_records_hours_range check (working_hours >= 0 and working_hours <= 744),
  -- What was actually paid out for the month.
  paid_out numeric(12, 2)
    constraint salary_records_paid_out_range check (paid_out >= 0 and paid_out <= 9999999999.99),
  note text constraint salary_records_note_length check (char_length(btrim(note)) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  constraint salary_records_one_per_month unique (employee_id, month),
  -- A record says something. One with nothing in it is removed instead.
  constraint salary_records_not_empty check (
    amount is not null or working_hours is not null or paid_out is not null or note is not null
  )
);

create index salary_records_month_idx on public.salary_records (month);

comment on table public.salary_records is
  'Phase 14, SRS 20.1: what the owner typed about an employee and a month. Owner only.';

alter table public.salary_records enable row level security;

create policy salary_records_select_owner on public.salary_records
  for select to authenticated
  using ((select private.is_owner()));

-- Nobody writes the table directly, the owner included: only save_salary_month.
revoke all on table public.salary_records from public, anon, authenticated;
grant select on table public.salary_records to authenticated;

create trigger salary_records_created_by before insert on public.salary_records
  for each row execute function private.stamp_created_by();
create trigger salary_records_touch before update on public.salary_records
  for each row execute function private.touch_updated_at();
create trigger salary_records_audit after insert or update or delete on public.salary_records
  for each row execute function private.audit_row_change();

-- The first day of a month that a record may be about: not before 2000 and not after the
-- month of today (a record says what happened).
create function private.salary_month(p_month date) returns date
language plpgsql stable set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
begin
  if v_month is null
     or v_month < date '2000-01-01'
     or v_month > date_trunc('month', private.today())::date then
    raise exception 'salary_month_invalid';
  end if;
  return v_month;
end
$$;

-- "Zaposlenici": every employee with an active account, and every employee who has a
-- record in that month or in the month before it whatever the account's state, with
-- what was typed for the month. So somebody who has left is still there for the month
-- they left in (the owner enters it after closing the account), and is gone after it.
create function public.salary_month(p_month date)
returns table (
  employee_id uuid,
  full_name text,
  is_active boolean,
  amount numeric,
  working_hours numeric,
  paid_out numeric,
  note text
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month date;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_month := private.salary_month(p_month);

  return query
    select p.id, p.full_name, p.status = 'active',
           s.amount, s.working_hours, s.paid_out, s.note
    from public.profiles p
    left join public.salary_records s on s.employee_id = p.id and s.month = v_month
    where p.role = 'employee'
      and (
        p.status = 'active'
        or s.id is not null
        or exists (
          select 1 from public.salary_records b
          where b.employee_id = p.id and b.month = (v_month - interval '1 month')::date
        )
      )
    order by p.full_name, p.id;
end
$$;

-- Saves what the owner typed for a month, as a whole: a list of
-- {"employee_id", "amount", "working_hours", "paid_out", "note"}. A value left out or
-- null is "not entered". A row with nothing in it removes the employee's record of that
-- month; an employee who is not in the list is left as they were. One row that is wrong
-- refuses the whole list. Returns how many records were written or removed.
create function public.save_salary_month(p_month date, p_rows jsonb) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_month date;
  v_row jsonb;
  v_employee uuid;
  v_amount numeric;
  v_hours numeric;
  v_paid numeric;
  v_note text;
  v_seen uuid[] := '{}';
  v_changed integer := 0;
  v_count integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_month := private.salary_month(p_month);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'salary_rows_invalid';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'salary_rows_invalid';
    end if;
    begin
      v_employee := (v_row ->> 'employee_id')::uuid;
      v_amount := nullif(btrim(v_row ->> 'amount'), '')::numeric;
      v_hours := nullif(btrim(v_row ->> 'working_hours'), '')::numeric;
      v_paid := nullif(btrim(v_row ->> 'paid_out'), '')::numeric;
    exception when others then
      raise exception 'salary_rows_invalid';
    end;
    v_note := nullif(btrim(v_row ->> 'note'), '');

    if v_employee is null or v_employee = any (v_seen) then
      raise exception 'salary_rows_invalid';
    end if;
    v_seen := v_seen || v_employee;
    if not exists (
      select 1 from public.profiles p where p.id = v_employee and p.role = 'employee'
    ) then
      raise exception 'salary_employee_invalid';
    end if;
    if (v_amount is not null and not private.is_money(v_amount))
       or (v_paid is not null and not private.is_money(v_paid)) then
      raise exception 'amount_invalid';
    end if;
    if v_hours is not null and (v_hours < 0 or v_hours > 744 or v_hours <> round(v_hours, 1)) then
      raise exception 'salary_hours_invalid';
    end if;
    if char_length(v_note) > 500 then
      raise exception 'value_too_long';
    end if;

    if v_amount is null and v_hours is null and v_paid is null and v_note is null then
      perform private.set_audit_action('salary.removed');
      delete from public.salary_records s where s.employee_id = v_employee and s.month = v_month;
    else
      perform private.set_audit_action('salary.saved');
      insert into public.salary_records as s
        (employee_id, month, amount, working_hours, paid_out, note, updated_by)
      values (v_employee, v_month, v_amount, v_hours, v_paid, v_note, (select auth.uid()))
      on conflict (employee_id, month) do update
        set amount = excluded.amount,
            working_hours = excluded.working_hours,
            paid_out = excluded.paid_out,
            note = excluded.note,
            updated_by = excluded.updated_by
        where (s.amount, s.working_hours, s.paid_out, s.note)
              is distinct from
              (excluded.amount, excluded.working_hours, excluded.paid_out, excluded.note);
    end if;
    get diagnostics v_count = row_count;
    v_changed := v_changed + v_count;
    perform private.set_audit_action('');
  end loop;

  return v_changed;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 2. The monthly result (SRS 20.4)
-- ---------------------------------------------------------------------------------------

-- Twelve rows, one per month of the year. What each column adds up:
--
--   invoiced       the invoices issued in the month that stand (not cancelled): made from
--                  jobs, and uploaded ones. By the day of issue.
--   collected      the payments received in the month, by the day of payment. A payment
--                  that was taken back counts nowhere: it never was money.
--   materials      what the materials used on jobs in the month cost: quantity times the
--                  LOT's price, a use that was taken back left out. By the day of the use
--                  in Zagreb. `materials_incomplete` says that a LOT used in the month
--                  has no price: that part is missing from the sum, never zero (D24).
--   salaries       the salaries entered for the month; null when none is entered (D24).
--   paid_out       what was paid out for the month, as entered; null when nothing is.
--   external_costs the external costs of jobs dated in the month, cancelled ones left out.
--
-- No result and no margin: the screen subtracts, with whichever revenue the owner chose.
create function public.monthly_results(p_year integer)
returns table (
  month date,
  invoiced numeric,
  collected numeric,
  materials numeric,
  materials_incomplete boolean,
  salaries numeric,
  paid_out numeric,
  external_costs numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_from date;
  v_to date;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > 2100 then
    raise exception 'year_invalid';
  end if;
  v_from := make_date(p_year, 1, 1);
  v_to := make_date(p_year + 1, 1, 1);

  return query
    with months as (
      select make_date(p_year, m, 1) as first_day from generate_series(1, 12) as m
    ),
    invoiced as (
      select date_trunc('month', i.issue_date)::date as first_day, sum(i.amount) as total
      from public.invoices i
      where i.voided_at is null
        and (i.status = 'ready' or i.source = 'created')
        and i.issue_date >= v_from and i.issue_date < v_to
      group by 1
    ),
    collected as (
      select date_trunc('month', p.paid_on)::date as first_day, sum(p.amount) as total
      from public.payments p
      where p.kind = 'payment'
        and not exists (select 1 from public.payments r where r.reverses_id = p.id)
        and p.paid_on >= v_from and p.paid_on < v_to
      group by 1
    ),
    used as (
      -- A use that was taken back belongs to the month of the use, so the two cancel.
      select date_trunc(
               'month', coalesce(o.created_at, t.created_at) at time zone 'Europe/Zagreb'
             )::date as first_day,
             t.job_id, t.lot_id, -sum(t.quantity_change) as quantity
      from public.inventory_transactions t
      left join public.inventory_transactions o on o.id = t.reverses_id
      where t.job_id is not null
        and t.type in ('consumption', 'reversal')
      group by 1, 2, 3
      having -sum(t.quantity_change) > 0
    ),
    materials as (
      select u.first_day,
             coalesce(sum(round(u.quantity * c.unit_cost, 2)), 0) as total,
             bool_or(c.unit_cost is null) as incomplete
      from used u
      left join public.lot_costs c on c.lot_id = u.lot_id
      where u.first_day >= v_from and u.first_day < v_to
      group by 1
    ),
    salaries as (
      select s.month as first_day, sum(s.amount) as total, sum(s.paid_out) as paid
      from public.salary_records s
      where s.month >= v_from and s.month < v_to
      group by 1
    ),
    external as (
      select date_trunc('month', e.cost_date)::date as first_day, sum(e.amount) as total
      from public.external_costs e
      where e.cancelled_at is null
        and e.cost_date >= v_from and e.cost_date < v_to
      group by 1
    )
    select m.first_day,
           coalesce(i.total, 0)::numeric(14, 2),
           coalesce(c.total, 0)::numeric(14, 2),
           coalesce(mt.total, 0)::numeric(14, 2),
           coalesce(mt.incomplete, false),
           s.total::numeric(14, 2),
           s.paid::numeric(14, 2),
           coalesce(e.total, 0)::numeric(14, 2)
    from months m
    left join invoiced i on i.first_day = m.first_day
    left join collected c on c.first_day = m.first_day
    left join materials mt on mt.first_day = m.first_day
    left join salaries s on s.first_day = m.first_day
    left join external e on e.first_day = m.first_day
    order by m.first_day;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Who may call what
-- ---------------------------------------------------------------------------------------

revoke all on function private.salary_month(date) from public, anon, authenticated, service_role;

revoke all on function
  public.salary_month(date),
  public.save_salary_month(date, jsonb),
  public.monthly_results(integer)
from public, anon, authenticated, service_role;

grant execute on function
  public.salary_month(date),
  public.save_salary_month(date, jsonb),
  public.monthly_results(integer)
to authenticated;
