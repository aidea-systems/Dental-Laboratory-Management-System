import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard, authLinkClasses } from "@/features/auth/components/auth-card";
import { LoginForm } from "@/features/auth/components/login-form";
import { safeNextPath } from "@/lib/auth/routes";
import { t } from "@/lib/i18n";
import { CONTACT_EMAIL, contactHref } from "@/lib/site";

export const metadata: Metadata = { title: t("auth.login.title") };

export default function LoginPage({ searchParams }: PageProps<"/prijava">) {
  return (
    <AuthCard
      title={t("auth.login.title")}
      subtitle={t("auth.login.subtitle")}
      footer={
        <>
          <Link href="/zaboravljena-lozinka" className={authLinkClasses}>
            {t("auth.login.forgot")}
          </Link>
          {/* Nobody registers by themselves: an account begins with an invitation. */}
          <a href={contactHref(t("site.registerSubject"))} className={authLinkClasses}>
            {t("auth.login.noAccount", { email: CONTACT_EMAIL })}
          </a>
        </>
      }
    >
      <Suspense fallback={<LoadingState />}>
        <LoginSection searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function LoginSection({ searchParams }: Pick<PageProps<"/prijava">, "searchParams">) {
  const params = await searchParams;
  const next = safeNextPath(single(params.next)) ?? undefined;
  const notice = single(params.greska) === "poveznica" ? t("auth.login.linkInvalid") : undefined;
  return <LoginForm next={next} notice={notice} />;
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
