"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { baseName } from "@/features/files/rules";
import { getClinicFinance } from "@/features/finance/queries";
import { getSessionUser, requireAnyRole, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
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
import { parseInvoiceFilters } from "./filters";
import { getInvoiceSettings, listInvoiceFiles } from "./queries";
import { invoiceFileProblem } from "./rules";
import {
  invoiceCorrectionSchema,
  invoiceSettingsSchema,
  madeInvoiceSchema,
  newInvoiceSchema,
  readClinicOrder,
  readInvoiceDocument,
  readJobIds,
  voidInvoiceSchema,
  type InvoiceAmounts,
  type InvoiceDetails,
  type ClinicOrder,
  type InvoiceDocument,
  type InvoiceFileList,
  type InvoiceLines,
  type InvoiceLink,
  type InvoicePayment,
  type InvoiceableJobs,
  type InvoicePaymentState,
  type StartedInvoice,
} from "./schemas";

// Invoices in their demo version (D27): the owner uploads the PDF of an invoice that
// exists, with its data; the accountant lists and downloads. Everything that writes is the
// owner's. The one action the accountant shares is the download.
//
// The PDF goes the way of every file (BUILD_PHASES 4.7): `startInvoiceAction` records what
// is about to arrive, the browser sends the bytes straight to Storage, `finishInvoiceAction`
// confirms. An invoice is listed only after the third step.
//
// Phase 12: the owner also makes an invoice here, from finished jobs. The database gives
// it its number and keeps what it says; the browser draws the PDF from exactly that and
// sends it the same way. Nothing is fiscalised and nothing is sent anywhere (the owner's
// decision of 2026-12-28): the accountant enters the invoice in a program of their own.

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
  if (ids.length === 0) return successState(undefined, { amounts: {}, states: {} });

  const supabase = await createClient();
  const [invoices, paid] = await Promise.all([
    supabase.from("invoices").select("id, amount").in("id", ids),
    supabase.rpc("invoice_payment_states", { p_invoice_ids: ids }),
  ]);
  if (invoices.error) return errorState(databaseErrorMessage(invoices.error));
  if (paid.error) return errorState(databaseErrorMessage(paid.error));

  const states: Record<string, InvoicePaymentState> = {};
  for (const row of paid.data) {
    states[row.invoice_id] = {
      paid: String(row.paid),
      outstanding: String(row.outstanding),
      status:
        row.payment_status === "paid" || row.payment_status === "partial"
          ? row.payment_status
          : "unpaid",
      overdue: row.overdue,
    };
  }
  return successState(undefined, {
    amounts: Object.fromEntries(invoices.data.map((row) => [row.id, String(row.amount)])),
    states,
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

/** `2027-01-30` and 15 give `2027-02-14`. */
function daysAfter(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const moved = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (date ?? 1) + days));
  return moved.toISOString().slice(0, 10);
}

/**
 * The jobs of a clinic that can go on an invoice: finished, with a price, on no invoice.
 * Their prices come only when the owner asks ("Prikaži poslove za račun").
 */
export async function openInvoiceableJobsAction(
  clinicId: string,
): Promise<FormState<InvoiceableJobs>> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("invoices.errors.clinicRequired"));

  const supabase = await createClient();
  const [jobs, settings] = await Promise.all([
    supabase.rpc("invoiceable_jobs", { p_clinic_id: clinicId }),
    getInvoiceSettings(),
  ]);
  if (jobs.error) return errorState(databaseErrorMessage(jobs.error));

  const today = todayInZagreb();
  return successState(undefined, {
    jobs: jobs.data.map((row) => ({
      id: row.job_id,
      number: row.job_number,
      workType: row.work_type,
      dentistName: row.dentist_name,
      price: String(row.price),
      patient: row.patient_name || row.patient_reference || null,
      patientKey: row.patient_key ?? null,
    })),
    suggestedDueDate: settings.paymentDays === null ? null : daysAfter(today, settings.paymentDays),
    today,
  });
}

async function readDocument(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invoiceId: string,
): Promise<FormState<InvoiceDocument>> {
  const { data, error } = await supabase.rpc("invoice_document", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error));
  const document = readInvoiceDocument(data);
  return document ? successState(undefined, document) : errorState(t("invoices.errors.notFound"));
}

/**
 * "Izradi račun": the invoice gets its number and keeps what it says. What comes back is
 * everything its PDF is drawn from; the browser draws it, sends it and then calls
 * `finishInvoiceAction`. The same request key twice makes one invoice.
 */
