import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewClinicButton } from "@/features/clinics/components/clinic-buttons";
import { listClinics } from "@/features/clinics/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.title") };

/**
 * The clinics, for the system administrator: a dentist's account belongs to one, so the
 * administrator reads the list and adds to it. It changes none: a clinic's details, its
 * dentists and everything of its work are the laboratory's.
 */
export default async function AdminClinicsPage() {
  const reading = begin(() => listClinics());
  await requireRole("admin");
  const clinics = await reading;

  return (
    <>
      <PageHeader title={t("clinics.title")} action={<NewClinicButton />} />
      <p className="mb-6 text-slate-700">{t("admin.clinicsHint")}</p>
      {clinics.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={t("clinics.empty")}
            description={t("clinics.emptyHint")}
          />
        </Card>
      ) : (
        <ul aria-label={t("admin.clinicsList")} className="flex flex-col gap-3">
          {clinics.map((clinic) => (
            <li key={clinic.id}>
              <Card className="min-h-16">
                <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                  <span className="truncate">{clinic.name}</span>
                  {clinic.kind === "laboratory" ? (
                    <Badge tone="info">{t("clinics.kind.laboratory")}</Badge>
                  ) : null}
                  {clinic.isActive ? null : <Badge tone="warning">{t("clinics.inactive")}</Badge>}
                </p>
                {clinic.address ? (
                  <p className="truncate text-slate-700">{clinic.address}</p>
                ) : null}
                <p className="text-sm text-slate-600">
                  {tPlural(
                    clinic.kind === "laboratory" ? "clinics.contactCount" : "clinics.dentistCount",
                    clinic.dentistCount,
                  )}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
