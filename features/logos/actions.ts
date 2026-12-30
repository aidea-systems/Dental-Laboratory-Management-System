"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireAnyRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { LOGO_MAX_BYTES, LOGO_SOURCE_MAX_MB } from "./rules";
import type { LogoLink, StartedLogo } from "./schemas";

// A logo (the owner, 2026-12-30): the laboratory's on the invoices made here, a clinic's
// on its purchase orders. The owner's call is about the laboratory's logo and a dentist's
// about the logo of the dentist's own clinic: the database takes that from the account,
// so no action here has a parameter that says whose logo it is.
//
// The picture goes the way of every file (BUILD_PHASES 4.7): `startLogoAction` records
// what is about to arrive, the browser sends the bytes straight to Storage,
// `finishLogoAction` confirms and makes it the logo. No byte passes through here.

/** How long the link for drawing a document works. */
const LINK_SECONDS = 60;

/** Step 1: record the logo that is about to arrive. `size` is the picture as it is sent. */
export async function startLogoAction(size: number): Promise<FormState<StartedLogo>> {
  await requireAnyRole("owner", "dentist");
  if (!Number.isInteger(size) || size <= 0) return errorState(t("logos.errors.unreadable"));
  if (size > LOGO_MAX_BYTES) {
    return errorState(t("logos.errors.tooLarge", { max: LOGO_SOURCE_MAX_MB }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_logo", { p_size_bytes: size });
  if (error) return errorState(databaseErrorMessage(error));
  const started = data[0];
  if (!started) return errorState(t("logos.errors.failed"));
  return successState(undefined, {
    logoId: started.logo_id,
    bucket: started.bucket_name,
    path: started.object_path,
  });
}

/** Step 3: the bytes have arrived; this picture is the logo from now on. */
export async function finishLogoAction(logoId: string): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(logoId)) return errorState(t("logos.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_logo", { p_logo_id: logoId });
  if (error) return errorState(databaseErrorMessage(error));
  refresh();
  return successState(t("logos.saved"));
}

/** "Ukloni logo": documents are drawn without one from now on. */
export async function removeLogoAction(): Promise<FormState> {
  await requireAnyRole("owner", "dentist");

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_logo");
  if (error) return errorState(databaseErrorMessage(error));
  refresh();
  return successState(t("logos.removed"));
}

/**
 * A short link to the caller's logo, for the browser that is about to draw a document
 * with it. No logo is an answer, not an error.
 */
export async function getLogoUrlAction(): Promise<FormState<LogoLink>> {
  await requireAnyRole("owner", "dentist");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("current_logo");
  if (error) return errorState(databaseErrorMessage(error));
  const logo = data[0];
  if (!logo) return successState(undefined, { url: null });

  const link = await supabase.storage
    .from(logo.bucket_name)
    .createSignedUrl(logo.object_path, LINK_SECONDS);
  if (link.error) return errorState(t("logos.errors.failed"));
  return successState(undefined, { url: link.data.signedUrl });
}
