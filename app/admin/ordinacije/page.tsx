import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewClinicButton } from "@/features/clinics/components/clinic-buttons";
import { listClinics } from "@/features/clinics/queries";
import { listClinicLaboratories } from "@/features/laboratories/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.title") };

/**
 * The clinics, for the system administrator: a dentist's account belongs to one, so the
 * administrator reads the list and adds to it. It changes none: a clinic's details, its
 * dentists and everything of its work are the laboratory's. Each clinic is shown with the
 * laboratories it works with: one that works with none (a clinic the administrator added
 * while there are several laboratories) cannot send an inquiry yet, and the page says so.
 */
export default async function AdminClinicsPage() {
  const reading = begin(() => Promise.all([listClinics(), listClinicLaboratories()]));
  await requireRole("admin");
  const [clinics, laboratoriesOf] = await reading;
  const someUnconnected = clinics.some((clinic) => !laboratoriesOf[clinic.id]);

  return (
    <>
      <PageHeader title={t("clinics.title")} action={<NewClinicButton />} />
      <p className="mb-6 text-slate-700">{t("admin.clinicsHint")}</p>
      {someUnconnected ? (
        <p className="mb-6 text-slate-700">{t("admin.clinicsUnconnectedHint")}</p>
      ) : null}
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
                  {laboratoriesOf[clinic.id] ? null : (
                    <Badge tone="warning">{t("admin.clinicNoLaboratory")}</Badge>
                  )}
                </p>
                {laboratoriesOf[clinic.id] ? (
                  <p className="truncate text-slate-700">
                    {t("admin.clinicLaboratories", {
                      names: (laboratoriesOf[clinic.id] ?? []).join(", "),
                    })}
                  </p>
                ) : null}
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
