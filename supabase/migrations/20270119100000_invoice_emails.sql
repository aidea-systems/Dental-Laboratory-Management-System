-- Sending invoices by e-mail from "Računi" (the owner, 2026-12-30): "add button that lets
-- them select invoices and then pdf of those invoices is sent to email address of their
-- choosing." The owner's answers: the PDFs go as attachments; "only r1 invoices"; no
-- suggested address, but "add button that lets you add email so its quick autofil …
-- similar to add brza napomena"; a record, because it "would be useful to see which invoice
-- was already sent so that owner doesnt select duplicates".
--
-- The database keeps two things: the addresses the owner saved, and what was sent where.
-- The sending itself is the server's (lib/email): it reads the PDFs with the owner's own
-- session and hands them to the e-mail service. A message is recorded BEFORE it is sent
-- (`start_invoice_email`, with a request key: the same key twice is one message) and
-- marked afterwards (`finish_invoice_email`, `fail_invoice_email`), so a message that left
-- is never missing from the record.
--
-- All of it is the owner's alone: the accountant, the employees and the dentists read
-- nothing of it and call none of it. No amount and no patient is stored here.

-- ---------------------------------------------------------------------------------------
-- 1. The tables
-- ---------------------------------------------------------------------------------------

-- How an address must look. Not a proof that it exists: that is the e-mail service's.
create function private.email_shape_ok(p_email text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_email is not null
     and char_length(p_email) between 3 and 254
     and p_email = lower(btrim(p_email))
     and p_email ~ '^[^@[:space:],;<>"]+@[^@[:space:],;<>"]+\.[^@[:space:],;<>".]+$'
$$;

revoke all on function private.email_shape_ok(text) from public, anon, authenticated, service_role;
grant execute on function private.email_shape_ok(text) to authenticated;

create table public.invoice_email_addresses (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    constraint invoice_email_addresses_shape check (private.email_shape_ok(email)),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id)
);

comment on table public.invoice_email_addresses is
  'Addresses the owner saved for sending invoices: offered in the form, never chosen for the owner. Written by its two functions alone.';

create table public.invoice_emails (
  id uuid primary key default gen_random_uuid(),
  request_key uuid not null unique,
  recipient text not null
    constraint invoice_emails_recipient_shape check (private.email_shape_ok(recipient)),
  -- What the owner added to the fixed text. Free text of the owner's.
  note text constraint invoice_emails_note_length check (char_length(note) between 1 and 1000),
  status text not null default 'pending'
    constraint invoice_emails_status_known check (status in ('pending', 'sent', 'failed')),
  -- The e-mail service's own id of the message, for looking it up there.
  provider_id text
    constraint invoice_emails_provider_length check (char_length(provider_id) between 1 and 200),
  -- Why it did not leave: a short code, never the service's own words.
  failure text
    constraint invoice_emails_failure_known
    check (failure in ('not_configured', 'file_missing', 'too_large', 'refused', 'unavailable')),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id),
  finished_at timestamptz,
  constraint invoice_emails_state_agrees check (
    (status = 'pending' and finished_at is null and failure is null)
    or (status = 'sent' and finished_at is not null and failure is null)
    or (status = 'failed' and finished_at is not null and failure is not null)
  )
);

create index invoice_emails_created_idx on public.invoice_emails (created_at desc);

comment on table public.invoice_emails is
  'A message with invoices, recorded before it is sent and marked afterwards. Never deleted. Written by its functions alone.';

create table public.invoice_email_items (
  id uuid primary key default gen_random_uuid(),
  email_id uuid not null references public.invoice_emails (id),
  invoice_id uuid not null references public.invoices (id),
  constraint invoice_email_items_once unique (email_id, invoice_id)
);

create index invoice_email_items_invoice_idx on public.invoice_email_items (invoice_id);

comment on table public.invoice_email_items is
  'The invoices of a message. Never changed or deleted.';

create trigger invoice_emails_no_delete before delete on public.invoice_emails
  for each row execute function private.forbid_change();
create trigger invoice_emails_no_truncate before truncate on public.invoice_emails
  for each statement execute function private.forbid_change();
create trigger invoice_email_items_no_change before update or delete on public.invoice_email_items
  for each row execute function private.forbid_change();
create trigger invoice_email_items_no_truncate before truncate on public.invoice_email_items
  for each statement execute function private.forbid_change();

create trigger invoice_email_addresses_audit
  after insert or update or delete on public.invoice_email_addresses
  for each row execute function private.audit_row_change();
create trigger invoice_emails_audit after insert or update or delete on public.invoice_emails
  for each row execute function private.audit_row_change();
create trigger invoice_email_items_audit
  after insert or update or delete on public.invoice_email_items
  for each row execute function private.audit_row_change();

alter table public.invoice_email_addresses enable row level security;
alter table public.invoice_emails enable row level security;
alter table public.invoice_email_items enable row level security;

create policy invoice_email_addresses_select_owner on public.invoice_email_addresses
  for select to authenticated
  using ((select private.is_owner()));
create policy invoice_emails_select_owner on public.invoice_emails
  for select to authenticated
  using ((select private.is_owner()));
create policy invoice_email_items_select_owner on public.invoice_email_items
  for select to authenticated
  using ((select private.is_owner()));

revoke all on table
  public.invoice_email_addresses, public.invoice_emails, public.invoice_email_items
from public, anon, authenticated;
grant select on table
  public.invoice_email_addresses, public.invoice_emails, public.invoice_email_items
to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Saved addresses
-- ---------------------------------------------------------------------------------------

