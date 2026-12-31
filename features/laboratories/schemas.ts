import { z } from "@/lib/validation/zod";
import { emailField, fullNameField, phoneField, requiredText } from "@/lib/validation/fields";

/** 160 is the limit of `laboratories.name`. */
export const laboratoryNameField = requiredText(160);

/** A laboratory is made together with the invitation of its first owner. */
export const newLaboratorySchema = z.object({
  name: laboratoryNameField,
  ownerName: fullNameField,
  ownerEmail: emailField,
  ownerPhone: phoneField,
});

export const renameLaboratorySchema = z.object({ name: laboratoryNameField });
