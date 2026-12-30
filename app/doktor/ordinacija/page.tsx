import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ClinicFacts } from "@/features/clinics/components/clinic-facts";
import { getOwnClinic } from "@/features/clinics/queries";
import { ClinicDebt } from "@/features/invoices/components/clinic-debt";
import { ClinicInvoices } from "@/features/invoices/components/clinic-invoices";
import { listClinicDebt, listClinicInvoices } from "@/features/invoices/queries";
import { LogoCard } from "@/features/logos/components/logo-card";
import { getLogoPreview } from "@/features/logos/queries";
import { ClinicStatements } from "@/features/statements/components/clinic-statements";
import { listClinicStatements } from "@/features/statements/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("dentist.clinic.title") };

// Read only: the laboratory keeps clinic data (SRS 8.2). A dentist sees their own clinic
// and the colleagues in it; the database gives them no other clinic's rows. The clinic's
// invoices are here only when the laboratory switched that on for the clinic (Phase 12);
// its obračuni (the jobs of a patient put together for payment) are always here.
export default async function OwnClinicPage() {
  const reading = begin(() => getOwnClinic());
  // Records of cash are always shown; invoices while the laboratory shows them. Asked
  // for with the clinic; a dentist without a clinic is refused both, and they are then
  // never looked at.
  const money = begin(() =>
    Promise.all([
      listClinicInvoices(),
      listClinicDebt(),
      listClinicStatements(),
      getLogoPreview("dentist"),
    ]),
  );
  const kind = (await requireRole("dentist")).clinicKind;
  const clinic = await reading;

  if (!clinic) {
    return (
      <>
        <PageHeader title={tk(kind, "dentist.clinic.title")} />
        <Card>
          <EmptyState icon={<Building2 />} title={tk(kind, "dentist.home.noClinic")} />
        </Card>
      </>
    );
  }

  const colleagues = clinic.dentists.filter((dentist) => dentist.isActive);
  const [invoices, debt, statements, logo] = await money;

  return (
    <>
      <PageHeader title={clinic.name} />
      <div className="flex flex-col gap-8">
        <Card>
          <CardTitle>{tk(kind, "clinics.details")}</CardTitle>
          <ClinicFacts clinic={clinic} />
          <p className="mt-5 text-sm text-slate-600">{tk(kind, "dentist.clinic.readOnly")}</p>
        </Card>

        <section>
          <SectionTitle>{tk(kind, "dentist.clinic.colleagues")}</SectionTitle>
          <ul className="flex flex-col gap-2">
            {colleagues.map((dentist) => (
              <li key={dentist.id}>
                <Card>
                  <p className="font-semibold text-slate-900">{dentist.fullName}</p>
                  {dentist.email ? (
                    <p className="truncate text-slate-700">{dentist.email}</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label={t("invoices.clinic.debt.title")}>
          <SectionTitle>{t("invoices.clinic.debt.title")}</SectionTitle>
          <ClinicDebt jobs={debt} />
        </section>

        <section aria-label={t("statements.clinic.title")}>
          <SectionTitle>{t("statements.clinic.title")}</SectionTitle>
          <p className="-mt-1 mb-3 text-slate-700">{tk(kind, "statements.clinic.description")}</p>
          <ClinicStatements statements={statements} kind={kind} />
        </section>

        {invoices ? (
          <section aria-label={t("invoices.clinic.title")}>
            <SectionTitle>{t("invoices.clinic.title")}</SectionTitle>
            <p className="-mt-1 mb-3 text-slate-700">{tk(kind, "invoices.clinic.description")}</p>
            {/* The clinic's own logo for the purchase orders made here ("Kreiraj
                narudžbenicu"): where there are no invoices there are no orders. Above the
                list, so that it is found however many invoices there are. */}
            <Card className="mb-4">
              <CardTitle>{t("logos.orderTitle")}</CardTitle>
              <LogoCard preview={logo} description={t("logos.orderDescription")} />
            </Card>
            <ClinicInvoices invoices={invoices} kind={kind} />
          </section>
        ) : null}
      </div>
    </>
  );
}
