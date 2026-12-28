import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";

/**
 * The six digits of an authenticator app. People copy them as "123 456", so spaces are
 * dropped before the check.
 */
export const codeField = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .refine((value) => /^\d{6}$/.test(value), t("secondStep.codeFormat"));

/** How the owner tells one phone from another in the list of devices. */
export const deviceNameField = z
  .string()
  .trim()
  .min(1, t("validation.required"))
  .max(40, t("validation.tooLong"));

export const startSetupSchema = z.object({ deviceName: deviceNameField });

export const confirmSetupSchema = z.object({
  factorId: z.uuid({ error: t("errors.generic") }),
  code: codeField,
});

export const verifyCodeSchema = z.object({ code: codeField });

/** A device that gives codes for the owner's sign-in. */
export interface SecondStepDevice {
  id: string;
  name: string;
  /** ISO timestamp of the day it was added. */
  addedAt: string;
}

/**
 * What the owner needs to add the laboratory to an authenticator app. It is shown once,
 * on the screen of the person setting it up, and is stored nowhere by the application.
 */
export interface SetupStarted {
  factorId: string;
  /** A picture of the QR code, ready to be the `src` of an `<img>`. */
  qrCode: string;
  /** The same key as text, for an app that cannot scan. */
  secret: string;
}
