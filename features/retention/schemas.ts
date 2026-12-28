import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";

/** The categories that have a retention period (BUILD_PHASES Phase 10). */
export const RETENTION_CATEGORIES = ["patient_data", "job_files"] as const;
export type RetentionCategory = (typeof RETENTION_CATEGORIES)[number];

export function isRetentionCategory(value: unknown): value is RetentionCategory {
  return RETENTION_CATEGORIES.some((category) => category === value);
}

export const MAX_RETENTION_YEARS = 100;

/** A whole number of years, or nothing: "no period has been confirmed yet". */
export const retentionPeriodSchema = z.object({
  years: z
    .string({ error: t("retention.errors.years") })
    .trim()
    .refine(
      (value) =>
        value === "" ||
        (/^\d{1,3}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_RETENTION_YEARS),
      t("retention.errors.years"),
    )
    .transform((value) => (value === "" ? null : Number(value))),
});

/** What the person types to confirm a deletion: the number of the job. */
export const deletionSchema = z.object({
  jobId: z.uuid({ error: t("errors.generic") }),
  confirm: z
    .string({ error: t("retention.errors.confirmRequired") })
    .trim()
    .min(1, t("retention.errors.confirmRequired"))
    .max(30, t("retention.errors.mismatch")),
});

export interface RetentionState {
  category: RetentionCategory;
  /** Null: no period has been entered, so nothing of this category expires. */
  years: number | null;
  expired: number;
  soon: number;
}

/** A job whose period has ended or ends soon. No patient and no file name. */
export interface RetentionJob {
  jobId: string;
  number: string;
  clinicName: string;
  closedOn: string;
  expiresOn: string;
  expired: boolean;
}
