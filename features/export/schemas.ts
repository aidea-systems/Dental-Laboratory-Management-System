import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import { optionalDateField } from "@/lib/validation/fields";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** How many jobs one archive may hold. The same number is in the hint of the field. */
export const BUNDLE_MAX_JOBS = 25;

const period = { from: optionalDateField, to: optionalDateField };
/** "Until" is never before "from". The message goes under "until". */
const inOrder = (value: { from: string | null; to: string | null }) =>
  value.from === null || value.to === null || value.from <= value.to;
const outOfOrder = { message: t("exports.rangeInvalid"), path: ["to"] };

const ticked = z.string().transform((value) => value === "on");

export const jobsExportSchema = z
  .object({
    scope: z.enum(["all", "active", "archived"], { error: t("validation.required") }),
    clinicId: z
      .string()
      .refine((value) => value === "" || UUID.test(value), t("validation.required"))
      .transform((value) => (value === "" ? null : value)),
    patient: ticked,
    ...period,
  })
  .refine(inOrder, outOfOrder);

export const materialsExportSchema = z
  .object({ prices: ticked, ...period })
  .refine(inOrder, outOfOrder);

export const financeExportSchema = z.object(period).refine(inOrder, outOfOrder);

/**
 * The numbers of the jobs to put in an archive: typed with commas, spaces or line
 * breaks between them. Each number once, at least one, at most `BUNDLE_MAX_JOBS`.
 */
export const bundleExportSchema = z.object({
  numbers: z
    .string()
    .transform((value) => [
      ...new Set(
        value
          .split(/[\s,;]+/)
          .map((part) => part.trim())
          .filter((part) => part !== ""),
      ),
    ])
    .refine((list) => list.length > 0, t("exports.bundle.numbersRequired"))
    .refine(
      (list) => list.length <= BUNDLE_MAX_JOBS,
      t("exports.bundle.tooMany", { count: BUNDLE_MAX_JOBS }),
    )
    .refine(
      (list) => list.every((number) => /^[0-9A-Za-z/-]{1,30}$/.test(number)),
      t("exports.bundle.numbersRequired"),
    ),
});
