import type { Metadata, Route } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { getClinic } from "@/features/clinics/queries";
import { PriceList } from "@/features/finance/components/price-list";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("finance.prices.pageTitle") };

/** The price list of a clinic (SRS 18.2). The prices are asked for when it is opened. */
export default async function ClinicPricesPage({
  params,
}: PageProps<"/vlasnik/ordinacije/[id]/cjenik">) {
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
      <PageHeader title={t("finance.prices.title", { clinic: clinic.name })} />
      <PriceList clinicId={clinic.id} />
    </>
  );
}
