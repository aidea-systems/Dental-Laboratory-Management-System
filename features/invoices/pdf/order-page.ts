import type { ClinicOrder } from "../schemas";
import type { InvoicePage } from "./layout";

// What a clinic's purchase order says, written out for its PDF. It goes on the page the
// way an invoice does (`layout.ts`), the other way round: the clinic is at the top, the
// laboratory is the supplier it orders from, and the lines are the invoice's own.
//
// Nothing of a patient is here, because nothing of a patient is in the data.

export type OrderWord =
  | "documentTitle"
  | "title"
  | "supplier"
  | "oib"
  | "orderDate"
  | "invoice"
  | "columnNumber"
  | "columnDescription"
  | "columnAmount"
  | "row"
  | "rowNoDentist"
  | "total"
  | "note"
  | "page";

export interface OrderWords {
  t(word: OrderWord, values?: Record<string, string>): string;
  formatDate(day: string): string;
  formatMoney(amount: string): string;
}

export function buildOrderPage(order: ClinicOrder, words: OrderWords): InvoicePage {
  const { t, formatDate, formatMoney } = words;

  const buyer = [order.buyer.name];
  if (order.buyer.address) buyer.push(order.buyer.address);
  if (order.buyer.oib) buyer.push(t("oib", { oib: order.buyer.oib }));

  return {
    documentTitle: t("documentTitle", { number: order.number }),
    issuer: buyer,
    title: t("title", { number: order.number }),
    customerHeading: t("supplier"),
    customer: [order.supplier.name, order.supplier.address, t("oib", { oib: order.supplier.oib })],
    facts: [
      [t("orderDate"), formatDate(order.orderDate)],
      [t("invoice"), `${order.invoiceNumber} (${formatDate(order.invoiceDate)})`],
    ],
    columns: [t("columnNumber"), t("columnDescription"), t("columnAmount")],
    rows: order.items.map((item) => [
      `${item.position}.`,
      item.dentistName
        ? t("row", { work: item.description, job: item.jobNumber, dentist: item.dentistName })
        : t("rowNoDentist", { work: item.description, job: item.jobNumber }),
      formatMoney(item.amount),
    ]),
    totalLabel: t("total"),
    total: formatMoney(order.amount),
    notes: [t("note")],
    footer: [],
    pageWord: t("page"),
  };
}
