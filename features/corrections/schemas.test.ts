import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import {
  declineCorrectionSchema,
  markReadySchema,
  NO_ASSIGNEE,
  recordApprovalSchema,
  recordCorrectionSchema,
  requestCorrectionSchema,
  returnCorrectionSchema,
} from "./schemas";

// Invented ids.
const KEY = "77777777-7777-4777-8777-777777777777";
const STAGE = "88888888-8888-4888-8888-888888888888";
const EMPLOYEE = "99999999-9999-4999-8999-999999999999";

function errorsOf(result: { success: boolean; error?: unknown }): Record<string, string> {
  expect(result.success).toBe(false);
  return fieldErrors((result as { error: Parameters<typeof fieldErrors>[0] }).error);
}

describe("a prototype sent for approval", () => {
  it("may go without a message", () => {
    expect(markReadySchema.parse({ note: "  " }).note).toBeNull();
    expect(markReadySchema.parse({ note: " Boja A2. " }).note).toBe("Boja A2.");
  });
});

describe("a decision entered on the dentist's behalf", () => {
  it("needs to say how the dentist gave it, in plain words", () => {
    for (const source of ["", "portal", "fax"]) {
      expect(errorsOf(recordApprovalSchema.safeParse({ source })).source).toBe(
        t("reviews.source.required"),
      );
    }
    expect(recordApprovalSchema.parse({ source: "phone" }).source).toBe("phone");
  });

  it("is a correction with its description and its source", () => {
    const errors = errorsOf(
      recordCorrectionSchema.safeParse({ description: " ", requestKey: KEY, source: "" }),
    );
    expect(errors.description).toBe(t("corrections.request.descriptionRequired"));
    expect(errors.source).toBe(t("reviews.source.required"));
  });
});

describe("a dentist's correction request", () => {
  it("takes the description, trimmed, and the key", () => {
    const parsed = requestCorrectionSchema.parse({
      description: "  Rub je previsok.  ",
      requestKey: KEY,
    });
    expect(parsed).toEqual({ description: "Rub je previsok.", requestKey: KEY });
  });

  it("asks for the description in plain words", () => {
    expect(
      errorsOf(requestCorrectionSchema.safeParse({ description: "", requestKey: KEY })).description,
    ).toBe(t("corrections.request.descriptionRequired"));
  });

  it("carries no source: a dentist cannot claim one", () => {
    const parsed = requestCorrectionSchema.parse({
      description: "Rub je previsok.",
      requestKey: KEY,
      source: "phone",
    });
    expect(parsed).not.toHaveProperty("source");
  });
});

describe("returning a job to production", () => {
  const form = { stageId: STAGE, instruction: "Skratiti rub.", assigneeId: NO_ASSIGNEE };

  it("takes a stage, an instruction and nobody in particular", () => {
    expect(returnCorrectionSchema.parse(form)).toEqual({
      stageId: STAGE,
      instruction: "Skratiti rub.",
      assigneeId: null,
    });
    expect(returnCorrectionSchema.parse({ ...form, assigneeId: "" }).assigneeId).toBeNull();
    expect(returnCorrectionSchema.parse({ ...form, assigneeId: EMPLOYEE }).assigneeId).toBe(
      EMPLOYEE,
    );
  });

  it("says in Croatian what is missing", () => {
    const errors = errorsOf(
      returnCorrectionSchema.safeParse({ stageId: "", instruction: "  ", assigneeId: "x" }),
    );
    expect(errors.stageId).toBe(t("corrections.return.stageRequired"));
    expect(errors.instruction).toBe(t("corrections.return.instructionRequired"));
    expect(errors.assigneeId).toBe(t("production.assign.employeeRequired"));
  });
});

describe("declining a correction", () => {
  it("needs an explanation for the clinic", () => {
    expect(errorsOf(declineCorrectionSchema.safeParse({ explanation: " " })).explanation).toBe(
      t("corrections.decline.explanationRequired"),
    );
    expect(declineCorrectionSchema.parse({ explanation: " Rad je po narudžbi. " })).toEqual({
      explanation: "Rad je po narudžbi.",
    });
  });
});
