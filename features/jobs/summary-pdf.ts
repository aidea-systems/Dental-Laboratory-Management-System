import { saveFile } from "@/features/export/download";
import { loadPdfFonts } from "@/features/invoices/store-pdf";
import type { JobSummaryPage } from "./pdf/summary-layout";

// "Posao skraćeno": the PDF is drawn in the browser and saved by the browser. Its bytes
// never pass through the server, and nothing of it is kept.

/** Draws the sheet and hands it to the person. False when it could not be drawn. */
export async function saveJobSummaryPdf(
  summary: JobSummaryPage,
  fileName: string,
): Promise<boolean> {
  try {
    const [fonts, { drawJobSummaryPdf }] = await Promise.all([
      loadPdfFonts(),
      // The drawing library is large and only this needs it: loaded when the button is pressed.
      import("./pdf/summary-layout"),
    ]);
    const bytes = await drawJobSummaryPdf(summary, fonts);
    saveFile([bytes], fileName, "application/pdf");
    return true;
  } catch {
    return false;
  }
}
