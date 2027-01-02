import { describe, expect, it } from "vitest";
import { todayInZagreb } from "@/lib/format";
import { fieldErrors } from "@/lib/validation/form-state";
import { EMAIL_NOTE_MAX, MAX_EMAIL_INVOICES } from "./rules";
import {
  coversKind,
  invoiceCorrectionSchema,
  invoiceEmailSchema,
  newInvoiceSchema,
  printedLines,
  readInvoiceIds,
} from "./schemas";

const CLINIC = "11111111-2222-3333-4444-555555555555";

const typed = {
  clinicId: CLINIC,
  number: " 12/2026 ",
  issueDate: "01.12.2026.",
  dueDate: "",
  amount: "1250,5",
  note: "",
};

function errorsOf(input: Record<string, string>) {
  const parsed = newInvoiceSchema.safeParse(input);
  return parsed.success ? {} : fieldErrors(parsed.error);
}

describe("the data of an uploaded invoice", () => {
  it("reads what was typed the Croatian way", () => {
    expect(newInvoiceSchema.parse(typed)).toEqual({
      clinicId: CLINIC,
      number: "12/2026",
      issueDate: "2026-12-01",
      dueDate: null,
      amount: "1250.5",
      note: null,
    });
  });

  it("keeps the amount as text, never as a float", () => {
    expect(newInvoiceSchema.parse({ ...typed, amount: "0,10" }).amount).toBe("0.1");
    expect(newInvoiceSchema.parse({ ...typed, amount: "9999999999,99" }).amount).toBe(
      "9999999999.99",
    );
    expect(newInvoiceSchema.parse({ ...typed, amount: "0" }).amount).toBe("0");
  });

  it("says in Croatian what is missing", () => {
    expect(errorsOf({ ...typed, clinicId: "" }).clinicId).toBe("Odaberite ordinaciju.");
    expect(errorsOf({ ...typed, number: "  " }).number).toBeTruthy();
    expect(errorsOf({ ...typed, issueDate: "" }).issueDate).toBeTruthy();
    expect(errorsOf({ ...typed, amount: "" }).amount).toBeTruthy();
  });

  it("refuses an amount that is ambiguous, negative or too precise", () => {
    expect(errorsOf({ ...typed, amount: "1.500" }).amount).toBeTruthy();
    expect(errorsOf({ ...typed, amount: "-5" }).amount).toBeTruthy();
    expect(errorsOf({ ...typed, amount: "10,005" }).amount).toBeTruthy();
    expect(errorsOf({ ...typed, amount: "10000000000" }).amount).toBe(
      "Iznos nije ispravan. Upišite iznos s najviše dvije decimale.",
    );
  });

  it("refuses a date of issue that has not come yet", () => {
    const year = Number(todayInZagreb().slice(0, 4)) + 1;
    expect(errorsOf({ ...typed, issueDate: `01.01.${year}.` }).issueDate).toBe(
      "Datum izdavanja ne može biti u budućnosti. Provjerite datum.",
    );
    expect(errorsOf({ ...typed, issueDate: todayInZagreb() })).toEqual({});
  });

  it("refuses a due date before the date of issue", () => {
    expect(errorsOf({ ...typed, dueDate: "30.11.2026." }).dueDate).toBe(
      "Datum dospijeća ne može biti prije datuma izdavanja.",
    );
    expect(errorsOf({ ...typed, dueDate: "01.12.2026." })).toEqual({});
  });

  it("checks a correction the same way, without the clinic", () => {
    const data = {
      number: typed.number,
      issueDate: typed.issueDate,
      dueDate: typed.dueDate,
      amount: typed.amount,
      note: typed.note,
    };
    expect(invoiceCorrectionSchema.parse({ ...data, note: " Ispravak " })).toEqual({
      number: "12/2026",
      issueDate: "2026-12-01",
      dueDate: null,
      amount: "1250.5",
      note: "Ispravak",
    });
    expect(invoiceCorrectionSchema.safeParse({ ...data, dueDate: "01.01.2020." }).success).toBe(
      false,
    );
  });
});

