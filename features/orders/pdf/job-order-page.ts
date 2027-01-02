import type { InvoicePage } from "../../invoices/pdf/layout";
import type { JobOrderDocument } from "../schemas";

// What a clinic's purchase order for a job says, written out for its PDF. It goes on the
// page the way an invoice does (`invoices/pdf/layout.ts`), the other way round: the clinic
// is at the top and the laboratory is the supplier it orders from. The lines are the kinds
// of work that were ordered, each with its quantity.
//
// No amount is here (the owner, 2027-01-02: "Items only, no prices"), no material, and
// nothing of a patient: none of them is in the data.

export type JobOrderWord =
  | "documentTitle"
  | "title"
  | "supplier"
  | "oib"
  | "orderDate"
  | "job"
  | "doctor"
  | "columnNumber"
  | "columnDescription"
  | "columnQuantity"
  | "note"
  | "page";

export interface JobOrderWords {
  t(word: JobOrderWord, values?: Record<string, string>): string;
  formatDate(day: string): string;
}

export function buildJobOrderPage(order: JobOrderDocument, words: JobOrderWords): InvoicePage {
  const { t, formatDate } = words;

  const buyer = [order.buyer.name];
  if (order.buyer.address) buyer.push(order.buyer.address);
  if (order.buyer.oib) buyer.push(t("oib", { oib: order.buyer.oib }));

  const supplier = [order.supplier.name];
  if (order.supplier.address) supplier.push(order.supplier.address);
  if (order.supplier.oib) supplier.push(t("oib", { oib: order.supplier.oib }));

  const facts: [string, string][] = [
    [t("orderDate"), formatDate(order.orderDate)],
    [t("job"), order.jobNumber],
  ];
  if (order.dentistName) facts.push([t("doctor"), order.dentistName]);

  return {
    documentTitle: t("documentTitle", { number: order.number }),
    issuer: buyer,
    title: t("title", { number: order.number }),
    customerHeading: t("supplier"),
    customer: supplier,
    facts,
    columns: [t("columnNumber"), t("columnDescription"), t("columnQuantity")],
    rows: order.items.map((item) => [`${item.position}.`, item.name, String(item.quantity)]),
    notes: [t("note")],
    footer: [],
    pageWord: t("page"),
  };
}
