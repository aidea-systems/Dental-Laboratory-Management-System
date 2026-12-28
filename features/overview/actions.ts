"use server";

import { refresh } from "next/cache";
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
import { warningDaysSchema, type DeadlineCheck } from "./schemas";

/**
 * The daily deadline check (SRS 15.4), run when the owner opens the application. The
 * database decides what is new: a job is told about once when its deadline is near and
 * once when it has passed, however often this runs. The page is read again only when
 * there is something new to show.
 */
export async function runDeadlineCheckAction(): Promise<FormState<DeadlineCheck>> {
  await requireRole("owner");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("run_deadline_check");
  if (error) return errorState(databaseErrorMessage(error));
  if (data > 0) refresh();
  return successState(undefined, { fresh: data });
}

/** How many days before a deadline the owner is warned. */
export async function setWarningDaysAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = warningDaysSchema.safeParse({ days: text(formData, "days") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_deadline_warning_days", { p_days: parsed.data.days });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("overview.settings.saved"));
}
