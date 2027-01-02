import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import {
  acceptInquirySchema,
  inquiryMessageSchema,
  inquirySchema,
  MAX_INQUIRY_MESSAGE_LENGTH,
  partnerInquirySchema,
} from "./schemas";

// Invented ids.
const workTypeId = "33333333-3333-4333-8333-333333333333";
const otherWorkTypeId = "77777777-7777-4777-8777-777777777777";
/** The hidden field as the form writes it: one kind, once. */
const workTypes = JSON.stringify([{ workTypeId, quantity: "1" }]);
const templateId = "44444444-4444-4444-8444-444444444444";

/** What the form sends when nothing optional is filled in: the patient is invented. */
const emptyInquiry = {
  requestedDate: "",
  description: "",
  patientName: "Pacijent Probni",
  patientReference: "",
  caseDescription: "",
};

describe("inquirySchema", () => {
  it("needs only the kind of work and the name of the patient", () => {
    const parsed = inquirySchema.safeParse({ workTypes, ...emptyInquiry });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      workTypes: [{ workTypeId, quantity: 1 }],
      requestedDate: null,
      description: null,
      patientName: "Pacijent Probni",
      patientReference: null,
      caseDescription: null,
    });
  });

  it("says to enter the patient when the name is empty or only spaces", () => {
    for (const patientName of ["", "   "]) {
      const parsed = inquirySchema.safeParse({ workTypes, ...emptyInquiry, patientName });
      expect(parsed.success).toBe(false);
      if (parsed.success) continue;
      expect(fieldErrors(parsed.error)).toEqual({
        patientName: "Upišite ime i prezime pacijenta. Svaki posao ima pacijenta.",
      });
    }
  });

  it("says to choose the kind of work when none is chosen", () => {
    for (const nothing of ["", JSON.stringify([{ workTypeId: "", quantity: "1" }])]) {
      const parsed = inquirySchema.safeParse({ workTypes: nothing, ...emptyInquiry });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(fieldErrors(parsed.error).workTypes).toBe(t("jobs.kinds.required"));
      }
    }
  });

  it("takes several kinds of work, each with its quantity, in the order they were chosen", () => {
    const parsed = inquirySchema.safeParse({
      ...emptyInquiry,
      workTypes: JSON.stringify([
        { workTypeId: otherWorkTypeId, quantity: "3" },
        { workTypeId, quantity: "1" },
      ]),
    });
    expect(parsed.data?.workTypes).toEqual([
      { workTypeId: otherWorkTypeId, quantity: 3 },
      { workTypeId, quantity: 1 },
    ]);
  });

  it("has no field for the clinic or the dentist: they come from the account", () => {
    const parsed = inquirySchema.safeParse({
      workTypes,
      ...emptyInquiry,
      clinicId: "55555555-5555-4555-8555-555555555555",
      dentistId: "66666666-6666-4666-8666-666666666666",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("clinicId");
    expect(parsed.data).not.toHaveProperty("dentistId");
  });

  it("reads the date the way it is typed and hands it on as the database wants it", () => {
    const parsed = inquirySchema.safeParse({
      workTypes,
      ...emptyInquiry,
      requestedDate: "27.12.2027.",
    });
    expect(parsed.data?.requestedDate).toBe("2027-12-27");
    expect(
      inquirySchema.safeParse({ workTypes, ...emptyInquiry, requestedDate: "31.2.2027." }).success,
    ).toBe(false);
  });

  it("keeps to the limits of the database", () => {
    const tooLong = (field: keyof typeof emptyInquiry, length: number) =>
      inquirySchema.safeParse({ workTypes, ...emptyInquiry, [field]: "a".repeat(length) }).success;
    expect(tooLong("description", 4000)).toBe(true);
    expect(tooLong("description", 4001)).toBe(false);
    expect(tooLong("patientName", 161)).toBe(false);
    expect(tooLong("patientReference", 81)).toBe(false);
    expect(tooLong("caseDescription", 4001)).toBe(false);
  });
});

describe("partnerInquirySchema", () => {
  it("needs only the kind of work: a partner laboratory may leave the patient out", () => {
    for (const patientName of ["", "   "]) {
      const parsed = partnerInquirySchema.safeParse({ workTypes, ...emptyInquiry, patientName });
      expect(parsed.success).toBe(true);
      expect(parsed.data?.patientName).toBeNull();
    }
  });

  it("keeps a patient that is entered, and every other rule of an inquiry", () => {
    expect(partnerInquirySchema.parse({ workTypes, ...emptyInquiry }).patientName).toBe(
      "Pacijent Probni",
    );
    const parsed = partnerInquirySchema.safeParse({ workTypes: "", ...emptyInquiry });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(fieldErrors(parsed.error)).toEqual({
      workTypes: t("jobs.kinds.required"),
    });
  });
});

describe("acceptInquirySchema", () => {
  const accepted = { templateId, expectedDate: "", priority: "normal", labInstruction: "" };

  it("needs only the template", () => {
    const parsed = acceptInquirySchema.safeParse(accepted);
    expect(parsed.data).toEqual({
      templateId,
      expectedDate: null,
      priority: "normal",
      labInstruction: null,
    });
  });

  it("says to choose a template when none is chosen", () => {
    const parsed = acceptInquirySchema.safeParse({ ...accepted, templateId: "" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(fieldErrors(parsed.error).templateId).toBe(t("inquiries.accept.templateRequired"));
    }
  });

  it("refuses a priority that does not exist", () => {
    expect(acceptInquirySchema.safeParse({ ...accepted, priority: "odmah" }).success).toBe(false);
  });
});

describe("inquiryMessageSchema", () => {
  it("needs some text: a rejection has a reason, a question has a question", () => {
    expect(inquiryMessageSchema.safeParse({ message: "" }).success).toBe(false);
    expect(inquiryMessageSchema.safeParse({ message: "   " }).success).toBe(false);
    expect(inquiryMessageSchema.safeParse({ message: " Koja boja? " }).data).toEqual({
      message: "Koja boja?",
    });
  });

  it("keeps to the length the database allows", () => {
    expect(
      inquiryMessageSchema.safeParse({ message: "a".repeat(MAX_INQUIRY_MESSAGE_LENGTH) }).success,
    ).toBe(true);
    expect(
      inquiryMessageSchema.safeParse({ message: "a".repeat(MAX_INQUIRY_MESSAGE_LENGTH + 1) })
        .success,
    ).toBe(false);
  });
});
