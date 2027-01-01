"use server";

import { refresh } from "next/cache";
import { invitationLink } from "@/features/accounts/invitation-link";
import type { InvitationLink } from "@/features/accounts/types";
import { newInvitationToken } from "@/lib/auth/invitation-token";
import { requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";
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
import { toClinicKind } from "./kind";
import { isUuid } from "./queries";
import { clinicKindSchema, clinicSchema, dentistSchema, openClinicSchema } from "./schemas";

// Clinics and dentist records are plain reference data, written directly by the owner; the
// database allows it for the owner only, stamps `created_by` itself and logs every change.
// Tying a LOGIN to a clinic is different: that happens only inside database functions.
//
// Since the clinics found their laboratories by code (2026-12-31) the owner writes only
// what the laboratory KEEPS: a clinic it added by hand, works with today, and that does
// not stand on its own. The database refuses the rest (no row changes, or
// `clinic_edits_itself` for the details of a clinic whose people have an account); these
// actions only turn the refusal into a sentence.

function clinicInput(formData: FormData) {
  return clinicSchema.safeParse({
    kind: text(formData, "kind"),
    name: text(formData, "name"),
    address: text(formData, "address"),
    oib: text(formData, "oib"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
  });
}

function dentistInput(formData: FormData) {
  return dentistSchema.safeParse({
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
  });
}

// A clinic the laboratory writes down by hand: a record, with no sign-in.
export async function createClinicAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = clinicInput(formData);
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.from("clinics").insert(parsed.data);
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(tk(parsed.data.kind, "clinics.created"));
}

/**
 * The system administrator opens a clinic, or a partner laboratory, together with the
 * invitation of the first person who signs in to it (the owner of the platform,
 * 2027-01-01: as a laboratory is opened with its owner's). One step of the database: if
 * the invitation is refused (the address has an account), no clinic is left behind.
 */
export async function openClinicAction(
  _previous: FormState<InvitationLink>,
  formData: FormData,
): Promise<FormState<InvitationLink>> {
  await requireRole("admin");
  const values = formValues(formData);
  const parsed = openClinicSchema.safeParse({
    kind: text(formData, "kind"),
    name: text(formData, "name"),
    address: text(formData, "address"),
    oib: text(formData, "oib"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    personName: text(formData, "personName"),
    personEmail: text(formData, "personEmail"),
    personPhone: text(formData, "personPhone"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  // The secret goes into the link; only its hash goes to the database.
  const { token, tokenHash } = newInvitationToken();
  const supabase = await createClient();
  const { data: invitationId, error } = await supabase.rpc("create_clinic", {
    p_name: parsed.data.name,
    p_kind: parsed.data.kind,
    p_person_email: parsed.data.personEmail,
    p_person_name: parsed.data.personName,
    p_token_hash: tokenHash,
    p_address: parsed.data.address ?? undefined,
    p_oib: parsed.data.oib ?? undefined,
    p_email: parsed.data.email ?? undefined,
    p_phone: parsed.data.phone ?? undefined,
    p_person_phone: parsed.data.personPhone ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return invitationLink(invitationId, token);
}

export async function updateClinicAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = clinicInput(formData);
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .update(parsed.data)
    .eq("id", clinicId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error), values);
  if (data.length === 0) return errorState(t("errors.notFoundRecord"), values);

  refresh();
  return successState(t("clinics.saved"));
}

/**
 * The kind alone (a clinic, or a partner laboratory), for a clinic whose people have an
 * account: its name and contact are theirs to change, what it is to this laboratory is
 * still the laboratory's to say.
 */
export async function setClinicKindAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = clinicKindSchema.safeParse({ kind: text(formData, "kind") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .update({ kind: parsed.data.kind })
    .eq("id", clinicId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error), values);
  if (data.length === 0) return errorState(t("errors.notFoundRecord"), values);

  refresh();
  return successState(t("clinics.saved"));
}

export async function setClinicActiveAction(clinicId: string, active: boolean): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clinics")
    .update({ is_active: active })
    .eq("id", clinicId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("errors.notFoundRecord"));

  refresh();
  return successState();
}

export async function createDentistAction(
  clinicId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(clinicId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = dentistInput(formData);
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.from("dentists").insert({
    clinic_id: clinicId,
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    phone: parsed.data.phone,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  // Which words the answer uses is the form's own business; nothing depends on it.
  return successState(tk(toClinicKind(text(formData, "clinicKind")), "dentists.added"));
}

export async function updateDentistAction(
  dentistId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(dentistId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = dentistInput(formData);
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dentists")
    .update({
      full_name: parsed.data.fullName,
      email: parsed.data.email,
      phone: parsed.data.phone,
    })
    .eq("id", dentistId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error), values);
  if (data.length === 0) return errorState(t("errors.notFoundRecord"), values);

  refresh();
  return successState(t("dentists.saved"));
}

export async function setDentistActiveAction(
  dentistId: string,
  active: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(dentistId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dentists")
    .update({ is_active: active })
    .eq("id", dentistId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("errors.notFoundRecord"));

  refresh();
  return successState();
}
