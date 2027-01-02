import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  numberField,
  optionalDateField,
  optionalNumberField,
  optionalText,
  requiredDateField,
  requiredText,
} from "@/lib/validation/fields";
import { z } from "@/lib/validation/zod";
import { partKey, toCents } from "./money";

// What the owner types about money (BUILD_PHASES Phase 11). The limits match the database,
// which checks everything again. Amounts are text as `parseMoney` produced it ("12.50"),
// never a float.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

/** The largest amount the database keeps: ten digits before the comma. */
const AMOUNT_LIMIT = 10_000_000_000;

export const INVOICE_NUMBER_MAX = 40;
export const NOTE_MAX = 500;
export const COST_DESCRIPTION_MAX = 300;

export const PAYMENT_METHODS = ["cash", "bank_transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentStatus = "unpaid" | "partial" | "paid";
export type PriceSource = "price_list" | "manual";

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return PAYMENT_METHODS.includes(value as PaymentMethod);
}

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return value === "unpaid" || value === "partial" || value === "paid";
}

const withinLimit = (value: string | null) => value === null || Number(value) < AMOUNT_LIMIT;
const aboveZero = (value: string) => toCents(value) > 0;
const notInFuture = (value: string | null) => value === null || value <= todayInZagreb();

/**
 * A price that must be typed: a free laboratory has no price list, so a job of its gets
 * its price when it is registered or its inquiry accepted (the owner of the platform,
 * 2027-01-01).
 */
export const requiredPriceField = numberField({ maxDecimals: 2 }).refine(
  withinLimit,
  t("finance.errors.amountTooLarge"),
);

/** The price of a job and the day it is due. An empty price means "not priced". */
export const jobPriceSchema = z.object({
  price: optionalNumberField({ maxDecimals: 2 }).refine(
    withinLimit,
    t("finance.errors.amountTooLarge"),
  ),
  dueDate: optionalDateField,
});

/** A cost of a job outside the laboratory (SRS 20.3). */
export const externalCostSchema = z.object({
  description: requiredText(COST_DESCRIPTION_MAX),
  amount: numberField({ maxDecimals: 2 })
    .refine(aboveZero, t("finance.errors.amountInvalid"))
    .refine(withinLimit, t("finance.errors.amountTooLarge")),
  costDate: optionalDateField.refine(notInFuture, t("finance.errors.dateInFuture")),
});

/** Why something is taken back: a payment or a cost. */
export const reasonSchema = z.object({ reason: requiredText(NOTE_MAX) });

/** The number of the invoice issued elsewhere for a cash payment (SRS 18.5). */
export const invoiceNumberSchema = z.object({ invoiceNumber: requiredText(INVOICE_NUMBER_MAX) });

export interface AllocationRow {
  jobId: string;
  /** The kind of work of the job that is paid; absent: the job as a whole. */
  workTypeId?: string;
  /** Text as the database takes it: "60.00". */
  amount: string;
}

/**
 * The hidden field `allocations` of a payment: which job, or which kind of a job, gets
 * how much. Null when it is not the list the form makes, so a changed request is refused
 * before the database.
 */
export function readAllocations(raw: string): AllocationRow[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw === "" ? "[]" : raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length > 500) return null;
  const rows: AllocationRow[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) return null;
    const { jobId, workTypeId, amount } = item as Record<string, unknown>;
    if (typeof jobId !== "string" || !UUID.test(jobId)) return null;
    if (workTypeId !== undefined && (typeof workTypeId !== "string" || !UUID.test(workTypeId))) {
      return null;
    }
    // A job is named once as a whole and once per kind.
    const key = partKey(jobId, workTypeId);
    if (seen.has(key)) return null;
    if (typeof amount !== "string" || !MONEY.test(amount) || toCents(amount) <= 0) return null;
    seen.add(key);
    rows.push(workTypeId === undefined ? { jobId, amount } : { jobId, workTypeId, amount });
  }
  return rows;
}

/** The sum of a list of allocations, in cents. */
export function allocatedCents(rows: AllocationRow[]): number {
  return rows.reduce((sum, row) => sum + toCents(row.amount), 0);
}

/** A payment as the form sends it. */
export const paymentSchema = z
  .object({
    amount: numberField({ maxDecimals: 2 })
      .refine(aboveZero, t("finance.errors.amountInvalid"))
      .refine(withinLimit, t("finance.errors.amountTooLarge")),
    paidOn: requiredDateField.refine(notInFuture, t("finance.errors.dateInFuture")),
    method: z
      .string()
      .refine(isPaymentMethod, t("finance.pay.methodRequired"))
      .transform((value) => value as PaymentMethod),
    invoiceNumber: optionalText(INVOICE_NUMBER_MAX),
    invoicePending: z.boolean(),
    note: optionalText(NOTE_MAX),
    requestKey: z.string().refine((value) => UUID.test(value), t("errors.generic")),
  })
  .superRefine((value, context) => {
    if (value.method !== "cash") return;
    // SRS 18.5: cash names its invoice, or says that none has been issued yet.
    if (value.invoiceNumber === null && !value.invoicePending) {
      context.addIssue({
        code: "custom",
        path: ["invoiceNumber"],
        message: t("finance.pay.invoiceChoice"),
      });
    }
    if (value.invoiceNumber !== null && value.invoicePending) {
      context.addIssue({
        code: "custom",
        path: ["invoiceNumber"],
        message: t("finance.pay.invoiceBoth"),
      });
    }
  });

