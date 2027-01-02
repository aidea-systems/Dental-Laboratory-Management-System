import type { ClinicKind } from "@/features/clinics/kind";
import { partKey } from "@/features/finance/money";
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

/**
 * One line of an obračun, as the owner sees it when the row is opened: a job, or, of a job
 * whose price is known kind by kind, one kind of work (the owner, 2027-01-02: "it should
 * have 3 lines"). The price, what is paid and the invoice are the line's own.
 */
export interface StatementJob {
  /** What tells the lines of one job apart (`partKey`). */
  key: string;
  /** The job. */
  id: string;
  /** The kind this line is; null: the job as a whole. */
  workTypeId: string | null;
  number: string;
  /** The kind of the line, or all the job's kinds. */
  workType: string;
  inProduction: boolean;
  /** Finished, or the stage it is at: the owner sees how much of the obračun is not done. */
  phase: JobPhase;
  price: string | null;
  paid: string;
  /** The invoice that stands for the line, if one does. */
  invoiceNumber: string | null;
  /**
   * The clinic's purchase orders that hold the line ("N-1/2027"); null while it is on
   * none. The owner makes the invoice for what was ordered (2027-01-02).
   */
  orderNumbers: string | null;
}

/** One line chosen for an invoice: a job, or a kind of it. */
export interface InvoicePart {
  jobId: string;
  workTypeId: string | null;
}

const PART_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The hidden field `parts` of "Izradi R1": the lines that were ticked. Null when it is
 * not the list the form makes.
 */
export function readInvoiceParts(raw: string): InvoicePart[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw === "" ? "[]" : raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length > 500) return null;
  const parts: InvoicePart[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) return null;
    const { jobId, workTypeId } = item as Record<string, unknown>;
    if (typeof jobId !== "string" || !PART_UUID.test(jobId)) return null;
    if (workTypeId !== null && (typeof workTypeId !== "string" || !PART_UUID.test(workTypeId))) {
      return null;
    }
    const key = partKey(jobId, workTypeId);
    if (seen.has(key)) return null;
    seen.add(key);
    parts.push({ jobId, workTypeId });
  }
  return parts;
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
  /** The lines of the obračun that are on no invoice and still owe something. */
  jobs: OpenJob[];
  /**
   * The lines the form starts with ticked (their keys): those on no purchase order of the
   * clinic where some are on one and some are not (what was ordered gets an invoice),
   * otherwise all of them.
   */
  ticked: string[];
  /** Some lines were left unticked because an order holds them. */
  orderedLeftOut: boolean;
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

/** One line of an obračun as the clinic reads it: a job, or a kind of work of a job. */
export interface ClinicStatementJob {
  /** What tells the lines of one job apart. */
  key: string;
  id: string;
  number: string;
  workType: string;
  inProduction: boolean;
  price: number | null;
  paid: number;
  invoiced: boolean;
  /** Told only while the clinic is shown its invoices. */
  invoiceNumber: string | null;
  /** The clinic's own purchase orders that hold the line; null while it is on none. */
  orderNumbers: string | null;
}

/** Where a job stands: `started` and `correction` are "in production". */
export function inProduction(status: string): boolean {
  return status === "started" || status === "correction";
}
