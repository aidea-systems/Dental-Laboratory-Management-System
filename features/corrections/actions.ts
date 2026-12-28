"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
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
import {
  declineCorrectionSchema,
  markReadySchema,
  recordApprovalSchema,
  recordCorrectionSchema,
  requestCorrectionSchema,
  returnCorrectionSchema,
  type ResolvedCorrection,
} from "./schemas";

// A prototype is sent for approval, approved, and a correction asked for and handled only
// through database functions (BUILD_PHASES 4.1, 4.4). Each checks who is calling and in
// what state the job is, makes the change, and writes the history, the audit entry and the
// notification in one transaction. Nothing here writes to a table.
//
// What a dentist does and what the owner enters on a dentist's behalf (D15) are separate
// actions: a dentist's action sends no source, so a dentist cannot claim one.

/** The owner says the prototype is ready: the dentist is asked to approve it (SRS 9.1). */
export async function markPrototypeReadyAction(
  stageId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(stageId)) return errorState(t("errors.stageNotFound"), values);
  const parsed = markReadySchema.safeParse({ note: text(formData, "note") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_prototype_ready", {
    p_stage_id: stageId,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("reviews.owner.markedReady"));
}

/** "Odobri prototip" (SRS 9.2): the dentist's own decision, entered by the dentist. */
export async function approvePrototypeAction(reviewId: string): Promise<FormState> {
  await requireRole("dentist");
  if (!isUuid(reviewId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_prototype", { p_review_id: reviewId });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("reviews.dentist.approved"));
}

/**
 * The owner enters an approval the dentist gave by telephone, by e-mail or in person
 * (D15). The record says whose approval it is, who entered it and how it arrived.
 */
export async function recordApprovalAction(
  reviewId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(reviewId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = recordApprovalSchema.safeParse({ source: text(formData, "source") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_prototype", {
    p_review_id: reviewId,
    p_source: parsed.data.source,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("reviews.owner.approvalRecorded"));
}

/**
 * "Zatraži korekciju" (SRS 9.3): a dentist describes what must change. The clinic and the
 * dentist are not among the things sent: the database takes them from the account.
 */
export async function requestCorrectionAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("dentist");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = requestCorrectionSchema.safeParse({
    description: text(formData, "description"),
    requestKey: text(formData, "requestKey"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_correction", {
    p_job_id: jobId,
    p_description: parsed.data.description,
    p_request_key: parsed.data.requestKey,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("corrections.request.sent"));
}

/** The owner enters a correction the dentist asked for outside the application (D15). */
export async function recordCorrectionAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = recordCorrectionSchema.safeParse({
    description: text(formData, "description"),
    requestKey: text(formData, "requestKey"),
    source: text(formData, "source"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_correction", {
    p_job_id: jobId,
    p_description: parsed.data.description,
    p_request_key: parsed.data.requestKey,
    p_source: parsed.data.source,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("corrections.record.recorded"));
}

/** Whether other requests of the job still wait for the owner. */
async function hasOpenRequests(jobId: string): Promise<boolean> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("correction_requests")
    .select("id", { count: "exact", head: true })
    .eq("job_id", jobId)
    .eq("status", "open");
  return (count ?? 0) > 0;
}

/**
 * "Vrati u proizvodnju" (BUILD_PHASES 4.4): the stage the work continues at, the required
 * instruction for the employees (D3) and, if wanted, who gets the stage.
 */
export async function returnCorrectionAction(
  jobId: string,
  correctionId: string,
  _previous: FormState<ResolvedCorrection>,
  formData: FormData,
): Promise<FormState<ResolvedCorrection>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId) || !isUuid(correctionId)) {
    return errorState(t("errors.notFoundRecord"), values);
  }
  const parsed = returnCorrectionSchema.safeParse({
    stageId: text(formData, "stageId"),
    instruction: text(formData, "instruction"),
    assigneeId: text(formData, "assigneeId"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_correction", {
    p_correction_id: correctionId,
    p_decision: "return",
    p_stage_id: parsed.data.stageId,
    p_instruction: parsed.data.instruction,
    p_assignee_id: parsed.data.assigneeId ?? undefined,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  const stillOpen = await hasOpenRequests(jobId);
  refresh();
  return successState(
    stillOpen ? t("corrections.return.doneStillOpen") : t("corrections.return.done"),
    { stillOpen },
  );
}

/** "Odbij korekciju": with an explanation the clinic will read. */
export async function declineCorrectionAction(
  jobId: string,
  correctionId: string,
  _previous: FormState<ResolvedCorrection>,
  formData: FormData,
): Promise<FormState<ResolvedCorrection>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId) || !isUuid(correctionId)) {
    return errorState(t("errors.notFoundRecord"), values);
  }
  const parsed = declineCorrectionSchema.safeParse({
    explanation: text(formData, "explanation"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_correction", {
    p_correction_id: correctionId,
    p_decision: "decline",
    p_explanation: parsed.data.explanation,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  const stillOpen = await hasOpenRequests(jobId);
  refresh();
  return successState(
    stillOpen ? t("corrections.decline.doneStillOpen") : t("corrections.decline.done"),
    { stillOpen },
  );
}
