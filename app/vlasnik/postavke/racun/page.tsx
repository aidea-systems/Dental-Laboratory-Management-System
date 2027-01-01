import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { InvoiceSettingsForm } from "@/features/invoices/components/invoice-settings-form";
import { getInvoiceSettings } from "@/features/invoices/queries";
import { LogoCard } from "@/features/logos/components/logo-card";
import { getLogoPreview } from "@/features/logos/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.settings.title") };

// What every invoice made here says about the laboratory, when it is to be paid and how
// its number looks (Phase 12). An invoice that exists keeps what it said on its day.
export default async function InvoiceSettingsPage() {
  const reading = begin(() => Promise.all([getInvoiceSettings(), getLogoPreview("owner")]));
  requireFullTier(await requireRole("owner"));
  const [settings, logo] = await reading;

  return (
    <>
      <BackLink href="/vlasnik/postavke">{t("invoices.settings.back")}</BackLink>
      <PageHeader title={t("invoices.settings.title")} />
      <Card className="max-w-2xl">
        <CardDescription className="mb-4">{t("invoices.settings.description")}</CardDescription>
        {settings.ready ? null : (
          <p className="mb-4 font-medium text-amber-900">{t("invoices.settings.missing")}</p>
        )}
        <InvoiceSettingsForm settings={settings} />
      </Card>
      {/* The laboratory's logo, drawn at the top of every invoice made from now on. */}
      <Card className="mt-6 max-w-2xl">
        <CardTitle>{t("logos.invoiceTitle")}</CardTitle>
        <LogoCard preview={logo} description={t("logos.invoiceDescription")} />
      </Card>
    </>
  );
}
