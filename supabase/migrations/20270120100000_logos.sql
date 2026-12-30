-- Logos (the owner, 2026-12-30): "in owner-postavke-podaci za racun add png so user can
-- input Logo of their company do the same in settings for narudzbenice (so dentist can
-- create them from R1 invoice provided)".
--
-- Two kinds of logo, one table:
--   * the laboratory's, uploaded by the owner, drawn at the top of the invoices made here;
--   * a clinic's (or a partner laboratory's), uploaded by one of its dentists, drawn at
--     the top of the purchase orders the clinic makes.
--
-- A logo is a PNG in a private bucket of its own, uploaded in the three steps of every
-- file (BUILD_PHASES 4.7): `start_logo` records what is about to arrive, the browser
-- sends the bytes straight to Storage, `finish_logo` confirms and makes it the one that
-- is shown. Whose logo it is comes from the account, never from a parameter: the owner's
-- call is about the laboratory's logo, a dentist's about the logo of the dentist's own
-- clinic. A new logo takes the place of the old one; the old object stays where it is
-- (no stored object is ever changed or deleted through the API) and is shown nowhere.
--
-- A logo is how a document looks, not what it says: an invoice's PDF is drawn once and
-- kept, so it keeps the logo of its day; a purchase order is drawn every time it is
-- downloaded, with the clinic's logo of that moment.

-- ---------------------------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------------------------

create table public.logos (
  id uuid primary key default gen_random_uuid(),
  -- Whose it is: this clinic's, or the laboratory's when there is none.
  clinic_id uuid references public.clinics (id),
  size_bytes bigint not null
    constraint logos_size_allowed check (size_bytes between 1 and 1048576),
  bucket text not null default 'logos',
  -- Ids only: {logo}.
  storage_path text not null unique
    constraint logos_path_format check (storage_path ~ '^[0-9a-f-]{36}$'),
  status public.file_upload_status not null default 'pending',
  -- The one that is shown and drawn. At most one for the laboratory and one per clinic.
  is_current boolean not null default false,
  uploaded_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint logos_ready_together check ((status = 'ready') = (completed_at is not null)),
  constraint logos_current_is_ready check (not is_current or status = 'ready')
);
create unique index logos_one_current_laboratory on public.logos ((true))
  where is_current and clinic_id is null;
create unique index logos_one_current_clinic on public.logos (clinic_id)
  where is_current and clinic_id is not null;
create index logos_pending_idx on public.logos (created_at) where status = 'pending';

comment on table public.logos is
  'Logos: the laboratory''s (clinic_id null) for its invoices, a clinic''s for its purchase orders. Owner all; a dentist the own clinic''s.';

create trigger logos_audit
  after insert or update or delete on public.logos
  for each row execute function private.audit_row_change();

alter table public.logos enable row level security;
revoke all on public.logos from public, anon, authenticated;
grant select on public.logos to authenticated;

create policy logos_select_owner on public.logos
  for select to authenticated
  using (private.is_owner());

create policy logos_select_clinic on public.logos
  for select to authenticated
  using (clinic_id is not null and clinic_id = private.current_clinic_id());

-- ---------------------------------------------------------------------------------------
-- 2. Whose logo the caller's is
-- ---------------------------------------------------------------------------------------

-- The clinic whose logo the caller manages; null for the owner, who manages the
-- laboratory's. Everybody else is refused.
create function private.logo_clinic() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid;
begin
  if private.is_owner() then
    return null;
  end if;
  v_clinic := private.current_clinic_id();
  if v_clinic is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return v_clinic;
end
$$;

-- One change of an owner's logo at a time: two windows that finish a logo in the same
-- moment would otherwise both take the old one off and both put their own in its place,
-- and the second would fail on "one logo at a time". Held until the request ends.
create function private.lock_logo(p_clinic uuid) returns void
language sql security definer set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('logo:' || coalesce(p_clinic::text, 'laboratory'), 0)
  )
$$;

