// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { drawDeclarationPdf, FORM_ROWS, type DeclarationSheet } from "./layout";

// The declaration is drawn on the laboratory's form and read back: each value is where
// the form has its field, the "DA" box of every product is marked and no "NE" box is,
// and the sheet that comes out is not a form any more. Every name here is invented.

const file = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), name)));
const template = file("public/templates/izjava.pdf");
const fonts = {
  regular: file("public/fonts/DejaVuSans.ttf"),
  bold: file("public/fonts/DejaVuSans-Bold.ttf"),
};

function sheet(products: DeclarationSheet["products"]): DeclarationSheet {
  return {
    documentTitle: "Izjava 12",
    number: "12",
    orderer: "Ordinacija Čižmek d.o.o.",
    workOrder: "N-3/2027",
    laboratoryName: "Zubotehnički laboratorij Šćepić",
    laboratoryAddress: "Đurđevačka 5, 10000 Zagreb",
    patient: "Đurđa Šćepić",
    placeAndDate: "Zagreb, 02.01.2027.",
    products,
  };
}

interface Word {
  text: string;
  x: number;
  y: number;
}

async function wordsOf(bytes: Uint8Array): Promise<Word[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true }).promise;
  const pages: Word[][] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    const words: Word[] = [];
    for (const item of content.items) {
      if ("str" in item && item.str.trim()) {
        words.push({ text: item.str, x: item.transform[4], y: item.transform[5] });
      }
    }
    pages.push(words);
  }
  return pages;
}

/** Where the form has its fields, as the form itself says. */
async function boxes() {
  const form = (await PDFDocument.load(template)).getForm();
  return new Map(
    form
      .getFields()
      .map((field) => [field.getName(), field.acroField.getWidgets()[0]!.getRectangle()] as const),
  );
}

function inside(word: Word, box: { x: number; y: number; width: number; height: number }) {
  return (
    word.x >= box.x - 1 &&
    word.x <= box.x + box.width + 1 &&
    word.y >= box.y - 1 &&
    word.y <= box.y + box.height + 1
  );
}

const crown = { name: "Cirkonska krunica", materials: ["Cirkonij, LOT ZR-100"] };
const bridge = {
  name: "Most",
  materials: ["Cirkonij, LOT ZR-100", "Keramika, LOT KER-7"],
};

