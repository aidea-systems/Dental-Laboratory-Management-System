import { z } from "@/lib/validation/zod";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  numberField,
  optionalDateField,
  optionalText,
  requiredDateField,
  requiredText,
} from "@/lib/validation/fields";
import { INVOICE_NOTE_MAX, INVOICE_NUMBER_MAX } from "./rules";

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

/** The amounts of the invoices on the screen, by invoice: text as the database keeps it. */
export interface InvoiceAmounts {
  amounts: Record<string, string>;
}

/** What the form of a correction starts with. */
export interface InvoiceDetails {
  number: string;
  issueDate: string;
  dueDate: string | null;
  amount: string;
  note: string;
}
