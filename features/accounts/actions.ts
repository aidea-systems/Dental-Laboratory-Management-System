"use server";

import { refresh } from "next/cache";
import { newInvitationToken } from "@/lib/auth/invitation-token";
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
import { isUuid } from "@/features/clinics/queries";
import { invitationLink } from "./invitation-link";
import {
  adminInvitationSchema,
  approveDentistSchema,
  invitationSchema,
  joinsLaboratory,
  NEW_CLINIC,
} from "./schemas";
import type { InvitationLink } from "./types";

// Every action here calls a database function as the signed-in owner, or as the system
// administrator (2026-12-31: accounts are the one thing that role manages). The function
// checks the role again, decides what each of the two may do (only the administrator
// invites an owner or deactivates one), makes the change in one transaction and writes
// the audit entry (BUILD_PHASES 4.1). The secret key is not used anywhere in this file.

export async function approveDentistAction(
  profileId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAnyRole("owner", "admin");
  const values = formValues(formData);
  if (!isUuid(profileId)) return errorState(t("errors.notFoundRecord"), values);

  const parsed = approveDentistSchema.safeParse({
    clinicId: text(formData, "clinicId"),
    newClinicName: text(formData, "newClinicName"),
    dentistId: text(formData, "dentistId"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const isNewClinic = parsed.data.clinicId === NEW_CLINIC;
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_dentist", {
    p_profile_id: profileId,
    p_clinic_id: isNewClinic ? undefined : parsed.data.clinicId,
    p_new_clinic_name: isNewClinic ? (parsed.data.newClinicName ?? undefined) : undefined,
    p_dentist_id: isNewClinic || parsed.data.dentistId === "" ? undefined : parsed.data.dentistId,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("owner.approve.done"));
}

export async function rejectDentistAction(profileId: string): Promise<FormState> {
  await requireAnyRole("owner", "admin");
  if (!isUuid(profileId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_dentist", { p_profile_id: profileId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/**
 * Deactivating changes the account's status in the database. From that moment the
 * policies give that person nothing, whatever session they still hold, so it works on
 * their next request without waiting for a token to expire.
 */
export async function setUserActiveAction(profileId: string, active: boolean): Promise<FormState> {
  await requireAnyRole("owner", "admin");
  if (!isUuid(profileId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_active", {
    p_profile_id: profileId,
    p_active: active,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/**
 * "Može kreirati poslove": the owner gives an employee of the laboratory the right to
 * create jobs, or takes it back. The database says whose employee it is.
 */
export async function setJobCreationAction(
  profileId: string,
  allowed: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(profileId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_job_creation", {
    p_profile_id: profileId,
    p_allowed: allowed,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(allowed ? t("users.jobCreation.given") : t("users.jobCreation.taken"));
}

export async function createInvitationAction(
  _previous: FormState<InvitationLink>,
  formData: FormData,
): Promise<FormState<InvitationLink>> {
  const user = await requireAnyRole("owner", "admin");
  const values = formValues(formData);
  // Only the system administrator invites an owner or a dentist; the database says the
  // same.
  const isAdmin = user.role === "admin";
  const rule = isAdmin ? adminInvitationSchema : invitationSchema;
  const parsed = rule.safeParse({
    role: text(formData, "role"),
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    clinicId: text(formData, "clinicId"),
    dentistId: text(formData, "dentistId"),
    laboratoryId: text(formData, "laboratoryId"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const isDentist = parsed.data.role === "dentist";
  // An owner's invitation is for the owner's own laboratory, and says nothing about it.
  // The administrator belongs to none, so it names the one a laboratory's person joins;
  // the database accepts that word from the administrator alone.
  const laboratoryId =
    isAdmin && joinsLaboratory(parsed.data.role) && "laboratoryId" in parsed.data
      ? parsed.data.laboratoryId
      : "";
  // The secret goes into the link; only its hash goes to the database.
  const { token, tokenHash } = newInvitationToken();

  const supabase = await createClient();
  const { data: invitationId, error } = await supabase.rpc("create_invitation", {
    p_email: parsed.data.email,
    p_role: parsed.data.role,
    p_full_name: parsed.data.fullName,
    p_token_hash: tokenHash,
    p_clinic_id: isDentist ? (parsed.data.clinicId ?? undefined) : undefined,
    p_dentist_id:
      isDentist && parsed.data.dentistId !== "" ? (parsed.data.dentistId ?? undefined) : undefined,
    p_phone: parsed.data.phone ?? undefined,
    p_laboratory_id: laboratoryId === "" ? undefined : laboratoryId,
    // "Može kreirati poslove": an employee's right, said only when it is given.
    p_can_create_jobs:
      parsed.data.role === "employee" && text(formData, "canCreateJobs") === "on"
        ? true
        : undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return invitationLink(invitationId, token);
}

/** A fresh link for an invitation that was not used. The old link stops working. */
export async function renewInvitationAction(
  invitationId: string,
): Promise<FormState<InvitationLink>> {
  await requireAnyRole("owner", "admin");
  if (!isUuid(invitationId)) return errorState(t("errors.notFoundRecord"));

  const { token, tokenHash } = newInvitationToken();
  const supabase = await createClient();
  const { error } = await supabase.rpc("renew_invitation", {
    p_invitation_id: invitationId,
    p_token_hash: tokenHash,
  });
  if (error) return errorState(databaseErrorMessage(error));

  return invitationLink(invitationId, token);
}

export async function revokeInvitationAction(invitationId: string): Promise<FormState> {
  await requireAnyRole("owner", "admin");
  if (!isUuid(invitationId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: invitationId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}
