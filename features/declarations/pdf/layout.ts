import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { wrapText } from "@/features/invoices/pdf/layout";

// The declaration of a product made to order (Annex XIII), printed on the laboratory's
// own form (`public/templates/izjava.pdf`, the owner's file of 2027-01-02). The form is
// a fillable PDF: where each value goes is read from the form's own fields, so nothing
// here knows a coordinate. The page of the form is drawn as a background, the values are
// written over it with the letters of every PDF made here (they have č, ć and đ), and
// the result has no fields: it is a sheet to print and sign, not a form to type into.
//
// A page of the form has seven rows. More products, or a product with more materials
// than a row holds, go on with a further page of the same form.

export interface DeclarationProduct {
  /** "Naziv proizvoda": the kind of work. */
  name: string;
  /** "Identifikacija materijala": one text per material, as it is to be read. */
  materials: string[];
}

export interface DeclarationSheet {
  /** The title of the file's own description. */
  documentTitle: string;
  /** "Redni broj izjave". */
  number: string;
  /** "Ime doktora dentalne medicine / naziv ustanove / trgovačkog društva". */
  orderer: string;
  /** "Redni broj radnog naloga". */
  workOrder: string;
  laboratoryName: string;
  laboratoryAddress: string;
  /** "… za uporabu pacijenta": a name, or a code where there is no name. */
  patient: string;
  /** The line "(Mjesto, datum)": "Split, 02.01.2027.". */
  placeAndDate: string;
  products: DeclarationProduct[];
}

export interface DeclarationFonts {
  regular: Uint8Array | ArrayBuffer;
  bold: Uint8Array | ArrayBuffer;
}

/** How many rows of products a page of the form has. */
export const FORM_ROWS = 7;

// The names the form gives its fields.
const FIELD = {
  number: "1",
  orderer: "2",
  workOrder: "101",
  laboratoryName: "5",
  laboratoryAddress: "6",
  patient: "102",
  placeAndDate: "9",
  product: (row: number) => `NAZIV PROIZVODARow${row}`,
  materials: (row: number) => `fill_${3 * row - 1}`,
  yes: (row: number) => `Check Box${2 * row - 1}`,
} as const;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const INK = rgb(0.07, 0.09, 0.15);
/** A value of a field: on one line in these sizes, else on two lines in those below. */
const LINE_SIZES = [11, 10, 9, 8];
const TWO_LINE_SIZES = [8, 7, 6];
const CELL_SIZES = [8, 7.5, 7, 6.5, 6, 5.5];
const CELL_PAD = 3;
const LEADING = 1.2;

/** Text the font can draw: known letters only. A line break is kept as a space. */
function drawable(font: PDFFont, text: string): string {
  const known = new Set(font.getCharacterSet());
  let result = "";
  for (const character of text.replace(/\s+/g, " ").trim()) {
    result += known.has(character.codePointAt(0) ?? 0) ? character : "?";
  }
  return result;
}

/** Where the form's fields are, by their names. */
async function readBoxes(template: Uint8Array | ArrayBuffer): Promise<Map<string, Box>> {
  const form = (await PDFDocument.load(template)).getForm();
  const boxes = new Map<string, Box>();
  for (const field of form.getFields()) {
    const widget = field.acroField.getWidgets()[0];
    if (widget) boxes.set(field.getName(), widget.getRectangle());
  }
  return boxes;
}

/** How many lines of a size fit a cell. */
function linesIn(box: Box, size: number): number {
  return Math.max(1, Math.floor((box.height - 2 * CELL_PAD) / (size * LEADING)));
}

interface Row {
  name: string;
  /** The lines of the materials' cell, already fitted, and the size they were fitted at. */
  lines: string[];
  size: number;
}

/**
 * The rows a product takes. Each material begins a line of its own while that fits the
 * cell; otherwise they run on after one another in the smallest letters; and what still
 * does not fit goes on in a further row of the same product.
 */
function rowsOf(product: DeclarationProduct, cell: Box, font: PDFFont): Row[] {
  const width = cell.width - 2 * CELL_PAD;
  const materials = product.materials.map((material) => drawable(font, material)).filter(Boolean);
  const wrap = (text: string, size: number) =>
    wrapText(text, width, (part) => font.widthOfTextAtSize(part, size));

  for (const size of CELL_SIZES) {
    const lines = materials.flatMap((material) => wrap(material, size));
    if (lines.length <= linesIn(cell, size)) return [{ name: product.name, lines, size }];
  }

  const size = CELL_SIZES[CELL_SIZES.length - 1] as number;
  const lines = wrap(materials.join("; "), size);
  const perRow = linesIn(cell, size);
  const rows: Row[] = [];
  for (let start = 0; start < lines.length; start += perRow) {
    rows.push({ name: product.name, lines: lines.slice(start, start + perRow), size });
  }
  return rows;
}