-- Storage asks these two for every object of the `logos` bucket.
create function private.can_upload_logo(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_active() and exists (
    select 1
    from public.logos l
    where l.bucket = p_bucket
      and l.storage_path = p_name
      and l.status = 'pending'
      and l.uploaded_by = (select auth.uid())
  )
$$;

create function private.can_read_logo(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.logos l
    where l.bucket = p_bucket
      and l.storage_path = p_name
      and (
        private.is_owner()
        or (l.clinic_id is not null and l.clinic_id = private.current_clinic_id())
      )
  )
$$;

-- ---------------------------------------------------------------------------------------
-- 3. The three steps, and taking a logo off
-- ---------------------------------------------------------------------------------------

-- Step 1: a logo is about to arrive. The size is the stored picture's, 1 MB at most.
create function public.start_logo(p_size_bytes bigint)
returns table (logo_id uuid, bucket_name text, object_path text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.logo_clinic();
  v_id uuid := gen_random_uuid();
begin
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'file_empty';
  end if;
  if p_size_bytes > 1048576 then
    raise exception 'file_too_large';
  end if;

  -- Tries of the same owner of a logo that never arrived, a day old or more.
  perform private.set_audit_action('logo.discarded');
  delete from public.logos l
  where l.status = 'pending'
    and l.clinic_id is not distinct from v_clinic
    and l.created_at < now() - interval '24 hours'
    and not exists (
      select 1 from storage.objects o where o.bucket_id = l.bucket and o.name = l.storage_path
    );

  perform private.set_audit_action('logo.started');
  insert into public.logos (id, clinic_id, size_bytes, storage_path, uploaded_by)
  values (v_id, v_clinic, p_size_bytes, v_id::text, (select auth.uid()));
  perform private.set_audit_action('');
  return query select v_id, 'logos'::text, v_id::text;
end
$$;

-- Step 3: the bytes have arrived, and this logo takes the place of the one before it.
-- Asking again for a finished logo is not an error.
create function public.finish_logo(p_logo_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.logo_clinic();
  v_logo public.logos;
  v_size bigint;
begin
  perform private.lock_logo(v_clinic);
  select * into v_logo
  from public.logos l
  where l.id = p_logo_id and l.clinic_id is not distinct from v_clinic
  for update;
  if not found then
    raise exception 'logo_not_found';
  end if;
  if v_logo.status = 'ready' then
    return;
  end if;
  select nullif(o.metadata ->> 'size', '')::bigint into v_size
  from storage.objects o
  where o.bucket_id = v_logo.bucket and o.name = v_logo.storage_path;
  if not found then
    raise exception 'upload_incomplete';
  end if;
  if coalesce(v_size, v_logo.size_bytes) > 1048576 then
    raise exception 'file_too_large';
  end if;

  perform private.set_audit_action('logo.replaced');
  update public.logos l
  set is_current = false
  where l.is_current and l.clinic_id is not distinct from v_clinic;
  perform private.set_audit_action('logo.added');
  update public.logos l
  set status = 'ready',
      is_current = true,
      size_bytes = greatest(coalesce(v_size, l.size_bytes), 1),
      completed_at = now()
  where l.id = p_logo_id;
  perform private.set_audit_action('');
end
$$;

-- "Ukloni logo": the documents are drawn without one from now on. The picture stays
-- stored and is shown nowhere. No logo to take off is not an error.
create function public.remove_logo() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.logo_clinic();
begin
  perform private.lock_logo(v_clinic);
  perform private.set_audit_action('logo.removed');
  update public.logos l
  set is_current = false
  where l.is_current and l.clinic_id is not distinct from v_clinic;
  perform private.set_audit_action('');
end
$$;

-- The logo the caller's documents carry now: the laboratory's for the owner, the own
-- clinic's for a dentist. No row when there is none.
create function public.current_logo()
returns table (logo_id uuid, bucket_name text, object_path text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_clinic uuid := private.logo_clinic();
begin
  return query
  select l.id, l.bucket, l.storage_path
  from public.logos l
  where l.is_current and l.clinic_id is not distinct from v_clinic;
end
$$;

-- ---------------------------------------------------------------------------------------
-- 4. The bucket
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', false, 1048576, array['image/png'])
on conflict (id) do nothing;

-- As for the other buckets: writing only where a pending record of the caller points, and
-- no policy for changing or deleting an object.
create policy logos_insert_pending on storage.objects
  for insert to authenticated
  with check (bucket_id = 'logos' and private.can_upload_logo(bucket_id, name));

create policy logos_select_permitted on storage.objects
  for select to authenticated
  using (bucket_id = 'logos' and private.can_read_logo(bucket_id, name));

-- ---------------------------------------------------------------------------------------
-- 5. Who may call what
-- ---------------------------------------------------------------------------------------

revoke execute on function
  private.logo_clinic(),
  private.lock_logo(uuid),
  private.can_upload_logo(text, text),
  private.can_read_logo(text, text)
from public, anon, authenticated, service_role;

-- Storage evaluates its policies as the signed-in user.
grant execute on function
  private.can_upload_logo(text, text),
  private.can_read_logo(text, text)
to authenticated;

revoke execute on function
  public.start_logo(bigint),
  public.finish_logo(uuid),
  public.remove_logo(),
  public.current_logo()
from public, anon, service_role;

grant execute on function
  public.start_logo(bigint),
  public.finish_logo(uuid),
  public.remove_logo(),
  public.current_logo()
to authenticated;