-- Saves an address for the form's quick fill. Saving one that is there already changes
-- nothing and gives its id.
create function public.save_invoice_email_address(p_email text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not private.email_shape_ok(v_email) then
    raise exception 'email_invalid';
  end if;

  select a.id into v_id from public.invoice_email_addresses a where a.email = v_email;
  if found then
    return v_id;
  end if;
  if (select count(*) from public.invoice_email_addresses) >= 50 then
    raise exception 'too_many_addresses';
  end if;

  perform private.set_audit_action('invoice_email.address_saved');
  insert into public.invoice_email_addresses (email, created_by)
  values (v_email, (select auth.uid()))
  returning id into v_id;
  perform private.set_audit_action('');
  return v_id;
end
$$;

-- Takes a saved address off the list. What was sent to it stays in the record.
create function public.remove_invoice_email_address(p_address_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invoice_email.address_removed');
  delete from public.invoice_email_addresses a where a.id = p_address_id;
  if not found then
    perform private.set_audit_action('');
    raise exception 'address_not_found';
  end if;
  perform private.set_audit_action('');
end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. A message
-- ---------------------------------------------------------------------------------------

-- Records a message that is about to be sent: where, which invoices, the owner's note.
-- Only invoices that can be sent: an R1 (never a record of cash, never an obračun), whose
-- PDF has arrived, and that stands. The same key twice gives the message made the first
-- time, with its state: the caller sends only a message this very call has made.
create function public.start_invoice_email(
  p_request_key uuid,
  p_recipient text,
  p_invoice_ids uuid[],
  p_note text default null
) returns table (id uuid, status text, made boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_recipient text := lower(btrim(coalesce(p_recipient, '')));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
  v_status text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'value_required';
  end if;

  select e.id, e.status into v_id, v_status
  from public.invoice_emails e where e.request_key = p_request_key;
  if found then
    return query select v_id, v_status, false;
    return;
  end if;

  if not private.email_shape_ok(v_recipient) then
    raise exception 'email_invalid';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'note_too_long';
  end if;
  if p_invoice_ids is null
     or cardinality(p_invoice_ids) not between 1 and 20
     or array_position(p_invoice_ids, null) is not null
     or cardinality(p_invoice_ids) <> (select count(distinct x) from unnest(p_invoice_ids) x) then
    raise exception 'invoice_email_invalid';
  end if;
  if (select count(*) from public.invoices i
      where i.id = any (p_invoice_ids)
        and i.kind = 'r1' and i.status = 'ready' and i.voided_at is null)
     <> cardinality(p_invoice_ids) then
    raise exception 'invoice_not_sendable';
  end if;

  perform private.set_audit_action('invoice_email.started');
  insert into public.invoice_emails (request_key, recipient, note, created_by)
  values (p_request_key, v_recipient, v_note, v_me)
  returning invoice_emails.id into v_id;
  insert into public.invoice_email_items (email_id, invoice_id)
  select v_id, x from unnest(p_invoice_ids) x;
  perform private.set_audit_action('');

  return query select v_id, 'pending'::text, true;
end
$$;

-- The message left. `p_provider_id` is the e-mail service's id of it.
create function public.finish_invoice_email(p_email_id uuid, p_provider_id text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform private.set_audit_action('invoice_email.sent');
  update public.invoice_emails e
  set status = 'sent', finished_at = now(),
      provider_id = nullif(left(btrim(coalesce(p_provider_id, '')), 200), '')
  where e.id = p_email_id and e.status = 'pending';
  if not found then
    perform private.set_audit_action('');
    raise exception 'invoice_email_not_pending';
  end if;
  perform private.set_audit_action('');
end
$$;

-- The message did not leave, and why (one of the codes of invoice_emails.failure).
create function public.fail_invoice_email(p_email_id uuid, p_failure text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_failure is null
     or p_failure not in ('not_configured', 'file_missing', 'too_large', 'refused', 'unavailable') then
    raise exception 'value_required';
  end if;

  perform private.set_audit_action('invoice_email.failed');
  update public.invoice_emails e
  set status = 'failed', finished_at = now(), failure = p_failure
  where e.id = p_email_id and e.status = 'pending';
  if not found then
    perform private.set_audit_action('');
    raise exception 'invoice_email_not_pending';
  end if;
  perform private.set_audit_action('');
end
$$;

-- Where each of these invoices was sent, newest first: only messages that left. For the
-- list, so the owner sees what has gone out already before choosing it again.
create function public.invoice_email_history(p_invoice_ids uuid[])
returns table (invoice_id uuid, recipient text, sent_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select i.invoice_id, e.recipient, e.finished_at
    from public.invoice_email_items i
    join public.invoice_emails e on e.id = i.email_id
    where i.invoice_id = any (coalesce(p_invoice_ids, '{}'))
      and e.status = 'sent'
    order by e.finished_at desc, e.id;
end
$$;

revoke execute on function
  public.save_invoice_email_address(text),
  public.remove_invoice_email_address(uuid),
  public.start_invoice_email(uuid, text, uuid[], text),
  public.finish_invoice_email(uuid, text),
  public.fail_invoice_email(uuid, text),
  public.invoice_email_history(uuid[])
from public, anon, service_role;
grant execute on function
  public.save_invoice_email_address(text),
  public.remove_invoice_email_address(uuid),
  public.start_invoice_email(uuid, text, uuid[], text),
  public.finish_invoice_email(uuid, text),
  public.fail_invoice_email(uuid, text),
  public.invoice_email_history(uuid[])
to authenticated;
