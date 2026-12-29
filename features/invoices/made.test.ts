import { describe, expect, it } from "vitest";
import { todayInZagreb } from "@/lib/format";
import { fieldErrors } from "@/lib/validation/form-state";
import { invoiceFileName, invoiceListBook } from "./month-list";
import {
  invoiceSettingsSchema,
  isNumberFormat,
  madeInvoiceSchema,
  NUMBER_FORMATS,
  numberExample,
  readInvoiceDocument,
  readJobIds,
  voidInvoiceSchema,
} from "./schemas";

// Phase 12: an invoice made from jobs. Every name and number here is invented.

const CLINIC = "11111111-2222-3333-4444-555555555555";
const JOB_A = "aaaaaaaa-0000-4000-8000-000000000001";
const JOB_B = "aaaaaaaa-0000-4000-8000-000000000002";
const KEY = "bbbbbbbb-0000-4000-8000-000000000001";

const settings = {
  name: " Zubotehnički laboratorij Primjer ",
  address: "Ulica lipa 5, 10000 Zagreb",
  oib: "12345678903",
  iban: "hr12 1001 0051 8630 0016 0",
  contact: "",
  footer: "",
  paymentDays: "15",
  numberFormat: "{n}/{y}",
};

function day(offset: number): string {
  const [year, month, date] = todayInZagreb().split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (date ?? 1) + offset))
    .toISOString()
    .slice(0, 10);
}

describe("the shape of an invoice's number", () => {
  it("accepts every shape the settings offer and shows an example of each", () => {
    for (const format of NUMBER_FORMATS) expect(isNumberFormat(format), format).toBe(true);
    expect(NUMBER_FORMATS.map(numberExample)).toEqual([
      "12/2027",
      "12-2027",
      "2027-12",
      "12/1/1",
      "12",
    ]);
  });

  it("refuses a shape without a number, with two, or with an unknown part", () => {
    expect(isNumberFormat("{y}")).toBe(false);
    expect(isNumberFormat("{n}{n}")).toBe(false);
    expect(isNumberFormat("{n}/{y}/{y}")).toBe(false);
    expect(isNumberFormat("{n}/{m}")).toBe(false);
    expect(isNumberFormat("n")).toBe(false);
    expect(isNumberFormat(`{n}${"-".repeat(30)}`)).toBe(false);
  });
});

describe("the laboratory's details for an invoice", () => {
  it("reads what was typed and tidies the IBAN", () => {
    expect(invoiceSettingsSchema.parse(settings)).toEqual({
      name: "Zubotehnički laboratorij Primjer",
      address: "Ulica lipa 5, 10000 Zagreb",
      oib: "12345678903",
      iban: "HR1210010051863000160",
      contact: null,
      footer: null,
      paymentDays: 15,
      numberFormat: "{n}/{y}",
    });
    expect(invoiceSettingsSchema.parse({ ...settings, iban: "", paymentDays: "" })).toMatchObject({
      iban: null,
      paymentDays: null,
    });
  });

  it("says in Croatian what is wrong", () => {
    const parsed = invoiceSettingsSchema.safeParse({
      ...settings,
      name: " ",
      address: "",
      oib: "12345678901",
      iban: "HR12",
      paymentDays: "400",
      numberFormat: "{y}",
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error)).toEqual({
      name: "Upišite naziv laboratorija.",
      address: "Upišite adresu laboratorija.",
      oib: "OIB ima točno 11 znamenki. Provjerite ga.",
      iban: "IBAN nije ispravan. Prepišite ga s izvatka banke, na primjer HR12 1001 0051 8630 0016 0.",
      paymentDays: "Rok plaćanja je cijeli broj dana, od 0 do 365.",
      numberFormat: "Oblik broja računa nije ispravan. Odaberite jedan od ponuđenih.",
    });
  });
});

