import { z } from "zod";
import { t } from "@/lib/i18n";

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

export const optionalOibField = trimmed(20)
  .transform((value) => value.replace(/\s+/g, ""))
  .refine((value) => value === "" || isValidOib(value), t("validation.oib"))
  .transform((value) => (value === "" ? null : value));

/** Reads a form field as text. A missing field and a file both count as empty. */
export function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