export async function createInvoiceAction(formData: FormData): Promise<FormState<InvoiceDocument>> {
  await requireRole("owner");
  const parsed = madeInvoiceSchema.safeParse({
    kind: text(formData, "kind"),
    clinicId: text(formData, "clinicId"),
    requestKey: text(formData, "requestKey"),
    dueDate: text(formData, "dueDate"),
    deliveryDate: text(formData, "deliveryDate"),
    note: text(formData, "note"),
  });
  if (!parsed.success) return invalidState(parsed.error);
  const jobIds = readJobIds(text(formData, "jobs"));
  if (!jobIds) return errorState(t("invoices.errors.jobsInvalid"));
  if (jobIds.length === 0) return errorState(t("invoices.make.noJobsChosen"));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invoice", {
    p_clinic_id: parsed.data.clinicId,
    p_job_ids: jobIds,
    p_request_key: parsed.data.requestKey,
    p_due_date: parsed.data.dueDate ?? undefined,
    p_delivery_date: parsed.data.deliveryDate ?? undefined,
    p_note: parsed.data.note ?? undefined,
    p_kind: parsed.data.kind,
  });
  if (error) return errorState(databaseErrorMessage(error));

  return readDocument(supabase, data);
}

/** What a made invoice says, to draw its PDF again ("Dovrši"). */
export async function getInvoiceDocumentAction(
  invoiceId: string,
): Promise<FormState<InvoiceDocument>> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));
  return readDocument(await createClient(), invoiceId);
}

/**
 * "Storniraj": the invoice stays in every list, marked, and its jobs can go on a new
 * one. It cannot be undone.
 */
export async function voidInvoiceAction(
  invoiceId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"), values);
  const parsed = voidInvoiceSchema.safeParse({ reason: text(formData, "reason") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_invoice", {
    p_invoice_id: invoiceId,
    p_reason: parsed.data.reason,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("invoices.void.done"));
}

/** The laboratory as an invoice names it, the suggested day of payment, the number's shape. */
export async function saveInvoiceSettingsAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = invoiceSettingsSchema.safeParse({
    name: text(formData, "name"),
    address: text(formData, "address"),
    oib: text(formData, "oib"),
    iban: text(formData, "iban"),
    contact: text(formData, "contact"),
    footer: text(formData, "footer"),
    paymentDays: text(formData, "paymentDays"),
    numberFormat: text(formData, "numberFormat"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_invoice_settings", {
    p_issuer_name: parsed.data.name,
    p_issuer_address: parsed.data.address,
    p_issuer_oib: parsed.data.oib,
    p_issuer_iban: parsed.data.iban ?? undefined,
    p_issuer_contact: parsed.data.contact ?? undefined,
    p_footer_note: parsed.data.footer ?? undefined,
    p_payment_days: parsed.data.paymentDays ?? undefined,
    p_number_format: parsed.data.numberFormat,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("invoices.settings.saved"), undefined);
}

/** Whether the dentists of a clinic see the invoices issued to it. */
export async function setClinicInvoiceSharingAction(
  clinicId: string,
  shared: boolean,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("invoices.errors.clinicRequired"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_clinic_invoice_sharing", {
    p_clinic_id: clinicId,
    p_shared: shared === true,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t(shared === true ? "invoices.sharing.on" : "invoices.sharing.off"));
}

/**
 * Every invoice of the list as it is filtered, for "Preuzmi sve s popisa": the data for
 * the list in Excel and the name of each PDF. The PDFs are then asked for one by one
 * (`getInvoiceUrlAction`), so each read passes the reader's own permissions.
 */
export async function listInvoiceFilesAction(query: string): Promise<FormState<InvoiceFileList>> {
  await requireAnyRole("owner", "accountant");
  // The same read as the check above, shared within the request.
  const user = await getSessionUser();
  const params = Object.fromEntries(new URLSearchParams(String(query ?? "").slice(0, 500)));
  const files = await listInvoiceFiles(
    parseInvoiceFilters(params),
    user?.role === "owner" ? "owner" : "accountant",
  );
  return successState(undefined, files);
}

/**
 * A link to an invoice of the dentist's own clinic, valid for a minute. The database
 * answers only when the laboratory shows invoices to that clinic.
 */
export async function getClinicInvoiceUrlAction(
  invoiceId: string,
): Promise<FormState<InvoiceLink>> {
  await requireRole("dentist");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const file = await supabase.rpc("clinic_invoice_file", { p_invoice_id: invoiceId }).maybeSingle();
  if (file.error) return errorState(databaseErrorMessage(file.error));
  if (!file.data) return errorState(t("invoices.errors.notFound"));

  const link = await supabase.storage
    .from(file.data.bucket_name)
    .createSignedUrl(file.data.object_path, DOWNLOAD_SECONDS, { download: file.data.file_name });
  if (link.error) {
    console.error("Could not make a download link:", link.error.message);
    return errorState(t("files.errors.downloadFailed"));
  }
  return successState(undefined, { url: link.data.signedUrl });
}

async function readOrder(invoiceId: string): Promise<FormState<ClinicOrder>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clinic_order_document", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error));
  const order = readClinicOrder(data);
  if (!order) return errorState(t("invoices.order.notFound"));
  return successState(undefined, order);
}

/**
 * "Kreiraj narudžbenicu": the clinic's purchase order for an invoice of its own, made
 * once (a second press gives the one that exists). Answers with what its PDF is drawn
 * from; the dentist's browser draws it.
 */
export async function createClinicOrderAction(invoiceId: string): Promise<FormState<ClinicOrder>> {
  await requireRole("dentist");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_clinic_order", { p_invoice_id: invoiceId });
  if (error) return errorState(databaseErrorMessage(error));
  refresh();
  return readOrder(invoiceId);
}

/** "Preuzmi narudžbenicu": the order that was made, to be drawn again. */
export async function getClinicOrderAction(invoiceId: string): Promise<FormState<ClinicOrder>> {
  await requireRole("dentist");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));
  return readOrder(invoiceId);
}

