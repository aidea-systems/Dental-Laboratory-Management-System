import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { wrapText } from "@/features/invoices/pdf/layout";

// "Posao skraćeno" (the owner, 2027-01-01): one job on a sheet of paper, the boxes
// "Podaci" and "Pacijent" of its card and nothing else: no stages, no files, no money.
// It is drawn in the owner's browser from what the page already shows, and saved by the
// browser. Nothing of it is stored or sent anywhere.

export interface SummarySection {
  heading: string;
  /** A fact and its value, in the order of the box on screen. */
  rows: [label: string, value: string][];
}

export interface JobSummaryPage {
  /** The title of the file's own description. */
  documentTitle: string;
  /** What the job is called: its patient, or the kind of work where there is none. */
  title: string;
  /** Under the title: the day the sheet was made. Never the job's number. */
  subtitle: string;
  sections: SummarySection[];
}

export interface SummaryFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 50;
const BOTTOM = 60;
const LABEL_WIDTH = 150;
const INK = rgb(0.07, 0.09, 0.15);
const SOFT = rgb(0.35, 0.39, 0.45);
const LINE = rgb(0.75, 0.78, 0.82);

/** Text the font can draw: known letters only. A line break is kept as a space. */
function drawable(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  let result = "";
  for (const character of text.replace(/\s+/g, " ").trim()) {
    result += known.has(character.codePointAt(0) ?? 0) ? character : "?";
  }
  return result;
}

export async function drawJobSummaryPdf(
  summary: JobSummaryPage,
  fonts: SummaryFonts,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  pdf.setTitle(summary.documentTitle);
  pdf.setCreator("Dental Laboratory Management System");
  pdf.setProducer("Dental Laboratory Management System");

  const contentWidth = A4.width - 2 * MARGIN;
  let page: PDFPage = pdf.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN;

  const linesOf = (font: PDFFont, text: string, width: number, size: number) =>
    wrapText(drawable(font, text), width, (part) => font.widthOfTextAtSize(part, size));

  /** Makes sure `height` still fits on the page; starts a new one when it does not. */
  function room(height: number) {
    if (y - height >= BOTTOM) return;
    page = pdf.addPage([A4.width, A4.height]);
    y = A4.height - MARGIN;
  }

  function write(lines: string[], x: number, size: number, font: PDFFont, color = INK) {
    const step = size * 1.35;
    for (const line of lines) {
      room(step);
      y -= step;
      page.drawText(line, { x, y, size, font, color });
    }
  }

  write(linesOf(bold, summary.title, contentWidth, 20), MARGIN, 20, bold);
  y -= 2;
  write(linesOf(regular, summary.subtitle, contentWidth, 10), MARGIN, 10, regular, SOFT);

  for (const section of summary.sections) {
    y -= 18;
    room(60);
    write(linesOf(bold, section.heading, contentWidth, 13), MARGIN, 13, bold);
    y -= 6;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: A4.width - MARGIN, y },
      thickness: 0.7,
      color: LINE,
    });
    y -= 4;

    for (const [label, value] of section.rows) {
      const labels = linesOf(regular, label, LABEL_WIDTH - 10, 10);
      // A value keeps its own line breaks: each written line is wrapped by itself.
      const values = value
        .split(/\r?\n/)
        .flatMap((part) => linesOf(regular, part, contentWidth - LABEL_WIDTH, 11))
        .filter((line) => line !== "");
      const rows = Math.max(labels.length, values.length, 1);
      room(rows * 15 + 6);
      const top = y;
      write(labels, MARGIN, 10, regular, SOFT);
      const afterLabels = y;
      y = top;
      write(values.length > 0 ? values : ["–"], MARGIN + LABEL_WIDTH, 11, regular);
      y = Math.min(y, afterLabels) - 6;
    }
  }

  return pdf.save();
}
