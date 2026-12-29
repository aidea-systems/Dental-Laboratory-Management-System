import type { InvoiceDocument } from "../schemas";
import type { InvoicePage } from "./layout";

// What an invoice says, written out for its PDF. `layout.ts` puts it on the page.
//
// Nothing of a patient is here, because nothing of a patient is in the data (BUILD_PHASES
// Phase 12): a line names the work, the job's number and the dentist.
//
// This file and `layout.ts` import nothing of the application, so the script that makes
// the demo can draw its invoices with exactly this code. The words and the two formats
// are handed in: the application gives its own (`document.ts`).

export type PdfWord =
  | "documentTitle"
  | "title"
  | "internalDocumentTitle"
  | "internalTitle"
  | "internalNotice"
  | "customer"
  | "oib"
  | "iban"
  | "issueDate"
  | "deliveryDate"
  | "dueDate"
  | "columnNumber"
  | "columnDescription"
  | "columnAmount"
  | "row"
  | "rowNoDentist"
  | "total"
  | "page";

export interface PageWords {
  /** The text of `invoices.pdf.<word>`, with its `{placeholders}` filled in. */
  t(word: PdfWord, values?: Record<string, string>): string;
  /** `2027-01-08` as `08.01.2027.`. */
  formatDate(day: string): string;
  /** `720.5` as `720,50 €`. */
  formatMoney(amount: string): string;
}

export function buildInvoicePage(invoice: InvoiceDocument, words: PageWords): InvoicePage {
  const { t, formatDate, formatMoney } = words;
  // An internal record of a cash sale says what it is, and that it is not an invoice.
  const internal = invoice.kind === "cash";

  const issuer = [invoice.issuer.name, invoice.issuer.address];
  issuer.push(t("oib", { oib: invoice.issuer.oib }));
  if (invoice.issuer.iban) issuer.push(t("iban", { iban: invoice.issuer.iban }));
  if (invoice.issuer.contact) issuer.push(invoice.issuer.contact);

  const customer = [invoice.customer.name];
  if (invoice.customer.address) customer.push(invoice.customer.address);
  if (invoice.customer.oib) customer.push(t("oib", { oib: invoice.customer.oib }));

  const facts: [string, string][] = [
    [t("issueDate"), formatDate(invoice.issueDate)],
    [t("deliveryDate"), formatDate(invoice.deliveryDate)],
  ];
  if (invoice.dueDate) facts.push([t("dueDate"), formatDate(invoice.dueDate)]);

  return {
    documentTitle: t(internal ? "internalDocumentTitle" : "documentTitle", {
      number: invoice.number,
    }),
    issuer,
    title: t(internal ? "internalTitle" : "title", { number: invoice.number }),
    customerHeading: t("customer"),
    customer,
    facts,
    columns: [t("columnNumber"), t("columnDescription"), t("columnAmount")],
    rows: invoice.items.map((item) => [
      `${item.position}.`,
      item.dentistName
        ? t("row", { work: item.description, job: item.jobNumber, dentist: item.dentistName })
        : t("rowNoDentist", { work: item.description, job: item.jobNumber }),
      formatMoney(item.amount),
    ]),
    totalLabel: t("total"),
    total: formatMoney(invoice.amount),
    notes: invoice.note ? [invoice.note] : [],
    // The laboratory's sentence about VAT belongs on an invoice only.
    footer: internal ? [t("internalNotice")] : invoice.footerNote ? [invoice.footerNote] : [],
    pageWord: t("page"),
  };
}
