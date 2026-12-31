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

/**
 * Whom the owner of a laboratory invites: the laboratory's own people. Not a dentist: an
 * account of a clinic reads the clinic's jobs at every laboratory it works with, so it is
 * the system administrator's to give (the owner of the platform, 2026-12-31).
 */
export const invitableRoles = ["employee", "accountant"] as const;
/**
 * Whom the system administrator invites: those, the owner of a laboratory and the
 * dentists. Nobody is invited as an administrator (`npm run setup:admin` makes one).
 */
export const adminInvitableRoles = ["owner", ...invitableRoles, "dentist"] as const;
export type InvitableRole = (typeof adminInvitableRoles)[number];

/** The roles that belong to a laboratory. A dentist belongs to a clinic. */
export function joinsLaboratory(role: string): boolean {
  return role === "owner" || role === "employee" || role === "accountant";
}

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

/**
 * What an owner's invitation may say. The database refuses an owner's "owner" and an
 * owner's "dentist" as well. It says nothing about a laboratory: the invitation is for
 * the owner's own.
 */
export const invitationSchema = invitationRule(invitableRoles);
/**
 * What the system administrator's may say: the same, the owner of a laboratory, a
 * dentist with the clinic, and which laboratory a laboratory's person joins (the
 * administrator belongs to none).
 */
export const adminInvitationSchema = invitationRule(adminInvitableRoles)
  .and(
    z.object({
      // Empty, or an id. Anything else gets the same sentence as nothing chosen.
      laboratoryId: z
        .string({ error: t("admin.laboratories.required") })
        .refine(
          (value) => value === "" || uuidField.safeParse(value).success,
          t("admin.laboratories.required"),
        ),
    }),
  )
  .refine((data) => !joinsLaboratory(data.role) || data.laboratoryId !== "", {
    message: t("admin.laboratories.required"),
    path: ["laboratoryId"],
  });
