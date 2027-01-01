import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardTitle } from "@/components/ui/card";
import { listMyLaboratories } from "@/features/connections/queries";
import { ClinicInvoices } from "@/features/invoices/components/clinic-invoices";
import { listClinicInvoices } from "@/features/invoices/queries";
import { LogoCard } from "@/features/logos/components/logo-card";
import { getLogoPreview } from "@/features/logos/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.clinic.title") };

// The clinic's invoices on a page of their own (the owner, 2027-01-01: "create invoice
// page on sidebar of dentist profile with list of all invoices"): every invoice a
// laboratory shows the clinic, with its amount, what is paid of it, its PDF, and the
// purchase order ("Kreiraj narudžbenicu", then "Preuzmi narudžbenicu"). What the clinic
// owes and its obračuni stay on "Ordinacija". The functions take no clinic: it is the
// caller's own, and a dentist without one is given nothing.
export default async function ClinicInvoicesPage() {
  const reading = begin(() =>
    Promise.all([listClinicInvoices(), listMyLaboratories(), getLogoPreview("dentist")]),
  );
  const kind = (await requireRole("dentist")).clinicKind;
  const [invoices, laboratories, logo] = await reading;

  return (
    <>
      <PageHeader title={t("invoices.clinic.title")} />
      <p className="-mt-2 mb-6 text-slate-700">{tk(kind, "invoices.clinic.description")}</p>
      <div className="flex flex-col gap-6">
        {/* The clinic's own logo for the purchase orders made here: where no laboratory
            shows the clinic its invoices there are no orders, and no logo to set. Above
            the list, so that it is found however many invoices there are. */}
        {invoices === null ? null : (
          <Card>
            <CardTitle>{t("logos.orderTitle")}</CardTitle>
            <LogoCard preview={logo} description={t("logos.orderDescription")} />
          </Card>
        )}
        <section aria-label={t("invoices.clinic.title")}>
          {/* With more than one laboratory (today or before), a row says whose it is. */}
          {invoices === null ? (
            <p className="text-slate-700">{t("invoices.clinic.notShown")}</p>
          ) : (
            <ClinicInvoices invoices={invoices} kind={kind} several={laboratories.length > 1} />
          )}
        </section>
      </div>
    </>
  );
}
