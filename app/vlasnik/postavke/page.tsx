import { ChevronRight, DatabaseBackup, FileDown, Hourglass, ReceiptText } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { WarningDaysForm } from "@/features/overview/components/warning-days-form";
import { getWarningDays } from "@/features/overview/queries";
import { LockedPageCard } from "@/features/tiers/components/locked-page-card";
import { begin, requireRole } from "@/lib/auth/session";
import { isFullTierPath } from "@/lib/auth/tiers";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.settings.title") };

const icon = "size-6 shrink-0 text-slate-600";

/**
 * What the invoices say about the laboratory (Phase 12) and what keeps its data safe
 * (Phase 10): each has a page of its own.
 */
const PAGES: { href: Route; title: string; description: string; icon: ReactNode }[] = [
  {
    href: "/vlasnik/postavke/racun",
    title: t("invoices.settings.title"),
    description: t("invoices.settings.card"),
    icon: <ReceiptText aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/postavke/sigurnosne-kopije",
    title: t("backups.title"),
    description: t("backups.settingsCard"),
    icon: <DatabaseBackup aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/postavke/izvoz",
    title: t("exports.title"),
    description: t("exports.settingsCard"),
    icon: <FileDown aria-hidden="true" className={icon} />,
  },
  {
    href: "/vlasnik/postavke/cuvanje-podataka",
    title: t("retention.title"),
    description: t("retention.settingsCard"),
    icon: <Hourglass aria-hidden="true" className={icon} />,
  },
];

// The owner's settings: how many days before a deadline the warning comes (SRS 15.4:
// "2 days by default, adjustable"), and the pages about the safety of the data.
export default async function SettingsPage() {
  const reading = begin(() => getWarningDays());
  const owner = await requireRole("owner");
  const days = await reading;
  // A free laboratory sees the page of the full tier too, locked.
  const free = owner.laboratoryTier === "free";

  return (
    <>
      <PageHeader title={t("overview.settings.title")} />
      <Card className="max-w-2xl">
        <CardTitle>{t("overview.settings.warningTitle")}</CardTitle>
        <CardDescription className="mt-1 mb-4">
          {t("overview.settings.warningDescription")}
        </CardDescription>
        <WarningDaysForm key={days} days={days} />
      </Card>

      <ul className="mt-6 flex max-w-2xl flex-col gap-2">
        {PAGES.map((page) => (
          <li key={page.href}>
            {free && isFullTierPath(page.href) ? (
              <LockedPageCard icon={page.icon} title={page.title} description={page.description} />
            ) : (
              <Link
                href={page.href}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
                  {page.icon}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{page.title}</p>
                    <p className="text-sm text-slate-600">{page.description}</p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                </Card>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
