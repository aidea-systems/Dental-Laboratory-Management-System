import { Lock, LockOpen } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { contactHref } from "@/lib/site";

export const metadata: Metadata = { title: t("tier.page.title") };

const PARTS = ["staff", "templates", "materials", "finance", "invoices", "salaries"] as const;

/**
 * What the full tier holds, for the owner of a free laboratory: where a locked page
 * leads, and the one place that says how to unlock (a message to the contact address;
 * the system administrator unlocks). Every line is about something the application does.
 */
export default async function TierPage() {
  const owner = await requireRole("owner");
  const free = owner.laboratoryTier === "free";

  return (
    <>
      <BackLink href="/vlasnik">{t("tier.page.back")}</BackLink>
      <PageHeader title={t("tier.page.title")} />
      {free ? (
        <>
          <Card className="max-w-2xl">
            <CardTitle className="flex items-center gap-2">
              <Lock aria-hidden="true" className="size-5 shrink-0 text-slate-500" />
              {t("tier.page.freeTitle")}
            </CardTitle>
            <CardDescription className="mt-1">{t("tier.page.freeLead")}</CardDescription>
            <ul className="mt-4 flex flex-col gap-3">
              {PARTS.map((part) => (
                <li key={part}>
                  <p className="font-semibold text-slate-900">
                    {t(`tier.page.parts.${part}.title`)}
                  </p>
                  <p className="text-slate-700">{t(`tier.page.parts.${part}.text`)}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="mt-4 max-w-2xl border-brand-300">
            <CardTitle>{t("tier.page.ctaTitle")}</CardTitle>
            <CardDescription className="mt-1 mb-3">{t("tier.page.ctaHint")}</CardDescription>
            <a
              href={contactHref(t("tier.page.subject"))}
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-700 px-5 font-semibold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              {t("tier.page.cta")}
            </a>
          </Card>
        </>
      ) : (
        <Card className="max-w-2xl">
          <CardTitle className="flex items-center gap-2">
            <LockOpen aria-hidden="true" className="size-5 shrink-0 text-brand-700" />
            {t("tier.page.fullTitle")}
          </CardTitle>
          <CardDescription className="mt-1">{t("tier.page.fullText")}</CardDescription>
        </Card>
      )}
    </>
  );
}
