import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";

/** The most days before a deadline the warning can come; matches set_deadline_warning_days. */
export const MAX_WARNING_DAYS = 30;

/** A whole number of days, typed into a form. */
export const warningDaysSchema = z.object({
  days: z
    .string({ error: t("errors.warningDaysInvalid") })
    .trim()
    .regex(/^\d{1,2}$/, t("errors.warningDaysInvalid"))
    .transform(Number)
    .refine((days) => days <= MAX_WARNING_DAYS, t("errors.warningDaysInvalid")),
});

/** What the daily deadline check answers: how many notices were new. */
export interface DeadlineCheck {
  fresh: number;
}
