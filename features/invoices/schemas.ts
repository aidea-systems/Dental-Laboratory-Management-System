import type { OpenJob } from "@/features/finance/schemas";
import type { JobPhase } from "@/features/jobs/labels";
import { z } from "@/lib/validation/zod";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  oibField,
  numberField,
  optionalDateField,
  optionalText,
  requiredDateField,
  requiredText,
} from "@/lib/validation/fields";
import {
  EMAIL_NOTE_MAX,
  INVOICE_NOTE_MAX,
  INVOICE_NUMBER_MAX,
  MAX_EMAIL_INVOICES,
  MAX_INVOICE_JOBS,
} from "./rules";

// What the owner types beside an invoice's PDF (D27). The limits match the database, which
// checks everything again.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The largest amount the database keeps: ten digits before the comma. */
const AMOUNT_LIMIT = 10_000_000_000;

const invoiceData = {
  number: requiredText(INVOICE_NUMBER_MAX),
  issueDate: requiredDateField.refine(
    (value) => value <= todayInZagreb(),
    t("invoices.errors.dateInFuture"),
  ),
  dueDate: optionalDateField,
  amount: numberField({ maxDecimals: 2 }).refine(
    (value) => Number(value) < AMOUNT_LIMIT,
    t("invoices.errors.amountInvalid"),
  ),
  note: optionalText(INVOICE_NOTE_MAX),
};

function dueAfterIssue(
  value: { issueDate: string; dueDate: string | null },
  context: z.RefinementCtx,
) {
  if (value.dueDate !== null && value.dueDate < value.issueDate) {
    context.addIssue({
      code: "custom",
      path: ["dueDate"],
      message: t("invoices.errors.dueBeforeIssue"),
    });
  }
}

/** A new invoice: the clinic it was issued to, and its data. */
export const newInvoiceSchema = z
  .object({
    clinicId: z.string().refine((value) => UUID.test(value), t("invoices.errors.clinicRequired")),
    ...invoiceData,
  })
  .superRefine(dueAfterIssue);

/** A correction of the data: the clinic and the PDF stay. */
export const invoiceCorrectionSchema = z.object(invoiceData).superRefine(dueAfterIssue);

/** Where the browser sends the PDF after the first step. */
export interface StartedInvoice {
  invoiceId: string;
  bucket: string;
  path: string;
}

export interface InvoiceLink {
  url: string;
}

/** What an invoice made from jobs has been paid, from the payments of its jobs. */
export interface InvoicePaymentState {
  paid: string;
  outstanding: string;
  status: "unpaid" | "partial" | "paid";
  overdue: boolean;
}

/**
 * The amounts of the invoices on the screen, by invoice: text as the database keeps it.
 * There is a state of payment for every invoice that was made from jobs and still stands.
 */
export interface InvoiceAmounts {
  amounts: Record<string, string>;
  states: Record<string, InvoicePaymentState>;
}

/** What the form of a correction starts with. */
export interface InvoiceDetails {
  number: string;
  issueDate: string;
  dueDate: string | null;
  amount: string;
  note: string;
}

// ---------------------------------------------------------------------------------------
// Phase 12: an invoice made from jobs
// ---------------------------------------------------------------------------------------

/**
 * The shapes of an invoice's number the settings offer. `{n}` is the number in the
 * series, `{y}` the year; with the year the series starts again every January.
 */
export const NUMBER_FORMATS = ["{n}/{y}", "{n}-{y}", "{y}-{n}", "{n}/1/1", "{n}"] as const;
export const DEFAULT_NUMBER_FORMAT = "{n}/{y}";

/** The same rule as `private.invoice_format_ok`. */
export function isNumberFormat(value: string): boolean {
  if (value.length < 3 || value.length > 30 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (value.split("{n}").length !== 2 || value.split("{y}").length > 2) return false;
  return !/[{}]/.test(value.replace("{n}", "").replace("{y}", ""));
}

/** How the twelfth invoice of 2027 would be numbered: what the settings show as a choice. */
export function numberExample(format: string): string {
  return format.replace("{n}", "12").replace("{y}", "2027");
}

/** The laboratory as an invoice names it. */
export const invoiceSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, t("invoices.errors.nameRequired"))
    .max(200, t("validation.tooLong")),
  address: z
    .string()
    .trim()
    .min(1, t("invoices.errors.addressRequired"))
    .max(300, t("validation.tooLong")),
  oib: oibField,
  iban: z
    .string()
    .transform((value) => value.replace(/\s+/g, "").toUpperCase())
    .refine(
      (value) => value === "" || /^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(value),
      t("invoices.errors.ibanInvalid"),
    )
    .transform((value) => (value === "" ? null : value)),
  contact: optionalText(200),
  footer: optionalText(1000),
  paymentDays: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (/^[0-9]{1,3}$/.test(value) && Number(value) <= 365),
      t("invoices.errors.paymentDaysInvalid"),
    )
    .transform((value) => (value === "" ? null : Number(value))),
  numberFormat: z.string().trim().refine(isNumberFormat, t("invoices.errors.formatInvalid")),
});