// ---------------------------------------------------------------------------------------
// What the closed sections show once they are opened
// ---------------------------------------------------------------------------------------

export interface JobPayment {
  paymentId: string;
  paidOn: string;
  method: PaymentMethod;
  amount: number;
  reversed: boolean;
}

export interface ExternalCost {
  id: string;
  description: string;
  amount: number;
  costDate: string;
  cancelReason: string | null;
}

export interface JobFinanceData {
  clinicId: string;
  /** Null: no price yet. Never shown as zero. */
  price: number | null;
  priceSource: PriceSource | null;
  /** What the clinic's list says today for this work type. */
  listPrice: number | null;
  dueDate: string | null;
  paid: number;
  outstanding: number | null;
  status: PaymentStatus | null;
  overdue: boolean;
  payments: JobPayment[];
  costs: ExternalCost[];
  /** The invoices the job is or was on (Phase 12), oldest first. */
  invoices: JobInvoice[];
  /** The number of the obračun the job is on now, or null. */
  statementNumber: string | null;
  /**
   * The job's kinds of work, each with its own amount where the price is known kind by
   * kind. A job with several kinds has a field per kind in "Promijeni cijenu", and its
   * price is their sum.
   */
  lines: PriceLine[];
}

export interface PriceLine {
  workTypeId: string;
  name: string;
  quantity: number;
  /** Null: the price is one amount for the whole job, or there is none. */
  amount: number | null;
  /** What the clinic's list says of this kind, times its quantity. */
  listAmount: number | null;
}

/** The name a form gives the field of a kind's amount. */
export const PRICE_LINE_PREFIX = "line:";

export interface JobInvoice {
  id: string;
  number: string;
  issueDate: string;
  /** Its PDF has arrived, so it is listed. */
  ready: boolean;
  voided: boolean;
}

/**
 * What a payment can pay: a job that still owes something, or, of a job whose price is
 * known kind by kind, one kind of work that does. The amounts are the part's own.
 */
export interface OpenJob {
  /** `partKey`: what tells the rows of one job apart. */
  key: string;
  jobId: string;
  /** The kind this row is; null: the job as a whole. */
  workTypeId: string | null;
  number: string;
  /** What the job is called on screen: its patient. Absent or null: the number is. */
  patientName?: string | null;
  /** The kind of the row, or all the job's kinds. */
  workTypeName: string;
  receivedDate: string;
  isClosed: boolean;
  price: number;
  paid: number;
  outstanding: number;
  dueDate: string | null;
  overdue: boolean;
}

export interface ClinicPayment {
  paymentId: string;
  paidOn: string;
  method: PaymentMethod;
  amount: number;
  unallocated: number;
  invoiceNumber: string | null;
  invoicePending: boolean;
  note: string | null;
  reversed: boolean;
  reversedOn: string | null;
  reversalReason: string | null;
  jobNumbers: string[];
}

export interface ClinicFinanceData {
  jobsValue: number;
  invoiced: number;
  paid: number;
  outstanding: number;
  overdue: number;
  credit: number;
  unpaidJobs: number;
  unpricedJobs: number;
  openJobs: OpenJob[];
  payments: ClinicPayment[];
  /** The day the figures were read, for the form of a new payment. */
  today: string;
}

export interface PriceRow {
  workTypeId: string;
  name: string;
  isActive: boolean;
  price: number | null;
}

export interface PriceListData {
  rows: PriceRow[];
}

export interface ClinicBalance {
  clinicId: string;
  clinicName: string;
  outstanding: number;
  overdue: number;
  credit: number;
  unpaidJobs: number;
}

export interface CashPayment {
  paymentId: string;
  clinicId: string;
  clinicName: string;
  paidOn: string;
  amount: number;
  jobNumbers: string[];
}

export interface UnpricedJob {
  jobId: string;
  number: string;
  /** What the job is called on screen: its patient. Absent or null: the number is. */
  patientName?: string | null;
  clinicName: string;
  workTypeName: string;
}

export interface FinanceOverviewData {
  outstanding: number;
  overdue: number;
  credit: number;
  unpaidJobs: number;
  clinics: ClinicBalance[];
  cash: CashPayment[];
  unpriced: UnpricedJob[];
}
