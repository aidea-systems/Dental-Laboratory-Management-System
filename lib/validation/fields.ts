import { z } from "@/lib/validation/zod";
import { parseDate, parseDecimal } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

/**
 * Shared field rules. The limits match the database constraints, so a value that passes
 * here is not refused later with a technical message.
 */

export const PASSWORD_MIN_LENGTH = 8;

const trimmed = (max: number) =>
  z
    .string({ error: t("validation.required") })
    .trim()
    .max(max, t("validation.tooLong"));

export const requiredText = (max: number) => trimmed(max).min(1, t("validation.required"));

/** Empty input becomes null, which is how "not filled in" is stored. */
export const optionalText = (max: number) =>
  trimmed(max).transform((value) => (value === "" ? null : value));

/**
 * The name of the patient of a job or an inquiry. A job always has a patient (the owner,
 * 2026-12-30); the database refuses one without (`patient_required`). 160 is the limit
 * of `job_patient_data.patient_name`.
 */
export const patientNameField = trimmed(160).min(1, t("jobs.errors.patientRequired"));

export const emailField = requiredText(254)
  .toLowerCase()
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, t("validation.email"));

export const optionalEmailField = trimmed(254)
  .toLowerCase()
  .refine(
    (value) => value === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
    t("validation.email"),
  )
  .transform((value) => (value === "" ? null : value));

export const fullNameField = requiredText(120);

export const phoneField = trimmed(40)
  .refine((value) => value === "" || /^\+?[0-9 ()/.-]{5,}$/.test(value), t("validation.phone"))
  .transform((value) => (value === "" ? null : value));

export const passwordField = z
  .string({ error: t("validation.required") })
  .min(PASSWORD_MIN_LENGTH, t("auth.password.min", { count: PASSWORD_MIN_LENGTH }))
  .max(72, t("validation.tooLong"));

export const uuidField = z.uuid({ error: t("validation.required") });

/** True for a day that exists, written the way the database does: `2026-12-27`. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** `27.12.2026.` as typed, or `2026-12-27`, becomes `2026-12-27`. Anything else: null. */
function readDate(value: string): string | null {
  if (isIsoDate(value)) return value;
  const typed = parseDate(value);
  return typed.ok ? typed.value : null;
}

/**
 * A date from `DateInput`, typed as `27.12.2026.` (the database form `2026-12-27` is read
 * too). Empty means "no date" and becomes null. The result goes to the database as the text
 * `2026-12-27`, never through a `Date`, so no time zone can shift it by a day.
 */
export const optionalDateField = z
  .string({ error: t("validation.required") })
  .trim()
  .refine((value) => value === "" || readDate(value) !== null, t("validation.date.invalid"))
  .transform((value) => (value === "" ? null : readDate(value)));

/**
 * OIB, the Croatian personal/company number: 11 digits, the last one a check digit
 * (ISO 7064, MOD 11,10). Catches a mistyped digit before it is saved.
 */
export function isValidOib(value: string): boolean {
  if (!/^[0-9]{11}$/.test(value)) return false;
  let remainder = 10;
  for (let index = 0; index < 10; index += 1) {
    remainder = (remainder + Number(value[index])) % 10;
    if (remainder === 0) remainder = 10;
    remainder = (remainder * 2) % 11;
  }
  const check = (11 - remainder) % 10;
  return check === Number(value[10]);
}

/**
 * What is wrong with an OIB, said exactly: a person who typed eleven digits is not told
 * that an OIB has eleven digits. Null when it is right.
 */
export function oibProblem(value: string): string | null {
  if (!/^[0-9]*$/.test(value)) return t("validation.oibDigits");
  if (value.length !== 11) return t("validation.oibLength", { count: value.length });
  return isValidOib(value) ? null : t("validation.oib");
}

/** An OIB that must be there; spaces between its digits are taken out. */
export const oibField = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .superRefine((value, context) => {
    const problem = oibProblem(value);
    if (problem) context.addIssue({ code: "custom", message: problem });
  });

export const optionalOibField = trimmed(20)
  .transform((value) => value.replace(/\s+/g, ""))
  .superRefine((value, context) => {
    const problem = value === "" ? null : oibProblem(value);
    if (problem) context.addIssue({ code: "custom", message: problem });
  })
  .transform((value) => (value === "" ? null : value));

/**
 * Reads a form field as text. A missing field and a file both count as empty.
 *
 * A browser sends every line break of a larger text as two characters (CR and LF). They
 * are stored as one: otherwise a note is longer on the server than the field counted, and
 * the same text typed and sent over the API would differ.
 */
export function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n") : "";
}

const NUMBER_ERRORS = {
  empty: () => t("validation.number.empty"),
  invalid: () => t("validation.number.invalid"),
  ambiguous: () => t("validation.number.ambiguous"),
  negative: () => t("validation.number.negative"),
} as const;

/**
 * A number typed the Croatian way (`2,5`). The result is the text the database takes
 * (`"2.5"`), never a float. `empty` is refused: wrap the field in `optionalNumberField`
 * for a number that may be left out.
 */
export function numberField(options: { maxDecimals: number; allowNegative?: boolean }) {
  return z.string({ error: t("validation.number.empty") }).transform((value, context) => {
    const result = parseDecimal(value, options);
    if (result.ok) return result.normalized;
    context.addIssue({
      code: "custom",
      message:
        result.error === "too_many_decimals"
          ? tPlural("validation.number.tooManyDecimals", options.maxDecimals)
          : NUMBER_ERRORS[result.error](),
    });
    return z.NEVER;
  });
}

/** As `numberField`; nothing typed becomes null. */
export function optionalNumberField(options: { maxDecimals: number; allowNegative?: boolean }) {
  return z.string({ error: t("validation.number.empty") }).transform((value, context) => {
    if (value.trim() === "") return null;
    const result = parseDecimal(value, options);
    if (result.ok) return result.normalized;
    context.addIssue({
      code: "custom",
      message:
        result.error === "too_many_decimals"
          ? tPlural("validation.number.tooManyDecimals", options.maxDecimals)
          : NUMBER_ERRORS[result.error === "empty" ? "invalid" : result.error](),
    });
    return z.NEVER;
  });
}

/** A date that must be filled in; the result is `2026-12-27`. */
export const requiredDateField = optionalDateField.refine(
  (value): value is string => value !== null,
  t("validation.date.empty"),
);
