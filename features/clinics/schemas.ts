import { t } from "@/lib/i18n";
import { z } from "@/lib/validation/zod";
import { CLINIC_KINDS } from "./kind";
import {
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

export const dentistSchema = z.object({
  fullName: fullNameField,
  email: optionalEmailField,
  phone: phoneField,
});
