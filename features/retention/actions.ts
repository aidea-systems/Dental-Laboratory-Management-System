"use server";

import { refresh } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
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
import { deletionSchema, isRetentionCategory, retentionPeriodSchema } from "./schemas";

// Retention (BUILD_PHASES Phase 10): a period per category, and deletion after it, one job
// at a time, confirmed by typing the job's number. The database decides everything again:
// the owner, a period that was entered, a job whose period has passed, the number typed.

/** Storage removes at most this many objects in one request (Supabase documentation). */
const REMOVE_AT_ONCE = 1000;

/** The period of one category, in years. An empty field means "no period". */
export async function setRetentionPeriodAction(
  category: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isRetentionCategory(category)) return errorState(t("errors.generic"), values);
  const parsed = retentionPeriodSchema.safeParse({ years: text(formData, "years") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_retention_period", {
    p_category: category,
    p_years: parsed.data.years ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("retention.saved"));
}

/** Deletes the patient's name, reference and case description of one job. */
export async function deleteExpiredPatientDataAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = deletionSchema.safeParse({ jobId, confirm: text(formData, "confirm") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_expired_patient_data", {
    p_job_id: parsed.data.jobId,
    p_confirm: parsed.data.confirm,
  });
  if (error) {
    return error.message === "confirmation_mismatch"
      ? fieldErrorState("confirm", t("retention.errors.mismatch"), values)
      : errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(
    t("retention.delete.patient_data.done", { number: parsed.data.confirm.toUpperCase() }),
  );
}

/**
 * Deletes the files of one job: the database hides the records and takes their names,
 * and answers with the objects whose bytes are then removed from Storage, with the
 * owner's own session. Storage lets an object go only when its record says "deleted".
 */
export async function deleteExpiredJobFilesAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = deletionSchema.safeParse({ jobId, confirm: text(formData, "confirm") });
  if (!parsed.success) return invalidState(parsed.error, values);
  const request = { p_job_id: parsed.data.jobId, p_confirm: parsed.data.confirm };

  const supabase = await createClient();
  const marked = await supabase.rpc("delete_expired_job_files", request);
  if (marked.error) {
    return marked.error.message === "confirmation_mismatch"
      ? fieldErrorState("confirm", t("retention.errors.mismatch"), values)
      : errorState(databaseErrorMessage(marked.error), values);
  }

  const byBucket = new Map<string, string[]>();
  for (const row of marked.data) {
    byBucket.set(row.bucket, [...(byBucket.get(row.bucket) ?? []), row.object_path]);
  }
  for (const [bucket, paths] of byBucket) {
    for (let from = 0; from < paths.length; from += REMOVE_AT_ONCE) {
      // A failure is seen below, where the database is asked what is still stored.
      await supabase.storage.from(bucket).remove(paths.slice(from, from + REMOVE_AT_ONCE));
    }
  }

  // The job stays on the list until nothing of it is stored any more.
  const left = await supabase.rpc("delete_expired_job_files", request);
  refresh();
  if (left.error || left.data.length > 0) {
    return errorState(t("retention.delete.leftover"), values);
  }
  return successState(
    t("retention.delete.job_files.done", { number: parsed.data.confirm.toUpperCase() }),
  );
}
