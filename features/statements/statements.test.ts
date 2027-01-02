import { describe, expect, it } from "vitest";
import { patientGroups } from "./components/new-statement-form";
import { parseStatementScope } from "./queries";
import {
  newStatementSchema,
  readInvoiceParts,
  statementInvoiceSchema,
  type CandidateJob,
} from "./schemas";

// Every name is invented.

function job(over: Partial<CandidateJob>): CandidateJob {
  return {
    id: crypto.randomUUID(),
    number: "JOB-0001",
    workType: "Krunica",
    dentistId: "d1",
    dentistName: "Doktor Prvi",
    patient: "Ivan Primjer",
    patientKey: "ivan primjer",
    inProduction: false,
    price: "100",
    paid: "0",
    ...over,
  };
}

describe("the patients offered for a new obračun", () => {
  it("puts the jobs of one patient with one dentist together, in the order of the alphabet", () => {
    const groups = patientGroups([
      job({ number: "JOB-0003", patient: "Šime Probni", patientKey: "sime probni" }),
      job({ number: "JOB-0001" }),
      job({ number: "JOB-0002", patient: "IVAN  primjer" }),
    ]);
    expect(groups.map((group) => [group.label, group.jobs.map((item) => item.number)])).toEqual([
      ["Ivan Primjer", ["JOB-0001", "JOB-0002"]],
      ["Šime Probni", ["JOB-0003"]],
    ]);
  });

  it("names the dentist where one patient has jobs with two of them", () => {
    const groups = patientGroups([
      job({ number: "JOB-0001" }),
      job({ number: "JOB-0002", dentistId: "d2", dentistName: "Doktor Drugi" }),
      job({ number: "JOB-0003", patient: "Marija Probna", patientKey: "marija probna" }),
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "Ivan Primjer (Doktor Drugi)",
      "Ivan Primjer (Doktor Prvi)",
      "Marija Probna",
    ]);
    expect(new Set(groups.map((group) => group.key)).size).toBe(3);
  });

  it("leaves out a job whose patient is not known any more", () => {
    expect(patientGroups([job({ patient: null, patientKey: null })])).toEqual([]);
  });
});

describe("which obračuni the address asks for", () => {
  it("is the open ones unless the address says all", () => {
    expect(parseStatementScope(undefined)).toBe("open");
    expect(parseStatementScope("svi")).toBe("all");
    expect(parseStatementScope(["svi", "x"])).toBe("all");
    expect(parseStatementScope("sve")).toBe("open");
    expect(parseStatementScope("")).toBe("open");
  });
});

describe("what the forms of an obračun send", () => {
  const key = "7b1c1a52-6a55-4b7e-9d27-3f6a1f7f1c11";

  it("a new obračun needs its request key", () => {
    expect(newStatementSchema.safeParse({ requestKey: key }).success).toBe(true);
    expect(newStatementSchema.safeParse({ requestKey: "x" }).success).toBe(false);
  });

  it("an invoice from an obračun names the obračun, and its dates are optional", () => {
    const parsed = statementInvoiceSchema.safeParse({
      statementId: key,
      requestKey: key,
      dueDate: "",
      deliveryDate: "01.01.2020.",
      note: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.dueDate).toBeNull();
      expect(parsed.data.deliveryDate).toBe("2020-01-01");
    }
    expect(
      statementInvoiceSchema.safeParse({
        statementId: "nije",
        requestKey: key,
        dueDate: "",
        deliveryDate: "",
        note: "",
      }).success,
    ).toBe(false);
  });
});

describe('what was ticked for "Izradi R1"', () => {
  const JOB = "11111111-2222-3333-4444-555555555555";
  const OTHER = "11111111-2222-3333-4444-666666666666";
  const KIND = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const SECOND = "aaaaaaaa-bbbb-cccc-dddd-ffffffffffff";
  const read = (value: unknown) => readInvoiceParts(JSON.stringify(value));

  it("is a list of jobs, and of kinds of work of a job", () => {
    expect(
      read([
        { jobId: JOB, workTypeId: KIND },
        { jobId: JOB, workTypeId: SECOND },
        { jobId: OTHER, workTypeId: null },
      ]),
    ).toEqual([
      { jobId: JOB, workTypeId: KIND },
      { jobId: JOB, workTypeId: SECOND },
      { jobId: OTHER, workTypeId: null },
    ]);
    expect(readInvoiceParts("")).toEqual([]);
  });

  it("is refused when it is not the list the form makes", () => {
    expect(readInvoiceParts("{")).toBeNull();
    expect(read({ jobId: JOB })).toBeNull();
    expect(read([{ jobId: "x", workTypeId: null }])).toBeNull();
    expect(read([{ jobId: JOB, workTypeId: "x" }])).toBeNull();
    expect(read([{ jobId: JOB }])).toBeNull();
    // The same line twice.
    expect(
      read([
        { jobId: JOB, workTypeId: KIND },
        { jobId: JOB, workTypeId: KIND },
      ]),
    ).toBeNull();
  });
});
