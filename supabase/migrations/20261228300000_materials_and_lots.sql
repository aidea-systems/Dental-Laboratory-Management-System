-- Phase 6: materials and LOTs (SRS 12, 20.2; BUILD_PHASES Phase 6, 4.3, 4.5, D23 to D26).
--
-- The laboratory keeps a catalogue of materials. Each material has LOTs; each LOT has a
-- quantity that goes up when material is received and down when an employee records what
-- a stage used. Every change of a quantity is a row of `inventory_transactions`, which is
-- never changed afterwards: a mistake is corrected by a reversing row.
--
-- What is new here:
--   * materials, material_lots        the catalogue and the stock. Owner and employees
--   * lot_costs, material_purchases   what a LOT cost and who sold it. Owner only (D2)
--   * purchase_documents              the invoice or delivery note of a purchase. Owner only
--   * inventory_transactions          receipt, consumption, adjustment, reversal. Append-only
--   * complete_stage                  replaced: it now records the materials of the stage
--   * create_material, update_material, receive_material
--   * adjust_stock, reverse_inventory_transaction, add_stage_material, update_lot,
--     set_lot_cost                    the owner's corrections
--   * job_material_costs              what a job's materials cost (D24). Owner only
--   * my_activity                     replaced: it also returns the caller's own materials
--   * the private bucket `documents`
--
-- An employee can read materials, LOTs and quantities, never a cost or a supplier: those
-- are in tables of their own, which no employee policy opens.

-- ---------------------------------------------------------------------------------------
-- 1. Types and tables
-- ---------------------------------------------------------------------------------------

