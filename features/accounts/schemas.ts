import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import {
  emailField,
  fullNameField,
  optionalText,
  phoneField,
  uuidField,
} from "@/lib/validation/fields";

/** "new" in the clinic field means "create a clinic with the typed name". */
export const NEW_CLINIC = "new";

export const approveDentistSchema = z
  .object({
    clinicId: z.union([z.literal(NEW_CLINIC), uuidField], {
      error: t("owner.approve.clinicRequired"),
    }),
    newClinicName: optionalText(160),
    dentistId: z.union([z.literal(""), uuidField]),
  })
  .refine((data) => data.clinicId !== NEW_CLINIC || data.newClinicName !== null, {
    message: t("validation.required"),
    path: ["newClinicName"],
  });

/** The owner cannot be invited: there is one, created by the set-up script. */
export const invitableRoles = ["employee", "accountant", "dentist"] as const;

export const invitationSchema = z
  .object({
    role: z.enum(invitableRoles, { error: t("validation.required") }),
    fullName: fullNameField,
    email: emailField,
    phone: phoneField,
    clinicId: z.union([z.literal(""), uuidField]),
    dentistId: z.union([z.literal(""), uuidField]),
  })
  .refine((data) => data.role !== "dentist" || data.clinicId !== "", {
    message: t("validation.required"),
    path: ["clinicId"],
  });