export interface InvoiceSettings {
  name: string;
  address: string;
  oib: string;
  iban: string;
  contact: string;
  footer: string;
  paymentDays: number | null;
  numberFormat: string;
  /** Whether an invoice can be made: the name, the address and the OIB are there. */
  ready: boolean;
}

/** The hidden field `jobs` of the form: the ids of the ticked jobs. */
export function readJobIds(raw: string): string[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw === "" ? "[]" : raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_INVOICE_JOBS) return null;
  const ids = parsed.filter((item): item is string => typeof item === "string" && UUID.test(item));
  return ids.length === parsed.length && new Set(ids).size === ids.length ? ids : null;
}

/**
 * The two kinds of a document made from jobs. `r1`: an invoice, read by the accountant
 * (and by the clinic, if the owner shares). `cash`: a record of a cash sale as they were
 * made until 2026-12-30, which the owner and the dentists of its clinic read, and the
 * accountant never. None is made any more: what is paid without an invoice stays on the
 * obračun (`features/statements`).
 */
export type InvoiceKind = "r1" | "cash";

export const voidInvoiceSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, t("invoices.errors.reasonRequired"))
    .max(500, t("validation.tooLong")),
});

/** A line of a made document, as the owner's list shows it on request. */
export interface InvoiceLine {
  /** What tells the lines of one job apart. */
  key: string;
  jobId: string;
  jobNumber: string;
  /** The kind of work of the line, or all the kinds the invoice covers of the job. */
  description: string;
  dentistName: string | null;
  /** How far the job is today; null when the job cannot be read any more. */
  phase: JobPhase | null;
  amount: string;
}

/**
 * What an invoice's row of a job prints (`invoice_items.lines`): a line per kind of work
 * it covers, or the job's one line. Null for a row made before the lines were kept, and
 * for anything that is not such a list.
 */
export function printedLines(
  lines: unknown,
): { description: string; amount: string; kinds: string[] }[] | null {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const printed: { description: string; amount: string; kinds: string[] }[] = [];
  for (const line of lines) {
    if (typeof line !== "object" || line === null) return null;
    const { description, amount, kinds } = line as Record<string, unknown>;
    if (
      typeof description !== "string" ||
      (typeof amount !== "number" && typeof amount !== "string")
    ) {
      return null;
    }
    const ids = Array.isArray(kinds)
      ? kinds.flatMap((kind) =>
          typeof kind === "object" &&
          kind !== null &&
          typeof (kind as { work_type_id?: unknown }).work_type_id === "string"
            ? [(kind as { work_type_id: string }).work_type_id]
            : [],
        )
      : [];
    printed.push({ description, amount: String(amount), kinds: ids });
  }
  return printed;
}

/**
 * Whether an invoice's row of a job covers a kind of it, as the database decides it
 * (`private.item_covers`): a row without printed lines covers the job, and so does any
 * row when the job is asked about as a whole.
 */
export function coversKind(lines: unknown, workTypeId: string | null): boolean {
  const printed = printedLines(lines);
  if (printed === null || workTypeId === null) return true;
  return printed.some((line) => line.kinds.includes(workTypeId));
}

/** The jobs of one document with their prices, and whose they are (the owner only). */
export interface InvoiceLines {
  patient: string | null;
  lines: InvoiceLine[];
  total: string;
}

/** What a made invoice says: everything its PDF is drawn from. */
export interface InvoiceDocument {
  invoiceId: string;
  /** Whether its PDF has arrived and it is listed. */
  ready: boolean;
  bucket: string;
  path: string;
  fileName: string;
  number: string;
  /** An invoice, or a record of a cash sale. */
  kind: InvoiceKind;
  issueDate: string;
  deliveryDate: string;
  dueDate: string | null;
  amount: string;
  note: string | null;
  footerNote: string | null;
  issuer: {
    name: string;
    address: string;
    oib: string;
    iban: string | null;
    contact: string | null;
  };
  customer: { name: string; address: string | null; oib: string | null };
  items: {
    position: number;
    jobNumber: string;
    description: string;
    dentistName: string | null;
    amount: string;
  }[];
}

