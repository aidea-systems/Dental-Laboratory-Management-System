"use server";

import { requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Json } from "@/lib/supabase/database.types";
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
  clinicsBook,
  EXPORT_ROW_LIMIT,
  financeBook,
  jobBundles,
  jobsBook,
  materialsBook,
  type BookResult,
  type BundleResult,
} from "./queries";
import {
  bundleExportSchema,
  financeExportSchema,
  jobsExportSchema,
  materialsExportSchema,
} from "./schemas";
import type { ExportBook } from "./xlsx";

// The owner's exports (BUILD_PHASES Phase 10, SRS 23.2). An action reads the rows with
// the owner's own session and hands them to the browser, which makes the file. No file
// of a job passes through here: the archive of a job gets short-lived links, and the
// browser downloads the files itself.
//
// Every export is written to the audit log before anything is handed over: who, when,
// which kind, which filters, how many rows. Never a value of the data.

/** Writes the trace of an export; false when it could not be written. */
async function trace(kind: string, details: Json): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("record_export", { p_kind: kind, p_details: details });
    return !error;
  } catch {
    return false;
  }
}

/** Reads a book, leaves the trace, and answers the form. */
async function hand(
  kind: string,
  details: Record<string, Json>,
  values: Record<string, string>,
  read: () => Promise<BookResult>,
): Promise<FormState<ExportBook>> {
  let result: BookResult;
  try {
    result = await read();
  } catch {
    return errorState(t("exports.failed"), values);
  }
  if (result.count === 0) return errorState(t("exports.empty"), values);
  if (!(await trace(kind, { ...details, rows: result.count }))) {
    return errorState(t("exports.failed"), values);
  }
  return {
    ...successState(
      result.cut ? t("exports.cut", { count: EXPORT_ROW_LIMIT }) : undefined,
      result.book,
    ),
    values,
  };
}

export async function exportJobsAction(
  _previous: FormState<ExportBook>,
  formData: FormData,
): Promise<FormState<ExportBook>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = jobsExportSchema.safeParse({
    scope: text(formData, "scope"),
    clinicId: text(formData, "clinicId"),
    patient: text(formData, "patient"),
    from: text(formData, "from"),
    to: text(formData, "to"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const filter = parsed.data;
  return hand(
    "jobs",
    {
      scope: filter.scope,
      from: filter.from,
      to: filter.to,
      clinic: filter.clinicId,
      patient: filter.patient,
    },
    values,
    () => jobsBook(filter, todayInZagreb()),
  );
}

export async function exportMaterialsAction(
  _previous: FormState<ExportBook>,
  formData: FormData,
): Promise<FormState<ExportBook>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = materialsExportSchema.safeParse({
    prices: text(formData, "prices"),
    from: text(formData, "from"),
    to: text(formData, "to"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const filter = parsed.data;
  return hand(
    "materials",
    { from: filter.from, to: filter.to, prices: filter.prices },
    values,
    () => materialsBook(filter, todayInZagreb()),
  );
}

export async function exportClinicsAction(
  _previous: FormState<ExportBook>,
  formData: FormData,
): Promise<FormState<ExportBook>> {
  await requireRole("owner");
  return hand("clinics", {}, formValues(formData), () => clinicsBook(todayInZagreb()));
}

export async function exportFinanceAction(
  _previous: FormState<ExportBook>,
  formData: FormData,
): Promise<FormState<ExportBook>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = financeExportSchema.safeParse({
    from: text(formData, "from"),
    to: text(formData, "to"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const filter = parsed.data;
  return hand("finance", { from: filter.from, to: filter.to }, values, () =>
    financeBook(filter, todayInZagreb()),
  );
}

/**
 * The documentation of the named jobs: for each, its workbook and a short-lived link to
 * every file. Nothing is handed over when one of the numbers names no job.
 */
export async function exportJobBundleAction(
  _previous: FormState<BundleResult>,
  formData: FormData,
): Promise<FormState<BundleResult>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = bundleExportSchema.safeParse({ numbers: text(formData, "numbers") });
  if (!parsed.success) return invalidState(parsed.error, values);

  let result: BundleResult;
  try {
    result = await jobBundles(parsed.data.numbers);
  } catch {
    return errorState(t("exports.failed"), values);
  }
  if (result.missing.length > 0) {
    return {
      ...errorState<BundleResult>(t("errors.formInvalid"), values),
      fieldErrors: {
        numbers: t("exports.bundle.notFound", { numbers: result.missing.join(", ") }),
      },
    };
  }
  const files = result.jobs.reduce((sum, job) => sum + job.files.length, 0);
  const traced = await trace("job_bundle", {
    jobs: result.jobs.map((job) => job.folder),
    files,
  });
  if (!traced) return errorState(t("exports.failed"), values);
  return { ...successState(undefined, result), values };
}
