import { describe, expect, it } from "vitest";
import { todayInZagreb } from "@/lib/format";
import {
  allocatedCents,
  externalCostSchema,
  jobPriceSchema,
  paymentSchema,
  readAllocations,
} from "./schemas";

const KEY = "0b0e4a52-6a3c-4d2e-9a43-0f5a1d0c2b11";
const JOB_A = "11111111-1111-4111-8111-111111111111";
const JOB_B = "22222222-2222-4222-8222-222222222222";

const payment = (changes: Record<string, unknown> = {}) => ({
  amount: "150,00",
  paidOn: todayInZagreb(),
  method: "bank_transfer",
  invoiceNumber: "",
  invoicePending: false,
  note: "",
  requestKey: KEY,
  ...changes,
});

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? null : (result.error?.issues[0]?.message ?? null);

describe("jobPriceSchema", () => {
  it("reads a price typed with a comma and keeps it as text", () => {
    const parsed = jobPriceSchema.parse({ price: "120,5", dueDate: "31.01.2027." });
    expect(parsed).toEqual({ price: "120.5", dueDate: "2027-01-31" });
  });

  it("takes an empty price as no price, never as zero", () => {
    expect(jobPriceSchema.parse({ price: "  ", dueDate: "" })).toEqual({
      price: null,
      dueDate: null,
    });
  });

  it("refuses a third decimal and an ambiguous dot", () => {
    expect(jobPriceSchema.safeParse({ price: "10,005", dueDate: "" }).success).toBe(false);
    expect(jobPriceSchema.safeParse({ price: "1.500", dueDate: "" }).success).toBe(false);
  });
});

describe("externalCostSchema", () => {
  it("needs a description and an amount above zero", () => {
    expect(
      externalCostSchema.safeParse({ description: " ", amount: "5", costDate: "" }).success,
    ).toBe(false);
    expect(
      firstMessage(
        externalCostSchema.safeParse({ description: "Glodanje", amount: "0", costDate: "" }),
      ),
    ).toBe("Iznos mora biti veći od nule, s najviše dvije decimale.");
  });

  it("refuses a day that has not come yet", () => {
    expect(
      firstMessage(
        externalCostSchema.safeParse({
          description: "Glodanje",
          amount: "45,50",
          costDate: "2999-01-01",
        }),
      ),
    ).toBe("Datum ne može biti u budućnosti.");
  });
});

describe("paymentSchema", () => {
  it("accepts a bank transfer without an invoice number", () => {
    const parsed = paymentSchema.parse(payment());
    expect(parsed.amount).toBe("150");
    expect(parsed.invoiceNumber).toBeNull();
  });

  it("asks for the method in Croatian", () => {
    expect(firstMessage(paymentSchema.safeParse(payment({ method: "" })))).toBe(
      "Odaberite način plaćanja.",
    );
  });

  it("refuses a payment of nothing and a day that has not come yet", () => {
    expect(paymentSchema.safeParse(payment({ amount: "0" })).success).toBe(false);
    expect(paymentSchema.safeParse(payment({ paidOn: "2999-01-01" })).success).toBe(false);
  });

  it("cash names its invoice or says that none was issued (SRS 18.5)", () => {
    expect(firstMessage(paymentSchema.safeParse(payment({ method: "cash" })))).toBe(
      "Upišite broj računa ili označite da račun još nije izdan.",
    );
    expect(paymentSchema.safeParse(payment({ method: "cash", invoicePending: true })).success).toBe(
      true,
    );
    expect(
      paymentSchema.safeParse(payment({ method: "cash", invoiceNumber: "R-77" })).success,
    ).toBe(true);
    expect(
      firstMessage(
        paymentSchema.safeParse(
          payment({ method: "cash", invoiceNumber: "R-77", invoicePending: true }),
        ),
      ),
    ).toBe("Upišite broj računa ili označite da račun nije izdan, ne oboje.");
  });
});

describe("readAllocations", () => {
  it("reads the list the form makes", () => {
    const rows = readAllocations(
      JSON.stringify([
        { jobId: JOB_A, amount: "60.00" },
        { jobId: JOB_B, amount: "280" },
      ]),
    );
    expect(rows).toEqual([
      { jobId: JOB_A, amount: "60.00" },
      { jobId: JOB_B, amount: "280" },
    ]);
    expect(allocatedCents(rows ?? [])).toBe(34000);
  });

  it("takes an empty field as no job", () => {
    expect(readAllocations("")).toEqual([]);
  });

  it("reads the kind of work an amount pays, and takes two kinds of one job", () => {
    const rows = readAllocations(
      JSON.stringify([
        { jobId: JOB_A, workTypeId: JOB_B, amount: "2200.00" },
        { jobId: JOB_A, workTypeId: JOB_A, amount: "100" },
      ]),
    );
    expect(rows).toEqual([
      { jobId: JOB_A, workTypeId: JOB_B, amount: "2200.00" },
      { jobId: JOB_A, workTypeId: JOB_A, amount: "100" },
    ]);
    // The same kind twice, or a kind that is no id, is not a list the form makes.
    expect(
      readAllocations(
        JSON.stringify([
          { jobId: JOB_A, workTypeId: JOB_B, amount: "1" },
          { jobId: JOB_A, workTypeId: JOB_B, amount: "2" },
        ]),
      ),
    ).toBeNull();
    expect(
      readAllocations(JSON.stringify([{ jobId: JOB_A, workTypeId: "x", amount: "1" }])),
    ).toBeNull();
  });

  it("refuses anything else", () => {
    expect(readAllocations("{")).toBeNull();
    expect(readAllocations('{"jobId": 1}')).toBeNull();
    expect(readAllocations(JSON.stringify([{ jobId: "x", amount: "1" }]))).toBeNull();
    expect(readAllocations(JSON.stringify([{ jobId: JOB_A, amount: 60 }]))).toBeNull();
    expect(readAllocations(JSON.stringify([{ jobId: JOB_A, amount: "0" }]))).toBeNull();
    expect(readAllocations(JSON.stringify([{ jobId: JOB_A, amount: "1,5" }]))).toBeNull();
    expect(readAllocations(JSON.stringify([{ jobId: JOB_A, amount: "-5" }]))).toBeNull();
    expect(
      readAllocations(
        JSON.stringify([
          { jobId: JOB_A, amount: "1" },
          { jobId: JOB_A, amount: "2" },
        ]),
      ),
    ).toBeNull();
  });
});
