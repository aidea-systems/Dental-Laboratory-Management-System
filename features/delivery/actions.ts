"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { isDeliveryMethod } from "./labels";

// Delivery and the archive (SRS 13, 21.2) change only through database functions
// (BUILD_PHASES 4.1): each checks that the caller is the owner and what state the job is
// in, makes the change, and writes the history, the audit entry and the notification in
// one transaction. Nothing here writes to a table.

/** The owner chooses how the work leaves the laboratory. */
export async function setDeliveryMethodAction(jobId: string, method: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));
  if (!isDeliveryMethod(method)) return errorState(t("errors.deliveryMethodRequired"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_delivery_status", {
    p_job_id: jobId,
    p_method: method,
  });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("delivery.method.saved"));
}

/**
 * The owner moves the delivery by hand (SRS 13.1): to "ready for collection", "out for
 * delivery", or back to "completed in laboratory". "Delivered" has its own action.
 */
export async function setDeliveryStatusAction(
  jobId: string,
  status: "completed" | "ready_for_collection" | "out_for_delivery",
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));
  if (
    status !== "completed" &&
    status !== "ready_for_collection" &&
    status !== "out_for_delivery"
  ) {
    return errorState(t("errors.deliveryStatusInvalid"));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_delivery_status", {
    p_job_id: jobId,
    p_status: status,
  });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("delivery.status.saved"));
}

/** "Označi kao isporučeno" (SRS 13.2): the database records the time and who confirmed. */
export async function markDeliveredAction(jobId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_delivered", { p_job_id: jobId });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("delivery.delivered"));
}

/** After delivery, or once a job is closed, it can be moved to the archive (SRS 13.3). */
export async function archiveJobAction(jobId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_job", { p_job_id: jobId });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("delivery.archive.done"));
}

/** D18: an archived job is restored before anything else can happen to it. */
export async function restoreJobAction(jobId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_job", { p_job_id: jobId });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("delivery.archive.restored"));
}
