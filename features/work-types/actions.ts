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
import { isUuid } from "@/features/clinics/queries";
import { workTypeSchema } from "./schemas";

// Work types are a plain list, written directly by the owner (the database allows the name
// and the active switch, for the owner only, and logs every change). They are never
// deleted: a job keeps pointing at its work type.

/** 23505: the unique index on the name, whatever its capitals. */
function saveError(
  error: { code?: string | null; message?: string | null },
  values: Record<string, string>,
): FormState {
  if (error.code === "23505") return fieldErrorState("name", t("workTypes.nameTaken"), values);
  return errorState(databaseErrorMessage(error), values);
}

export async function createWorkTypeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = workTypeSchema.safeParse({ name: text(formData, "name") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.from("work_types").insert({ name: parsed.data.name });
  if (error) return saveError(error, values);

  refresh();
  return successState(t("workTypes.created"));
}

export async function renameWorkTypeAction(
  workTypeId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(workTypeId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = workTypeSchema.safeParse({ name: text(formData, "name") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_types")
    .update({ name: parsed.data.name })
    .eq("id", workTypeId)
    .select("id");
  if (error) return saveError(error, values);
  if (data.length === 0) return errorState(t("errors.notFoundRecord"), values);

  refresh();
  return successState(t("workTypes.saved"));
}

export async function setWorkTypeActiveAction(
  workTypeId: string,
  active: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(workTypeId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_types")
    .update({ is_active: active })
    .eq("id", workTypeId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("errors.notFoundRecord"));

  refresh();
  return successState();
}
