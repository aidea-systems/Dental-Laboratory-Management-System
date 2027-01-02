"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { partKey } from "@/features/finance/money";
import { getClinicFinance } from "@/features/finance/queries";
import { getInvoiceSettings } from "@/features/invoices/queries";
import { readInvoiceDocument, readJobIds, type InvoiceDocument } from "@/features/invoices/schemas";
import { requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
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
import {
  inProduction,
  newStatementSchema,
  statementInvoiceSchema,
  type CandidateJob,
  type MadeStatement,
  type StatementCandidates,
  type StatementDetail,
  type StatementPayment,
  readInvoiceParts,
} from "./schemas";

// The obračun (the owner, 2026-12-30): the jobs of one patient of one dentist, put together
// before anything is invoiced or paid. Everything here is the owner's. The database makes
// and changes it (`create_statement`, `add_statement_jobs`, `remove_statement_job`,
// `cancel_statement`) and makes an invoice from it (`create_invoice`); what a job costs and
// what is paid of it is read only when the owner asks (BUILD_PHASES 3.4).

type Client = Awaited<ReturnType<typeof createClient>>;

/** `2027-01-30` and 15 give `2027-02-14`. */
function daysAfter(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const moved = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (date ?? 1) + days));
  return moved.toISOString().slice(0, 10);
}

/** The jobs of a clinic that can go on an obračun, as the forms show them. */
async function readCandidates(supabase: Client, clinicId: string): Promise<CandidateJob[] | null> {
  const { data, error } = await supabase.rpc("statement_candidates", { p_clinic_id: clinicId });
  if (error) return null;
  return data.map((row) => ({
    id: row.job_id,
    number: row.job_number,
    workType: row.work_type,
    dentistId: row.dentist_id,
    dentistName: row.dentist_name,
    inProduction: inProduction(row.job_status),
    price: row.price === null ? null : String(row.price),
    paid: String(row.paid ?? 0),
    patient: row.patient_name || null,
    patientKey: row.patient_key ?? null,
  }));
}

/**
 * "Prikaži poslove" on "Novi obračun": the jobs of a clinic that can go on an obračun,
 * with whose they are and what they cost. Money and patients, so they come only when the
 * owner asks.
 */
export async function openStatementCandidatesAction(
  clinicId: string,
): Promise<FormState<StatementCandidates>> {
  await requireRole("owner");
  if (!isUuid(clinicId)) return errorState(t("statements.errors.clinicRequired"));

  const jobs = await readCandidates(await createClient(), clinicId);
  if (!jobs) return errorState(t("finance.loadFailed"));
  return successState(undefined, { jobs });
}

/**
 * "Izradi obračun": the ticked jobs of one patient and one dentist get a number
 * (O-1/2027). The same request key twice makes one obračun.
 */
export async function createStatementAction(formData: FormData): Promise<FormState<MadeStatement>> {
  await requireRole("owner");
  const parsed = newStatementSchema.safeParse({ requestKey: text(formData, "requestKey") });
  if (!parsed.success) return invalidState(parsed.error);
  const jobIds = readJobIds(text(formData, "jobs"));
  if (!jobIds) return errorState(t("statements.errors.jobsInvalid"));
  if (jobIds.length === 0) return errorState(t("statements.new.noJobsChosen"));

  const supabase = await createClient();
  const made = await supabase.rpc("create_statement", {
    p_job_ids: jobIds,
    p_request_key: parsed.data.requestKey,
  });
  if (made.error) return errorState(databaseErrorMessage(made.error));

  const row = await supabase.from("statements").select("number").eq("id", made.data).maybeSingle();
  if (row.error || !row.data) return errorState(t("statements.errors.notFound"));

  refresh();
  return successState(t("statements.new.done", { number: row.data.number }), {
    id: made.data,
    number: row.data.number,
  });
}

/**
 * "Poslovi na obračunu": the jobs of one obračun with the price of each, what is paid of
 * it and the invoice it is on, whose they are, and the other jobs of the same patient and
 * dentist that can still be added. Read when the owner opens the row.
 */
