import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { fieldErrors } from "@/lib/validation/form-state";
import { withPhrase } from "./components/completion-fields";
import {
  completeStageSchema,
  NOTE_MAX_LENGTH,
  phraseSchema,
  reassignSchema,
  takeOverSchema,
  TO_QUEUE,
} from "./schemas";

// Invented ids.
const REQUEST = "55555555-5555-4555-8555-555555555555";
const COLLEAGUE = "66666666-6666-4666-8666-666666666666";

const form = {
  note: "  Krunica glazirana.  ",
  requestId: REQUEST,
  handover: "queue",
  nextAssigneeId: "",
  // A job of one kind of work: the form does not ask which kind the stage was for.
  stageKind: "",
  stageKindAsked: false,
};

describe("the completion form", () => {
  it("takes a note and leaves the next stage free", () => {
    const parsed = completeStageSchema.parse(form);
    expect(parsed.note).toBe("Krunica glazirana.");
    expect(parsed.handover).toBe("queue");
  });

  it("asks for the note in plain words", () => {
    for (const note of ["", "   ", "\n"]) {
      const result = completeStageSchema.safeParse({ ...form, note });
      expect(result.success).toBe(false);
      if (!result.success) expect(fieldErrors(result.error).note).toBe(t("errors.noteRequired"));
    }
  });

  it("refuses a note longer than the database keeps", () => {
    expect(
      completeStageSchema.safeParse({ ...form, note: "a".repeat(NOTE_MAX_LENGTH) }).success,
    ).toBe(true);
    expect(
      completeStageSchema.safeParse({ ...form, note: "a".repeat(NOTE_MAX_LENGTH + 1) }).success,
    ).toBe(false);
  });

  it("needs a colleague only when the stage is handed to one", () => {
    const missing = completeStageSchema.safeParse({ ...form, handover: "person" });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      expect(fieldErrors(missing.error).nextAssigneeId).toBe(
        t("production.complete.colleagueRequired"),
      );
    }
    expect(
      completeStageSchema.safeParse({ ...form, handover: "person", nextAssigneeId: COLLEAGUE })
        .success,
    ).toBe(true);
    expect(completeStageSchema.safeParse({ ...form, handover: "self" }).success).toBe(true);
    // Left over from an earlier choice: ignored, not an error.
    expect(
      completeStageSchema.safeParse({ ...form, handover: "queue", nextAssigneeId: "old" }).success,
    ).toBe(true);
  });

  it("is not sent without the key of its request, nor with an unknown choice", () => {
    expect(completeStageSchema.safeParse({ ...form, requestId: "" }).success).toBe(false);
    expect(completeStageSchema.safeParse({ ...form, requestId: "1" }).success).toBe(false);
    expect(completeStageSchema.safeParse({ ...form, handover: "everybody" }).success).toBe(false);
  });
});

describe("taking a stage over and reassigning it", () => {
  it("needs a reason for taking over, at most 500 characters", () => {
    expect(takeOverSchema.parse({ reason: "  Kolega nije na poslu.  " }).reason).toBe(
      "Kolega nije na poslu.",
    );
    const empty = takeOverSchema.safeParse({ reason: "  " });
    expect(empty.success).toBe(false);
    if (!empty.success) expect(fieldErrors(empty.error).reason).toBe(t("errors.reasonRequired"));
    expect(takeOverSchema.safeParse({ reason: "a".repeat(501) }).success).toBe(false);
  });

  it("takes an employee or 'nobody', and tells the two apart from 'not chosen'", () => {
    expect(reassignSchema.parse({ assigneeId: COLLEAGUE, reason: "" })).toEqual({
      assigneeId: COLLEAGUE,
      reason: null,
    });
    expect(reassignSchema.parse({ assigneeId: TO_QUEUE, reason: " Bolovanje " }).reason).toBe(
      "Bolovanje",
    );
    const nothing = reassignSchema.safeParse({ assigneeId: "", reason: "" });
    expect(nothing.success).toBe(false);
    if (!nothing.success) {
      expect(fieldErrors(nothing.error).assigneeId).toBe(t("production.assign.employeeRequired"));
    }
  });
});

describe("quick phrases", () => {
  it("are one short sentence", () => {
    expect(phraseSchema.parse({ body: "  Sve prema uputi.  " }).body).toBe("Sve prema uputi.");
    expect(phraseSchema.safeParse({ body: "" }).success).toBe(false);
    expect(phraseSchema.safeParse({ body: "a".repeat(121) }).success).toBe(false);
  });

  it("are added to a note on a line of their own, without losing what is written", () => {
    expect(withPhrase("", "Sve prema uputi.")).toBe("Sve prema uputi.");
    expect(withPhrase("Boja A2.  \n", "Sve prema uputi.")).toBe("Boja A2.\nSve prema uputi.");
    expect(withPhrase("a".repeat(NOTE_MAX_LENGTH), "Jos")).toHaveLength(NOTE_MAX_LENGTH);
  });
});
