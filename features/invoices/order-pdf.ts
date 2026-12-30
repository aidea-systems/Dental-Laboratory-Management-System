import { saveFile } from "@/features/export/download";
import { loadLogo } from "@/features/logos/load-logo";
import { formatDate, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { buildOrderPage } from "./pdf/order-page";
import type { ClinicOrder } from "./schemas";
import { loadPdfFonts } from "./store-pdf";

// A clinic's purchase order is drawn in the dentist's browser, every time from the same
// kept facts, and saved by the browser. Nothing of it is stored or sent anywhere.

/** Draws the order and hands it to the person. False when it could not be drawn. */
export async function saveOrderPdf(order: ClinicOrder): Promise<boolean> {
  try {
    const [fonts, { drawInvoicePdf }, logo] = await Promise.all([
      loadPdfFonts(),
      import("./pdf/layout"),
      // The clinic's own logo of this moment, when it has one (a dentist draws orders).
      loadLogo(),
    ]);
    const page = buildOrderPage(order, {
      t: (word, values) => t(`invoices.order.pdf.${word}`, values),
      formatDate,
      formatMoney,
    });
    const bytes = await drawInvoicePdf(page, fonts, logo);
    const name = t("invoices.order.pdf.fileName", { number: order.number.replaceAll("/", "-") });
    saveFile([bytes], name, "application/pdf");
    return true;
  } catch {
    return false;
  }
}
