import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { listClinicOptions } from "@/features/accounts/queries";
import { ClinicActions } from "@/features/clinics/components/clinic-buttons";
import { ClinicFacts } from "@/features/clinics/components/clinic-facts";
import { DentistsManager } from "@/features/clinics/components/dentists-manager";
import { getClinic } from "@/features/clinics/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.details") };

export default async function ClinicPage({ params }: PageProps<"/vlasnik/ordinacije/[id]">) {
  await requireRole("owner");
  const { id } = await params;
  const [clinic, clinics] = await Promise.all([getClinic(id), listClinicOptions()]);
  if (!clinic) notFound();

  return (
    <>
      <Link
        href="/vlasnik/ordinacije"
        className="mb-2 inline-flex min-h-12 items-center gap-1 rounded-lg pr-2 font-medium text-brand-800 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        {t("clinics.backToList")}
      </Link>
      <PageHeader title={clinic.name} />

      <div className="flex flex-col gap-8">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("clinics.details")}</CardTitle>
            <Badge tone={clinic.isActive ? "success" : "warning"}>
              {clinic.isActive ? t("clinics.active") : t("clinics.inactive")}
            </Badge>
          </div>
          <ClinicFacts clinic={clinic} />
          <div className="mt-5">
            <ClinicActions clinic={clinic} isActive={clinic.isActive} />
          </div>
        </Card>

        <DentistsManager
          clinicId={clinic.id}
          clinicIsActive={clinic.isActive}
          dentists={clinic.dentists}
          clinics={clinics}
        />
      </div>
    </>
  );
}
