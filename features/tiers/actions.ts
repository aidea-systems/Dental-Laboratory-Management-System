"use server";

import { refresh } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { isUuid } from "@/features/clinics/queries";

// The two steps the owner of a free laboratory takes on a job (the four statuses,
// `status.ts`). Whether the laboratory is a free one is the database's to say: for a full
// laboratory `start_work` answers `free_tier_only`.

/** "Započni rad": the job's one step becomes its owner's. */
export async function startWorkAction(jobId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("start_work", { p_job_id: jobId });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("simpleWork.started"));
}

/**
 * "Završi rad": the step is completed as every owner completes a stage, with a fixed
 * note and no material (a free laboratory keeps none), and the job is done.
 */
export async function finishWorkAction(jobId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const step = await supabase
    .from("job_stages")
    .select("id")
    .eq("job_id", jobId)
    .eq("kind", "production")
    .in("status", ["available", "in_progress"])
    .order("round", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (step.error) return errorState(databaseErrorMessage(step.error));
  if (!step.data) {
    refresh();
    return errorState(t("simpleWork.nothingToFinish"));
  }

  const { error } = await supabase.rpc("complete_stage", {
    p_stage_id: step.data.id,
    p_note: t("simpleWork.finishNote"),
    // One press is one request: a step is completed once whatever is sent twice.
    p_request_id: crypto.randomUUID(),
    p_materials: [],
  });
  refresh();
  if (error) return errorState(databaseErrorMessage(error));
  return successState(t("simpleWork.finished"));
}
