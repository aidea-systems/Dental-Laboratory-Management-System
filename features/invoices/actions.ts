"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { baseName } from "@/features/files/rules";
import { requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { numericParam } from "@/lib/supabase/numeric";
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
import { invoiceFileProblem } from "./rules";
import {
  invoiceCorrectionSchema,
  newInvoiceSchema,
  type InvoiceAmounts,
  type InvoiceDetails,
  type InvoiceLink,
  type StartedInvoice,
} from "./schemas";

// Invoices in their demo version (D27): the owner uploads the PDF of an invoice that
// exists, with its data; the accountant lists and downloads. Everything that writes is the
// owner's. The one action the accountant shares is the download.
//
// The PDF goes the way of every file (BUILD_PHASES 4.7): `startInvoiceAction` records what
// is about to arrive, the browser sends the bytes straight to Storage, `finishInvoiceAction`
// confirms. An invoice is listed only after the third step.

/** How long a download link works: long enough for the browser to start the download. */
const DOWNLOAD_SECONDS = 60;

/** The most invoices one request for amounts covers: a page of the list. */
const MAX_AMOUNTS = 100;

function invoiceFields(formData: FormData) {
  return {
    number: text(formData, "number"),
    issueDate: text(formData, "issueDate"),
    dueDate: text(formData, "dueDate"),
    amount: text(formData, "amount"),
    note: text(formData, "note"),
  };
}

/** Step 1: check the data and record the invoice that is about to arrive. */
export async function startInvoiceAction(
  file: { name: string; size: number; mimeType: string },
  formData: FormData,
): Promise<FormState<StartedInvoice>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = newInvoiceSchema.safeParse({
    clinicId: text(formData, "clinicId"),
    ...invoiceFields(formData),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const name = baseName(String(file?.name ?? ""));
  const size = Number(file?.size);
  const problem = invoiceFileProblem({ name, size: Number.isFinite(size) ? size : 0 });
  if (problem) return errorState(t(`invoices.file.problems.${problem}`), values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_invoice", {
      p_clinic_id: parsed.data.clinicId,
      p_number: parsed.data.number,
      p_issue_date: parsed.data.issueDate,
      p_amount: numericParam(parsed.data.amount),
      p_original_name: name,
      p_size_bytes: size,
      p_due_date: parsed.data.dueDate ?? undefined,
      p_note: parsed.data.note ?? undefined,
      p_mime_type: String(file.mimeType ?? "").slice(0, 200) || undefined,
    })
    .single();
  if (error) {
    if (error.message === "invoice_number_taken") {
      return fieldErrorState("number", t("invoices.errors.numberTaken"), values);
    }
    return errorState(databaseErrorMessage(error), values);
  }

  return successState(undefined, {
    invoiceId: data.invoice_id,
    bucket: data.bucket_name,
    path: data.object_path,
  });
}

/** Step 3: the PDF has arrived, list the invoice. */
export async function finishInvoiceAction(invoiceId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_invoice", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t("invoices.upload.done"));
}

/** The upload failed or was given up: forget the invoice that never arrived. */
export async function cancelInvoiceAction(invoiceId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_invoice", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error));
  return successState();
}

/** The owner corrects what was typed beside the PDF. The PDF and the clinic stay. */
export async function updateInvoiceAction(
  invoiceId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"), values);
  const parsed = invoiceCorrectionSchema.safeParse(invoiceFields(formData));
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_invoice", {
    p_invoice_id: invoiceId,
    p_number: parsed.data.number,
    p_issue_date: parsed.data.issueDate,
    p_amount: numericParam(parsed.data.amount),
    p_due_date: parsed.data.dueDate ?? undefined,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) {
    if (error.message === "invoice_number_taken") {
      return fieldErrorState("number", t("invoices.errors.numberTaken"), values);
    }
    return errorState(databaseErrorMessage(error), values);
  }

  refresh();
  return successState(t("invoices.edit.saved"));
}

/**
 * The amounts of the invoices on the owner's screen. They are not part of the page as it
 * loads (BUILD_PHASES 3.4): the owner asks for them with a button.
 */
export async function getInvoiceAmountsAction(
  invoiceIds: string[],
): Promise<FormState<InvoiceAmounts>> {
  await requireRole("owner");
  const ids = Array.isArray(invoiceIds) ? invoiceIds.filter(isUuid).slice(0, MAX_AMOUNTS) : [];
  if (ids.length === 0) return successState(undefined, { amounts: {} });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("id, amount")
    .in("id", ids)
    .eq("status", "ready");
  if (error) return errorState(databaseErrorMessage(error));

  return successState(undefined, {
    amounts: Object.fromEntries(data.map((row) => [row.id, String(row.amount)])),
  });
}

/** What the form of a correction starts with, read when the owner opens it. */
export async function getInvoiceDetailsAction(
  invoiceId: string,
): Promise<FormState<InvoiceDetails>> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("number, issue_date, due_date, amount, note")
    .eq("id", invoiceId)
    .eq("status", "ready")
    .maybeSingle();
  if (error) return errorState(databaseErrorMessage(error));
  if (!data) return errorState(t("invoices.errors.notFound"));

  return successState(undefined, {
    number: data.number,
    issueDate: data.issue_date,
    dueDate: data.due_date,
    amount: String(data.amount),
    note: data.note ?? "",
  });
}

/**
 * A link to an invoice's PDF, valid for a minute. The read goes through the reader's own
 * permissions: the owner, or the accountant for an invoice that has arrived.
 */
export async function getInvoiceUrlAction(invoiceId: string): Promise<FormState<InvoiceLink>> {
  await requireAnyRole("owner", "accountant");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const invoice = await supabase
    .from("invoices")
    .select("bucket, storage_path, original_name")
    .eq("id", invoiceId)
    .eq("status", "ready")
    .maybeSingle();
  if (invoice.error) return errorState(databaseErrorMessage(invoice.error));
  if (!invoice.data) return errorState(t("invoices.errors.notFound"));

  const link = await supabase.storage
    .from(invoice.data.bucket)
    .createSignedUrl(invoice.data.storage_path, DOWNLOAD_SECONDS, {
      download: invoice.data.original_name,
    });
  if (link.error) {
    console.error("Could not make a download link:", link.error.message);
    return errorState(t("files.errors.downloadFailed"));
  }

  return successState(undefined, { url: link.data.signedUrl });
}
