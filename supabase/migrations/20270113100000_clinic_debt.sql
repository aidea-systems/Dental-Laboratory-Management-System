-- A clinic sees what it owes (the owner, 2026-12-29: "dentists NEED to see amounts so they
-- know how much they are due or how much they will pay. They need to see amounts and due
-- dates … And also dentist can see how much they owe him in total / per job").
--
-- Until now a dentist saw of money only the amount of an invoice inside its PDF. From here
-- on the dentists of a clinic read, for their own clinic and nothing else:
--   * with each invoice or record they may see: what it has been paid and what is left;
--   * the clinic's jobs that are not paid in full: price, paid, left, day of payment.
-- Both come from functions that take no clinic: it is the caller's own
-- (private.current_clinic_id()). Dentists still have no policy on any table of money, and
-- read nothing of payments themselves (when, how, which invoice), of the price list, of
-- costs or of another clinic.

-- New columns, so the function is made again.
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
  overdue boolean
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
           end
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

-- The clinic's jobs that are not paid in full, as the owner's list of the same clinic
-- has them (clinic_open_jobs), without anything of the laboratory's side.
create function public.clinic_debt()
returns table (
  job_id uuid,
  job_number text,
  work_type_name text,
  price numeric,
  paid numeric,
  outstanding numeric,
  due_date date,
  overdue boolean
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
    select j.id, j.number, w.name, b.price, b.paid, b.outstanding, b.due_date,
           coalesce(b.due_date < private.today(), false)
    from private.job_balances() b
    join public.jobs j on j.id = b.job_id
    join public.work_types w on w.id = j.work_type_id
    where b.clinic_id = v_clinic and b.outstanding > 0
    order by b.due_date nulls last, j.received_date, j.number
    limit 500;
end
$$;

revoke execute on function public.clinic_invoices(), public.clinic_debt()
from public, anon, service_role;
grant execute on function public.clinic_invoices(), public.clinic_debt() to authenticated;
