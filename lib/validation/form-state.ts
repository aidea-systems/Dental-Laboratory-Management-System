import type { z } from "zod";
import { t } from "@/lib/i18n";

/**
 * What a Server Action hands back to its form (used with React's `useActionState`).
 * `values` lets the form keep what the person typed when it is shown again with errors.
 */
export interface FormState<Data = undefined> {
  status: "idle" | "error" | "success";
  /** One plain sentence: what happened and what to do. */
  message?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  data?: Data;
}

export const idleState: FormState<never> = { status: "idle" };

export function errorState<Data = undefined>(
  message: string,
  values?: Record<string, string>,
): FormState<Data> {
  return { status: "error", message, values };
}

export function successState<Data = undefined>(message?: string, data?: Data): FormState<Data> {
  return { status: "success", message, data };
}

/** The first problem of each field, keyed by field name. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "");
    if (field && !(field in result)) result[field] = issue.message;
  }
  return result;
}

export function invalidState<Data = undefined>(
  error: z.ZodError,
  values?: Record<string, string>,
): FormState<Data> {
  return {
    status: "error",
    message: t("errors.formInvalid"),
    fieldErrors: fieldErrors(error),
    values,
  };
}

/** A problem that belongs to one field, found after validation (a name that is taken). */
export function fieldErrorState<Data = undefined>(
  field: string,
  message: string,
  values?: Record<string, string>,
): FormState<Data> {
  return {
    status: "error",
    message: t("errors.formInvalid"),
    fieldErrors: { [field]: message },
    values,
  };
}

/** Every text field of a form, without passwords: safe to send back for re-display. */
export function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    if (name.startsWith("$") || name.toLowerCase().includes("password")) continue;
    values[name] = value;
  }
  return values;
}
