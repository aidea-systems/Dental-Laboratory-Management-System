import { Building2, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewClinicButton } from "@/features/clinics/components/clinic-buttons";
import { listClinics } from "@/features/clinics/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.title") };

export default async function ClinicsPage() {
  const reading = begin(() => listClinics());
  await requireRole("owner");
  const clinics = await reading;

  return (
    <>
      <PageHeader title={t("clinics.title")} action={<NewClinicButton />} />
      {clinics.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={t("clinics.empty")}
            description={t("clinics.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {clinics.map((clinic) => (
            <li key={clinic.id}>
              <Link
                href={`/vlasnik/ordinacije/${clinic.id}`}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                      <span className="truncate">{clinic.name}</span>
                      {clinic.kind === "laboratory" ? (
                        <Badge tone="info">{t("clinics.kind.laboratory")}</Badge>
                      ) : null}
                      {clinic.isActive ? null : (
                        <Badge tone="warning">{t("clinics.inactive")}</Badge>
                      )}
                    </p>
                    {clinic.address ? (
                      <p className="truncate text-slate-700">{clinic.address}</p>
                    ) : null}
                    <p className="text-sm text-slate-600">
                      {tPlural(
                        clinic.kind === "laboratory"
                          ? "clinics.contactCount"
                          : "clinics.dentistCount",
                        clinic.dentistCount,
                      )}
                    </p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
