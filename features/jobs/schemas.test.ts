import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import {
  createJobSchema,
  createPartnerJobSchema,
  updateJobSchema,
  updatePartnerJobSchema,
} from "./schemas";

// Invented ids.
const ids = {
  clinicId: "11111111-1111-4111-8111-111111111111",
  dentistId: "22222222-2222-4222-8222-222222222222",
  workTypeId: "33333333-3333-4333-8333-333333333333",
  templateId: "44444444-4444-4444-8444-444444444444",
};

/** What the form sends when nothing optional is filled in: the patient is invented. */
const emptyDetails = {
  priority: "normal",
  requestedDate: "",
  expectedDate: "",
  description: "",
  labInstruction: "",
  patientName: "Pacijent Probni",
  patientReference: "",
  caseDescription: "",
};

describe("createJobSchema", () => {
  it("needs only clinic, dentist, work type, template and the name of the patient", () => {
    const parsed = createJobSchema.safeParse({ ...ids, ...emptyDetails });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      ...ids,
      priority: "normal",
      requestedDate: null,
      expectedDate: null,
      description: null,
      labInstruction: null,
      patientName: "Pacijent Probni",
      patientReference: null,
      caseDescription: null,
    });
  });

  it("names each of the five when it is missing", () => {
    const parsed = createJobSchema.safeParse({
      ...emptyDetails,
      patientName: "  ",
      clinicId: "",
      dentistId: "",
      workTypeId: "",
      templateId: "",
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error)).toEqual({
      clinicId: t("validation.required"),
      dentistId: t("validation.required"),
      workTypeId: t("validation.required"),
      templateId: t("validation.required"),
      patientName: "Upišite ime i prezime pacijenta. Svaki posao ima pacijenta.",
    });
  });

  it("turns typed dates into the text the database stores, and trims the rest", () => {
    const parsed = createJobSchema.safeParse({
      ...ids,
      ...emptyDetails,
      priority: "urgent",
      requestedDate: "20.1.2027",
      expectedDate: "18.01.2027.",
      description: "  Krunica 16  ",
      patientName: " Pacijent Probni ",
    });
    expect(parsed.data).toMatchObject({
      priority: "urgent",
      requestedDate: "2027-01-20",
      expectedDate: "2027-01-18",
      description: "Krunica 16",
      patientName: "Pacijent Probni",
    });
  });

  it("refuses a day that does not exist, a priority it does not know and text that is too long", () => {
    const parsed = createJobSchema.safeParse({
      ...ids,
      ...emptyDetails,
      priority: "odmah",
      requestedDate: "30.02.2027.",
      expectedDate: "01/20/2027",
      description: "x".repeat(4001),
      patientName: "x".repeat(161),
      patientReference: "x".repeat(81),
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(Object.keys(fieldErrors(parsed.error)).sort()).toEqual([
      "description",
      "expectedDate",
      "patientName",
      "patientReference",
      "priority",
      "requestedDate",
    ]);
    expect(fieldErrors(parsed.error).requestedDate).toBe(t("validation.date.invalid"));
  });
});

describe("updateJobSchema", () => {
  it("has no clinic and no template: neither can be changed on an existing job", () => {
    const parsed = updateJobSchema.safeParse({ ...ids, ...emptyDetails });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("clinicId");
    expect(parsed.data).not.toHaveProperty("templateId");
  });

  it("still needs a dentist and a work type", () => {
    const parsed = updateJobSchema.safeParse({ ...emptyDetails, dentistId: "", workTypeId: "x" });
    expect(parsed.success).toBe(false);
  });
});

describe("the rules for a job of a partner laboratory", () => {
  it("need no patient, when creating and when changing", () => {
    for (const patientName of ["", "   "]) {
      const created = createPartnerJobSchema.safeParse({ ...ids, ...emptyDetails, patientName });
      expect(created.success).toBe(true);
      expect(created.data?.patientName).toBeNull();
      const updated = updatePartnerJobSchema.safeParse({ ...ids, ...emptyDetails, patientName });
      expect(updated.success).toBe(true);
      expect(updated.data?.patientName).toBeNull();
    }
  });

  it("keep a patient that is entered, and every other rule", () => {
    expect(createPartnerJobSchema.parse({ ...ids, ...emptyDetails }).patientName).toBe(
      "Pacijent Probni",
    );
    expect(
      createPartnerJobSchema.safeParse({ ...ids, ...emptyDetails, clinicId: "" }).success,
    ).toBe(false);
    expect(updatePartnerJobSchema.parse({ ...ids, ...emptyDetails })).not.toHaveProperty(
      "clinicId",
    );
  });

  it("leave the rule of a clinic as it was: its job has a patient", () => {
    const parsed = createJobSchema.safeParse({ ...ids, ...emptyDetails, patientName: "" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error)).toEqual({ patientName: t("jobs.errors.patientRequired") });
  });
});
