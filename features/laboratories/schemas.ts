import { t } from "@/lib/i18n";
import { z } from "@/lib/validation/zod";
import { emailField, fullNameField, phoneField, requiredText } from "@/lib/validation/fields";

/** 160 is the limit of `laboratories.name`. */
export const laboratoryNameField = requiredText(160);

/** A laboratory is made together with the invitation of its first owner. */
export const newLaboratorySchema = z.object({
  // A full laboratory, or a partner laboratory on the free tier (lib/auth/tiers.ts).
  tier: z.enum(["full", "free"], { error: t("admin.laboratories.tierRequired") }),
  name: laboratoryNameField,
  ownerName: fullNameField,
  ownerEmail: emailField,
  ownerPhone: phoneField,
});

export const renameLaboratorySchema = z.object({ name: laboratoryNameField });
