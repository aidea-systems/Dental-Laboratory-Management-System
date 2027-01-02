import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// Draws an invoice as a PDF from text that is already written out: this file knows where
// things go on the page and nothing about invoices, money or language. It imports nothing
// of the application, so the demo's script draws its invoices with the same code
// (`scripts/demo/seed.mjs`), and it uses no syntax that Node cannot strip.
//
// The font is DejaVu Sans (`public/fonts`, free to redistribute): the fonts every PDF
// reader has lack č, ć and đ. Only the letters an invoice uses are put into its file.

/** What is on an invoice, as text. */
export interface InvoicePage {
  /** The title of the file, as a PDF reader shows it. */
  documentTitle: string;
  /** The laboratory: its name first, then one line each for the rest. */
  issuer: string[];
  /** "Račun br. 12/2027". */
  title: string;
  /** "Kupac". */
  customerHeading: string;
  customer: string[];
  /** The dates, each as a name and a value. */
  facts: [string, string][];
  /** The headings of the table: number, description, amount (or a quantity). */
  columns: [string, string, string];
  rows: [string, string, string][];
  /** Left out together with the total on a page that adds nothing up (an order of items). */
  totalLabel?: string;
  total?: string;
  /** Paragraphs under the total. */
  notes: string[];
  /** Small print at the end: the sentence about VAT. */
  footer: string[];
  /** "Stranica": written with the page's number when there is more than one page. */
  pageWord: string;
}

export interface InvoiceFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 50;
const BOTTOM = 60;
const INK = rgb(0.07, 0.09, 0.15);
const SOFT = rgb(0.35, 0.39, 0.45);
const LINE = rgb(0.75, 0.78, 0.82);

/** Text the font can draw: one line, known letters only. */
function drawable(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  let result = "";
  for (const character of text.replace(/\s+/g, " ").trim()) {
    result += known.has(character.codePointAt(0) ?? 0) ? character : "?";
  }
  return result;
}

/** Breaks text into lines that fit a width. A word longer than the line is cut. */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  const push = (word: string) => {
    let rest = word;
    while (measure(rest) > width && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && measure(rest.slice(0, cut)) > width) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  };
  for (const word of text.split(" ").filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= width) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      push(word);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The most room a logo takes at the top right of the first page, in points. */
const LOGO_BOX = { width: 170, height: 68 };

/**
 * @param logo The bytes of a PNG drawn at the top right, beside whoever issues the
 *   document. A picture that cannot be read is left out: a document is never held up by
 *   its logo.
 */