/**
 * "Upiši uplatu" on a made invoice or a record of cash: the jobs on it that are still
 * owed, for the form of a payment. The payment itself is recorded as every other one
 * (`recordPaymentAction`): for the clinic, shared out over these jobs.
 */
export async function openInvoicePaymentAction(
  invoiceId: string,
): Promise<FormState<InvoicePayment>> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const [invoice, items] = await Promise.all([
    supabase
      .from("invoices")
      .select("clinic_id, number, kind, source, status, voided_at")
      .eq("id", invoiceId)
      .maybeSingle(),
    supabase.from("invoice_items").select("job_id").eq("invoice_id", invoiceId),
  ]);
  if (invoice.error) return errorState(databaseErrorMessage(invoice.error));
  if (items.error) return errorState(databaseErrorMessage(items.error));
  const found = invoice.data;
  if (!found || found.source !== "created" || found.status !== "ready" || found.voided_at) {
    return errorState(t("invoices.errors.notFound"));
  }

  try {
    const finance = await getClinicFinance(found.clinic_id);
    if (!finance) return errorState(t("invoices.errors.notFound"));
    const onInvoice = new Set(items.data.map((item) => item.job_id));
    return successState(undefined, {
      clinicId: found.clinic_id,
      number: found.number,
      kind: found.kind === "cash" ? "cash" : "r1",
      today: finance.today,
      jobs: finance.openJobs.filter((job) => onInvoice.has(job.jobId)),
    });
  } catch (error) {
    console.error(error);
    return errorState(t("finance.loadFailed"));
  }
}

/**
 * "Poslovi na računu" on the owner's list: the jobs of one made document, the price of
 * each, the total, and whose they are. Figures of money, so they are read when the owner
 * opens the row and dropped when it is closed (BUILD_PHASES 3.4). The patient is read from
 * the first job, as it stands today: a document itself names no patient.
 */
export async function getInvoiceLinesAction(invoiceId: string): Promise<FormState<InvoiceLines>> {
  await requireRole("owner");
  if (!isUuid(invoiceId)) return errorState(t("invoices.errors.notFound"));

  const supabase = await createClient();
  const [invoice, items] = await Promise.all([
    supabase.from("invoices").select("amount").eq("id", invoiceId).maybeSingle(),
    supabase
      .from("invoice_items")
      .select("job_id, job_number, description, dentist_name, amount, position")
      .eq("invoice_id", invoiceId)
      .order("position"),
  ]);
  if (invoice.error) return errorState(databaseErrorMessage(invoice.error));
  if (items.error) return errorState(databaseErrorMessage(items.error));
  if (!invoice.data) return errorState(t("invoices.errors.notFound"));

  const first = items.data[0];
  const patient = first
    ? await supabase
        .from("job_patient_data")
        .select("patient_name, patient_reference")
        .eq("job_id", first.job_id)
        .maybeSingle()
    : null;
  if (patient?.error) return errorState(databaseErrorMessage(patient.error));

  return successState(undefined, {
    patient: patient?.data?.patient_name || patient?.data?.patient_reference || null,
    lines: items.data.map((item) => ({
      jobId: item.job_id,
      jobNumber: item.job_number,
      description: item.description,
      dentistName: item.dentist_name,
      amount: String(item.amount),
    })),
    total: String(invoice.data.amount),
  });
}
