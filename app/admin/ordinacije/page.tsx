import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { OpenClinicButton } from "@/features/clinics/components/open-clinic-button";
import { listClinics } from "@/features/clinics/queries";
import { listClinicLaboratories } from "@/features/laboratories/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("clinics.title") };

/**
 * The clinics, for the system administrator: a dentist's account belongs to one, and
 * every such account is the administrator's to give, so the administrator reads the list
 * and opens a new one together with the invitation of its first person (a partner
 * laboratory the same way). It changes none: a clinic's details are the clinic's own people's (or,
 * until one of them has an account, the laboratory's that keeps it), and everything of
 * its work is the laboratories'. Each clinic is shown with the laboratories it works
 * with: one that works with none (a clinic the administrator added while there are
 * several laboratories) cannot send an inquiry until a code connects it, and the page
 * says how.
 */
export default async function AdminClinicsPage() {
  const reading = begin(() => Promise.all([listClinics(), listClinicLaboratories()]));
  await requireRole("admin");
  const [clinics, laboratoriesOf] = await reading;
  const someUnconnected = clinics.some((clinic) => !laboratoriesOf[clinic.id]);

  return (
    <>
      <PageHeader title={t("clinics.title")} action={<OpenClinicButton />} />
      <p className="mb-6 text-slate-700">{t("admin.clinicsHint")}</p>
      {someUnconnected ? (
        <p className="mb-6 text-slate-700">{t("admin.clinicsUnconnectedHint")}</p>
      ) : null}
      {clinics.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 />}
            title={t("clinics.empty")}
            description={t("admin.clinicsEmptyHint")}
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
