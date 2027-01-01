"use server";

import { refresh } from "next/cache";
import { newInvitationToken } from "@/lib/auth/invitation-token";
import { requireRole } from "@/lib/auth/session";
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
import { invitationLink } from "@/features/accounts/invitation-link";
import type { InvitationLink } from "@/features/accounts/types";
import { isUuid } from "@/features/clinics/queries";
import { newLaboratorySchema, renameLaboratorySchema } from "./schemas";

// Laboratories are the system administrator's to make and to name, and nobody else's.
// Each action calls a database function with the administrator's own session; the
// function checks the role again and writes the audit entry. Nothing here names a
// laboratory's work, and the secret key is not used.

/**
 * A laboratory and the invitation of its first owner, in one step of the database: if
 * the invitation is refused (the address has an account), no laboratory is left behind.
 */
export async function createLaboratoryAction(
  _previous: FormState<InvitationLink>,
  formData: FormData,
): Promise<FormState<InvitationLink>> {
  await requireRole("admin");
  const values = formValues(formData);
  const parsed = newLaboratorySchema.safeParse({
    tier: text(formData, "tier"),
    name: text(formData, "name"),
    ownerName: text(formData, "ownerName"),
    ownerEmail: text(formData, "ownerEmail"),
    ownerPhone: text(formData, "ownerPhone"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  // The secret goes into the link; only its hash goes to the database.
  const { token, tokenHash } = newInvitationToken();
  const supabase = await createClient();
  const { data: invitationId, error } = await supabase.rpc("create_laboratory", {
    p_name: parsed.data.name,
    p_owner_email: parsed.data.ownerEmail,
    p_owner_name: parsed.data.ownerName,
    p_token_hash: tokenHash,
    p_owner_phone: parsed.data.ownerPhone ?? undefined,
    p_tier: parsed.data.tier,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return invitationLink(invitationId, token);
}

/**
 * A free laboratory becomes a full one: its jobs and its owner stay, and everything the
 * free tier lacks opens. There is no way back, and the button asks first.
 */
export async function unlockLaboratoryAction(laboratoryId: string): Promise<FormState> {
  await requireRole("admin");
  if (!isUuid(laboratoryId)) return errorState(t("admin.laboratories.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("unlock_laboratory", { p_laboratory_id: laboratoryId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t("admin.laboratories.unlocked"));
}

export async function renameLaboratoryAction(
  laboratoryId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("admin");
  const values = formValues(formData);
  if (!isUuid(laboratoryId)) return errorState(t("admin.laboratories.notFound"), values);
  const parsed = renameLaboratorySchema.safeParse({ name: text(formData, "name") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("rename_laboratory", {
    p_laboratory_id: laboratoryId,
    p_name: parsed.data.name,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("admin.laboratories.renamed"));
}
