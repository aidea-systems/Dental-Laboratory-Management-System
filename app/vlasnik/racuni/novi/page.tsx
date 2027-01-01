import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { listClinics } from "@/features/clinics/queries";
import { NewInvoiceForm } from "@/features/invoices/components/new-invoice-form";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.upload.title") };

// "Učitaj račun" (D27): the owner uploads the PDF of an invoice that already exists and
// types its data beside it. The accountant sees it once the PDF has arrived.
export default async function NewInvoicePage() {
  const reading = begin(() => listClinics());
  requireFullTier(await requireRole("owner"));
  const clinics = (await reading).map((clinic) => ({ id: clinic.id, name: clinic.name }));

  return (
    <>
      <BackLink href="/vlasnik/racuni">{t("invoices.backToList")}</BackLink>
      <PageHeader title={t("invoices.upload.title")} />
      <p className="-mt-2 mb-6 text-slate-700">{t("invoices.upload.description")}</p>
      {clinics.length === 0 ? (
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
        <NewInvoiceForm clinics={clinics} />
      )}
    </>
  );
}
