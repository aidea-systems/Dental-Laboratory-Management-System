import type { ClinicKind } from "@/features/clinics/kind";
import { saveFile } from "@/features/export/download";
import { loadPdfFonts } from "@/features/invoices/store-pdf";
import { loadLogo } from "@/features/logos/load-logo";
import { formatDate } from "@/lib/format";
import { t, tk } from "@/lib/i18n";
import { buildJobOrderPage } from "./pdf/job-order-page";
import type { JobOrderDocument } from "./schemas";

// A clinic's purchase order for a job is drawn in the browser of whoever asks for it (a
// doctor of the clinic, or the owner of the laboratory it was sent to), every time from
// the same kept facts, and saved by the browser. Nothing of it is stored or sent anywhere.

/**
 * Draws the order and hands it to the person. False when it could not be drawn.
 *
 * `ownLogo`: the caller is of the clinic, so the caller's logo is the clinic's and goes at
 * the top. The laboratory's copy has none: a logo is always the caller's own, and the
 * laboratory's does not belong on a clinic's order.
 */
export async function saveJobOrderPdf(
  order: JobOrderDocument,
  { ownLogo, kind }: { ownLogo: boolean; kind?: ClinicKind | null },
): Promise<boolean> {
  try {
    const [fonts, { drawInvoicePdf }, logo] = await Promise.all([
      loadPdfFonts(),
      import("@/features/invoices/pdf/layout"),
      ownLogo ? loadLogo() : null,
    ]);
    const page = buildJobOrderPage(order, {
      t: (word, values) =>
        word === "doctor" ? tk(kind, "orders.pdf.doctor") : t(`orders.pdf.${word}`, values),
      formatDate,
    });
    const bytes = await drawInvoicePdf(page, fonts, logo);
    const name = t("orders.pdf.fileName", { number: order.number.replaceAll("/", "-") });
    saveFile([bytes], name, "application/pdf");
    return true;
  } catch {
    return false;
  }
}