create type public.inventory_transaction_type as enum (
  'receipt',      -- material arrived: the quantity goes up
  'consumption',  -- a stage used material: the quantity goes down
  'adjustment',   -- the owner set the quantity to what was counted
  'reversal'      -- the owner took back one earlier row
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint materials_name_length check (char_length(btrim(name)) between 1 and 120),
  category text
    constraint materials_category_length check (char_length(btrim(category)) between 1 and 80),
  manufacturer text
    constraint materials_manufacturer_length
    check (char_length(btrim(manufacturer)) between 1 and 120),
  -- Keep in step with `features/materials/rules.ts` (a test compares the two).
  unit text not null
    constraint materials_unit_known
    check (unit in ('kom', 'g', 'kg', 'mg', 'ml', 'l', 'cm', 'm', 'pak')),
  description text
    constraint materials_description_length check (char_length(description) <= 1000),
  -- Below this the owner is told. Empty: nobody is told.
  min_stock numeric(12, 3)
    constraint materials_min_stock_not_negative check (min_stock >= 0),
  is_active boolean not null default true,
  -- Entered by an employee and not looked at by the owner yet (D23).
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
create unique index materials_name_key
  on public.materials (lower(btrim(name)), lower(btrim(coalesce(manufacturer, ''))));

comment on table public.materials is
  'The material catalogue. Owner and employees; no cost and no supplier here.';

create table public.material_lots (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials (id),
  lot_number text not null
    constraint material_lots_number_length check (char_length(btrim(lot_number)) between 1 and 60),
  -- Everything that was ever received and not taken back.
  received_qty numeric(12, 3) not null default 0
    constraint material_lots_received_not_negative check (received_qty >= 0),
  -- What is on the shelf. Always the sum of this LOT's transactions.
  remaining_qty numeric(12, 3) not null default 0,
  expiry_date date,
  -- D25: an expired LOT cannot be chosen unless the owner allowed it for this LOT.
  expired_use_allowed boolean not null default false,
  -- BUILD_PHASES 4.5: only the owner can take a quantity below zero, and says so.
  negative_allowed boolean not null default false,
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  constraint material_lots_not_negative check (remaining_qty >= 0 or negative_allowed)
);
create unique index material_lots_number_key
  on public.material_lots (material_id, lower(btrim(lot_number)));

comment on table public.material_lots is
  'LOTs and their quantities. Owner and employees. Quantities change only through the functions.';

-- D2: what an employee must not see is in a table an employee cannot read.
create table public.lot_costs (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null unique references public.material_lots (id),
  supplier text
    constraint lot_costs_supplier_length check (char_length(btrim(supplier)) between 1 and 160),
  -- Per unit of the material. Four decimals: the average of two prices rarely has two.
  -- Empty: not known, and a cost that needs it is shown as incomplete (D24), never as zero.
  unit_cost numeric(12, 4)
    constraint lot_costs_unit_cost_not_negative check (unit_cost >= 0),
  -- True: the average of this LOT's purchases (D26). False: typed in by the owner.
  from_purchases boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.lot_costs is 'Unit cost and supplier of a LOT. Owner only.';

create table public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.material_lots (id),
  material_id uuid not null references public.materials (id),
  type public.inventory_transaction_type not null,
  -- How much the LOT's quantity changed: above zero in, below zero out.
  quantity_change numeric(12, 3) not null
    constraint inventory_transactions_not_zero check (quantity_change <> 0),
  -- BUILD_PHASES 4.5: a consumption names the job, the stage and who used the material.
  job_id uuid references public.jobs (id),
  stage_id uuid references public.job_stages (id),
  employee_id uuid references public.profiles (id),
  reason text
    constraint inventory_transactions_reason_length
    check (char_length(btrim(reason)) between 1 and 500),
  -- The row a reversal takes back. One row is taken back once at most.
  reverses_id uuid unique references public.inventory_transactions (id),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  constraint inventory_transactions_receipt_adds
    check (type <> 'receipt' or quantity_change > 0),
  constraint inventory_transactions_consumption_is_linked check (
    type <> 'consumption'
    or (quantity_change < 0 and job_id is not null and stage_id is not null
        and employee_id is not null)
  ),
  constraint inventory_transactions_adjustment_is_explained
    check (type <> 'adjustment' or reason is not null),
  constraint inventory_transactions_reversal_is_linked
    check ((type = 'reversal') = (reverses_id is not null)),
  constraint inventory_transactions_reversal_is_explained
    check (type <> 'reversal' or reason is not null)
);
create index inventory_transactions_lot_idx on public.inventory_transactions (lot_id, created_at);
create index inventory_transactions_material_idx
  on public.inventory_transactions (material_id, created_at desc);
create index inventory_transactions_job_idx on public.inventory_transactions (job_id, stage_id)
  where job_id is not null;
create index inventory_transactions_employee_idx
  on public.inventory_transactions (employee_id, created_at desc)
  where employee_id is not null;

comment on table public.inventory_transactions is
  'Every change of a LOT''s quantity. Append-only: a mistake is corrected by a reversal.';

-- SRS 12.5: a purchase registered by the owner. Its receipt is a transaction.
create table public.material_purchases (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.material_lots (id),
  transaction_id uuid not null unique references public.inventory_transactions (id),
  supplier text not null
    constraint material_purchases_supplier_length
    check (char_length(btrim(supplier)) between 1 and 160),
  quantity numeric(12, 3) not null
    constraint material_purchases_quantity_positive check (quantity > 0),
  -- Per unit of the material.
  unit_price numeric(12, 2) not null
    constraint material_purchases_price_not_negative check (unit_price >= 0),
  purchase_date date not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);
create index material_purchases_lot_idx on public.material_purchases (lot_id, purchase_date);

comment on table public.material_purchases is
  'Purchases: supplier, quantity, price, date. Owner only. Append-only.';

-- The invoice or delivery note of a purchase. The same three steps as a job's file: a
-- pending record, the bytes straight to Storage, a confirmation (BUILD_PHASES 4.7).
create table public.purchase_documents (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.material_purchases (id),
  original_name text not null
    constraint purchase_documents_name_length check (char_length(original_name) between 1 and 200),
  extension text not null,
  size_bytes bigint not null constraint purchase_documents_size_positive check (size_bytes > 0),
  mime_type text,
  bucket text not null default 'documents',
  -- Ids only: purchases/{purchase}/{document}.
  storage_path text not null unique,
  status public.file_upload_status not null default 'pending',
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index purchase_documents_purchase_idx on public.purchase_documents (purchase_id);
create index purchase_documents_pending_idx on public.purchase_documents (created_at)
  where status = 'pending';

comment on table public.purchase_documents is
  'Documents attached to a purchase. Owner only.';

-- ---------------------------------------------------------------------------------------
-- 2. Triggers
-- ---------------------------------------------------------------------------------------

create trigger materials_touch before update on public.materials
  for each row execute function private.touch_updated_at();
create trigger materials_created_by before insert on public.materials
  for each row execute function private.stamp_created_by();
create trigger materials_audit after insert or update or delete on public.materials
  for each row execute function private.audit_row_change();

create trigger material_lots_touch before update on public.material_lots
  for each row execute function private.touch_updated_at();
create trigger material_lots_created_by before insert on public.material_lots
  for each row execute function private.stamp_created_by();
-- Not for a change of the quantity alone: that is what `inventory_transactions` records.
create trigger material_lots_audit
  after insert or delete
  or update of lot_number, expiry_date, expired_use_allowed, negative_allowed, needs_review
  on public.material_lots
  for each row execute function private.audit_row_change();

create trigger lot_costs_touch before update on public.lot_costs
  for each row execute function private.touch_updated_at();
create trigger lot_costs_audit after insert or update or delete on public.lot_costs
  for each row execute function private.audit_row_change();

create trigger inventory_transactions_created_by before insert on public.inventory_transactions
  for each row execute function private.stamp_created_by();
create trigger inventory_transactions_append_only
  before update or delete on public.inventory_transactions
  for each row execute function private.forbid_change();
create trigger inventory_transactions_no_truncate
  before truncate on public.inventory_transactions
  for each statement execute function private.forbid_change();

create trigger material_purchases_created_by before insert on public.material_purchases
  for each row execute function private.stamp_created_by();
create trigger material_purchases_audit
  after insert or update or delete on public.material_purchases
  for each row execute function private.audit_row_change();
create trigger material_purchases_append_only
  before update or delete on public.material_purchases
  for each row execute function private.forbid_change();
create trigger material_purchases_no_truncate
  before truncate on public.material_purchases
  for each statement execute function private.forbid_change();

create trigger purchase_documents_audit
  after insert or update or delete on public.purchase_documents
  for each row execute function private.audit_row_change();

-- ---------------------------------------------------------------------------------------
-- 3. Internal helpers
-- ---------------------------------------------------------------------------------------

-- A text of a form: trimmed, empty becomes null, too long is refused.
create function private.short_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if char_length(v_text) > p_max then
    raise exception 'value_too_long';
  end if;
  return v_text;
end
$$;

-- A quantity that is used or received: above zero, three decimals at most.
create function private.checked_quantity(p_quantity numeric) returns numeric
language plpgsql immutable set search_path = ''
as $$
begin
  if p_quantity is null or p_quantity <= 0 or p_quantity >= 1000000000
     or p_quantity <> round(p_quantity, 3) then
    raise exception 'quantity_invalid';
  end if;
  return round(p_quantity, 3);
end
$$;

-- What is on the shelf of one material, over all its LOTs.
create function private.material_stock(p_material_id uuid) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(l.remaining_qty), 0)
  from public.material_lots l
  where l.material_id = p_material_id
$$;

-- D26: the unit cost of a LOT that was bought is the average of its purchases, weighted by
-- quantity. A purchase whose receipt was reversed does not count. A LOT nobody bought (an
-- employee entered it, D23) keeps what the owner typed, or nothing.
create function private.recalculate_lot_cost(p_lot_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_cost numeric;
  v_supplier text;
  v_count integer;
begin
  select count(*),
         sum(p.quantity * p.unit_price) / nullif(sum(p.quantity), 0),
         (array_agg(p.supplier order by p.purchase_date desc, p.created_at desc, p.id))[1]
  into v_count, v_cost, v_supplier
  from public.material_purchases p
  where p.lot_id = p_lot_id
    and not exists (
      select 1 from public.inventory_transactions r where r.reverses_id = p.transaction_id
    );

  if v_count > 0 then
    insert into public.lot_costs (lot_id, supplier, unit_cost, from_purchases)
    values (p_lot_id, v_supplier, round(v_cost, 4), true)
    on conflict (lot_id) do update
    set supplier = excluded.supplier, unit_cost = excluded.unit_cost, from_purchases = true;
  else
    update public.lot_costs
    set unit_cost = null, from_purchases = false
    where lot_id = p_lot_id and from_purchases;
  end if;
end
$$;

-- Takes a quantity from a LOT for a stage (BUILD_PHASES 4.5). One conditional update: if
-- less is left than is asked for, nothing changes and the error names the LOT. The details
-- of the error are for the sentence the person reads: material, LOT, what is left, unit.
create function private.consume_lot(
  p_lot_id uuid,
  p_quantity numeric,
  p_job_id uuid,
  p_stage_id uuid,
  p_employee_id uuid
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lot public.material_lots;
  v_material public.materials;
  v_quantity numeric := private.checked_quantity(p_quantity);
  v_left numeric;
  v_stock numeric;
begin
  select * into v_lot from public.material_lots l where l.id = p_lot_id;
  if not found then
    raise exception 'lot_not_found';
  end if;
  select * into v_material from public.materials m where m.id = v_lot.material_id;
  if not v_material.is_active then
    raise exception 'material_not_active'
      using detail = jsonb_build_object('material', v_material.name)::text;
  end if;
  -- D25. A LOT is good through the day written on it.
  if v_lot.expiry_date < private.today() and not v_lot.expired_use_allowed then
    raise exception 'lot_expired'
      using detail = jsonb_build_object(
        'material', v_material.name, 'lot', v_lot.lot_number
      )::text;
  end if;

  update public.material_lots l
  set remaining_qty = l.remaining_qty - v_quantity
  where l.id = p_lot_id and l.remaining_qty >= v_quantity
  returning l.remaining_qty into v_left;
  if not found then
    select l.remaining_qty into v_left from public.material_lots l where l.id = p_lot_id;
    raise exception 'lot_stock_too_low'
      using detail = jsonb_build_object(
        'material', v_material.name, 'lot', v_lot.lot_number,
        'remaining', greatest(v_left, 0), 'unit', v_material.unit
      )::text;
  end if;

  insert into public.inventory_transactions
    (lot_id, material_id, type, quantity_change, job_id, stage_id, employee_id)
  values (p_lot_id, v_material.id, 'consumption', -v_quantity, p_job_id, p_stage_id, p_employee_id);

  -- SRS 12.4: the owner is told once, when this use takes the material below its minimum.
  if v_material.min_stock is not null then
    v_stock := private.material_stock(v_material.id);
    if v_stock < v_material.min_stock and v_stock + v_quantity >= v_material.min_stock then
      perform private.notify_owners(
        'material_low_stock',
        jsonb_build_object('material', v_material.name, 'material_id', v_material.id)
      );
    end if;
  end if;
end
$$;

-- What a stage used, as the form sends it: a list of {"lot_id": ..., "quantity": ...}.
-- An empty list is the explicit "no material was used"; no list at all is refused. The
-- LOTs are taken in a fixed order, so two requests that use the same two LOTs cannot wait
-- for each other for ever.
create function private.consume_for_stage(
  p_materials jsonb,
  p_job_id uuid,
  p_stage_id uuid,
  p_employee_id uuid
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_row record;
begin
  if p_materials is null or jsonb_typeof(p_materials) <> 'array' then
    raise exception 'materials_required';
  end if;
  if jsonb_array_length(p_materials) > 30 then
    raise exception 'too_many_materials';
  end if;

  for v_row in
    select e.item ->> 'lot_id' as lot_id, e.item ->> 'quantity' as quantity
    from jsonb_array_elements(p_materials) as e (item)
    order by e.item ->> 'lot_id', e.item ->> 'quantity'
  loop
    if v_row.lot_id is null
       or v_row.lot_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'materials_invalid';
    end if;
    if v_row.quantity is null or v_row.quantity !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then
      raise exception 'quantity_invalid';
    end if;
    perform private.consume_lot(
      v_row.lot_id::uuid, v_row.quantity::numeric, p_job_id, p_stage_id, p_employee_id
    );
  end loop;
end
$$;

-- Storage asks these two for every object of the `documents` bucket.
create function private.can_upload_document(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() and exists (
    select 1
    from public.purchase_documents d
    where d.bucket = p_bucket
      and d.storage_path = p_name
      and d.status = 'pending'
      and d.uploaded_by = (select auth.uid())
  )
$$;

create function private.can_read_document(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_owner() and exists (
    select 1
    from public.purchase_documents d
    where d.bucket = p_bucket and d.storage_path = p_name
  )
$$;

-- What may be attached to a purchase. Keep in step with `features/materials/rules.ts`.
create function private.purchase_document_extension_allowed(p_extension text) returns boolean
language sql immutable set search_path = ''
as $$ select p_extension in ('pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif') $$;

-- ---------------------------------------------------------------------------------------
-- 4. The catalogue
-- ---------------------------------------------------------------------------------------

-- The owner adds a material; an employee adds one that is missing while completing a
-- stage (SRS 12.3). An employee's entry is marked for the owner's review and can be used
-- at once (D23). The minimum and the description are the owner's.
create function public.create_material(
  p_name text,
  p_unit text,
  p_category text default null,
  p_manufacturer text default null,
  p_description text default null,
  p_min_stock numeric default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.active_role();
  v_name text := private.short_text(p_name, 120);
  v_manufacturer text := private.short_text(p_manufacturer, 120);
  v_id uuid;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'name_required';
  end if;
  if p_unit is null or p_unit not in ('kom', 'g', 'kg', 'mg', 'ml', 'l', 'cm', 'm', 'pak') then
    raise exception 'unit_invalid';
  end if;
  if p_min_stock is not null and (p_min_stock < 0 or p_min_stock <> round(p_min_stock, 3)) then
    raise exception 'quantity_invalid';
  end if;
  if exists (
    select 1 from public.materials m
    where lower(btrim(m.name)) = lower(v_name)
      and lower(btrim(coalesce(m.manufacturer, ''))) = lower(coalesce(v_manufacturer, ''))
  ) then
    raise exception 'material_exists';
  end if;

  perform private.set_audit_action('material.created');
  insert into public.materials
    (name, unit, category, manufacturer, description, min_stock, needs_review)
  values (
    v_name, p_unit, private.short_text(p_category, 80), v_manufacturer,
    case when v_role = 'owner' then private.short_text(p_description, 1000) end,
    case when v_role = 'owner' then p_min_stock end,
    v_role = 'employee'
  )
  returning id into v_id;

  if v_role = 'employee' then
    perform private.notify_owners(
      'material_needs_review', jsonb_build_object('material', v_name, 'material_id', v_id)
    );
  end if;
  perform private.set_audit_action('');
  return v_id;
end
$$;

-- The owner corrects a material. The unit cannot change once a quantity was recorded in
-- it: every number of the material would silently mean something else.
create function public.update_material(
  p_material_id uuid,
  p_name text,
  p_unit text,
  p_category text default null,
  p_manufacturer text default null,
  p_description text default null,
  p_min_stock numeric default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := private.short_text(p_name, 120);
  v_manufacturer text := private.short_text(p_manufacturer, 120);
  v_material public.materials;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_material from public.materials m where m.id = p_material_id for update;
  if not found then
    raise exception 'material_not_found';
  end if;
  if v_name is null then
    raise exception 'name_required';
  end if;
  if p_unit is null or p_unit not in ('kom', 'g', 'kg', 'mg', 'ml', 'l', 'cm', 'm', 'pak') then
    raise exception 'unit_invalid';
  end if;
  if p_unit <> v_material.unit and exists (
    select 1 from public.inventory_transactions t where t.material_id = p_material_id
  ) then
    raise exception 'unit_in_use';
  end if;
  if p_min_stock is not null and (p_min_stock < 0 or p_min_stock <> round(p_min_stock, 3)) then
    raise exception 'quantity_invalid';
  end if;
  if exists (
    select 1 from public.materials m
    where m.id <> p_material_id
      and lower(btrim(m.name)) = lower(v_name)
      and lower(btrim(coalesce(m.manufacturer, ''))) = lower(coalesce(v_manufacturer, ''))
  ) then
    raise exception 'material_exists';
  end if;

  perform private.set_audit_action('material.updated');
  update public.materials
  set name = v_name,
      unit = p_unit,
      category = private.short_text(p_category, 80),
      manufacturer = v_manufacturer,
      description = private.short_text(p_description, 1000),
      min_stock = p_min_stock
  where id = p_material_id;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 5. Receiving material
-- ---------------------------------------------------------------------------------------

-- Material arrives (SRS 12.5, BUILD_PHASES 4.1). The quantity is added to the LOT with
-- that number, which is created when the material has none.
--
-- The owner registers a purchase: supplier, price per unit and date are required, and the
-- LOT's unit cost becomes the average of its purchases (D26).
-- An employee enters a LOT that is missing (D23): no supplier and no price, the LOT is
-- marked for the owner's review and can be used at once.
create function public.receive_material(
  p_material_id uuid,
  p_lot_number text,
  p_quantity numeric,
  p_expiry_date date default null,
  p_supplier text default null,
  p_unit_price numeric default null,
  p_purchase_date date default null
) returns table (received_lot_id uuid, recorded_purchase_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  v_role public.user_role := private.active_role();
  v_number text := private.short_text(p_lot_number, 60);
  v_quantity numeric;
  v_supplier text := private.short_text(p_supplier, 160);
  v_material public.materials;
  v_lot public.material_lots;
  v_transaction_id uuid;
  v_purchase_id uuid;
begin
  if v_role is null or v_role not in ('owner', 'employee') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_material from public.materials m where m.id = p_material_id;
  if not found then
    raise exception 'material_not_found';
  end if;
  if not v_material.is_active then
    raise exception 'material_not_active'
      using detail = jsonb_build_object('material', v_material.name)::text;
  end if;
  if v_number is null then
    raise exception 'lot_number_required';
  end if;
  v_quantity := private.checked_quantity(p_quantity);

  if v_role = 'employee' then
    if v_supplier is not null or p_unit_price is not null or p_purchase_date is not null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  else
    if v_supplier is null then
      raise exception 'supplier_required';
    end if;
    if p_unit_price is null or p_unit_price < 0 or p_unit_price >= 10000000000
       or p_unit_price <> round(p_unit_price, 2) then
      raise exception 'price_invalid';
    end if;
    if p_purchase_date is null then
      raise exception 'purchase_date_required';
    end if;
    if p_purchase_date > private.today() then
      raise exception 'date_in_future';
    end if;
  end if;

  perform private.set_audit_action('material.received');

  -- Two receipts of a new LOT at the same moment make one LOT.
  insert into public.material_lots (material_id, lot_number, expiry_date)
  values (p_material_id, v_number, p_expiry_date)
  on conflict (material_id, lower(btrim(lot_number))) do nothing;

  select * into v_lot
  from public.material_lots l
  where l.material_id = p_material_id and lower(btrim(l.lot_number)) = lower(v_number)
  for update;

  update public.material_lots l
  set received_qty = l.received_qty + v_quantity,
      remaining_qty = l.remaining_qty + v_quantity,
      -- The owner's date replaces what is written; an employee's only fills a gap.
      expiry_date = case
        when v_role = 'owner' and p_expiry_date is not null then p_expiry_date
        else coalesce(l.expiry_date, p_expiry_date)
      end,
      needs_review = l.needs_review or v_role = 'employee',
      negative_allowed = l.negative_allowed and l.remaining_qty + v_quantity < 0
  where l.id = v_lot.id;

  insert into public.inventory_transactions (lot_id, material_id, type, quantity_change)
  values (v_lot.id, p_material_id, 'receipt', v_quantity)
  returning id into v_transaction_id;

  if v_role = 'owner' then
    insert into public.material_purchases
      (lot_id, transaction_id, supplier, quantity, unit_price, purchase_date)
    values (v_lot.id, v_transaction_id, v_supplier, v_quantity, p_unit_price, p_purchase_date)
    returning id into v_purchase_id;
    perform private.recalculate_lot_cost(v_lot.id);
  else
    perform private.notify_owners(
      'lot_needs_review',
      jsonb_build_object(
        'material', v_material.name, 'lot', v_number, 'material_id', p_material_id
      )
    );
  end if;

  perform private.set_audit_action('');
  return query select v_lot.id, v_purchase_id;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 6. The owner's corrections
-- ---------------------------------------------------------------------------------------

-- "Ispravi stanje" (SRS 12.4, BUILD_PHASES 4.5): the owner says how much is really on the
-- shelf, and why. Below zero only when the owner says so explicitly.
create function public.adjust_stock(
  p_lot_id uuid,
  p_new_quantity numeric,
  p_reason text,
  p_allow_negative boolean default false
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text;
  v_lot public.material_lots;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_new_quantity is null or abs(p_new_quantity) >= 1000000000
     or p_new_quantity <> round(p_new_quantity, 3) then
    raise exception 'quantity_invalid';
  end if;
  v_reason := private.stage_reason(p_reason);

  select * into v_lot from public.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;
  if p_new_quantity = v_lot.remaining_qty then
    raise exception 'stock_unchanged';
  end if;
  if p_new_quantity < 0 and not coalesce(p_allow_negative, false) then
    raise exception 'stock_would_be_negative';
  end if;

  perform private.set_audit_action('stock.adjusted');
  update public.material_lots
  set remaining_qty = p_new_quantity, negative_allowed = p_new_quantity < 0
  where id = p_lot_id;
  insert into public.inventory_transactions (lot_id, material_id, type, quantity_change, reason)
  values (
    p_lot_id, v_lot.material_id, 'adjustment', p_new_quantity - v_lot.remaining_qty, v_reason
  );
  perform private.set_audit_action('');
end
$$;

-- "Storniraj" (BUILD_PHASES Phase 6: "the owner corrects a wrong entry with a reversal, not
-- an edit"). Takes back one receipt, consumption or adjustment, once. The original row
-- stays as it is; a new row with the opposite quantity is added.
create function public.reverse_inventory_transaction(
  p_transaction_id uuid,
  p_reason text,
  p_allow_negative boolean default false
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text;
  v_original public.inventory_transactions;
  v_lot public.material_lots;
  v_new numeric;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_reason := private.stage_reason(p_reason);

  select * into v_original
  from public.inventory_transactions t
  where t.id = p_transaction_id;
  if not found then
    raise exception 'transaction_not_found';
  end if;
  if v_original.type = 'reversal' then
    raise exception 'transaction_not_reversible';
  end if;

  -- Everything that changes one LOT waits here, so a second copy of this request finds
  -- the reversal made by the first.
  select * into v_lot from public.material_lots l where l.id = v_original.lot_id for update;
  if exists (
    select 1 from public.inventory_transactions r where r.reverses_id = p_transaction_id
  ) then
    raise exception 'transaction_already_reversed';
  end if;

  v_new := v_lot.remaining_qty - v_original.quantity_change;
  if v_new < 0 and not coalesce(p_allow_negative, false) then
    raise exception 'stock_would_be_negative';
  end if;

  perform private.set_audit_action('stock.reversed');
  update public.material_lots
  set remaining_qty = v_new,
      received_qty = case
        when v_original.type = 'receipt'
          then greatest(received_qty - v_original.quantity_change, 0)
        else received_qty
      end,
      negative_allowed = v_new < 0
  where id = v_lot.id;

  insert into public.inventory_transactions
    (lot_id, material_id, type, quantity_change, job_id, stage_id, employee_id, reason,
     reverses_id)
  values (
    v_original.lot_id, v_original.material_id, 'reversal', -v_original.quantity_change,
    v_original.job_id, v_original.stage_id, v_original.employee_id, v_reason, p_transaction_id
  );

  if v_original.type = 'receipt' then
    perform private.recalculate_lot_cost(v_lot.id);
  end if;
  if v_original.job_id is not null then
    perform private.add_job_event(
      v_original.job_id, 'material.reversed',
      jsonb_build_object(
        'stage', (select s.name from public.job_stages s where s.id = v_original.stage_id)
      ),
      true, false
    );
  end if;
  perform private.set_audit_action('');
end
$$;

-- After a wrong entry was reversed, the right one: the owner records what a completed
-- stage used. The same rules as for an employee: never below zero, no expired LOT.
create function public.add_stage_material(p_stage_id uuid, p_lot_id uuid, p_quantity numeric)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_stage public.job_stages;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_stage from public.job_stages s where s.id = p_stage_id;
  if not found then
    raise exception 'stage_not_found';
  end if;
  if v_stage.status <> 'completed' then
    raise exception 'stage_not_completed';
  end if;

  perform private.set_audit_action('material.added_to_stage');
  perform private.consume_lot(
    p_lot_id, p_quantity, v_stage.job_id, v_stage.id, (select auth.uid())
  );
  perform private.add_job_event(
    v_stage.job_id, 'material.added', jsonb_build_object('stage', v_stage.name), true, false
  );
  perform private.set_audit_action('');
end
$$;

-- The owner corrects the expiry date of a LOT, or allows an expired LOT to be used (D25).
-- The exception is written to the audit log by the trigger of the table.
create function public.update_lot(
  p_lot_id uuid,
  p_expiry_date date default null,
  p_expired_use_allowed boolean default false
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lot public.material_lots;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_lot from public.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;

  perform private.set_audit_action(
    case
      when coalesce(p_expired_use_allowed, false) and not v_lot.expired_use_allowed
        then 'lot.expired_use_allowed'
      else 'lot.updated'
    end
  );
  update public.material_lots
  set expiry_date = p_expiry_date,
      expired_use_allowed = coalesce(p_expired_use_allowed, false)
  where id = p_lot_id;
  perform private.set_audit_action('');
end
$$;

-- The owner writes what a LOT cost when nobody registered its purchase (an employee
-- entered it, D23). This is also the review of the LOT. The cost of a LOT that was bought
-- comes from its purchases and is not typed over.
create function public.set_lot_cost(
  p_lot_id uuid,
  p_unit_cost numeric,
  p_supplier text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_supplier text := private.short_text(p_supplier, 160);
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform 1 from public.material_lots l where l.id = p_lot_id for update;
  if not found then
    raise exception 'lot_not_found';
  end if;
  if p_unit_cost is null or p_unit_cost < 0 or p_unit_cost >= 100000000
     or p_unit_cost <> round(p_unit_cost, 4) then
    raise exception 'price_invalid';
  end if;
  if exists (
    select 1
    from public.material_purchases p
    where p.lot_id = p_lot_id
      and not exists (
        select 1 from public.inventory_transactions r where r.reverses_id = p.transaction_id
      )
  ) then
    raise exception 'lot_cost_from_purchases';
  end if;

  perform private.set_audit_action('lot.cost_set');
  insert into public.lot_costs (lot_id, supplier, unit_cost, from_purchases)
  values (p_lot_id, v_supplier, p_unit_cost, false)
  on conflict (lot_id) do update
  set supplier = excluded.supplier, unit_cost = excluded.unit_cost, from_purchases = false;
  update public.material_lots set needs_review = false where id = p_lot_id and needs_review;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 7. "Završi fazu" with materials (SRS 7.3, 12.3; BUILD_PHASES 4.3)
-- ---------------------------------------------------------------------------------------

-- As in Phase 5, and in the same transaction the materials of the stage are recorded and
-- taken from stock. If one LOT has too little, nothing at all is saved.
--
--   p_materials   a list of {"lot_id", "quantity"}; an empty list says "no material was
--                 used"; leaving it out is refused, so the choice is always explicit
--
-- The request key is unchanged: the same request arriving twice records nothing twice.
drop function public.complete_stage(uuid, text, uuid, uuid);

create function public.complete_stage(
  p_stage_id uuid,
  p_note text,
  p_request_id uuid,
  p_next_assignee_id uuid default null,
  p_materials jsonb default null
) returns void
language plpgsql security definer set search_path = ''
as $$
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

  select s.job_id into v_job_id from public.job_stages s where s.id = p_stage_id;
  if v_job_id is null then
    raise exception 'stage_not_found';
  end if;
  -- Everything about one job waits here for whatever is already changing it, so a second
  -- copy of this request finds the stage completed by the first.
  select * into v_job from public.jobs j where j.id = v_job_id for update;
  select * into v_stage from public.job_stages s where s.id = p_stage_id for update;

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

  select * into v_next
  from public.job_stages s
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
  update public.job_stages
  set status = 'completed', completed_at = now(), completed_by = v_me,
      note = v_note, completion_key = p_request_id
  where id = p_stage_id;

  -- BUILD_PHASES 4.3: a LOT with too little raises, and with it everything above is undone.
  perform private.consume_for_stage(p_materials, v_job.id, p_stage_id, v_me);

  if v_next.id is null then
    v_handover := 'none';
    update public.jobs
    set status = 'done', completed_at = now(), current_stage_name = null
    where id = v_job.id;
  elsif v_next.kind = 'prototype_approval' then
    v_handover := 'approval';
    update public.job_stages set status = 'awaiting_owner' where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;
  elsif p_next_assignee_id is null then
    v_handover := 'queue';
    update public.job_stages set status = 'available' where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;
  else
    v_handover := 'person';
    -- D19: a stage given to a person starts when it is given.
    update public.job_stages
    set status = 'in_progress', assignee_id = p_next_assignee_id, started_at = now()
    where id = v_next.id;
    update public.jobs set current_stage_name = v_next.name where id = v_job.id;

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
$$;

-- ---------------------------------------------------------------------------------------
-- 8. Reading
-- ---------------------------------------------------------------------------------------

-- What the materials of a job cost (SRS 20.2, D24): one row per LOT the job used, with
-- what is left after reversals. A LOT without a price has no cost, the total leaves it
-- out, and `is_complete` says so: a missing price is never counted as zero.
create function public.job_material_costs(p_job_id uuid)
returns table (
  material_name text,
  unit text,
  lot_number text,
  quantity numeric,
  unit_cost numeric,
  cost numeric,
  total_cost numeric,
  is_complete boolean
)
language sql stable security definer set search_path = ''
as $$
  with used as (
    select t.lot_id, -sum(t.quantity_change) as quantity
    from public.inventory_transactions t
    where t.job_id = p_job_id
      and t.type in ('consumption', 'reversal')
      and (select private.is_owner())
    group by t.lot_id
    having -sum(t.quantity_change) > 0
  ),
  priced as (
    select m.name, m.unit, l.lot_number, u.quantity, c.unit_cost,
           round(u.quantity * c.unit_cost, 2) as cost
    from used u
    join public.material_lots l on l.id = u.lot_id
    join public.materials m on m.id = l.material_id
    left join public.lot_costs c on c.lot_id = u.lot_id
  )
  select p.name, p.unit, p.lot_number, p.quantity, p.unit_cost, p.cost,
         coalesce(sum(p.cost) over (), 0)::numeric(12, 2),
         bool_and(p.unit_cost is not null) over ()
  from priced p
  order by p.name, p.lot_number
$$;

-- "Moja aktivnost" (D7): as before, and now with the caller's own materials of each
-- stage. A row that was reversed, and the reversal itself, are left out.
drop function public.my_activity(integer);

create function public.my_activity(p_limit integer default 50)
returns table (
  stage_id uuid,
  job_number text,
  stage_name text,
  completed_at timestamptz,
  note text,
  materials jsonb
)
language sql stable security definer set search_path = ''
as $$
  select s.id, j.number, s.name, s.completed_at, s.note,
         coalesce(
           (
             select jsonb_agg(
               jsonb_build_object(
                 'material', m.name, 'lot', l.lot_number,
                 'quantity', -t.quantity_change, 'unit', m.unit
               )
               order by t.created_at, m.name, l.lot_number
             )
             from public.inventory_transactions t
             join public.material_lots l on l.id = t.lot_id
             join public.materials m on m.id = t.material_id
             where t.stage_id = s.id
               and t.type = 'consumption'
               and t.employee_id = (select auth.uid())
               and not exists (
                 select 1 from public.inventory_transactions r where r.reverses_id = t.id
               )
           ),
           '[]'::jsonb
         )
  from public.job_stages s
  join public.jobs j on j.id = s.job_id
  where s.completed_by = (select auth.uid())
    and s.status = 'completed'
    and (select private.active_role()) in ('owner', 'employee')
  order by s.completed_at desc, s.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- ---------------------------------------------------------------------------------------
-- 9. Documents of a purchase
-- ---------------------------------------------------------------------------------------

-- Step 1 of an upload: records what is about to arrive and says where the bytes must go.
create function public.start_purchase_document(
  p_purchase_id uuid,
  p_original_name text,
  p_size_bytes bigint,
  p_mime_type text default null
) returns table (document_id uuid, bucket_name text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_original_name, ''));
  v_extension text;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.material_purchases p where p.id = p_purchase_id) then
    raise exception 'purchase_not_found';
  end if;
  if v_name = '' or char_length(v_name) > 200 or v_name ~ '[\x01-\x1f\x7f/\\]' then
    raise exception 'file_name_invalid';
  end if;
  v_extension := lower(substring(v_name from '\.([A-Za-z0-9]{1,10})$'));
  if v_extension is null or not private.purchase_document_extension_allowed(v_extension) then
    raise exception 'document_type_not_allowed';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > 20971520 then
    raise exception 'document_too_large';
  end if;

  -- Uploads that were abandoned are tidied whenever a new one starts, as for a job's files.
  perform private.cleanup_unfinished_uploads();

  v_path := 'purchases/' || p_purchase_id::text || '/' || v_id::text;
  perform private.set_audit_action('purchase.document_started');
  insert into public.purchase_documents
    (id, purchase_id, original_name, extension, size_bytes, mime_type, storage_path, uploaded_by)
  values (
    v_id, p_purchase_id, v_name, v_extension, p_size_bytes,
    private.short_text(p_mime_type, 200), v_path, (select auth.uid())
  );
  perform private.set_audit_action('');
  return query select v_id, 'documents'::text, v_path;
end
$$;

-- Step 3: the bytes have arrived. Asking again for a finished document is not an error.
create function public.finish_purchase_document(p_document_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_document public.purchase_documents;
  v_size bigint;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_document
  from public.purchase_documents d
  where d.id = p_document_id
  for update;
  if not found then
    raise exception 'file_not_found';
  end if;
  if v_document.status = 'ready' then
    return;
  end if;

  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_document.bucket and o.name = v_document.storage_path;
  if not found then
    raise exception 'upload_incomplete';
  end if;

  perform private.set_audit_action('purchase.document_added');
  update public.purchase_documents d
  set status = 'ready', size_bytes = coalesce(v_size, d.size_bytes), completed_at = now()
  where d.id = p_document_id;
  perform private.set_audit_action('');
end
$$;

-- The owner gave up on an upload that has not finished.
create function public.cancel_purchase_document(p_document_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.set_audit_action('purchase.document_discarded');
  delete from public.purchase_documents d where d.id = p_document_id and d.status = 'pending';
  perform private.set_audit_action('');
end
$$;

-- The daily clean-up of Phase 3 (BUILD_PHASES 4.7), extended: pending documents of
-- purchases older than a day are removed too. Where the bytes did arrive the document is
-- kept, as the owner meant it to be.
create or replace function private.cleanup_unfinished_uploads() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_document public.purchase_documents;
begin
  for v_id in
    select v.id
    from public.job_file_versions v
    where v.status = 'pending' and v.created_at < now() - interval '24 hours'
    order by v.created_at
    limit 200
  loop
    if not private.complete_upload(v_id) then
      perform private.discard_upload(v_id);
    end if;
    v_count := v_count + 1;
  end loop;

  for v_document in
    select d.*
    from public.purchase_documents d
    where d.status = 'pending' and d.created_at < now() - interval '24 hours'
    order by d.created_at
    limit 200
  loop
    if exists (
      select 1 from storage.objects o
      where o.bucket_id = v_document.bucket and o.name = v_document.storage_path
    ) then
      perform private.set_audit_action('purchase.document_added');
      update public.purchase_documents d
      set status = 'ready', completed_at = now()
      where d.id = v_document.id;
    else
      perform private.set_audit_action('purchase.document_discarded');
      delete from public.purchase_documents d where d.id = v_document.id;
    end if;
    v_count := v_count + 1;
  end loop;
  perform private.set_audit_action('');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- 10. Row Level Security (BUILD_PHASES 4.8: "Materials, LOTs, stock: owner all; employee
--     yes, without cost or supplier; dentist no; accountant no")
-- ---------------------------------------------------------------------------------------

alter table public.materials enable row level security;
alter table public.material_lots enable row level security;
alter table public.lot_costs enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.material_purchases enable row level security;
alter table public.purchase_documents enable row level security;

create policy materials_select_staff on public.materials
  for select to authenticated
  using ((select private.active_role()) in ('owner', 'employee'));
-- Switching a material off and on, and "looked at": plain changes by the owner.
create policy materials_update_owner on public.materials
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

create policy material_lots_select_staff on public.material_lots
  for select to authenticated
  using ((select private.active_role()) in ('owner', 'employee'));
create policy material_lots_update_owner on public.material_lots
  for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- Cost, supplier, purchases and their documents: the owner, and nobody else.
create policy lot_costs_select_owner on public.lot_costs
  for select to authenticated
  using ((select private.is_owner()));
create policy material_purchases_select_owner on public.material_purchases
  for select to authenticated
  using ((select private.is_owner()));
create policy purchase_documents_select_owner on public.purchase_documents
  for select to authenticated
  using ((select private.is_owner()));

create policy inventory_transactions_select_owner on public.inventory_transactions
  for select to authenticated
  using ((select private.is_owner()));
-- An employee: what the jobs in production used, and what they recorded themselves.
create policy inventory_transactions_select_employee on public.inventory_transactions
  for select to authenticated
  using (
    (select private.has_role('employee'))
    and (
      employee_id = (select auth.uid())
      or (job_id is not null and private.job_in_production(job_id))
    )
  );

-- ---------------------------------------------------------------------------------------
-- 11. Storage: the private bucket `documents` and its two policies
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20971520)
on conflict (id) do nothing;

-- As for `clinic-files`: writing only where a pending record of the caller points, and no
-- policy for changing or deleting an object.
create policy documents_insert_pending on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and private.can_upload_document(bucket_id, name));

create policy documents_select_permitted on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and private.can_read_document(bucket_id, name));

-- ---------------------------------------------------------------------------------------
-- 12. Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table
  public.materials, public.material_lots, public.lot_costs, public.inventory_transactions,
  public.material_purchases, public.purchase_documents
from public, anon, authenticated, service_role;

grant select on table
  public.materials, public.material_lots, public.lot_costs, public.inventory_transactions,
  public.material_purchases, public.purchase_documents
to authenticated;
grant update (is_active, needs_review) on table public.materials to authenticated;
grant update (needs_review) on table public.material_lots to authenticated;

revoke execute on function
  private.short_text(text, integer),
  private.checked_quantity(numeric),
  private.material_stock(uuid),
  private.recalculate_lot_cost(uuid),
  private.consume_lot(uuid, numeric, uuid, uuid, uuid),
  private.consume_for_stage(jsonb, uuid, uuid, uuid),
  private.can_upload_document(text, text),
  private.can_read_document(text, text),
  private.purchase_document_extension_allowed(text)
from public, anon, authenticated, service_role;

-- Storage evaluates its policies as the signed-in user.
grant execute on function
  private.can_upload_document(text, text),
  private.can_read_document(text, text)
to authenticated;

revoke execute on function
  public.create_material(text, text, text, text, text, numeric),
  public.update_material(uuid, text, text, text, text, text, numeric),
  public.receive_material(uuid, text, numeric, date, text, numeric, date),
  public.adjust_stock(uuid, numeric, text, boolean),
  public.reverse_inventory_transaction(uuid, text, boolean),
  public.add_stage_material(uuid, uuid, numeric),
  public.update_lot(uuid, date, boolean),
  public.set_lot_cost(uuid, numeric, text),
  public.complete_stage(uuid, text, uuid, uuid, jsonb),
  public.job_material_costs(uuid),
  public.my_activity(integer),
  public.start_purchase_document(uuid, text, bigint, text),
  public.finish_purchase_document(uuid),
  public.cancel_purchase_document(uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.create_material(text, text, text, text, text, numeric),
  public.update_material(uuid, text, text, text, text, text, numeric),
  public.receive_material(uuid, text, numeric, date, text, numeric, date),
  public.adjust_stock(uuid, numeric, text, boolean),
  public.reverse_inventory_transaction(uuid, text, boolean),
  public.add_stage_material(uuid, uuid, numeric),
  public.update_lot(uuid, date, boolean),
  public.set_lot_cost(uuid, numeric, text),
  public.complete_stage(uuid, text, uuid, uuid, jsonb),
  public.job_material_costs(uuid),
  public.my_activity(integer),
  public.start_purchase_document(uuid, text, bigint, text),
  public.finish_purchase_document(uuid),
  public.cancel_purchase_document(uuid)
to authenticated;
