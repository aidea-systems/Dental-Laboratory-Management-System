// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { drawInvoicePdf } from "@/features/invoices/pdf/layout";
import { formatDate } from "@/lib/format";
import { t, tk } from "@/lib/i18n";
import { createJobOrderSchema, readJobOrderDocument } from "../schemas";
import { buildJobOrderPage } from "./job-order-page";

// A clinic's purchase order for kinds of work of a job is drawn and read back as text: it
// says who orders, from whom and what, and nothing of an amount, a material or a patient
// (the owner, 2027-01-02: "Items only, no prices"). Every name and number here is invented.

const fonts = {
  regular: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans.ttf"))),
  bold: new Uint8Array(readFileSync(path.join(process.cwd(), "public/fonts/DejaVuSans-Bold.ttf"))),
};

async function textOf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true }).promise;
  const parts: string[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    for (const item of content.items) if ("str" in item) parts.push(item.str);
  }
  return parts.join(" ").replace(/\s+/g, " ");
}

// As `job_order_document` answers.
const answer = {
  order_id: "cccccccc-0000-4000-8000-000000000001",
  clinic_id: "cccccccc-0000-4000-8000-000000000002",
  number: "N-4/2027",
  order_date: "2027-01-02",
  job_number: "JOB-0003",
  dentist_name: "dr. Željka Đurić",
  buyer: { name: "Ordinacija Čižmek", address: "Žuta ulica 3, Split", oib: "98765432106" },
  supplier: { name: "Zubotehnički laboratorij Šćepić", address: null, oib: null },
  items: [
    { position: 1, name: "Cirkonska krunica", quantity: 3 },
    { position: 2, name: "Most", quantity: 1 },
  ],
};

const words = (kind?: "clinic" | "laboratory") => ({
  t: (
    word: Parameters<Parameters<typeof buildJobOrderPage>[1]["t"]>[0],
    values?: Record<string, string>,
  ) => (word === "doctor" ? tk(kind, "orders.pdf.doctor") : t(`orders.pdf.${word}`, values)),
  formatDate,
});

describe("what a job's purchase order is drawn from", () => {
  it("is read as the database answers it", () => {
    const order = readJobOrderDocument(answer);
    expect(order).toMatchObject({
      number: "N-4/2027",
      orderDate: "2027-01-02",
      jobNumber: "JOB-0003",
      dentistName: "dr. Željka Đurić",
      supplier: { name: "Zubotehnički laboratorij Šćepić", address: null, oib: null },
    });
    expect(order?.items).toEqual([
      { position: 1, name: "Cirkonska krunica", quantity: 3 },
      { position: 2, name: "Most", quantity: 1 },
    ]);
  });

  it("is refused when it is something else", () => {
    expect(readJobOrderDocument(null)).toBeNull();
    expect(readJobOrderDocument({ ...answer, number: 4 })).toBeNull();
    expect(readJobOrderDocument({ ...answer, buyer: null })).toBeNull();
    expect(readJobOrderDocument({ ...answer, items: [{ position: 1, name: "Most" }] })).toBeNull();
  });

  it("has no place for an amount or a patient", () => {
    const order = readJobOrderDocument({ ...answer, amount: "100.00", patient: "Netko" });
    expect(JSON.stringify(order)).not.toMatch(/amount|price|patient|Netko/i);
  });
});

describe("the PDF of a job's purchase order", () => {
  const order = readJobOrderDocument(answer);
  if (!order) throw new Error("The example order is not readable");
  const page = buildJobOrderPage(order, words());

  it("says who orders, from whom and what, with quantities and no total", async () => {
    expect(page.issuer).toEqual(["Ordinacija Čižmek", "Žuta ulica 3, Split", "OIB: 98765432106"]);
    // A laboratory that has not entered its details is named and nothing more.
    expect(page.customer).toEqual(["Zubotehnički laboratorij Šćepić"]);
    expect(page.total).toBeUndefined();
    const text = await textOf(await drawInvoicePdf(page, fonts));
    for (const expected of [
      "Narudžbenica br. N-4/2027",
      "DOBAVLJAČ",
      "Datum narudžbe",
      "02.01.2027.",
      "Posao",
      "JOB-0003",
      "Doktor",
      "dr. Željka Đurić",
      "Vrsta rada",
      "Količina",
      "Cirkonska krunica",
      "Most",
      "Naručujemo izradu navedenih zubotehničkih radova.",
    ]) {
      expect(text, expected).toContain(expected);
    }
    expect(text).not.toContain("€");
    expect(text).not.toContain("Ukupno");
    expect(text).not.toContain("Iznos");
  });

  it("calls the person of a partner laboratory a contact person", () => {
    const partner = buildJobOrderPage(order, words("laboratory"));
    expect(partner.facts.at(-1)).toEqual(["Kontakt osoba", "dr. Željka Đurić"]);
  });
});

describe("the kinds ticked for a new order", () => {
  const job = "cccccccc-0000-4000-8000-000000000003";
  const kind = "cccccccc-0000-4000-8000-000000000004";

  it("are one or more kinds of work", () => {
    expect(createJobOrderSchema.safeParse({ jobId: job, workTypeIds: [kind] }).success).toBe(true);
  });

  it("are asked for with a sentence when nothing is ticked", () => {
    const result = createJobOrderSchema.safeParse({ jobId: job, workTypeIds: [] });
    expect(result.error?.issues[0]?.message).toBe("Označite barem jednu vrstu rada.");
  });

  it("are refused in Croatian when they are no kinds at all", () => {
    const result = createJobOrderSchema.safeParse({ jobId: job, workTypeIds: ["x"] });
    expect(result.error?.issues[0]?.message).toBe(
      "Odabrane vrste radova više nisu na ovom poslu. Osvježite stranicu i pokušajte ponovno.",
    );
  });
});
