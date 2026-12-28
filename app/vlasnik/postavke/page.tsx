import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { WarningDaysForm } from "@/features/overview/components/warning-days-form";
import { getWarningDays } from "@/features/overview/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.settings.title") };

// The owner's settings. For now one: how many days before a deadline the warning comes
// (SRS 15.4: "2 days by default, adjustable").
export default async function SettingsPage() {
  await requireRole("owner");
  const days = await getWarningDays();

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
    </>
  );
}
