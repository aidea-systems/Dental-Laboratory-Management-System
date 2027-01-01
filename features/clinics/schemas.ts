import { t } from "@/lib/i18n";
import { z } from "@/lib/validation/zod";
import { CLINIC_KINDS } from "./kind";
import {
  emailField,
  fullNameField,
  optionalEmailField,
  optionalOibField,
  optionalText,
  phoneField,
  requiredText,
} from "@/lib/validation/fields";

export const clinicSchema = z.object({
  // A dental practice, or another laboratory that orders work here (kind.ts).
  kind: z.enum(CLINIC_KINDS, { error: t("clinics.kindRequired") }),
  name: requiredText(160),
  address: optionalText(300),
  oib: optionalOibField,
  email: optionalEmailField,
  phone: phoneField,
});

/**
 * The system administrator's form: a clinic, or a partner laboratory, together with the
 * first person who signs in to it (2027-01-01). That person gets the invitation.
 */
export const openClinicSchema = clinicSchema.extend({
  personName: fullNameField,
  personEmail: emailField,
  personPhone: phoneField,
});

/** The kind by itself: all the owner changes of a clinic whose people have an account. */
export const clinicKindSchema = clinicSchema.pick({ kind: true });

export const dentistSchema = z.object({
  fullName: fullNameField,
  email: optionalEmailField,
  phone: phoneField,
});