describe("the form that sends invoices by e-mail", () => {
  const KEY = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const id = (n: number) => `11111111-2222-4333-8444-${String(n).padStart(12, "0")}`;
  const form = (changes: Record<string, unknown> = {}) => ({
    requestKey: KEY,
    recipient: "Knjigovodstvo@Primjer.hr ",
    note: "",
    invoiceIds: readInvoiceIds(JSON.stringify([id(1), id(2)])),
    ...changes,
  });
  const errorsOf = (input: Record<string, unknown>) => {
    const parsed = invoiceEmailSchema.safeParse(input);
    return parsed.success ? {} : fieldErrors(parsed.error);
  };
  const selection = `Odaberite najmanje jedan, a najviše ${MAX_EMAIL_INVOICES} računa.`;

  it("reads the address in small letters, an empty note as none, and the chosen invoices", () => {
    expect(invoiceEmailSchema.parse(form())).toEqual({
      requestKey: KEY,
      recipient: "knjigovodstvo@primjer.hr",
      note: null,
      invoiceIds: [id(1), id(2)],
    });
  });

  it("takes one address only, and says so in Croatian", () => {
    for (const recipient of [
      "",
      "nije adresa",
      "a@b",
      "a@primjer.hr, b@primjer.hr",
      "a@primjer.hr;b@primjer.hr",
      "Ana <ana@primjer.hr>",
      "ana@primjer.hr\nbcc: netko@primjer.hr",
    ]) {
      const errors = errorsOf(form({ recipient }));
      expect(errors.recipient, recipient).toMatch(/^(Upišite|Ovo polje)/);
    }
  });

  it("wants between one invoice and the most a message carries, each once", () => {
    const many = Array.from({ length: MAX_EMAIL_INVOICES + 1 }, (_, n) => id(n));
    expect(errorsOf(form({ invoiceIds: many.slice(0, MAX_EMAIL_INVOICES) }))).toEqual({});
    for (const invoiceIds of [[], many, [id(1), id(1)], ["x"], null, "not a list", [7]]) {
      expect(errorsOf(form({ invoiceIds })).invoiceIds, JSON.stringify(invoiceIds)).toBe(selection);
    }
    expect(readInvoiceIds("{not json")).toBeNull();
  });

  it("refuses a note longer than the database keeps", () => {
    expect(errorsOf(form({ note: "a".repeat(EMAIL_NOTE_MAX) }))).toEqual({});
    expect(errorsOf(form({ note: "a".repeat(EMAIL_NOTE_MAX + 1) })).note).toBeTruthy();
  });
});

describe("what an invoice's row of a job prints and covers", () => {
  // As `invoice_items.lines` holds it: a line per kind of work the invoice covers.
  const lines = [
    { description: "Rad jedan", amount: 3000, kinds: [{ work_type_id: "k1", quantity: 1 }] },
    { description: "Rad dva", amount: 2500, kinds: [{ work_type_id: "k2", quantity: 1 }] },
  ];

  it("reads the printed lines with the kinds each is about", () => {
    expect(printedLines(lines)).toEqual([
      { description: "Rad jedan", amount: "3000", kinds: ["k1"] },
      { description: "Rad dva", amount: "2500", kinds: ["k2"] },
    ]);
    expect(printedLines(null)).toBeNull();
    expect(printedLines([])).toBeNull();
    expect(printedLines([{ description: 5 }])).toBeNull();
  });

  it("covers the kinds its lines name, and the whole job where it has no lines", () => {
    expect(coversKind(lines, "k1")).toBe(true);
    expect(coversKind(lines, "k2")).toBe(true);
    // The third kind was paid in cash and is not on the invoice.
    expect(coversKind(lines, "k3")).toBe(false);
    // A job asked about as a whole, and a row made before the lines were kept.
    expect(coversKind(lines, null)).toBe(true);
    expect(coversKind(null, "k3")).toBe(true);
  });
});
