-- The door through which a logo's bytes arrive asks whose the logo is.
--
-- Bytes are written to Storage only at the path of the caller's own pending upload
-- (BUILD_PHASES 4.7). For the four other kinds of upload the record behind that path is a
-- row of a laboratory's work, so the views of 20270124100000 show it only to the people
-- of the laboratory it belongs to. A logo is a shared table: a clinic's logo belongs to
-- no laboratory, and the view shows every logo to somebody of no laboratory, which a
-- dentist is. The functions that read, finish and take off a logo each ask whose it is
-- (the laboratory's for its owner, the own clinic's for a dentist). This one asked only
-- who started the upload.
--
-- No function writes a record that names one person as the uploader of another holder's
-- logo, so nothing was reachable through this. The permission audit (section E, "stored
-- files, written") writes such a record by hand for every kind of upload and expects it
-- to open nothing for the people of a second laboratory; for a logo it did, for a
-- dentist. Now the record must be the caller's own upload and the caller's own logo.

create or replace function private.can_upload_logo(p_bucket text, p_name text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active() and exists (
    select 1
    from private.logos l
    where l.bucket = p_bucket
      and l.storage_path = p_name
      and l.status = 'pending'
      and l.uploaded_by = (select auth.uid())
      and (
        (l.clinic_id is null and private.is_owner())
        or l.clinic_id = private.current_clinic_id()
      )
  )
$$;
