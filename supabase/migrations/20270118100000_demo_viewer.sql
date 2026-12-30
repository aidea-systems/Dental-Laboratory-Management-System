-- A view-only owner for the demo (the owner, 2026-12-30): a partner laboratory has a
-- button "Demo"; "when they click demo they are forwarded to Owner page (with dummy data,
-- they cannot delete, edit or create anything)". How was left to Claude ("your
-- recommendation"): the button opens the demo site, signed in as an account that reads
-- what an owner reads and whose every change the database refuses.
--
-- The refusing is done in one place, before anything else runs: the Data API calls
-- `public.before_request()` at the start of every request, and for such an account it
-- makes the request's transaction read-only. Postgres then refuses every INSERT, UPDATE
-- and DELETE of that request, whichever table, policy or function it comes from, also
-- one written in a later migration. Nothing is decided per function, so nothing can be
-- forgotten.
--
-- Such an account is made by the server's key alone (`make_demo_viewer`, used by the demo
-- seed), never by a person, and belongs on a database that holds invented data only.

-- ---------------------------------------------------------------------------------------
-- 1. The mark
-- ---------------------------------------------------------------------------------------

alter table public.profiles
  add column view_only boolean not null default false,
  add constraint profiles_view_only_is_owner check (not view_only or role = 'owner');

comment on column public.profiles.view_only is
  'A demo account: reads as its role does, and every change of its requests is refused (public.before_request). Set by make_demo_viewer alone.';

-- Whether the caller is such an account. For policies on tables the Data API does not
-- serve (Storage).
create function private.is_view_only() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select p.view_only from public.profiles p where p.id = (select auth.uid())), false
  )
$$;

revoke all on function private.is_view_only() from public, anon, authenticated, service_role;
grant execute on function private.is_view_only() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Every request of a view-only account is read-only
-- ---------------------------------------------------------------------------------------

-- Called by the Data API (PostgREST `db-pre-request`) at the start of every request, as
-- the role of the request. It runs with the caller's own rights: an account reads its own
-- profile (profiles_select_own), and a visitor or the server's key is not an account.
-- A transaction can be made read-only at any moment and cannot be made writable again
-- once it has run a query, so nothing later in the request can undo this.
create function public.before_request() returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return;
  end if;
  if exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.view_only
  ) then
    perform set_config('transaction_read_only', 'on', true);
  end if;
end
$$;

comment on function public.before_request() is
  'Runs before every request of the Data API. Makes the request of a view-only account read-only.';

revoke execute on function public.before_request() from public;
grant execute on function public.before_request() to anon, authenticated, service_role;

-- Tells the Data API to call it. The setting lives on the role the API connects as; a
-- database without that role has no Data API.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute $sql$alter role authenticator set pgrst.db_pre_request = 'public.before_request'$sql$;
  end if;
end
$$;
notify pgrst, 'reload config';

-- Whether this request can write. The application asks it right after it has signed a
-- visitor in as the view-only account, and lets nobody in unless the answer is true: were
-- the setting above ever lost, the account would be an owner that can change things.
-- Not STABLE on purpose: the Data API runs a stable function in a read-only transaction
-- of its own making, and the answer would be true for everybody.
create function public.request_is_read_only() returns boolean
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not private.is_active() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return current_setting('transaction_read_only') = 'on';
end
$$;

revoke execute on function public.request_is_read_only() from public, anon, service_role;
grant execute on function public.request_is_read_only() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Making the account (the demo seed, with the server's key)
-- ---------------------------------------------------------------------------------------

-- Turns a login that was just made into the view-only owner, as `bootstrap_owner` turns
-- one into the owner. There is no way back and no way to make an existing account one.
create function public.make_demo_viewer(p_user_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.set_audit_action('demo_viewer.created');

  update public.profiles
  set role = 'owner', status = 'active', view_only = true, requested_clinic_name = null
  where id = p_user_id and status = 'pending';
  if not found then
    raise exception 'profile_not_found';
  end if;

  perform private.set_audit_action('');
end
$$;

revoke execute on function public.make_demo_viewer(uuid) from public, anon, authenticated;
grant execute on function public.make_demo_viewer(uuid) to service_role;

-- ---------------------------------------------------------------------------------------
-- 4. What does not go through the Data API
-- ---------------------------------------------------------------------------------------

-- The login itself: everybody who presses "Demo" shares it, so its password and its
-- address must stay what they are. The Auth service writes this table, and a signed-in
-- person may ask it for a new password.
create function private.keep_viewer_login() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.encrypted_password is distinct from old.encrypted_password
      or new.email is distinct from old.email)
     and exists (select 1 from public.profiles p where p.id = old.id and p.view_only) then
    raise exception 'view_only_account';
  end if;
  return new;
end
$$;

revoke all on function private.keep_viewer_login() from public, anon, authenticated, service_role;

create trigger keep_viewer_login
  before update on auth.users
  for each row execute function private.keep_viewer_login();

-- Stored files: nothing can be uploaded without a pending upload, which only a function
-- records, and a function of a view-only request is refused. These say it once more where
-- the files are, for every bucket there is and will be.
create policy view_only_no_insert on storage.objects
  as restrictive for insert to authenticated
  with check (not (select private.is_view_only()));
create policy view_only_no_update on storage.objects
  as restrictive for update to authenticated
  using (not (select private.is_view_only()));
create policy view_only_no_delete on storage.objects
  as restrictive for delete to authenticated
  using (not (select private.is_view_only()));

-- ---------------------------------------------------------------------------------------
-- 5. A viewer is not one of the laboratory's people
-- ---------------------------------------------------------------------------------------

-- The people a stage can be given to (20261228200000): the owner and the employees, not a
-- visitor of the demo.
create or replace function public.production_staff()
returns table (id uuid, full_name text, role public.user_role, is_active boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, p.role, p.status = 'active'
  from public.profiles p
  where p.role in ('owner', 'employee')
    and p.status in ('active', 'deactivated')
    and not p.view_only
    and (select private.active_role()) in ('owner', 'employee')
$$;
