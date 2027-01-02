import { describe, expect, it } from "vitest";
import { declarationSchema, readDeclarationDocument } from "./schemas";
import { declarationSheet } from "./sheet";

// What the form's fields are filled with. Every name here is invented.

const words = {
  documentTitle: (number: string) => `Izjava ${number}`,
  material: (name: string, lot: string) => `${name}, LOT ${lot}`,
  date: (day: string) => day.split("-").reverse().join(".") + ".",
};

const fromDatabase = {
  invoice_id: "00000000-0000-0000-0000-000000000001",
  invoice_number: "5/2027",
  number: null,
  proposed_number: 8,
  orderer: "Ordinacija Čižmek d.o.o.",
  order_number: null,
  laboratory_name: "Laboratorij Šćepić",
  laboratory_address: "Đurđevačka 5, Zagreb",
  place: "Zagreb",
  issued_on: "2027-01-02",
  patient: "Đurđa Šćepić",
  products: [
    {
      job_number: "JOB-0007",
      name: "Cirkonska krunica",
      materials: [{ name: "Cirkonij", lot: "ZR-100" }],
    },
    { job_number: "JOB-0008", name: "Most", materials: [] },
  ],
};

describe("what the database says about a declaration", () => {
  it("is read into the document", () => {
    const document = readDeclarationDocument(fromDatabase);
    expect(document).toMatchObject({
      invoiceNumber: "5/2027",
      number: null,
      proposedNumber: 8,
      orderer: "Ordinacija Čižmek d.o.o.",
      orderNumber: null,
      place: "Zagreb",
      issuedOn: "2027-01-02",
      patient: "Đurđa Šćepić",
    });
    expect(document?.products).toEqual([
      {
        jobNumber: "JOB-0007",
        name: "Cirkonska krunica",
        materials: [{ name: "Cirkonij", lot: "ZR-100" }],
      },
      { jobNumber: "JOB-0008", name: "Most", materials: [] },
    ]);
  });

  it("is refused when it is not what was expected", () => {
    expect(readDeclarationDocument(null)).toBeNull();
    expect(readDeclarationDocument({ ...fromDatabase, products: "x" })).toBeNull();
    expect(readDeclarationDocument({ ...fromDatabase, issued_on: null })).toBeNull();
    expect(
      readDeclarationDocument({ ...fromDatabase, products: [{ job_number: "JOB-1", name: 5 }] }),
    ).toBeNull();
  });
});

describe("the sheet of a declaration", () => {
  const document = readDeclarationDocument(fromDatabase)!;

  it("has a row per job, with the materials and their LOT", () => {
    const sheet = declarationSheet(document, 8, words);
    expect(sheet.number).toBe("8");
    expect(sheet.documentTitle).toBe("Izjava 8");
    expect(sheet.orderer).toBe("Ordinacija Čižmek d.o.o.");
    expect(sheet.laboratoryName).toBe("Laboratorij Šćepić");
    expect(sheet.laboratoryAddress).toBe("Đurđevačka 5, Zagreb");
    expect(sheet.products).toEqual([
      { name: "Cirkonska krunica", materials: ["Cirkonij, LOT ZR-100"] },
      { name: "Most", materials: [] },
    ]);
  });

  it("names the patient as the work order while the clinic has made no purchase order", () => {
    const sheet = declarationSheet(document, 8, words);
    expect(sheet.workOrder).toBe("Đurđa Šćepić");
    expect(sheet.patient).toBe("Đurđa Šćepić");
  });

  it("says the purchase order's number once there is one", () => {
    const sheet = declarationSheet({ ...document, orderNumber: "N-3/2027" }, 8, words);
    expect(sheet.workOrder).toBe("N-3/2027");
    expect(sheet.patient).toBe("Đurđa Šćepić");
  });

  it("writes the place and the day on one line, and the day alone without a place", () => {
    expect(declarationSheet(document, 8, words).placeAndDate).toBe("Zagreb, 02.01.2027.");
    expect(declarationSheet({ ...document, place: null }, 8, words).placeAndDate).toBe(
      "02.01.2027.",
    );
  });

  it("knows a job without a patient by its number", () => {
    const sheet = declarationSheet({ ...document, patient: null }, 8, words);
    expect(sheet.workOrder).toBe("JOB-0007, JOB-0008");
    expect(sheet.patient).toBe("JOB-0007, JOB-0008");
  });
});

describe("the number of a declaration as it is typed", () => {
  const parse = (number: string) =>
    declarationSchema.safeParse({ number, place: "Zagreb", issuedOn: "02.01.2027." });

  it("is a whole number from 1", () => {
    expect(parse("1").success && parse("1").data?.number).toBe(1);
    expect(parse(" 41 ").data?.number).toBe(41);
    expect(parse("999999").success).toBe(true);
  });

  it("is refused with a sentence otherwise", () => {
    for (const wrong of ["", "0", "-3", "1,5", "12a", "1000000"]) {
      const result = parse(wrong);
      expect(result.success, wrong).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(
        "Upišite redni broj izjave: cijeli broj od 1 do 999999.",
      );
    }
  });
});

describe("the place and the day of a declaration as they are typed", () => {
  const parse = (place: string, issuedOn: string) =>
    declarationSchema.safeParse({ number: "1", place, issuedOn });

  it("are a place and a day written as the interface writes days", () => {
    expect(parse(" Split ", "24.12.2026.").data).toEqual({
      number: 1,
      place: "Split",
      issuedOn: "2026-12-24",
    });
  });

  it("are both asked for, each with its own sentence", () => {
    expect(parse("", "24.12.2026.").error?.issues[0]?.message).toBe("Upišite mjesto.");
    expect(parse("Split", "").success).toBe(false);
    expect(parse("Split", "31.02.2027.").success).toBe(false);
    expect(parse("a".repeat(81), "24.12.2026.").success).toBe(false);
  });
});
