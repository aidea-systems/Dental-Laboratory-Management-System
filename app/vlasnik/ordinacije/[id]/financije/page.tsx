import type { Metadata, Route } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { getClinic } from "@/features/clinics/queries";
import { ClinicFinance } from "@/features/finance/components/clinic-finance";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("finance.clinic.pageTitle") };

/**
 * The financial profile of a clinic (SRS 18.6), made for the phone. The page holds the
 * clinic's name and nothing else: the figures are asked for when the owner opens them.
 */
export default async function ClinicFinancePage({
  params,
}: PageProps<"/vlasnik/ordinacije/[id]/financije">) {
  const { id } = await params;
  const reading = begin(() => getClinic(id));
  requireFullTier(await requireRole("owner"));
  const clinic = await reading;
  if (!clinic) notFound();

  return (
    <>
      <BackLink href={`/vlasnik/ordinacije/${clinic.id}` as Route}>
        {t("finance.clinic.back")}
      </BackLink>
      <PageHeader title={t("finance.clinic.title", { clinic: clinic.name })} />
      <ClinicFinance clinicId={clinic.id} />
    </>
  );
}
