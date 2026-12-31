import { t } from "@/lib/i18n";
import {
  optionalEmailField,
  optionalOibField,
  optionalText,
  phoneField,
  requiredText,
} from "@/lib/validation/fields";
import { z } from "@/lib/validation/zod";
import { CODE_LENGTH, normalizeCode } from "./code";

/**
 * The other side's code as typed. Only its length is checked here: whether such a code
 * exists is the database's answer, and a wrong one is counted there.
 */
export const connectSchema = z.object({
  code: z
    .string()
    .transform(normalizeCode)
    .pipe(
      z
        .string()
        .min(1, t("connections.connect.codeRequired"))
        .length(CODE_LENGTH, t("connections.connect.codeShape")),
    ),
});

/**
 * A clinic's details as its own people change them. The same rules as in the owner's
 * form (`features/clinics/schemas.ts`), without the kind: that is not the clinic's to say.
 */
export const ownClinicSchema = z.object({
  name: requiredText(160),
  address: optionalText(300),
  oib: optionalOibField,
  email: optionalEmailField,
  phone: phoneField,
});

/** A laboratory the signed-in doctor's clinic works with, or did. */
export interface MyLaboratory {
  connectionId: string;
  laboratoryId: string;
  name: string;
  /** False once the two parted: old jobs stay readable, nothing new is sent. */
  current: boolean;
}