const textOrNull = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);
const moneyText = (value: unknown) =>
  typeof value === "number" ? value.toFixed(2) : String(value);

/** Reads what `invoice_document` returns. Null when it is not what was expected. */
export function readInvoiceDocument(value: unknown): InvoiceDocument | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  const issuer = data.issuer as Record<string, unknown> | undefined;
  const customer = data.customer as Record<string, unknown> | undefined;
  if (
    typeof data.invoice_id !== "string" ||
    typeof data.number !== "string" ||
    typeof data.issue_date !== "string" ||
    typeof data.delivery_date !== "string" ||
    typeof data.bucket !== "string" ||
    typeof data.storage_path !== "string" ||
    typeof data.file_name !== "string" ||
    !issuer ||
    !customer ||
    typeof issuer.name !== "string" ||
    typeof issuer.address !== "string" ||
    typeof issuer.oib !== "string" ||
    typeof customer.name !== "string" ||
    !Array.isArray(data.items)
  ) {
    return null;
  }
  const items: InvoiceDocument["items"] = [];
  for (const raw of data.items) {
    if (typeof raw !== "object" || raw === null) return null;
    const item = raw as Record<string, unknown>;
    if (
      typeof item.position !== "number" ||
      typeof item.job_number !== "string" ||
      typeof item.description !== "string"
    ) {
      return null;
    }
    items.push({
      position: item.position,
      jobNumber: item.job_number,
      description: item.description,
      dentistName: textOrNull(item.dentist_name),
      amount: moneyText(item.amount),
    });
  }
  return {
    invoiceId: data.invoice_id,
    ready: data.status === "ready",
    bucket: data.bucket,
    path: data.storage_path,
    fileName: data.file_name,
    number: data.number,
    kind: data.kind === "cash" ? "cash" : "r1",
    issueDate: data.issue_date,
    deliveryDate: data.delivery_date,
    dueDate: textOrNull(data.due_date),
    amount: moneyText(data.amount),
    note: textOrNull(data.note),
    footerNote: textOrNull(data.footer_note),
    issuer: {
      name: issuer.name,
      address: issuer.address,
      oib: issuer.oib,
      iban: textOrNull(issuer.iban),
      contact: textOrNull(issuer.contact),
    },
    customer: {
      name: customer.name,
      address: textOrNull(customer.address),
      oib: textOrNull(customer.oib),
    },
    items,
  };
}

/** One invoice of a list that is downloaded as a whole (the accountant's month). */
export interface InvoiceFileEntry {
  id: string;
  number: string;
  clinicName: string;
  customerOib: string | null;
  issueDate: string;
  deliveryDate: string | null;
  dueDate: string | null;
  amount: string;
  note: string | null;
  source: "created" | "uploaded";
  voided: boolean;
  fileName: string;
}

export interface InvoiceFileList {
  invoices: InvoiceFileEntry[];
  /** True when the list holds more invoices than one download takes. */
  tooMany: boolean;
}

/** An invoice of the clinic, as its dentists see it. */
/** A job of the dentist's own clinic that is not paid in full. */
export interface ClinicDebtJob {
  jobId: string;
  number: string;
  /** The clinic's own patient: what the job is called. Null for a job without one. */
  patientName: string | null;
  /** Whom the clinic owes it: a clinic can work with several laboratories. */
  laboratoryName: string;
  workTypeName: string;
  price: string;
  paid: string;
  outstanding: string;
  dueDate: string | null;
  overdue: boolean;
}

export interface ClinicInvoice {
  id: string;
  number: string;
  /** The laboratory that issued it: each numbers its invoices by itself. */
  laboratoryName: string;
  kind: InvoiceKind;
  /** What it has been paid; null where nothing says (uploaded, or cancelled). */
  payment: InvoicePaymentState | null;
  issueDate: string;
  dueDate: string | null;
  amount: string;
  voided: boolean;
  /** The number of the clinic's purchase order for it, once it was made. */
  orderNumber: string | null;
  /** Whether an order can be made: an invoice made from jobs that stands. */
  canOrder: boolean;
}

/**
 * A clinic's purchase order ("narudžbenica") for an invoice: what its PDF is drawn from.
 * It says what the invoice says, so nothing of a patient is on it.
 */
