import { baseName, extensionOf, MAX_FILE_NAME_LENGTH } from "@/features/files/rules";

// What an uploaded invoice may be (D27). The same rules are in the database (the invoices
// migration), which has the last word; they are repeated here so a person is told at once.
// A test compares them with the migration.

/** An invoice is a PDF. */
export const INVOICE_EXTENSIONS = ["pdf"] as const;
export const MAX_INVOICE_MB = 20;
export const MAX_INVOICE_BYTES = MAX_INVOICE_MB * 1024 * 1024;
export const INVOICE_ACCEPT = "application/pdf,.pdf";

export const INVOICE_NUMBER_MAX = 40;
export const INVOICE_NOTE_MAX = 500;

/** The most jobs one invoice holds (the database has the same limit). */
export const MAX_INVOICE_JOBS = 100;

/** The most invoices one "Preuzmi sve s popisa" takes. */
export const MAX_INVOICES_PER_DOWNLOAD = 300;

/** The most invoices one e-mail holds (the database has the same limit). */
export const MAX_EMAIL_INVOICES = 20;
/**
 * The most the PDFs of one e-mail weigh together. The e-mail service takes 40 MB after
 * Base64 encoding, which adds a third: 25 MB of PDFs are 34 MB on the way.
 */
export const MAX_EMAIL_MB = 25;
export const MAX_EMAIL_BYTES = MAX_EMAIL_MB * 1024 * 1024;
export const EMAIL_NOTE_MAX = 1000;

/** How many invoices one page of the list holds. */
export const INVOICES_PER_PAGE = 50;

export type InvoiceFileProblem = "missing" | "name" | "type" | "empty" | "tooLarge";

/** The first reason a file cannot be an invoice, or null when it can. */
export function invoiceFileProblem(
  file: { name: string; size: number } | null,
): InvoiceFileProblem | null {
  if (!file) return "missing";
  const name = baseName(file.name);
  if (name === "" || name.length > MAX_FILE_NAME_LENGTH || /[\u0000-\u001f\u007f]/.test(name)) {
    return "name";
  }
  const extension = extensionOf(name);
  if (!extension || !(INVOICE_EXTENSIONS as readonly string[]).includes(extension)) return "type";
  if (file.size <= 0) return "empty";
  if (file.size > MAX_INVOICE_BYTES) return "tooLarge";
  return null;
}
