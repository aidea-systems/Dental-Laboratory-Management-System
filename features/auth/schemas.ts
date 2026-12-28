import { z } from "@/lib/validation/zod";
import { t } from "@/lib/i18n";
import {
  emailField,
  fullNameField,
  passwordField,
  phoneField,
  requiredText,
} from "@/lib/validation/fields";

const passwordsMatch = {
  message: t("auth.password.mismatch"),
  path: ["passwordConfirm"],
};

export const loginSchema = z.object({
  email: emailField,
  // No length rule on login: an old, shorter password must still be accepted or refused by
  // the server, not by this form.
  password: z.string().min(1, t("validation.required")),
});

export const registrationSchema = z
  .object({
    fullName: fullNameField,
    email: emailField,
    phone: phoneField,
    clinicName: requiredText(160),
    password: passwordField,
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, passwordsMatch);

export const forgotPasswordSchema = z.object({ email: emailField });

export const newPasswordSchema = z
  .object({
    password: passwordField,
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, passwordsMatch);

export const acceptInvitationSchema = z
  .object({
    fullName: fullNameField,
    phone: phoneField,
    password: passwordField,
    passwordConfirm: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirm, passwordsMatch);

export const profileSchema = z.object({
  fullName: fullNameField,
  phone: phoneField,
});
