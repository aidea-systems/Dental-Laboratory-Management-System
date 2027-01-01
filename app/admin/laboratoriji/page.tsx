import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  NewLaboratoryButton,
  RenameLaboratoryButton,
  UnlockLaboratoryButton,
} from "@/features/laboratories/components/laboratory-buttons";
import { listLaboratories } from "@/features/laboratories/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("admin.laboratories.title") };

/**
 * The laboratories of the platform, for the system administrator: each one's name, its
 * owner, and how many people and clinics it has. This is where a laboratory is made,
 * together with the invitation of its first owner. Nothing of a laboratory's work is
 * here, and the database gives this role none of it.
 */
export default async function AdminLaboratoriesPage() {
  const reading = begin(() => listLaboratories());
  await requireRole("admin");
  const laboratories = await reading;

  return (
    <>
      <PageHeader title={t("admin.laboratories.title")} action={<NewLaboratoryButton />} />
      <p className="mb-6 text-slate-700">{t("admin.laboratories.hint")}</p>
      {laboratories.length === 0 ? (
        <Card>
          <EmptyState icon={<FlaskConical />} title={t("admin.laboratories.empty")} />
        </Card>
      ) : (
        <ul aria-label={t("admin.laboratories.list")} className="flex flex-col gap-3">
          {laboratories.map((laboratory) => {
            const owners = laboratory.owners.map((owner) => owner.fullName).join(", ");
            const invited = laboratory.invitedOwners.join(", ");
            return (
              <li key={laboratory.id}>
                <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                      <span className="truncate">{laboratory.name}</span>
                      {laboratory.tier === "free" ? (
                        <Badge tone="info">{t("admin.laboratories.freeBadge")}</Badge>
                      ) : null}
                      {owners === "" ? (
                        <Badge tone="warning">{t("admin.laboratories.noOwner")}</Badge>
                      ) : null}
                    </p>
                    {owners !== "" ? (
                      <p className="text-slate-700">
                        {t("admin.laboratories.owner", { names: owners })}
                      </p>
                    ) : null}
                    {invited !== "" ? (
                      <p className="text-slate-700">
                        {t("admin.laboratories.ownerInvited", { names: invited })}
                      </p>
                    ) : null}
                    {owners === "" && invited === "" ? (
                      <p className="text-slate-700">{t("admin.laboratories.noOwnerHint")}</p>
                    ) : null}
                    <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600">
                      <span>
                        {tPlural("admin.laboratories.peopleCount", laboratory.peopleCount)}
                      </span>
                      <span>
                        {tPlural("admin.laboratories.clinicCount", laboratory.clinicCount)}
                      </span>
                      <span>
                        {t("admin.laboratories.since", { date: formatDate(laboratory.createdAt) })}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    {laboratory.tier === "free" ? (
                      <UnlockLaboratoryButton id={laboratory.id} name={laboratory.name} />
                    ) : null}
                    <RenameLaboratoryButton id={laboratory.id} name={laboratory.name} />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
