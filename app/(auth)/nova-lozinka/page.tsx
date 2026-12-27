import type { Metadata } from "next";
import { AuthCard } from "@/features/auth/components/auth-card";
import { NewPasswordForm } from "@/features/auth/components/new-password-form";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.newPassword.title") };

// Reached from the password-reset e-mail, which signs the person in first. Without a
// session the proxy sends the visitor to the login page, and the action checks again.
export default function NewPasswordPage() {
  return (
    <AuthCard title={t("auth.newPassword.title")} subtitle={t("auth.newPassword.subtitle")}>
      <NewPasswordForm />
    </AuthCard>
  );
}
