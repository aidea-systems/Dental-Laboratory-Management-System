-- The free tier (the owner of the platform, 2027-01-01).
--
-- "partner lab is essentialy free tier of this platform , that profile can send/receive
-- work from dentists/labs but they dont have phases or pricing or anything they just have
-- work, chat and inquires … and if they enjoy the platform they can unlock higher tier
-- (regular laboratory with invoices and all that we built)". Asked, the owner said: it
-- receives work; "everything same as laboratory just without worker profiles, detailed
-- stages etc. they get to see STL, patient name, clinic and have those 4 simple statuses,
-- price (that needs to be filled every time so no preset cjenik)"; "jobs stay and person
-- becomes owner"; and "dont give them ability to upisi uplatu, we want to push them into
-- becoming paying customer".
--
-- So a partner laboratory is a LABORATORY on the free tier, and its person an owner.
-- Unlocking changes one value: the same laboratory, the same jobs, the same owner.
--
--   * `laboratories.tier`: 'free' or 'full'. Every laboratory there is stays 'full'.
--   * The administrator opens a laboratory on either tier (`create_laboratory`) and
--     unlocks a free one (`unlock_laboratory`). Nobody else changes a tier, and a full
--     laboratory is never made free.
--   * What a free laboratory does not have, it cannot write: the tables where the paid
--     parts begin refuse a row of a free laboratory (`full_tier_required`), whoever
--     writes it and through whichever function. Employees and an accountant: no
--     invitation. Stages: a job has one. Templates, materials, the price list, payments,
--     external costs, obračuni, invoices, salaries: none.
--   * A job of a free laboratory has ONE step, copied from the one template the
--     laboratory is given when it is opened. Its owner starts it (`start_work`) and
--     finishes it (`complete_stage`, as every owner can). So the four statuses are states
--     the database already has: accepted (the job is started, its step waits), in work
--     (the step is taken), finished (the job is done), delivered (the delivery record).
--   * A price is typed every time: `create_simple_job` and `accept_simple_inquiry` make
--     the job, or accept the inquiry, and set its price in the same step.
--   * The clinic reads that price on the job (`clinic_job_price`), and a job of a free
--     laboratory is not counted among what the clinic owes (`clinic_debt`): a free
--     laboratory records no payments, so such a job would be owed for ever.
--
-- No table is new. Nothing here names a laboratory but `unlock_laboratory`, which is the
-- administrator's, who belongs to none.

-- ---------------------------------------------------------------------------------------
-- 1. The tier
-- ---------------------------------------------------------------------------------------

-- A constant default: the laboratories there are get 'full' without an UPDATE, and
-- without an entry in the audit log.
alter table public.laboratories
  add column tier text not null default 'full'
  constraint laboratories_tier_known check (tier in ('free', 'full'));

comment on column public.laboratories.tier is
  'free: a partner laboratory (inquiries, jobs with one step, files, messages, a price typed on each job). full: everything. Changed by the administrator alone, from free to full.';

create function private.laboratory_is_free(p_laboratory_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.laboratories l where l.id = p_laboratory_id and l.tier = 'free'
  )
$$;

