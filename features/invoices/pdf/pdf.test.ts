// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatDate, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { ClinicOrder, InvoiceDocument } from "../schemas";
import { buildOrderPage } from "./order-page";
import { invoicePage } from "./document";
import { drawInvoicePdf, wrapText } from "./layout";

// The PDF of an invoice is drawn and then read back as text: what the invoice says is on
// the page, with Croatian letters, and nothing of a patient can be (BUILD_PHASES Phase
// 12). Every name and number here is invented.

const fonts = {
  regular: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans.ttf"))),
  bold: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans-Bold.ttf"))),
};

function invoice(lines: number): InvoiceDocument {
  return {
    invoiceId: "bbbbbbbb-0000-4000-8000-000000000001",
    ready: false,
    bucket: "documents",
    path: "invoices/bbbbbbbb-0000-4000-8000-000000000001",
    fileName: "Racun-7-2027.pdf",
    number: "7/2027",
    kind: "r1",
    issueDate: "2027-01-08",
    deliveryDate: "2027-01-07",
    dueDate: "2027-01-23",
    amount: (lines * 180).toFixed(2),
    note: "Hvala na suradnji.",
    footerNote: "Izmišljena napomena o PDV-u za probu.",
    issuer: {
      name: "Zubotehnički laboratorij Šćepić",
      address: "Đurđevačka 5, 10000 Zagreb",
      oib: "12345678903",
      iban: "HR1210010051863000160",
      contact: "01 555 0100",
    },
    customer: { name: "Ordinacija Čižmek", address: "Žuta ulica 3, Split", oib: "98765432106" },
    items: Array.from({ length: lines }, (_, index) => ({
      position: index + 1,
      jobNumber: `2027-${String(index + 1).padStart(4, "0")}`,
      description: "Cirkonska krunica",
      dentistName: index % 2 === 0 ? "dr. Željka Đurić" : null,
      amount: "180.00",
    })),
  };
}

async function textOf(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true }).promise;
  const parts: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    for (const item of content.items) if ("str" in item) parts.push(item.str);
  }
  return { pages: document.numPages, text: parts.join(" ").replace(/\s+/g, " ") };
}

describe("the PDF of an invoice", () => {
  it("says what the invoice says, with Croatian letters", async () => {
    const bytes = await drawInvoicePdf(invoicePage(invoice(3)), fonts);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const { pages, text } = await textOf(bytes);
    expect(pages).toBe(1);
    for (const expected of [
      "Račun br. 7/2027",
      "Zubotehnički laboratorij Šćepić",
      "Đurđevačka 5, 10000 Zagreb",
      "OIB: 12345678903",
      "IBAN: HR1210010051863000160",
      "Ordinacija Čižmek",
      "OIB: 98765432106",
      "08.01.2027.",
      "07.01.2027.",
      "23.01.2027.",
      "Cirkonska krunica",
      "540,00",
      "Hvala na suradnji.",
      "Izmišljena napomena o PDV-u za probu.",
    ]) {
      expect(text, expected).toContain(expected);
    }
    // A line says the kind of work only (the owner, 2027-01-01).
    expect(text).not.toContain("2027-0001");
    expect(text).not.toContain("Željka");
    // The file is small enough to be sent in one piece.
    expect(bytes.length).toBeLessThan(200_000);
  });

  it("says of a record of cash that it is not an invoice", async () => {
    const record: InvoiceDocument = { ...invoice(1), kind: "cash", number: "G-3/2027" };
    const page = invoicePage(record);
    expect(page.title).toBe("Obračun br. G-3/2027");
    expect(page.documentTitle).toBe("Obračun G-3/2027");
    // The laboratory's sentence about VAT is for invoices; the record says what it is.
    expect(page.footer).toEqual(["Ovo nije račun. Obračun radova plaćenih u gotovini."]);
    const { text } = await textOf(await drawInvoicePdf(page, fonts));
    expect(text).toContain("Obračun br. G-3/2027");
    expect(text).toContain("Ovo nije račun.");
    expect(text).not.toContain("Račun br.");
    expect(text).not.toContain("Izmišljena napomena o PDV-u");
  });

  it("continues on further pages and numbers them", async () => {
    const { pages, text } = await textOf(await drawInvoicePdf(invoicePage(invoice(60)), fonts));
    expect(pages).toBeGreaterThan(1);
    expect(text).toContain(`Stranica 1/${pages}`);
    expect(text).toContain(`Stranica ${pages}/${pages}`);
    expect(text).toContain("60.");
    expect(text).toContain("10.800,00");
  });

  it("has no place for a patient", () => {
    const page = invoicePage(invoice(2));
    const everything = JSON.stringify(page).toLowerCase();
    expect(everything).not.toContain("pacijent");
    // A line is the kind of work: no job number, no dentist, nothing else.
    expect(page.rows[0]?.[1]).toBe("Cirkonska krunica");
    expect(page.rows[1]?.[1]).toBe("Cirkonska krunica");
    expect(everything).not.toContain("2027-0001");
    expect(everything).not.toContain("đurić");
  });

  it("breaks a long text into lines that fit", () => {
    const lines = wrapText("jedan dva tri četiri pet", 10, (text) => text.length);
    expect(lines).toEqual(["jedan dva", "tri četiri", "pet"]);
    expect(wrapText("", 10, (text) => text.length)).toEqual([]);
  });
});