export async function openStatementAction(
  statementId: string,
): Promise<FormState<StatementDetail>> {
  await requireRole("owner");
  if (!isUuid(statementId)) return errorState(t("statements.errors.notFound"));

  const supabase = await createClient();
  const [statement, lines, stages, settings] = await Promise.all([
    supabase
      .from("statements")
      .select("id, number, clinic_id, dentist_id, cancelled_at")
      .eq("id", statementId)
      .maybeSingle(),
    supabase.rpc("statement_detail", { p_statement_id: statementId }),
    // The stage each job is at, beside the other reads and not after them.
    supabase
      .from("statement_jobs")
      .select("job_id, jobs(current_stage_name)")
      .eq("statement_id", statementId)
      .is("removed_at", null),
    getInvoiceSettings(),
  ]);
  if (statement.error) return errorState(databaseErrorMessage(statement.error));
  if (lines.error) return errorState(databaseErrorMessage(lines.error));
  if (stages.error) return errorState(databaseErrorMessage(stages.error));
  const stageOf = new Map(
    stages.data.map((row) => [row.job_id, row.jobs?.current_stage_name || null]),
  );
  const found = statement.data;
  if (!found) return errorState(t("statements.errors.notFound"));

  const first = lines.data[0];
  const patientKey = first?.patient_key ?? null;
  // A cancelled obračun takes no more jobs, so none are looked for.
  const candidates =
    found.cancelled_at === null && patientKey !== null
      ? await readCandidates(supabase, found.clinic_id)
      : [];
  if (!candidates) return errorState(t("statements.list.failed"));

  const today = todayInZagreb();
  return successState(undefined, {
    id: found.id,
    number: found.number,
    clinicId: found.clinic_id,
    patient: first?.patient_name || null,
    jobs: lines.data.map((row) => ({
      key: partKey(row.job_id, row.work_type_id),
      id: row.job_id,
      workTypeId: row.work_type_id ?? null,
      number: row.job_number,
      workType: row.work_type,
      inProduction: inProduction(row.job_status),
      phase: { status: row.job_status, stage: stageOf.get(row.job_id) ?? null },
      price: row.price === null ? null : String(row.price),
      paid: String(row.paid ?? 0),
      invoiceNumber: row.invoice_number || null,
      orderNumbers: row.order_numbers || null,
    })),
    addable: candidates.filter(
      (job) =>
        job.dentistId === found.dentist_id && job.patientKey === patientKey && job.price !== null,
    ),
    suggestedDueDate: settings.paymentDays === null ? null : daysAfter(today, settings.paymentDays),
    today,
  });
}

/** "Dodaj na obračun": more jobs of the same patient and dentist. */
export async function addStatementJobsAction(
  statementId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(statementId)) return errorState(t("statements.errors.notFound"), values);
  const jobIds = readJobIds(text(formData, "jobs"));
  if (!jobIds) return errorState(t("statements.errors.jobsInvalid"), values);
  if (jobIds.length === 0) return errorState(t("statements.new.noJobsChosen"), values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_statement_jobs", {
    p_statement_id: statementId,
    p_job_ids: jobIds,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("statements.detail.added"));
}

