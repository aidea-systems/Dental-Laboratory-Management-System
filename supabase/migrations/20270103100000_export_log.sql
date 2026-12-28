-- Phase 10: an export leaves a trace.
--
-- BUILD_PHASES Phase 10: "Export: Excel for records, ZIP for complete jobs."
-- SRS 22.3: "Important actions must be logged. Each record must include user and
-- timestamp." Taking a copy of the laboratory's records out of the system is one.
--
-- An export reads through the owner's own session, so Row Level Security decides what it
-- can hold (SRS 23.2: "Export permissions must follow the same role restrictions as the
-- application"). It needs no new table and no new right. The one thing it adds is this
-- entry in the audit log: who exported, when, what kind, with which filters and how many
-- rows. The entry names the filters, never a value of the data.

create function public.record_export(p_kind text, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_kind is null or p_kind !~ '^[a-z][a-z_]{1,30}$' then
    raise exception 'value_required';
  end if;
  if pg_column_size(coalesce(p_details, '{}'::jsonb)) > 4000 then
    raise exception 'value_required';
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, before, after)
  values (
    (select auth.uid()), 'export.' || p_kind, 'export', null, null,
    coalesce(p_details, '{}'::jsonb)
  );
end
$$;

revoke all on function public.record_export(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_export(text, jsonb) to authenticated;
