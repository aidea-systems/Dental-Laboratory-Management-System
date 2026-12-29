-- The laboratory's details for invoices could not be saved on the hosted project.
--
-- Supabase runs every request of the API with the extension pg-safeupdate, which refuses an
-- UPDATE or a DELETE without a WHERE clause ("UPDATE requires a WHERE clause"), also inside
-- a function. set_invoice_settings updated its one row without one. The local stack has no
-- such extension, so the tests did not see it. lib/supabase/safe-update.test.ts now fails
-- for any such statement in a migration.
--
-- The function is the same as in 20270107100000_job_invoices.sql, with `where s.singleton`.
-- Its signature does not change, so its grants stay as they are.

create or replace function public.set_invoice_settings(
  p_issuer_name text,
  p_issuer_address text,
  p_issuer_oib text,
  p_issuer_iban text default null,
  p_issuer_contact text default null,
  p_footer_note text default null,
  p_payment_days integer default null,
  p_number_format text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := nullif(btrim(p_issuer_name), '');
  v_address text := nullif(btrim(p_issuer_address), '');
  v_oib text := nullif(btrim(p_issuer_oib), '');
  v_iban text := nullif(upper(regexp_replace(coalesce(p_issuer_iban, ''), '\s', '', 'g')), '');
  v_contact text := nullif(btrim(p_issuer_contact), '');
  v_footer text := nullif(btrim(p_footer_note), '');
  v_format text := coalesce(nullif(btrim(p_number_format), ''), '{n}/{y}');
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or v_address is null or v_oib is null then
    raise exception 'value_required';
  end if;
  if char_length(v_name) > 200 or char_length(v_address) > 300
     or char_length(coalesce(v_contact, '')) > 200 or char_length(coalesce(v_footer, '')) > 1000 then
    raise exception 'value_too_long';
  end if;
  if v_oib !~ '^[0-9]{11}$' then
    raise exception 'oib_invalid';
  end if;
  if v_iban is not null and v_iban !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$' then
    raise exception 'iban_invalid';
  end if;
  if p_payment_days is not null and p_payment_days not between 0 and 365 then
    raise exception 'payment_days_invalid';
  end if;
  if not private.invoice_format_ok(v_format) then
    raise exception 'invoice_format_invalid';
  end if;

  perform private.set_audit_action('invoice.settings_changed');
  update public.invoice_settings s
  set issuer_name = v_name,
      issuer_address = v_address,
      issuer_oib = v_oib,
      issuer_iban = v_iban,
      issuer_contact = v_contact,
      footer_note = v_footer,
      payment_days = p_payment_days,
      number_format = v_format,
      updated_at = now(),
      updated_by = (select auth.uid())
  where s.singleton;
  perform private.set_audit_action('');
end
$$;
