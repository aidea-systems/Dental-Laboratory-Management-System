import { describe, expect, it } from "vitest";
import { todayInZagreb } from "@/lib/format";
import { fieldErrors } from "@/lib/validation/form-state";
import { invoiceCorrectionSchema, newInvoiceSchema } from "./schemas";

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
