import { Building2, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isUuid, listClinics } from "@/features/clinics/queries";
import { MakeInvoiceForm } from "@/features/invoices/components/make-invoice-form";
import { getInvoiceSettings } from "@/features/invoices/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.make.title") };

function one(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text && isUuid(text) ? text : null;
}

// "Izradi račun" (Phase 12): an invoice made from finished jobs of one clinic. The page
// holds no price as it loads; the jobs and their prices come when the owner asks.
export default async function MakeInvoicePage({
  searchParams,
}: PageProps<"/vlasnik/racuni/izradi">) {
  const reading = begin(() => Promise.all([searchParams, listClinics(), getInvoiceSettings()]));
  await requireRole("owner");
  const [params, clinics, settings] = await reading;
  const options = clinics.map((clinic) => ({ id: clinic.id, name: clinic.name }));
  const clinicId = one(params.ordinacija);

  return (
    <>
      <BackLink href="/vlasnik/racuni">{t("invoices.backToList")}</BackLink>
      <PageHeader title={t("invoices.make.title")} />
      {!settings.ready ? (
        <Card>
          <EmptyState
            icon={<Settings />}
            title={t("invoices.settings.missing")}
            description={t("invoices.make.settingsMissing")}
            action={
              <Link href="/vlasnik/postavke/racun" className={buttonClasses()}>
                {t("invoices.make.settingsLink")}
              </Link>
            }
          />
        </Card>
      ) : options.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={t("invoices.form.noClinics")}
            description={t("invoices.form.noClinicsHint")}
            action={
              <Link href="/vlasnik/ordinacije" className={buttonClasses()}>
                {t("nav.clinics")}
              </Link>
            }
          />
        </Card>
      ) : (
        <MakeInvoiceForm
          clinics={options}
          initialClinicId={options.some((clinic) => clinic.id === clinicId) ? clinicId : null}
          initialJobId={one(params.posao)}
        />
      )}
    </>
  );
}
