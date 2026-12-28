import { z } from "@/lib/validation/zod";
import {
  fullNameField,
  optionalEmailField,
  optionalOibField,
  optionalText,
  phoneField,
  requiredText,
} from "@/lib/validation/fields";

export const clinicSchema = z.object({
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
