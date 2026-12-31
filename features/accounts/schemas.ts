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

/** Whom the owner of a laboratory invites: the laboratory's people and the dentists. */
export const invitableRoles = ["employee", "accountant", "dentist"] as const;
/**
 * Whom the system administrator invites: those, and the owner of a laboratory. Nobody is
 * invited as an administrator (`npm run setup:admin` makes one).
 */
export const adminInvitableRoles = ["owner", ...invitableRoles] as const;
export type InvitableRole = (typeof adminInvitableRoles)[number];

function invitationRule<const Roles extends readonly [InvitableRole, ...InvitableRole[]]>(
  roles: Roles,
) {
  return z
    .object({
      role: z.enum(roles, { error: t("validation.required") }),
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
}

/** What an owner's invitation may say. The database refuses an owner's "owner" as well. */
export const invitationSchema = invitationRule(invitableRoles);
/** What the system administrator's may say: the same, and the owner of a laboratory. */
export const adminInvitationSchema = invitationRule(adminInvitableRoles);
