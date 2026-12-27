import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, authLinkClasses } from "@/features/auth/components/auth-card";
import { RegistrationForm } from "@/features/auth/components/registration-form";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.register.title") };

export default function RegistrationPage() {
  return (
    <AuthCard
      title={t("auth.register.title")}
      subtitle={t("auth.register.subtitle")}
      footer={
        <>
          <Link href="/prijava" className={authLinkClasses}>
            {t("auth.register.haveAccount")}
          </Link>
          <p className="text-sm text-slate-600">{t("auth.register.staffNote")}</p>
        </>
      }
    >
      <RegistrationForm />
    </AuthCard>
  );
}