describe("the form of a new invoice", () => {
  const typed = {
    kind: "r1",
    clinicId: CLINIC,
    requestKey: KEY,
    dueDate: "",
    deliveryDate: "",
    note: "",
  };

  it("is an invoice or an internal record of cash, and nothing else", () => {
    expect(madeInvoiceSchema.parse({ ...typed, kind: "cash" }).kind).toBe("cash");
    for (const kind of ["", "R1", "gotovina"]) {
      const parsed = madeInvoiceSchema.safeParse({ ...typed, kind });
      expect(parsed.success, kind).toBe(false);
      if (parsed.success) continue;
      expect(fieldErrors(parsed.error)).toEqual({
        kind: "Odaberite vrstu: R1 račun ili gotovina.",
      });
    }
  });

  it("needs no date and no note", () => {
    expect(madeInvoiceSchema.parse(typed)).toEqual({
      kind: "r1",
      clinicId: CLINIC,
      requestKey: KEY,
      dueDate: null,
      deliveryDate: null,
      note: null,
    });
  });

  it("refuses a day of payment in the past and a delivery in the future", () => {
    const parsed = madeInvoiceSchema.safeParse({
      ...typed,
      clinicId: "",
      dueDate: day(-1),
      deliveryDate: day(1),
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error)).toEqual({
      clinicId: "Odaberite ordinaciju.",
      dueDate: "Rok plaćanja ne može biti prije današnjeg dana.",
      deliveryDate: "Datum isporuke ne može biti u budućnosti. Provjerite datum.",
    });
    expect(
      madeInvoiceSchema.safeParse({ ...typed, dueDate: day(0), deliveryDate: day(0) }).success,
    ).toBe(true);
  });

  it("reads the ticked jobs and refuses anything that is not a list of different ids", () => {
    expect(readJobIds(JSON.stringify([JOB_A, JOB_B]))).toEqual([JOB_A, JOB_B]);
    expect(readJobIds("")).toEqual([]);
    expect(readJobIds("{")).toBeNull();
    expect(readJobIds(JSON.stringify({ a: 1 }))).toBeNull();
    expect(readJobIds(JSON.stringify([JOB_A, JOB_A]))).toBeNull();
    expect(readJobIds(JSON.stringify([JOB_A, "x"]))).toBeNull();
    expect(readJobIds(JSON.stringify(Array.from({ length: 101 }, () => JOB_A)))).toBeNull();
  });

  it("asks for the reason of a cancellation", () => {
    const parsed = voidInvoiceSchema.safeParse({ reason: "  " });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrors(parsed.error)).toEqual({ reason: "Upišite razlog storniranja." });
    }
    expect(voidInvoiceSchema.parse({ reason: " Pogrešna ordinacija " })).toEqual({
      reason: "Pogrešna ordinacija",
    });
  });
});

describe("what the database says about a made invoice", () => {
  const answer = {
    invoice_id: KEY,
    status: "pending",
    bucket: "documents",
    storage_path: `invoices/${KEY}`,
    file_name: "Racun-1-2027.pdf",
    number: "1/2027",
    issue_date: "2027-01-08",
    delivery_date: "2027-01-08",
    due_date: null,
    amount: 720.5,
    note: null,
    footer_note: "",
    issuer: { name: "Laboratorij", address: "Ulica 1", oib: "12345678903", iban: null },
    customer: { name: "Ordinacija", address: null, oib: null },
    items: [
      {
        position: 1,
        job_number: "2027-0001",
        description: "Krunica",
        dentist_name: null,
        amount: 180,
      },
      {
        position: 2,
        job_number: "2027-0002",
        description: "Most",
        dentist_name: "dr. Iva",
        amount: "540.50",
      },
    ],
  };

  it("is read into what the PDF is drawn from", () => {
    const invoice = readInvoiceDocument(answer);
    // What the database says nothing about is an invoice; only "cash" is a record.
    expect(readInvoiceDocument({ ...answer, kind: "cash" })?.kind).toBe("cash");
    expect(invoice).toMatchObject({
      invoiceId: KEY,
      kind: "r1",
      ready: false,
      path: `invoices/${KEY}`,
      number: "1/2027",
      dueDate: null,
      amount: "720.50",
      footerNote: null,
      issuer: { iban: null, contact: null },
    });
    expect(invoice?.items).toEqual([
      {
        position: 1,
        jobNumber: "2027-0001",
        description: "Krunica",
        dentistName: null,
        amount: "180.00",
      },
      {
        position: 2,
        jobNumber: "2027-0002",
        description: "Most",
        dentistName: "dr. Iva",
        amount: "540.50",
      },
    ]);
  });

  it("is refused when a part is missing", () => {
    expect(readInvoiceDocument(null)).toBeNull();
    expect(readInvoiceDocument({ ...answer, number: undefined })).toBeNull();
    expect(readInvoiceDocument({ ...answer, issuer: undefined })).toBeNull();
    expect(readInvoiceDocument({ ...answer, items: [{ position: "1" }] })).toBeNull();
  });
});

describe("the files of a downloaded list", () => {
  it("names each PDF by the invoice's number", () => {
    expect(invoiceFileName("12/2027")).toBe("Racun-12-2027.pdf");
    expect(invoiceFileName(" R 7 ")).toBe("Racun-R-7.pdf");
    expect(invoiceFileName("///")).toBe("Racun-x.pdf");
  });

  it("makes a workbook of the list", () => {
    const book = invoiceListBook([
      {
        id: KEY,
        number: "1/2027",
        clinicName: "Ordinacija",
        customerOib: null,
        issueDate: "2027-01-08",
        deliveryDate: "2027-01-08",
        dueDate: null,
        amount: "720.50",
        note: null,
        source: "created",
        voided: false,
        fileName: "Racun-1-2027.pdf",
        path: "Racun-1-2027.pdf",
      },
    ]);
    // A workbook is a ZIP file: it starts with "PK".
    expect(Array.from(book.slice(0, 2))).toEqual([0x50, 0x4b]);
    const text = new TextDecoder().decode(book);
    expect(text).toContain("Broj računa");
    expect(text).toContain("Važeći");
    expect(text).toContain("Izrađen u aplikaciji");
    expect(text).toContain("720.5");
  });
});
