import { createFileTransfer } from "@/features/files/send-file";
import { loadLogo } from "@/features/logos/load-logo";
import { finishInvoiceAction } from "./actions";
import { invoicePage } from "./pdf/document";
import type { InvoiceDocument } from "./schemas";

// The PDF of an invoice made from jobs is drawn in the owner's browser, from what the
// database kept about the invoice, and then goes the way of every file (BUILD_PHASES 4.7):
// the invoice is already recorded with its number, the bytes go straight to Storage, the
// server confirms. No byte of it passes through a Server Action.
//
// A try that fails leaves the invoice as it was: made, with its number, not yet listed.
// The owner tries again with "Dovrši", and the same PDF is drawn from the same data.

export type StoreOutcome =
  /** The PDF is stored and the invoice is listed. */
  | "stored"
  /** The letters could not be loaded, so nothing was drawn. */
  | "noFont"
  /** The PDF was drawn but did not arrive. */
  | "notStored";

const FONTS = ["/fonts/DejaVuSans.ttf", "/fonts/DejaVuSans-Bold.ttf"] as const;

async function loadFont(address: string): Promise<Uint8Array> {
  const response = await fetch(address);
  if (!response.ok) throw new Error("Could not load a font");
  return new Uint8Array(await response.arrayBuffer());
}

/** The letters of every PDF made here. */
export async function loadPdfFonts(): Promise<{ regular: Uint8Array; bold: Uint8Array }> {
  const [regular, bold] = await Promise.all([loadFont(FONTS[0]), loadFont(FONTS[1])]);
  return { regular, bold };
}

/** The bytes of the invoice's PDF, or null when the letters could not be loaded. */
export async function drawInvoice(invoice: InvoiceDocument): Promise<Uint8Array | null> {
  try {
    const [fonts, { drawInvoicePdf }, logo] = await Promise.all([
      loadPdfFonts(),
      // The drawing library is large and only this needs it: loaded when an invoice is made.
      import("./pdf/layout"),
      // The laboratory's logo of this moment, when it has one (the owner draws invoices).
      loadLogo(),
    ]);
    return await drawInvoicePdf(invoicePage(invoice), fonts, logo);
  } catch {
    return null;
  }
}

export async function storeInvoicePdf(invoice: InvoiceDocument): Promise<StoreOutcome> {
  const bytes = await drawInvoice(invoice);
  if (!bytes) return "noFont";

  const file = new File([bytes as BlobPart], invoice.fileName, { type: "application/pdf" });
  await createFileTransfer(file, { bucket: invoice.bucket, path: invoice.path }, () => {}).run();
  // Asked whatever the transfer said: the last answer of Storage can be lost although
  // every byte arrived, and then this succeeds.
  const finished = await finishInvoiceAction(invoice.invoiceId);
  return finished.status === "success" ? "stored" : "notStored";
}
