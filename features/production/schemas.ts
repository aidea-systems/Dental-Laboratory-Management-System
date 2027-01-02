import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import { optionalText, requiredText } from "@/lib/validation/fields";

// The limits match job_stages.note, stage_assignments.reason and note_phrases.body.

export const NOTE_MAX_LENGTH = 4000;
export const REASON_MAX_LENGTH = 500;
export const PHRASE_MAX_LENGTH = 120;

/**
 * What happens to the next stage when one is completed (SRS 7.4): it waits for whoever
 * takes it, it stays with the person who completed this one, or it goes to a colleague.
 */
export const HANDOVER_CHOICES = ["queue", "self", "person"] as const;
export type HandoverChoice = (typeof HANDOVER_CHOICES)[number];

export function isHandoverChoice(value: unknown): value is HandoverChoice {
  return typeof value === "string" && (HANDOVER_CHOICES as readonly string[]).includes(value);
}

/** What the form sends for "Sve vrste radova": the stage was for the whole job. */
export const STAGE_FOR_ALL = "all";

/** "Završi fazu": the note is required, and so is the key that makes a repeat harmless. */
export const completeStageSchema = z
  .object({
    note: z
      .string({ error: t("errors.noteRequired") })
      .trim()
      .min(1, t("errors.noteRequired"))
      .max(NOTE_MAX_LENGTH, t("validation.tooLong")),
    requestId: z.uuid(),
    handover: z.enum(HANDOVER_CHOICES),
    nextAssigneeId: z.string(),
    // On a job with several kinds of work the form asks which of them the stage was for:
    // a kind, or "all" for the whole job. A job with one kind sends nothing.
    stageKind: z.string(),
    stageKindAsked: z.boolean(),
  })
  .superRefine((value, context) => {
    if (
      value.stageKindAsked &&
      value.stageKind !== STAGE_FOR_ALL &&
      !z.uuid().safeParse(value.stageKind).success
    ) {
      context.addIssue({
        code: "custom",
        path: ["stageKind"],
        message: t("production.complete.kindRequired"),
      });
    }
    if (value.handover !== "person") return;
    if (!z.uuid().safeParse(value.nextAssigneeId).success) {
      context.addIssue({
        code: "custom",
        path: ["nextAssigneeId"],
        message: t("production.complete.colleagueRequired"),
      });
    }
  });

/** Taking a stage over from a colleague always has a reason (SRS 7.5). */
export const takeOverSchema = z.object({
  reason: z
    .string({ error: t("errors.reasonRequired") })
    .trim()
    .min(1, t("errors.reasonRequired"))
    .max(REASON_MAX_LENGTH, t("validation.tooLong")),
});

/** What the owner's dialog sends for "nobody: back among the free stages". */
export const TO_QUEUE = "queue";

/** The owner's dialog: an employee, or nobody, and why. */
export const reassignSchema = z.object({
  assigneeId: z
    .string({ error: t("production.assign.employeeRequired") })
    .refine(
      (value) => value === TO_QUEUE || z.uuid().safeParse(value).success,
      t("production.assign.employeeRequired"),
    ),
  reason: optionalText(REASON_MAX_LENGTH),
});

export const phraseSchema = z.object({ body: requiredText(PHRASE_MAX_LENGTH) });

/** What completing a stage hands back: whether it was the job's last one. */
export interface CompletedStage {
  jobDone: boolean;
}
