import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { LoadingState } from "@/components/ui/spinner";
import { AuthCard, authLinkClasses } from "@/features/auth/components/auth-card";
import { ConfirmLinkForm } from "@/features/auth/components/confirm-link-form";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.confirm.title") };

// Where the links in our e-mails lead (see supabase/templates). The page only shows a
// button; the one-time code is used when the button is pressed, not when the page opens.
export default function ConfirmLinkPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <AuthCard
      title={t("auth.confirm.title")}
      footer={
        <Link href="/prijava" className={authLinkClasses}>
          {t("auth.forgot.backToLogin")}
        </Link>
      }
    >
      <Suspense fallback={<LoadingState />}>
        <ConfirmSection searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function ConfirmSection({ searchParams }: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const params = await searchParams;
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash : "";
  const type = typeof params.type === "string" ? params.type : "";

  if (!tokenHash || (type !== "recovery" && type !== "email")) {
    return <FormMessage state={{ status: "error", message: t("auth.confirm.invalid") }} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-slate-700">
        {type === "recovery" ? t("auth.confirm.recovery") : t("auth.confirm.email")}
      </p>
      <ConfirmLinkForm tokenHash={tokenHash} type={type} />
    </div>
  );
}