export async function drawDeclarationPdf(
  sheet: DeclarationSheet,
  template: Uint8Array | ArrayBuffer,
  fonts: DeclarationFonts,
): Promise<Uint8Array> {
  const boxes = await readBoxes(template);
  const boxOf = (name: string): Box => {
    const box = boxes.get(name);
    if (!box) throw new Error("The declaration form lacks a field");
    return box;
  };

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  // The page of the form without its fields: what is printed on it, and nothing to type.
  const [form] = await pdf.embedPdf(template, [0]);
  if (!form) throw new Error("The declaration form has no page");
  pdf.setTitle(sheet.documentTitle);
  pdf.setLanguage("hr");
  pdf.setCreator("Dental Laboratory Management System");
  pdf.setProducer("Dental Laboratory Management System");

  /**
   * A value in a field: on one line in the largest letters that fit, on two lines in
   * smaller ones when a line is too short for it (a long name as the work order), and
   * cut only when two lines of the smallest do not hold it. In the middle of a grey
   * field; standing "on" a dotted line, at its left end.
   */
  function line(page: PDFPage, box: Box, value: string, place: "field" | "on-line") {
    const text = drawable(regular, value);
    if (!text) return;
    const room = box.width - 2 * CELL_PAD;
    const widthOf = (part: string, size: number) => regular.widthOfTextAtSize(part, size);
    const draw = (part: string, size: number, y: number) =>
      page.drawText(part, {
        x: place === "field" ? box.x + (box.width - widthOf(part, size)) / 2 : box.x + CELL_PAD,
        y,
        size,
        font: regular,
        color: INK,
      });

    const single = LINE_SIZES.find((candidate) => widthOf(text, candidate) <= room);
    if (single !== undefined) {
      const letters = regular.heightAtSize(single, { descender: false });
      draw(
        text,
        single,
        place === "field" ? box.y + (box.height - letters) / 2 + single * 0.12 : box.y + 4,
      );
      return;
    }

    const smallest = TWO_LINE_SIZES[TWO_LINE_SIZES.length - 1] as number;
    const wrapped = (size: number) => wrapText(text, room, (part) => widthOf(part, size));
    const size = TWO_LINE_SIZES.find((candidate) => wrapped(candidate).length <= 2) ?? smallest;
    const lines = wrapped(size);
    const first = lines[0] as string;
    let second = lines[1] ?? "";
    if (lines.length > 2) {
      second = lines.slice(1).join(" ");
      while (second.length > 1 && widthOf(`${second}…`, size) > room) second = second.slice(0, -1);
      second = `${second}…`;
    }
    const step = size * LEADING;
    const low = place === "field" ? box.y + (box.height - 2 * step) / 2 + size * 0.25 : box.y + 4;
    draw(first, size, low + step);
    if (second) draw(second, size, low);
  }

  /** Lines in a cell of the table, from its top, the block in the middle of its height. */
  function cell(page: PDFPage, box: Box, lines: string[], size: number) {
    const step = size * LEADING;
    const top = box.y + box.height - (box.height - lines.length * step) / 2;
    lines.forEach((text, index) => {
      page.drawText(text, {
        x: box.x + CELL_PAD,
        y: top - (index + 1) * step + size * 0.25,
        size,
        font: regular,
        color: INK,
      });
    });
  }

  /** The kind of work in its narrow cell: smaller letters first, cut when nothing fits. */
  function productName(page: PDFPage, box: Box, value: string) {
    const width = box.width - 2 * CELL_PAD;
    const text = drawable(regular, value);
    if (!text) return;
    for (const size of CELL_SIZES) {
      const lines = wrapText(text, width, (part) => regular.widthOfTextAtSize(part, size));
      if (lines.length <= linesIn(box, size)) return cell(page, box, lines, size);
    }
    const size = CELL_SIZES[CELL_SIZES.length - 1] as number;
    const all = wrapText(text, width, (part) => regular.widthOfTextAtSize(part, size));
    const kept = all.slice(0, linesIn(box, size));
    kept[kept.length - 1] = `${(kept[kept.length - 1] ?? "").slice(0, -1)}…`;
    cell(page, box, kept, size);
  }

  /** "DA": an X in the box. */
  function tick(page: PDFPage, box: Box) {
    const size = Math.min(box.width, box.height) * 0.72;
    const width = bold.widthOfTextAtSize("X", size);
    const letters = bold.heightAtSize(size, { descender: false });
    page.drawText("X", {
      x: box.x + (box.width - width) / 2,
      y: box.y + (box.height - letters) / 2 + size * 0.1,
      size,
      font: bold,
      color: INK,
    });
  }

  const materialsCell = boxOf(FIELD.materials(1));
  const rows = sheet.products.flatMap((product) => rowsOf(product, materialsCell, regular));
  const pages = Math.max(1, Math.ceil(rows.length / FORM_ROWS));

  for (let index = 0; index < pages; index += 1) {
    const page = pdf.addPage([form.width, form.height]);
    page.drawPage(form, { x: 0, y: 0 });

    // What the sheet is about is said on every page of it.
    line(page, boxOf(FIELD.number), sheet.number, "field");
    line(page, boxOf(FIELD.orderer), sheet.orderer, "field");
    line(page, boxOf(FIELD.workOrder), sheet.workOrder, "field");
    line(page, boxOf(FIELD.laboratoryName), sheet.laboratoryName, "field");
    line(page, boxOf(FIELD.laboratoryAddress), sheet.laboratoryAddress, "field");
    line(page, boxOf(FIELD.patient), sheet.patient, "on-line");
    line(page, boxOf(FIELD.placeAndDate), sheet.placeAndDate, "field");

    rows.slice(index * FORM_ROWS, (index + 1) * FORM_ROWS).forEach((row, position) => {
      const number = position + 1;
      productName(page, boxOf(FIELD.product(number)), row.name);
      cell(page, boxOf(FIELD.materials(number)), row.lines, row.size);
      // Every product is declared to meet the requirements in full (the owner,
      // 2027-01-02: "checkbox always needs to be x marked on YES").
      tick(page, boxOf(FIELD.yes(number)));
    });

    if (pages > 1) {
      const label = `${index + 1}/${pages}`;
      page.drawText(label, {
        x: form.width - 40 - regular.widthOfTextAtSize(label, 8),
        y: form.height - 24,
        size: 8,
        font: regular,
        color: INK,
      });
    }
  }

  return pdf.save();
}