describe("the declaration PDF", () => {
  it("writes each value into the field the form has for it", async () => {
    const [page] = await wordsOf(await drawDeclarationPdf(sheet([crown, bridge]), template, fonts));
    const fields = await boxes();
    const at = (text: string) => page!.find((word) => word.text === text);

    for (const [text, field] of [
      ["12", "1"],
      ["Ordinacija Čižmek d.o.o.", "2"],
      ["N-3/2027", "101"],
      ["Zubotehnički laboratorij Šćepić", "5"],
      ["Đurđevačka 5, 10000 Zagreb", "6"],
      ["Đurđa Šćepić", "102"],
      // The line "(Mjesto, datum)".
      ["Zagreb, 02.01.2027.", "9"],
      // The cell of the product's name is narrow: two words, two lines.
      ["Cirkonska", "NAZIV PROIZVODARow1"],
      ["krunica", "NAZIV PROIZVODARow1"],
      ["Cirkonij, LOT ZR-100", "fill_2"],
      ["Most", "NAZIV PROIZVODARow2"],
      ["Keramika, LOT KER-7", "fill_5"],
    ] as const) {
      const word = at(text);
      expect(word, text).toBeDefined();
      expect(inside(word!, fields.get(field)!), `${text} in ${field}`).toBe(true);
    }
    // The form's own words are still there: it is the laboratory's form, not a copy.
    expect(page!.some((word) => word.text.includes("I Z J A V A"))).toBe(true);
  });

  it("marks DA for every product, and never NE", async () => {
    const [page] = await wordsOf(await drawDeclarationPdf(sheet([crown, bridge]), template, fonts));
    const fields = await boxes();
    const marks = page!.filter((word) => word.text === "X");

    expect(marks).toHaveLength(2);
    expect(inside(marks[0]!, fields.get("Check Box1")!)).toBe(true);
    expect(inside(marks[1]!, fields.get("Check Box3")!)).toBe(true);
    for (const row of [1, 2, 3, 4, 5, 6, 7]) {
      const no = fields.get(`Check Box${2 * row}`)!;
      expect(marks.some((mark) => inside(mark, no))).toBe(false);
    }
  });

  it("is a sheet to print, with nothing left to type into", async () => {
    const bytes = await drawDeclarationPdf(sheet([crown]), template, fonts);
    const made = await PDFDocument.load(bytes);
    expect(made.getForm().getFields()).toHaveLength(0);
    expect(made.getPageCount()).toBe(1);
    expect(made.getTitle()).toBe("Izjava 12");
  });

  it("goes on with a second page of the form after seven products", async () => {
    const many = Array.from({ length: FORM_ROWS + 2 }, (_, index) => ({
      name: `Krunica ${index + 1}`,
      materials: [`Cirkonij, LOT ZR-${index + 1}`],
    }));
    const pages = await wordsOf(await drawDeclarationPdf(sheet(many), template, fonts));
    expect(pages).toHaveLength(2);
    // Whose sheet it is stands on both pages; the eighth product is the first row of the second.
    const fields = await boxes();
    for (const page of pages) {
      expect(page.some((word) => word.text === "Đurđa Šćepić")).toBe(true);
      expect(page.some((word) => word.text === "12")).toBe(true);
    }
    const eighth = pages[1]!.find((word) => word.text === "Krunica 8");
    expect(inside(eighth!, fields.get("NAZIV PROIZVODARow1")!)).toBe(true);
    expect(pages[0]!.filter((word) => word.text === "X")).toHaveLength(FORM_ROWS);
    expect(pages[1]!.filter((word) => word.text === "X")).toHaveLength(2);
    expect(pages[1]!.some((word) => word.text === "2/2")).toBe(true);
  });

  it("lets a product with many materials take further rows, each marked", async () => {
    const heavy = {
      name: "Most na implantatima",
      materials: Array.from(
        { length: 14 },
        (_, index) => `Materijal dugog naziva ${index + 1}, LOT SERIJA-${1000 + index}`,
      ),
    };
    const [page] = await wordsOf(await drawDeclarationPdf(sheet([heavy, crown]), template, fonts));
    const text = page!.map((word) => word.text).join(" ");
    for (let index = 0; index < 14; index += 1) {
      expect(text, `material ${index + 1}`).toContain(`SERIJA-${1000 + index}`);
    }
    const marks = page!.filter((word) => word.text === "X");
    expect(marks.length).toBeGreaterThan(2);
    // The crown follows in the next free row, with its own mark.
    expect(text).toContain("Cirkonska");
  });

  it("writes a long name on two lines of its field, whole", async () => {
    // The field of the work order is short, and holds the patient's name while the
    // clinic has made no purchase order.
    const long = "Marija Magdalena Horvat-Kovačević Šćepić";
    const drawn = await drawDeclarationPdf(
      { ...sheet([crown]), workOrder: long, patient: long },
      template,
      fonts,
    );
    const [page] = await wordsOf(drawn);
    const fields = await boxes();
    const within = (name: string) =>
      page!.filter((word) => inside(word, fields.get(name)!)).sort((a, b) => b.y - a.y);

    const workOrder = within("101");
    expect(workOrder).toHaveLength(2);
    expect(workOrder.map((word) => word.text).join(" ")).toBe(long);
    // The line at the bottom is long enough for the same name in one piece.
    expect(within("102").map((word) => word.text)).toEqual([long]);
  });

  it("leaves a field empty where there is nothing to say", async () => {
    const bytes = await drawDeclarationPdf(
      { ...sheet([{ name: "Most", materials: [] }]), workOrder: "", laboratoryAddress: "" },
      template,
      fonts,
    );
    const [page] = await wordsOf(bytes);
    expect(page!.filter((word) => word.text === "X")).toHaveLength(1);
    expect(page!.some((word) => word.text === "N-3/2027")).toBe(false);
  });
});
