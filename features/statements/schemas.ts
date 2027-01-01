import type { ClinicKind } from "@/features/clinics/kind";
import type { OpenJob } from "@/features/finance/schemas";
import type { JobPhase } from "@/features/jobs/labels";
import { t } from "@/lib/i18n";
import { optionalDateField, optionalText } from "@/lib/validation/fields";
import { z } from "@/lib/validation/zod";
import { todayInZagreb } from "@/lib/format";

// The obračun (the owner, 2026-12-30): the jobs of one patient of one dentist, put together
// before anything is invoiced or paid. An R1 invoice is made from some of its jobs; what
// stays on it is paid without an invoice. It is not an invoice and has no PDF.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const requestKey = z.string().refine((value) => UUID.test(value), t("errors.formInvalid"));

/** "Izradi obračun": the jobs come beside it, as a list. */
export const newStatementSchema = z.object({ requestKey });

/** "Izradi R1 račun" from an obračun: the two dates and the note. The day of issue is today. */
export const statementInvoiceSchema = z.object({
  statementId: z.string().refine((value) => UUID.test(value), t("statements.errors.notFound")),
  requestKey,
  dueDate: optionalDateField.refine(
    (value) => value === null || value >= todayInZagreb(),
    t("invoices.errors.dueBeforeToday"),
  ),
  deliveryDate: optionalDateField.refine(
    (value) => value === null || value <= todayInZagreb(),
    t("invoices.errors.deliveryInFuture"),
  ),
  note: optionalText(500),
});

/** A job the owner can put on an obračun. */
export interface CandidateJob {
  id: string;
  number: string;
  workType: string;
  dentistId: string;
  dentistName: string;
  inProduction: boolean;
  /** Text as the database keeps it ("180.00"); null when the job has no price yet. */
  price: string | null;
  paid: string;
  patient: string | null;
  /** The same for every job of one patient; null when the patient is not known. */
  patientKey: string | null;
}

/** What "Novi obračun" shows once the owner asks for a clinic's jobs. */
export interface StatementCandidates {
  jobs: CandidateJob[];
}

/** What making an obračun hands back. */
export interface MadeStatement {
  id: string;
  number: string;
}

/**
 * The key every job of a partner laboratory has in place of a patient's
 * (`private.job_patient_key`): any of its jobs with one contact person go on one obračun.
 */
export const LABORATORY_PATIENT_KEY = "lab";

/** A row of the owner's list. It holds no amount. */
export interface StatementRow {
  id: string;
  number: string;
  createdOn: string;
  clinicId: string;
  clinicName: string;
  /** A partner laboratory's obračun names no patient. */
  clinicKind: ClinicKind;
  dentistName: string;
  patient: string | null;
  cancelled: boolean;
  jobCount: number;
  /** Jobs neither on an invoice that stands nor paid in full: zero means finished. */
  openCount: number;
  /** Of those, the ones a payment can be recorded for. */
  payableCount: number;
  /** The ones an invoice can be made for: with a price, nothing paid, on no invoice. */
  invoiceableCount: number;
}

/** One job of an obračun, as the owner sees it when the row is opened. */
export interface StatementJob {
  id: string;
  number: string;
  workType: string;
  inProduction: boolean;
  /** Finished, or the stage it is at: the owner sees how much of the obračun is not done. */
  phase: JobPhase;
  price: string | null;
  paid: string;
  /** The invoice that stands for the job, if one does. */
  invoiceNumber: string | null;
}

/** An obračun opened by the owner: its jobs with their money, and what the forms need. */
export interface StatementDetail {
  id: string;
  number: string;
  clinicId: string;
  patient: string | null;
  jobs: StatementJob[];
  /** Other jobs of the same patient and dentist that can still be added. */
  addable: CandidateJob[];
  /** The day of payment the settings suggest for an invoice, or null. */
  suggestedDueDate: string | null;
  today: string;
}

/** What "Upiši uplatu" on an obračun opens the form of a payment with. */
export interface StatementPayment {
  clinicId: string;
  number: string;
  today: string;
  /** The jobs of the obračun that are on no invoice and still owe something. */
  jobs: OpenJob[];
}

/** An obračun as a dentist of its clinic sees it. */
export interface ClinicStatement {
  id: string;
  number: string;
  /** The laboratory that made it: each numbers its obračuni by itself. */
  laboratoryName: string;
  createdOn: string;
  dentistName: string;
  patient: string | null;
  jobs: ClinicStatementJob[];
}

export interface ClinicStatementJob {
  id: string;
  number: string;
  workType: string;
  inProduction: boolean;
  price: number | null;
  paid: number;
  invoiced: boolean;
  /** Told only while the clinic is shown its invoices. */
  invoiceNumber: string | null;
}

/** Where a job stands: `started` and `correction` are "in production". */
export function inProduction(status: string): boolean {
  return status === "started" || status === "correction";
}