describe("the PDF of a clinic's purchase order", () => {
  const source = invoice(2);
  const order: ClinicOrder = {
    number: "N-4/2027",
    orderDate: "2027-01-02",
    invoiceNumber: source.number,
    invoiceDate: source.issueDate,
    amount: source.amount,
    buyer: source.customer,
    supplier: source.issuer,
    items: source.items,
  };
  const page = buildOrderPage(order, {
    t: (word, values) => t(`invoices.order.pdf.${word}`, values),
    formatDate,
    formatMoney,
  });

  it("is the invoice the other way round: the clinic orders from the laboratory", async () => {
    expect(page.issuer[0]).toBe("Ordinacija Čižmek");
    expect(page.customerHeading).toBe("DOBAVLJAČ");
    expect(page.customer[0]).toBe("Zubotehnički laboratorij Šćepić");
    const { text } = await textOf(await drawInvoicePdf(page, fonts));
    for (const expected of [
      "Narudžbenica br. N-4/2027",
      "Datum narudžbe",
      "02.01.2027.",
      "Račun dobavljača",
      "7/2027 (08.01.2027.)",
      "Cirkonska krunica, posao 2027-0001, dr. Željka Đurić",
      "360,00 €",
      "Naručujemo izradu navedenih zubotehničkih radova.",
    ]) {
      expect(text, expected).toContain(expected);
    }
    // Nothing of the invoice's own words: no IBAN, no sentence about VAT.
    expect(text).not.toContain("IBAN");
    expect(text).not.toContain("PDV");
  });

  it("has no place for a patient", () => {
    expect(JSON.stringify(Object.keys(order))).not.toMatch(/patient/i);
  });
});

describe("a logo on a document", () => {
  // A picture of one pixel: enough for the code that reads a PNG.
  const pixel = new Uint8Array(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );

  /** How many pictures the first page of a PDF draws. */
  async function picturesOf(bytes: Uint8Array): Promise<number> {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const document = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true })
      .promise;
    const list = await (await document.getPage(1)).getOperatorList();
    return list.fnArray.filter((operator) => operator === pdfjs.OPS.paintImageXObject).length;
  }

  it("is drawn once, on the first page, and the words stay", async () => {
    const without = await drawInvoicePdf(invoicePage(invoice(3)), fonts);
    const withLogo = await drawInvoicePdf(invoicePage(invoice(3)), fonts, pixel);
    expect(await picturesOf(without)).toBe(0);
    expect(await picturesOf(withLogo)).toBe(1);
    const { pages, text } = await textOf(withLogo);
    expect(pages).toBe(1);
    expect(text).toContain("Zubotehnički laboratorij Šćepić");
    expect(text).toContain("Račun br. 7/2027");
  });

  it("keeps a long name clear of it by breaking the line", async () => {
    const long = invoice(1);
    long.issuer.name =
      "Zubotehnički laboratorij s vrlo dugačkim izmišljenim nazivom društva d.o.o.";
    const { text } = await textOf(await drawInvoicePdf(invoicePage(long), fonts, pixel));
    // Every word is still there, on two lines now.
    for (const word of long.issuer.name.split(" ")) expect(text).toContain(word);
  });

  it("never holds a document up: bytes that are no picture are left out", async () => {
    const broken = new TextEncoder().encode("this is not a PNG");
    const bytes = await drawInvoicePdf(invoicePage(invoice(2)), fonts, broken);
    expect(await picturesOf(bytes)).toBe(0);
    expect((await textOf(bytes)).text).toContain("Račun br. 7/2027");
  });
});
