import { formatDate, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { InvoiceDocument } from "../schemas";
import type { InvoicePage } from "./layout";
import { buildInvoicePage } from "./page";

/** What an invoice says, in the application's own words and formats. */
export function invoicePage(invoice: InvoiceDocument): InvoicePage {
  return buildInvoicePage(invoice, {
    t: (word, values) => t(`invoices.pdf.${word}`, values),
    formatDate,
    formatMoney,
  });
}