/** "Ukloni": a job nothing was done with yet comes off the obračun. */
export async function removeStatementJobAction(
  statementId: string,
  jobId: string,
): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(statementId) || !isUuid(jobId)) return errorState(t("statements.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_statement_job", {
    p_statement_id: statementId,
    p_job_id: jobId,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t("statements.detail.removed"));
}

/** "Poništi obračun": only while no invoice was made of it and nothing was paid. */
export async function cancelStatementAction(statementId: string): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(statementId)) return errorState(t("statements.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_statement", { p_statement_id: statementId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState(t("statements.cancel.done"));
}

/**
 * "Izradi R1 račun": an invoice for some of the jobs of an obračun. It gets its number
 * and keeps what it says; what comes back is everything its PDF is drawn from. The
 * browser draws it, sends it and then calls `finishInvoiceAction`, as for every made
 * invoice. The same request key twice makes one invoice.
 */
export async function createStatementInvoiceAction(
  _previous: FormState<InvoiceDocument>,
  formData: FormData,
): Promise<FormState<InvoiceDocument>> {
  await requireRole("owner");
  const values = formValues(formData);
  const parsed = statementInvoiceSchema.safeParse({
    statementId: text(formData, "statementId"),
    requestKey: text(formData, "requestKey"),
    dueDate: text(formData, "dueDate"),
    deliveryDate: text(formData, "deliveryDate"),
    note: text(formData, "note"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  // The ticked lines: a job, or a kind of work of a job. The database is told the jobs
  // and, beside them, exactly which lines of them.
  const parts = readInvoiceParts(text(formData, "parts"));
  if (!parts) return errorState(t("invoices.errors.jobsInvalid"), values);
  if (parts.length === 0) return errorState(t("statements.new.noJobsChosen"), values);

  const supabase = await createClient();
  const made = await supabase.rpc("create_invoice", {
    p_statement_id: parsed.data.statementId,
    p_job_ids: [...new Set(parts.map((part) => part.jobId))],
    p_request_key: parsed.data.requestKey,
    p_due_date: parsed.data.dueDate ?? undefined,
    p_delivery_date: parsed.data.deliveryDate ?? undefined,
    p_note: parsed.data.note ?? undefined,
    p_parts: parts.map((part) => ({ job_id: part.jobId, work_type_id: part.workTypeId })),
  });
  if (made.error) return errorState(databaseErrorMessage(made.error), values);

  const read = await supabase.rpc("invoice_document", { p_invoice_id: made.data });
  if (read.error) return errorState(databaseErrorMessage(read.error), values);
  const document = readInvoiceDocument(read.data);
  if (!document) return errorState(t("invoices.errors.notFound"), values);

  // The invoice exists from here on, also when its PDF does not arrive: the list shows it
  // with "Dovrši".
  refresh();
  return successState(undefined, document);
}

/**
 * "Upiši uplatu" on an obračun: its jobs that are on no invoice and still owe something,
 * for the form of a payment. The payment itself is an ordinary one of the clinic
 * (`recordPaymentAction`), shared out over these jobs; a job on an invoice is paid from
 * the invoice's own row.
 */
export async function openStatementPaymentAction(
  statementId: string,
): Promise<FormState<StatementPayment>> {
  await requireRole("owner");
  if (!isUuid(statementId)) return errorState(t("statements.errors.notFound"));

  const supabase = await createClient();
  const [statement, lines] = await Promise.all([
    supabase
      .from("statements")
      .select("number, clinic_id, cancelled_at")
      .eq("id", statementId)
      .maybeSingle(),
    supabase.rpc("statement_detail", { p_statement_id: statementId }),
  ]);
  if (statement.error) return errorState(databaseErrorMessage(statement.error));
  if (lines.error) return errorState(databaseErrorMessage(lines.error));
  const found = statement.data;
  if (!found || found.cancelled_at !== null) return errorState(t("statements.errors.notFound"));

  try {
    const finance = await getClinicFinance(found.clinic_id);
    if (!finance) return errorState(t("statements.errors.notFound"));
    // Line by line: of a job with several kinds, one can be on an invoice and another not.
    const withoutInvoice = new Set(
      lines.data
        .filter((row) => row.invoice_id === null)
        .map((row) => partKey(row.job_id, row.work_type_id)),
    );
    const jobs = finance.openJobs.filter((job) => withoutInvoice.has(job.key));
    // What the clinic ordered gets an invoice; cash is for the rest (the owner,
    // 2027-01-02). So where some lines are on an order and some are not, the form starts
    // with the others ticked. A suggestion: the owner ticks what is being paid.
    const ordered = new Set(
      lines.data
        .filter((row) => row.order_numbers)
        .map((row) => partKey(row.job_id, row.work_type_id)),
    );
    const unordered = jobs.filter((job) => !ordered.has(job.key));
    const split = unordered.length > 0 && unordered.length < jobs.length;
    return successState(undefined, {
      clinicId: found.clinic_id,
      number: found.number,
      today: finance.today,
      jobs,
      ticked: (split ? unordered : jobs).map((job) => job.key),
      orderedLeftOut: split,
    });
  } catch (error) {
    console.error(error);
    return errorState(t("finance.loadFailed"));
  }
}
