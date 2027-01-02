-- The declaration of a product made to order ("Izjava o proizvodnji i uporabi proizvoda
-- izrađenih po narudžbi", Annex XIII of Regulation (EU) 2017/745), Phase 13 as the owner
-- asked for it on 2027-01-02:
--
--   "owner needs to have a button on financije-računi on r1 invoice next to preuzmi pdf
--    … that button should be called preuzmi izjavu. Use pravilnik o medicinskim
--    proizvodima - izjava as template. Redni broj field needs to be +1 from last used
--    number (owner should be able to edit that number somehow), ime doktora dentalne
--    medicine needs to be Dentist (his company name - the one who ordered work), redni
--    broj radnog naloga needs to be narudzbenica number … and if there is no narudzbenica
--    then patient name is fine. Naziv dentalnog laboratorija needs to be the laboratory
--    name, address is lab address. … naziv proizvoda needs to be "Vrsta radova" (whatever
--    dentist ordered can be multiple and then 1 per row). identifikacija materijala needs
--    to be whatever materials worker put in while creating product (name of material and
--    then lot number). checkbox always needs to be x marked on YES. on the bottom
--    "proizvod izrađen po namjeni..." needs to be patient name and last name."
--
-- What is stored is the declaration's number and nothing else. The sheet is drawn in the
-- owner's browser on the laboratory's own form, every time from what the database says
-- at that moment: a purchase order the clinic makes later is then on it, and no patient
-- is written anywhere new (the name is looked up, as on every screen).
--
-- The owner's alone. The accountant, the employees and the dentists read nothing of it.

-- ---------------------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------------------

create table public.declarations (
  id uuid primary key default gen_random_uuid(),
  -- One declaration per invoice. It points at a row of the laboratory, so the rule of
  -- "only one" stays inside the laboratory.
  invoice_id uuid not null unique references public.invoices (id),
  -- "Redni broj izjave". The owner may type any number: a laboratory that starts again
  -- from 1 each year must be able to, so nothing says that a number is used once.
  number integer not null constraint declarations_number_range
    check (number between 1 and 999999),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  laboratory_id uuid not null default private.current_laboratory_id()
    references public.laboratories (id)
);

comment on table public.declarations is
  'The number of the declaration (Annex XIII) that goes with an invoice made from jobs. Written by save_declaration alone; the sheet itself is drawn from declaration_document and stored nowhere.';

-- Whose it is follows from its invoice; the wall; the link watched; the tier.
create trigger laboratory_from_parent before insert on public.declarations
  for each row execute function private.laboratory_from_invoice_id();
create trigger laboratory_wall before insert or update or delete on public.declarations
  for each row execute function private.laboratory_wall();
create trigger laboratory_wall_links before insert or update of invoice_id on public.declarations
  for each row execute function private.laboratory_links('invoice_id', 'invoices');
-- A declaration goes with an invoice, and invoices are a part of the full tier.
create trigger tier_wall before insert on public.declarations
  for each row execute function private.full_tier_only();

create trigger declarations_audit after insert or update or delete on public.declarations
  for each row execute function private.audit_row_change();

alter table public.declarations enable row level security;

create policy declarations_select_owner on public.declarations
  for select to authenticated
  using ((select private.is_owner()));

create policy declarations_laboratory_wall on public.declarations
  as restrictive for all to authenticated
  using (
    (select private.current_laboratory_id()) is null
    or laboratory_id = (select private.current_laboratory_id())
  );

revoke all on table public.declarations from public, anon, authenticated;
grant select on table public.declarations to authenticated;

select private.make_laboratory_view('declarations');

-- ---------------------------------------------------------------------------------------
-- 2. Which invoice can have one
-- ---------------------------------------------------------------------------------------

-- An invoice (R1) made from jobs that stands: it is the one document that says which
-- products went to which orderer. The caller's laboratory's, through the view: another
-- laboratory's invoice is "not found".
create function private.declaration_invoice(p_invoice_id uuid) returns public.invoices
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_invoice public.invoices;
begin
  select i.* into v_invoice
  from private.invoices i
  where i.id = p_invoice_id;
  if not found then
    raise exception 'invoice_not_found';
  end if;
  if v_invoice.kind <> 'r1' or v_invoice.source <> 'created' or v_invoice.voided_at is not null then
    raise exception 'declaration_not_possible';
  end if;
  return v_invoice;
end
$$;

revoke all on function private.declaration_invoice(uuid)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 3. The number
-- ---------------------------------------------------------------------------------------

-- "Preuzmi izjavu": the owner confirms or types the number. The first time the invoice
-- gets its declaration; afterwards the number is corrected. The number typed last is
-- the laboratory's "last used" one, and the next declaration is offered one more.
create function public.save_declaration(p_invoice_id uuid, p_number integer) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_laboratory uuid := private.current_laboratory_id();
  v_invoice public.invoices;
  v_old integer;
begin
  if not private.is_owner() or v_laboratory is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_invoice := private.declaration_invoice(p_invoice_id);
  if p_number is null or p_number < 1 or p_number > 999999 then
    raise exception 'declaration_number_invalid';
  end if;

  select d.number into v_old from private.declarations d where d.invoice_id = v_invoice.id;
  -- The same number again changes nothing and leaves no trace.
  if v_old is not distinct from p_number then
    return p_number;
  end if;

  if v_old is null then
    perform private.set_audit_action('declaration.created');
    insert into public.declarations (invoice_id, number, created_by, updated_by)
    values (v_invoice.id, p_number, v_me, v_me)
    on conflict (invoice_id) do update
    set number = excluded.number, updated_at = now(), updated_by = v_me;
  else
    perform private.set_audit_action('declaration.renumbered');
    update private.declarations d
    set number = p_number, updated_at = now(), updated_by = v_me
    where d.invoice_id = v_invoice.id;
  end if;
  perform private.set_audit_action('');

  -- The laboratory's series: it holds the number used last, whatever it was.
  insert into public.counters (key, value, laboratory_id)
  values ('declaration', p_number, v_laboratory)
  on conflict on constraint counters_key_key do update set value = excluded.value;

  return p_number;
end
$$;

revoke execute on function public.save_declaration(uuid, integer)
from public, anon, authenticated, service_role;
grant execute on function public.save_declaration(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. What the sheet says
-- ---------------------------------------------------------------------------------------

-- Everything the form has a field for, as the database has it now:
--   number            the declaration's number, empty until the owner confirmed one
--   proposed_number   one more than the number the laboratory used last
--   orderer           the clinic as the invoice names it (the orderer's company)
--   order_number      the number of the clinic's purchase order for the invoice, if made
--   laboratory_*      the laboratory as the invoice names it
--   patient           the patient of the invoice's jobs (one obračun, one patient)
--   products          a row per job of the invoice: its kind of work, and the materials
--                     used on the job with their LOT numbers (what was taken back with a
--                     reversal is not among them)
create function public.declaration_document(p_invoice_id uuid) returns jsonb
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
    'products', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'job_number', it.job_number,
            'name', it.description,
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
                  where t.job_id = it.job_id
                    and t.type in ('consumption', 'reversal')
                  group by m.name, l.lot_number, t.lot_id
                  having -sum(t.quantity_change) > 0
                ) used
              ),
              '[]'::jsonb
            )
          )
          order by it.position
        )
        from private.invoice_items it
        where it.invoice_id = v_invoice.id
      ),
      '[]'::jsonb
    )
  );
end
$$;

revoke execute on function public.declaration_document(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.declaration_document(uuid) to authenticated;
