import { saveFile } from "@/features/export/download";
import { loadPdfFonts } from "@/features/invoices/store-pdf";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { DeclarationDocument } from "./schemas";
import { declarationSheet } from "./sheet";

// "Preuzmi izjavu": the sheet is drawn in the owner's browser on the laboratory's form
// and saved by the browser. Its bytes never pass through the server, and nothing of it
// is kept: it names the patient.

/** The form the declaration is printed on: the owner's file of 2027-01-02. */
const FORM = "/templates/izjava.pdf";

async function loadForm(): Promise<Uint8Array> {
  const response = await fetch(FORM);
  if (!response.ok) throw new Error("Could not load the declaration form");
  return new Uint8Array(await response.arrayBuffer());
}

/** Draws the declaration and hands it to the person. False when it could not be drawn. */
export async function saveDeclarationPdf(document: DeclarationDocument): Promise<boolean> {
  if (document.number === null) return false;
  try {
    const [fonts, form, { drawDeclarationPdf }] = await Promise.all([
      loadPdfFonts(),
      loadForm(),
      // The drawing library is large and only this needs it: loaded when the button is pressed.
      import("./pdf/layout"),
    ]);
    const sheet = declarationSheet(document, document.number, {
      documentTitle: (number) => t("declarations.pdf.documentTitle", { number }),
      material: (name, lot) => t("declarations.pdf.material", { name, lot }),
      date: formatDate,
    });
    const bytes = await drawDeclarationPdf(sheet, form, fonts);
    saveFile(
      [bytes],
      t("declarations.pdf.fileName", { number: String(document.number) }),
      "application/pdf",
    );
    return true;
  } catch {
    return false;
  }
}