export interface ClinicOrder {
  number: string;
  orderDate: string;
  invoiceNumber: string;
  invoiceDate: string;
  amount: string;
  buyer: { name: string; address: string | null; oib: string | null };
  supplier: { name: string; address: string; oib: string };
  items: InvoiceDocument["items"];
}

/** Reads what `clinic_order_document` returns. Null when it is not what was expected. */
export function readClinicOrder(value: unknown): ClinicOrder | null {
  if (typeof value !== "object" || value === null) return null;
  const data = value as Record<string, unknown>;
  const buyer = data.buyer as Record<string, unknown> | undefined;
  const supplier = data.supplier as Record<string, unknown> | undefined;
  if (
    typeof data.number !== "string" ||
    typeof data.order_date !== "string" ||
    typeof data.invoice_number !== "string" ||
    typeof data.invoice_date !== "string" ||
    !buyer ||
    !supplier ||
    typeof buyer.name !== "string" ||
    typeof supplier.name !== "string" ||
    typeof supplier.address !== "string" ||
    typeof supplier.oib !== "string" ||
    !Array.isArray(data.items)
  ) {
    return null;
  }
  const items: ClinicOrder["items"] = [];
  for (const raw of data.items) {
    if (typeof raw !== "object" || raw === null) return null;
    const item = raw as Record<string, unknown>;
    if (
      typeof item.position !== "number" ||
      typeof item.job_number !== "string" ||
      typeof item.description !== "string"
    ) {
      return null;
    }
    items.push({
      position: item.position,
      jobNumber: item.job_number,
      description: item.description,
      dentistName: textOrNull(item.dentist_name),
      amount: moneyText(item.amount),
    });
  }
  return {
    number: data.number,
    orderDate: data.order_date,
    invoiceNumber: data.invoice_number,
    invoiceDate: data.invoice_date,
    amount: moneyText(data.amount),
    buyer: { name: buyer.name, address: textOrNull(buyer.address), oib: textOrNull(buyer.oib) },
    supplier: { name: supplier.name, address: supplier.address, oib: supplier.oib },
    items,
  };
}

/**
 * What the form of a payment needs when it is opened from a made invoice or an internal
 * record: the jobs on it that are still owed. Figures of money, so they are read when the
 * owner presses the button and dropped when the form closes.
 */
export interface InvoicePayment {
  clinicId: string;
  number: string;
  kind: InvoiceKind;
  /** The day the figures were read, for the form. */
  today: string;
  jobs: OpenJob[];
}

// ---------------------------------------------------------------------------------------
// Invoices sent by e-mail (the owner, 2026-12-30)
// ---------------------------------------------------------------------------------------

/**
 * One address, as the database takes it (`private.email_shape_ok`): no second address
 * after a comma, no name in angle brackets.
 */
const ONE_ADDRESS = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>".]+$/;

export const recipientField = requiredText(254)
  .toLowerCase()
  .regex(ONE_ADDRESS, t("validation.email"));

const selection = t("invoices.email.errors.selection", { max: MAX_EMAIL_INVOICES });

/** The form "Pošalji e-poštom": where, which invoices, and the owner's own note. */
export const invoiceEmailSchema = z.object({
  requestKey: z.string().regex(UUID, t("errors.generic")),
  recipient: recipientField,
  note: optionalText(EMAIL_NOTE_MAX),
  invoiceIds: z
    .array(z.string({ error: selection }).regex(UUID, selection), { error: selection })
    .min(1, selection)
    .max(MAX_EMAIL_INVOICES, selection)
    .refine((ids) => new Set(ids).size === ids.length, selection),
});

/** The chosen invoices as the form sends them: a JSON list of ids in one hidden field. */
export function readInvoiceIds(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** An address the owner saved for the form's quick fill. */
export interface SavedEmailAddress {
  id: string;
  email: string;
}

/** Where an invoice was sent: the last time, and how many times before that. */
export interface InvoiceSending {
  recipient: string;
  sentAt: string;
  earlier: number;
}

/** What the list needs to offer sending: the saved addresses and what has gone out. */
export interface InvoiceEmailing {
  addresses: SavedEmailAddress[];
  /** By the id of an invoice. An invoice that was never sent has no entry. */
  sent: Record<string, InvoiceSending>;
}

/** What a sent message says back to the form. */
export interface SentInvoiceEmail {
  recipient: string;
  count: number;
}