revoke all on function private.laboratory_is_free(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. What a free laboratory cannot write
-- ---------------------------------------------------------------------------------------

-- The wall of the tier. It looks at the ROW's laboratory, never at who writes, so a
-- function that forgot to ask is refused all the same. With the argument 'start' the
-- rows a laboratory is given when it is opened get through: those are written by
-- somebody of no laboratory (the administrator, or the server), never by its own people.
create function private.full_tier_only() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_laboratory uuid;
begin
  if tg_op = 'DELETE' then
    v_laboratory := old.laboratory_id;
  else
    v_laboratory := new.laboratory_id;
  end if;

  if private.laboratory_is_free(v_laboratory)
     and not (tg_nargs > 0 and tg_argv[0] = 'start' and private.current_laboratory_id() is null)
  then
    raise exception 'full_tier_required' using errcode = 'P0001';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

revoke all on function private.full_tier_only() from public, anon, authenticated;

-- The trigger is named "tier_wall": triggers run in the order of their names, so the row
-- already has its laboratory (`laboratory_from_parent`, `laboratory_wall`).

-- Where each paid part begins. Nothing of it can exist without a row here: a LOT needs a
-- material, an allocation a payment, a line an invoice.
create trigger tier_wall before insert on public.materials
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.clinic_prices
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.payments
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.external_costs
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.statements
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.invoices
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.invoice_email_addresses
  for each row execute function private.full_tier_only();
create trigger tier_wall before insert on public.salary_records
  for each row execute function private.full_tier_only();
-- The details for invoices: the row is there from the start, so it is the change that
-- is refused.
create trigger tier_wall before update on public.invoice_settings
  for each row execute function private.full_tier_only();

-- Templates: a free laboratory keeps the one it was given and makes, changes and
-- removes none.
create trigger tier_wall before insert or update or delete on public.production_templates
  for each row execute function private.full_tier_only('start');
create trigger tier_wall before insert or update or delete on public.template_stages
  for each row execute function private.full_tier_only('start');

-- Stages: a job of a free laboratory has one step in each round.
create function private.one_step_when_free() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.sequence > 1 and private.laboratory_is_free(new.laboratory_id) then
    raise exception 'full_tier_required' using errcode = 'P0001';
  end if;
  return new;
end
$$;

revoke all on function private.one_step_when_free() from public, anon, authenticated;

create trigger tier_wall before insert or update of sequence on public.job_stages
  for each row execute function private.one_step_when_free();

-- People: a free laboratory is its owner alone.
create function private.no_staff_when_free() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.role in ('employee', 'accountant') and private.laboratory_is_free(new.laboratory_id) then
    raise exception 'full_tier_required' using errcode = 'P0001';
  end if;
  return new;
end
$$;

revoke all on function private.no_staff_when_free() from public, anon, authenticated;

create trigger invitations_tier before insert on public.invitations
  for each row execute function private.no_staff_when_free();

-- ---------------------------------------------------------------------------------------
-- 3. What a laboratory starts with
-- ---------------------------------------------------------------------------------------

-- As in 20270127100000, and for a free laboratory the one template its jobs are made
-- from: one step. When the laboratory is unlocked it is a template like any other.
create or replace function private.start_laboratory() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_template uuid;
begin
  insert into public.counters (key, laboratory_id, value) values ('job', new.id, 0);
  insert into public.invoice_settings (laboratory_id) values (new.id);
  insert into public.retention_settings (laboratory_id, category)
  select new.id, c.category
  from unnest(enum_range(null::public.retention_category)) as c (category);
  insert into public.connection_codes (laboratory_id, code)
  values (new.id, private.new_connection_code());

  if new.tier = 'free' then
    insert into public.production_templates (laboratory_id, name)
    values (new.id, 'Izrada')
    returning id into v_template;
    insert into public.template_stages (laboratory_id, template_id, sequence, name)
    values (new.id, v_template, 1, 'Izrada');
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. The administrator: a laboratory on either tier, and unlocking
-- ---------------------------------------------------------------------------------------

-- The function of 20270126100000 with the tier. An unknown tier is refused by the
-- table's own rule.
drop function public.create_laboratory(text, text, text, text, text);

create function public.create_laboratory(
  p_name text,
  p_owner_email text,
  p_owner_name text,
  p_token_hash text,
  p_owner_phone text default null,
  p_tier text default 'full'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name = '' or char_length(v_name) > 160 then
    raise exception 'laboratory_name_required';
  end if;
  if exists (select 1 from public.laboratories l where lower(btrim(l.name)) = lower(v_name)) then
    raise exception 'laboratory_name_taken';
  end if;

  perform private.set_audit_action('laboratory.created');
  insert into public.laboratories (name, tier, created_by)
  values (v_name, coalesce(p_tier, 'full'), (select auth.uid()))
  returning id into v_id;
  perform private.set_audit_action('');

  -- Every check of an invitation is that function's; a refusal there undoes the
  -- laboratory too.
  return public.create_invitation(
    p_owner_email, 'owner', p_owner_name, p_token_hash,
    p_phone => p_owner_phone, p_laboratory_id => v_id
  );
end
$$;

-- From free to full, and never back: a full laboratory has employees, invoices and
-- payments that a free one cannot hold. Unlocking twice changes nothing.
create function public.unlock_laboratory(p_laboratory_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.laboratories l where l.id = p_laboratory_id) then
    raise exception 'laboratory_not_found';
  end if;

  perform private.set_audit_action('laboratory.unlocked');
  update public.laboratories l
  set tier = 'full'
  where l.id = p_laboratory_id and l.tier = 'free';
  perform private.set_audit_action('');
end
$$;

revoke execute on function
  public.create_laboratory(text, text, text, text, text, text),
  public.unlock_laboratory(uuid)
from public, anon, authenticated, service_role;
grant execute on function
  public.create_laboratory(text, text, text, text, text, text),
  public.unlock_laboratory(uuid)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 5. A job with one step
-- ---------------------------------------------------------------------------------------

-- The template of the caller's free laboratory. Read through the view, so it is the
-- caller's own; a full laboratory chooses its templates itself.
create function private.simple_template() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_template uuid;
begin
  if not private.laboratory_is_free(private.current_laboratory_id()) then
    raise exception 'free_tier_only';
  end if;
  select t.id into v_template
  from private.production_templates t
  where t.is_active
  order by t.created_at, t.id
  limit 1;
  if v_template is null then
    raise exception 'template_not_found';
  end if;
  return v_template;
end
$$;

revoke all on function private.simple_template() from public, anon, authenticated;

-- The owner registers a job: as `create_job`, with the laboratory's one template and the
-- price, which a free laboratory types every time.
create function public.create_simple_job(
  p_clinic_id uuid,
  p_dentist_id uuid,
  p_work_type_id uuid,
  p_price numeric,
  p_description text default null,
  p_lab_instruction text default null,
  p_requested_date date default null,
  p_expected_date date default null,
  p_priority public.job_priority default 'normal',
  p_patient_name text default null,
  p_patient_reference text default null,
  p_case_description text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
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
    p_case_description => p_case_description
  );
  perform public.set_job_price(v_job, p_price);
  return v_job;
end
$$;

-- The owner accepts a clinic's inquiry: as `accept_inquiry`, with the one template and
-- the price.
create function public.accept_simple_inquiry(
  p_job_id uuid,
  p_price numeric,
  p_expected_date date default null,
  p_priority public.job_priority default 'normal',
  p_lab_instruction text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_template uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_template := private.simple_template();
  if p_price is null then
    raise exception 'price_required';
  end if;

  perform public.accept_inquiry(
    p_job_id => p_job_id,
    p_template_id => v_template,
    p_expected_date => p_expected_date,
    p_priority => p_priority,
    p_lab_instruction => p_lab_instruction
  );
  perform public.set_job_price(p_job_id, p_price);
end
$$;

-- "In work": the owner of a free laboratory takes the job's step, as an employee takes a
-- stage in a full one (`take_stage`). The same history entry and the same record of who
-- has it. Pressed twice, it is the owner's already.
create function public.start_work(p_job_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_stage public.job_stages;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not private.laboratory_is_free(private.current_laboratory_id()) then
    raise exception 'free_tier_only';
  end if;

  perform private.set_audit_action('stage.taken');
  update private.job_stages s
  set status = 'in_progress', assignee_id = v_me, started_at = now()
  where s.job_id = p_job_id
    and s.status = 'available'
    and s.kind = 'production'
    and private.job_in_production(s.job_id)
  returning s.* into v_stage;

  if found then
    perform private.record_assignment(v_stage.job_id, v_stage.id, 'taken', null, v_me, null);
    perform private.add_job_event(
      v_stage.job_id, 'stage.taken', jsonb_build_object('stage', v_stage.name), true, false
    );
    perform private.set_audit_action('');
    return;
  end if;
  perform private.set_audit_action('');

  if exists (
    select 1 from private.job_stages s
    where s.job_id = p_job_id and s.status = 'in_progress' and s.assignee_id = v_me
  ) then
    return;
  end if;
  if not exists (select 1 from private.jobs j where j.id = p_job_id) then
    raise exception 'job_not_found';
  end if;
  raise exception 'stage_not_available';
end
$$;

revoke execute on function
  public.create_simple_job(uuid, uuid, uuid, numeric, text, text, date, date, public.job_priority, text, text, text),
  public.accept_simple_inquiry(uuid, numeric, date, public.job_priority, text),
  public.start_work(uuid)
from public, anon, authenticated, service_role;
grant execute on function
  public.create_simple_job(uuid, uuid, uuid, numeric, text, text, date, date, public.job_priority, text, text, text),
  public.accept_simple_inquiry(uuid, numeric, date, public.job_priority, text),
  public.start_work(uuid)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 6. What the clinic reads of the price
-- ---------------------------------------------------------------------------------------

-- The price of the clinic's own job at a free laboratory. Of a full laboratory it says
-- nothing: what the clinic owes there is on its page of debts, with what was paid.
create function public.clinic_job_price(p_job_id uuid) returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.current_clinic_id();
  v_price numeric;
begin
  if not private.has_role('dentist') or v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select f.price into v_price
  from private.jobs j
  join private.job_financials f on f.job_id = j.id
  where j.id = p_job_id
    and j.clinic_id = v_clinic
    and private.laboratory_is_free(j.laboratory_id);
  return v_price;
end
$$;

revoke execute on function public.clinic_job_price(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.clinic_job_price(uuid) to authenticated;

-- What the clinic owes: the function of 20270127100000, without the jobs of a free
-- laboratory. Nobody records a payment there, so such a job would never leave the list.
create or replace function public.clinic_debt()
returns table (
  job_id uuid,
  job_number text,
  work_type_name text,
  price numeric,
  paid numeric,
  outstanding numeric,
  due_date date,
  overdue boolean,
  laboratory_name text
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
$$;