export async function drawInvoicePdf(
  invoice: InvoicePage,
  fonts: InvoiceFonts,
  logo?: Uint8Array | ArrayBuffer | null,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  pdf.setTitle(invoice.documentTitle);
  pdf.setCreator("Dental Laboratory Management System");
  pdf.setProducer("Dental Laboratory Management System");

  const contentWidth = A4.width - 2 * MARGIN;
  const pages: PDFPage[] = [];
  let page: PDFPage = pdf.addPage([A4.width, A4.height]);
  pages.push(page);
  let y = A4.height - MARGIN;

  const lineOf = (font: PDFFont, text: string, width: number, size: number) =>
    wrapText(drawable(font, text), width, (part) => font.widthOfTextAtSize(part, size));

  function newPage() {
    page = pdf.addPage([A4.width, A4.height]);
    pages.push(page);
    y = A4.height - MARGIN;
  }

  /** Makes sure `height` still fits on the page; starts a new one when it does not. */
  function room(height: number): boolean {
    if (y - height >= BOTTOM) return false;
    newPage();
    return true;
  }

  function write(
    text: string,
    options: {
      x?: number;
      size?: number;
      font?: PDFFont;
      color?: typeof INK;
      width?: number;
      gap?: number;
    },
  ) {
    const font = options.font ?? regular;
    const size = options.size ?? 9.5;
    const x = options.x ?? MARGIN;
    const width = options.width ?? A4.width - MARGIN - x;
    const leading = size * 1.4;
    for (const line of lineOf(font, text, width, size)) {
      room(leading);
      page.drawText(line, { x, y: y - size, size, font, color: options.color ?? INK });
      y -= leading;
    }
    y -= options.gap ?? 0;
  }

  // The logo, at the top right; the name and address beside it keep clear of it.
  let issuerWidth = contentWidth;
  let logoEnd = y;
  if (logo) {
    try {
      const picture = await pdf.embedPng(logo);
      const scale = Math.min(LOGO_BOX.width / picture.width, LOGO_BOX.height / picture.height);
      const width = picture.width * scale;
      const height = picture.height * scale;
      page.drawImage(picture, { x: A4.width - MARGIN - width, y: y - height, width, height });
      issuerWidth = contentWidth - width - 20;
      logoEnd = y - height;
    } catch {
      // Not a picture this can read: the document goes without it.
    }
  }

  // The laboratory.
  const [issuerName, ...issuerLines] = invoice.issuer;
  write(issuerName ?? "", { font: bold, size: 13, gap: 2, width: issuerWidth });
  for (const line of issuerLines) write(line, { color: SOFT, size: 9, width: issuerWidth });
  y = Math.min(y, logoEnd) - 22;

  // The title.
  write(invoice.title, { font: bold, size: 18 });
  y -= 14;

  // The customer on the left, the dates on the right.
  const top = y;
  const half = contentWidth / 2 - 10;
  write(invoice.customerHeading, { font: bold, size: 8.5, color: SOFT, width: half, gap: 2 });
  const [customerName, ...customerLines] = invoice.customer;
  write(customerName ?? "", { font: bold, size: 10.5, width: half });
  for (const line of customerLines) write(line, { width: half });
  const leftEnd = y;

  y = top;
  const factsX = MARGIN + contentWidth / 2 + 10;
  const labelWidth = Math.max(
    ...invoice.facts.map(([label]) =>
      regular.widthOfTextAtSize(drawable(regular, `${label}:`), 9.5),
    ),
    0,
  );
  for (const [label, value] of invoice.facts) {
    const rowTop = y;
    write(`${label}:`, { x: factsX, color: SOFT, width: labelWidth + 2 });
    const labelEnd = y;
    y = rowTop;
    write(value, { x: factsX + labelWidth + 10, font: bold });
    y = Math.min(y, labelEnd);
  }
  y = Math.min(y, leftEnd) - 24;

  // The table.
  const numberWidth = 34;
  const amountWidth = 100;
  const descriptionX = MARGIN + numberWidth;
  const descriptionWidth = contentWidth - numberWidth - amountWidth - 10;
  const right = A4.width - MARGIN;
  const rightAligned = (text: string, font: PDFFont, size: number) =>
    right - font.widthOfTextAtSize(drawable(font, text), size);

  function tableHead() {
    const size = 8.5;
    page.drawText(drawable(bold, invoice.columns[0]), {
      x: MARGIN,
      y: y - size,
      size,
      font: bold,
      color: SOFT,
    });
    page.drawText(drawable(bold, invoice.columns[1]), {
      x: descriptionX,
      y: y - size,
      size,
      font: bold,
      color: SOFT,
    });
    page.drawText(drawable(bold, invoice.columns[2]), {
      x: rightAligned(invoice.columns[2], bold, size),
      y: y - size,
      size,
      font: bold,
      color: SOFT,
    });
    y -= size * 1.4 + 4;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 0.8, color: INK });
    y -= 6;
  }

  room(60);
  tableHead();
  const size = 9.5;
  const leading = size * 1.4;
  for (const [number, description, amount] of invoice.rows) {
    const lines = lineOf(regular, description, descriptionWidth, size);
    const height = Math.max(lines.length, 1) * leading + 8;
    if (room(height)) tableHead();
    page.drawText(drawable(regular, number), {
      x: MARGIN,
      y: y - size,
      size,
      font: regular,
      color: INK,
    });
    page.drawText(drawable(regular, amount), {
      x: rightAligned(amount, regular, size),
      y: y - size,
      size,
      font: regular,
      color: INK,
    });
    for (const line of lines) {
      page.drawText(line, { x: descriptionX, y: y - size, size, font: regular, color: INK });
      y -= leading;
    }
    if (lines.length === 0) y -= leading;
    y -= 3;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 0.4, color: LINE });
    y -= 5;
  }

  // The total, where the page has one.
  room(40);
  y -= 6;
  if (invoice.total === undefined) {
    y -= 16;
  } else {
    const totalSize = 12;
    const totalText = drawable(bold, invoice.total);
    const totalX = right - bold.widthOfTextAtSize(totalText, totalSize);
    const labelText = drawable(bold, invoice.totalLabel ?? "");
    page.drawText(labelText, {
      x: totalX - 14 - bold.widthOfTextAtSize(labelText, totalSize),
      y: y - totalSize,
      size: totalSize,
      font: bold,
      color: INK,
    });
    page.drawText(totalText, {
      x: totalX,
      y: y - totalSize,
      size: totalSize,
      font: bold,
      color: INK,
    });
    y -= totalSize * 1.4 + 22;
  }

  // Notes, each paragraph by itself, then the small print.
  for (const note of invoice.notes) {
    for (const paragraph of note.split(/\r?\n/)) write(paragraph, { gap: 0 });
    y -= 8;
  }
  if (invoice.footer.length > 0) y -= 6;
  for (const text of invoice.footer) {
    for (const paragraph of text.split(/\r?\n/)) write(paragraph, { size: 8.5, color: SOFT });
  }

  if (pages.length > 1) {
    pages.forEach((sheet, index) => {
      const text = drawable(regular, `${invoice.pageWord} ${index + 1}/${pages.length}`);
      sheet.drawText(text, {
        x: (A4.width - regular.widthOfTextAtSize(text, 8)) / 2,
        y: 30,
        size: 8,
        font: regular,
        color: SOFT,
      });
    });
  }

  return pdf.save();
}
