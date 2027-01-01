import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isUuid, listClinics } from "@/features/clinics/queries";
import { NewStatementForm } from "@/features/statements/components/new-statement-form";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("statements.new.title") };

function one(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text && isUuid(text) ? text : null;
}

// "Novi obračun" (the owner, 2026-12-30): the jobs of one patient of one clinic's dentist,
// put together before they are invoiced or paid. The page holds no price and no patient
// as it loads; the jobs come when the owner asks. An R1 invoice is then made from the
// obračun, on the list.
export default async function NewStatementPage({
  searchParams,
}: PageProps<"/vlasnik/racuni/izradi">) {
  const reading = begin(() => Promise.all([searchParams, listClinics()]));
  requireFullTier(await requireRole("owner"));
  const [params, clinics] = await reading;
  const options = clinics.map((clinic) => ({ id: clinic.id, name: clinic.name }));
  const clinicId = one(params.ordinacija);

  return (
    <>
      <BackLink href="/vlasnik/racuni">{t("invoices.backToList")}</BackLink>
      <PageHeader title={t("statements.new.title")} />
      {options.length === 0 ? (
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
        <NewStatementForm
          clinics={options}
          initialClinicId={options.some((clinic) => clinic.id === clinicId) ? clinicId : null}
          initialJobId={one(params.posao)}
        />
      )}
    </>
  );
}
