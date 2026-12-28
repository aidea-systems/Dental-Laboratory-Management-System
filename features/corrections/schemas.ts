import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import { optionalText } from "@/lib/validation/fields";

// The limits match `prototype_reviews.note`, `correction_requests.description`,
// `correction_requests.decline_reason` and `correction_instructions.instruction`.

export const REVIEW_NOTE_MAX_LENGTH = 2000;
export const CORRECTION_MAX_LENGTH = 4000;
export const EXPLANATION_MAX_LENGTH = 2000;
export const INSTRUCTION_MAX_LENGTH = 4000;

/**
 * How a dentist's decision reached the laboratory when the owner enters it on the
 * dentist's behalf (D15). "In the application" is not among them: that is what the
 * database records when the dentist enters the decision.
 */
export const BEHALF_SOURCES = ["phone", "email", "in_person"] as const;
export type BehalfSource = (typeof BEHALF_SOURCES)[number];

const sourceField = z.enum(BEHALF_SOURCES, { error: t("reviews.source.required") });

const required = (max: number, message: string) =>
  z.string({ error: message }).trim().min(1, message).max(max, t("validation.tooLong"));

export const markReadySchema = z.object({ note: optionalText(REVIEW_NOTE_MAX_LENGTH) });

export const recordApprovalSchema = z.object({ source: sourceField });

/** A dentist asks for a correction. The key makes the same request arriving twice one. */
export const requestCorrectionSchema = z.object({
  description: required(CORRECTION_MAX_LENGTH, t("corrections.request.descriptionRequired")),
  requestKey: z.uuid(),
});

/** The owner enters a correction the dentist asked for by telephone, e-mail or in person. */
export const recordCorrectionSchema = requestCorrectionSchema.extend({ source: sourceField });

/** What the owner's dialog sends for "no change of who has the stage". */
export const NO_ASSIGNEE = "none";

export const returnCorrectionSchema = z.object({
  stageId: z.uuid({ error: t("corrections.return.stageRequired") }),
  instruction: required(INSTRUCTION_MAX_LENGTH, t("corrections.return.instructionRequired")),
  assigneeId: z
    .string()
    .refine(
      (value) => value === "" || value === NO_ASSIGNEE || z.uuid().safeParse(value).success,
      t("production.assign.employeeRequired"),
    )
    .transform((value) => (value === "" || value === NO_ASSIGNEE ? null : value)),
});

export const declineCorrectionSchema = z.object({
  explanation: required(EXPLANATION_MAX_LENGTH, t("corrections.decline.explanationRequired")),
});

/** What handling a request hands back: whether other requests of the job still wait. */
export interface ResolvedCorrection {
  stillOpen: boolean;
}
