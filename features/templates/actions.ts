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
  fieldErrors,
  fieldErrorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { duplicateTemplateSchema, templateSchema, type SavedTemplate } from "./schemas";
import { parseStageList } from "./stage-list";

// A template and its stages are saved as a whole by one database function, which also
// checks that the caller is the owner. Jobs made from a template earlier are not touched:
// they hold their own copies of the stages.

function saveError(
  error: { code?: string | null; message?: string | null },
  values: Record<string, string>,
): FormState<SavedTemplate> {
  if (error.message === "name_taken") {
    return fieldErrorState("name", t("templates.nameTaken"), values);
  }
  return errorState(databaseErrorMessage(error), values);
}

/** Creates a template (`templateId` null) or replaces an existing one, stages included. */
export async function saveTemplateAction(
  templateId: string | null,
  _previous: FormState<SavedTemplate>,
  formData: FormData,
): Promise<FormState<SavedTemplate>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (templateId !== null && !isUuid(templateId)) {
    return errorState(t("errors.notFoundRecord"), values);
  }

  const parsed = templateSchema.safeParse({
    name: text(formData, "name"),
    description: text(formData, "description"),
  });
  const stages = parseStageList(text(formData, "stages"), 1);
  if (!parsed.success || !stages.ok) {
    return {
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: {
        ...(parsed.success ? {} : fieldErrors(parsed.error)),
        ...(stages.ok ? {} : { stages: stages.message }),
      },
      values,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_template", {
    p_template_id: templateId ?? undefined,
    p_name: parsed.data.name,
    p_description: parsed.data.description ?? undefined,
    p_stages: stages.stages,
  });
  if (error) return saveError(error, values);

  refresh();
  return successState(templateId ? t("templates.saved") : t("templates.created"), { id: data });
}

/** A new template with the same stages under another name. */
export async function duplicateTemplateAction(
  templateId: string,
  _previous: FormState<SavedTemplate>,
  formData: FormData,
): Promise<FormState<SavedTemplate>> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(templateId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = duplicateTemplateSchema.safeParse({ name: text(formData, "name") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("duplicate_template", {
    p_template_id: templateId,
    p_name: parsed.data.name,
  });
  if (error) return saveError(error, values);

  refresh();
  return successState(t("templates.duplicated"), { id: data });
}

/** A deactivated template is no longer offered for new jobs. It is never deleted. */
export async function setTemplateActiveAction(
  templateId: string,
  active: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(templateId)) return errorState(t("errors.notFoundRecord"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("production_templates")
    .update({ is_active: active })
    .eq("id", templateId)
    .select("id");
  if (error) return errorState(databaseErrorMessage(error));
  if (data.length === 0) return errorState(t("errors.notFoundRecord"));

  refresh();
  return successState();
}
