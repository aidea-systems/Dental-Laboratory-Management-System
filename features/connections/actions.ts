"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { connectSchema, ownClinicSchema } from "./schemas";

// A laboratory and a clinic find each other by code (the owner, 2026-12-31). The same
// three actions serve both sides: nothing they are sent says who the caller is or whose
// code it is. The database takes that from the account: an owner's laboratory, a doctor's
// clinic. So a doctor cannot act for a laboratory, nor an owner for a clinic.

/**
 * Types the other side's code: an owner a clinic's, a doctor a laboratory's. A code that
 * does not exist is an answer, not an error, and the database counts it (five an hour).
 */
export async function connectByCodeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  const values = formValues(formData);
  const parsed = connectSchema.safeParse({ code: text(formData, "code") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("connect_by_code", { p_code: parsed.data.code });
  if (error) return errorState(databaseErrorMessage(error), values);

  const answer = data[0];
  const name = answer?.party_name ?? "";
  switch (answer?.outcome) {
    case "connected":
      refresh();
      return successState(t("connections.connect.connected", { name }));
    case "already_connected":
      return successState(t("connections.connect.already", { name }));
    case "too_many_attempts":
      return errorState(t("connections.connect.tooMany"), values);
    default:
      return errorState(t("connections.connect.notFound"), values);
  }
}

/** A new code for the caller's laboratory or clinic; the old one stops working at once. */
export async function replaceCodeAction(): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  const supabase = await createClient();
  const { error } = await supabase.rpc("replace_connection_code");
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/**
 * Either side ends the connection. What the two did together stays; nothing new begins.
 * The database lets the caller end only a connection of the own laboratory or clinic.
 */
export async function endConnectionAction(connectionId: string): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(connectionId)) return errorState(t("connections.end.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("end_connection", { p_connection_id: connectionId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/**
 * A clinic's people change the clinic's own details. Which clinic comes from the account:
 * the form sends none, and the kind of the clinic is not among the fields.
 */
export async function updateOwnClinicAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("dentist");
  const values = formValues(formData);
  const parsed = ownClinicSchema.safeParse({
    name: text(formData, "name"),
    address: text(formData, "address"),
    oib: text(formData, "oib"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_clinic", {
    p_name: parsed.data.name,
    p_address: parsed.data.address ?? undefined,
    p_oib: parsed.data.oib ?? undefined,
    p_email: parsed.data.email ?? undefined,
    p_phone: parsed.data.phone ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("connections.clinic.saved"));
}
