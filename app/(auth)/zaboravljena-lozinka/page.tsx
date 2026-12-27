import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, authLinkClasses } from "@/features/auth/components/auth-card";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.forgot.title") };

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title={t("auth.forgot.title")}
      subtitle={t("auth.forgot.subtitle")}
      footer={
        <Link href="/prijava" className={authLinkClasses}>
          {t("auth.forgot.backToLogin")}
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthCard>
  );
}
