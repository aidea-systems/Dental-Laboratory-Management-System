"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import {
  checkStageMaterials,
  MATERIALS_FIELD,
  readStageMaterials,
} from "@/features/materials/stage-materials";
import { getSessionUser, requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import type { Json } from "@/lib/supabase/database.types";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  fieldErrorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import {
  completeStageSchema,
  phraseSchema,
  reassignSchema,
  takeOverSchema,
  TO_QUEUE,
  type CompletedStage,
} from "./schemas";

// A stage is taken, completed, handed over, taken over and reassigned only through
// database functions (BUILD_PHASES 4.1, 4.3). Each checks who is calling and in what state
// the stage is, makes the change, and writes the history, the assignment record and the
// notification in one transaction. Nothing here writes to `job_stages`.
//
// Quick phrases are a plain list the owner writes directly, like work types.

/**
 * "Preuzmi" (SRS 7.2). The database gives the stage to whoever asks first; whoever asks
 * second is told who has it (BUILD_PHASES 4.3).
 */
export async function takeStageAction(stageId: string): Promise<FormState> {
  await requireAnyRole("owner", "employee");
  // The owner works as well (2027-01-01): a free stage is the owner's to take too.
  if (!isUuid(stageId)) return errorState(t("errors.stageNotFound"));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("take_stage", { p_stage_id: stageId });
  // The lists are read again either way: the stage is no longer free.
  refresh();
  if (error) return errorState(databaseErrorMessage(error));

  const result = data[0];
  if (!result?.taken) {
    return errorState(
      result?.assignee_name
        ? t("production.take.lost", { name: result.assignee_name })
        : t("production.take.lostUnknown"),
    );
  }
  return successState(t("production.take.done"));
}

/** An employee takes a stage a colleague is working on, and says why (SRS 7.5). */
export async function takeOverStageAction(
  stageId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("employee");
  const values = formValues(formData);
  if (!isUuid(stageId)) return errorState(t("errors.stageNotFound"), values);
  const parsed = takeOverSchema.safeParse({ reason: text(formData, "reason") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("take_over_stage", {
    p_stage_id: stageId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("production.takeOver.done"));
}

/**
 * "Završi fazu" (SRS 7.3, 7.4, 12.3): the note, the materials the stage used (or the
 * explicit "none"), and what happens to the next stage. The database saves all of it in
 * one step or nothing at all. The form sends a key with it; the same key arriving twice
 * completes the stage once and takes the materials from stock once.
 */
export async function completeStageAction(
  jobId: string,
  stageId: string,
  _previous: FormState<CompletedStage>,
  formData: FormData,
): Promise<FormState<CompletedStage>> {
  await requireAnyRole("owner", "employee");
  const values = formValues(formData);
  if (!isUuid(jobId) || !isUuid(stageId)) return errorState(t("errors.stageNotFound"), values);
  const parsed = completeStageSchema.safeParse({
    note: text(formData, "note"),
    requestId: text(formData, "requestId"),
    handover: text(formData, "handover") || "queue",
    nextAssigneeId: text(formData, "nextAssigneeId"),
    stageKind: text(formData, "stageKind"),
    stageKindAsked: text(formData, "stageKindAsked") === "on",
  });
  const materials = checkStageMaterials(readStageMaterials(text(formData, MATERIALS_FIELD)));
  if (!parsed.success) {
    const invalid = invalidState<CompletedStage>(parsed.error, values);
    return materials.ok
      ? invalid
      : { ...invalid, fieldErrors: { ...invalid.fieldErrors, ...materials.errors } };
  }
  if (!materials.ok) {
    return {
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: materials.errors,
      values,
    };
  }
  const { note, requestId, handover, nextAssigneeId, stageKind } = parsed.data;

  // "Nastavljam ja": the next stage goes to the person who is signed in, whoever the form
  // names.
  const user = handover === "self" ? await getSessionUser() : null;
  const nextAssignee = handover === "person" ? nextAssigneeId : (user?.id ?? undefined);

  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_stage", {
    p_stage_id: stageId,
    p_note: note,
    p_request_id: requestId,
    p_next_assignee_id: nextAssignee,
    // Quantities as the exact text that was typed, never as floats.
    p_materials: materials.list as unknown as Json,
    // The kind the stage was for; left out for the whole job, and for a job of one kind.
    p_work_type_id: isUuid(stageKind) ? stageKind : undefined,
  });
  if (error) {
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  // Only to choose the sentence. An employee no longer sees a job that is done, so for
  // them "not there" means the same.
  const job = await supabase.from("jobs").select("status").eq("id", jobId).maybeSingle();
  const jobDone = !job.error && (job.data === null || job.data.status === "done");

  refresh();
  return successState(jobDone ? t("production.complete.jobDone") : t("production.complete.done"), {
    jobDone,
  });
}

/**
 * The owner gives a stage to an employee, moves it to another one, or puts it back among
 * the free ones (SRS 7.5, 7.6). Taking a stage from somebody needs a reason; the database
 * asks for it.
 */
export async function reassignStageAction(
  stageId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(stageId)) return errorState(t("errors.stageNotFound"), values);
  const parsed = reassignSchema.safeParse({
    assigneeId: text(formData, "assigneeId"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const { assigneeId, reason } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("reassign_stage", {
    p_stage_id: stageId,
    p_assignee_id: assigneeId === TO_QUEUE ? undefined : assigneeId,
    p_reason: reason ?? undefined,
  });
  if (error) {
    if (error.message === "reason_required") {
      return fieldErrorState("reason", t("errors.reasonRequired"), values);
    }
    refresh();
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(
    assigneeId === TO_QUEUE ? t("production.assign.released") : t("production.assign.done"),
  );
}

export async function createPhraseAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = phraseSchema.safeParse({ body: text(formData, "body") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.from("note_phrases").insert({ body: parsed.data.body });
  // 23505: the unique index on the text, whatever its capitals.
  if (error?.code === "23505") {
    return fieldErrorState("body", t("production.phrases.taken"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("production.phrases.created"));
}

export async function updatePhraseAction(
  phraseId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(phraseId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = phraseSchema.safeParse({ body: text(formData, "body") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("note_phrases")
    .update({ body: parsed.data.body })
    .eq("id", phraseId)
    .select("id");
  if (error?.code === "23505") {
    return fieldErrorState("body", t("production.phrases.taken"), values);
  }
  if (error) return errorState(databaseErrorMessage(error), values);
  if (data.length === 0) return errorState(t("errors.notFoundRecord"), values);

  refresh();
  return successState(t("production.phrases.saved"));
}

/** A phrase that is no longer wanted is taken out of use, never deleted. */
export async function setPhraseActiveAction(phraseId: string, active: boolean): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(phraseId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("note_phrases")
    .update({ is_active: active })
    .eq("id", phraseId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("errors.notFoundRecord"));

  refresh();
  return successState();
}
