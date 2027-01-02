import { History } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { jobNamed } from "@/features/jobs/labels";
import { listMyActivity } from "@/features/production/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDate, formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.activity.title") };

// "Moja aktivnost" (D7): the stages the person completed, with the day, their own note and
// the materials they recorded.
// Also of jobs that are finished or archived, which the person can no longer open, so an
// entry is text only and leads nowhere.
export default async function ActivityPage() {
  const reading = begin(() => listMyActivity());
  await requireRole("employee");
  const activity = await reading;

  return (
    <>
      <BackLink href="/zaposlenik">{t("production.job.back")}</BackLink>
      <PageHeader title={t("production.activity.title")} />
      {activity.length === 0 ? (
        <Card>
          <EmptyState
            icon={<History />}
            title={t("production.activity.empty")}
            description={t("production.activity.emptyHint")}
          />
        </Card>
      ) : (
        <>
          <p className="mb-4 text-slate-700">{t("production.activity.hint")}</p>
          <ul className="flex flex-col gap-3">
            {activity.map((entry) => (
              <li key={entry.stageId}>
                <Card>
                  <p className="font-semibold break-words text-slate-900">
                    {t("production.activity.entry", {
                      number: jobNamed({ number: entry.jobNumber, patientName: entry.patientName }),
                      stage: entry.stageName,
                    })}
                  </p>
                  <p className="text-sm text-slate-600">{formatDate(entry.completedAt)}</p>
                  {entry.note ? (
                    <p className="mt-2 break-words whitespace-pre-line text-slate-800">
                      {entry.note}
                    </p>
                  ) : null}
                  {entry.materials.length > 0 ? (
                    <ul className="mt-2 flex flex-col gap-1 text-slate-800">
                      {entry.materials.map((item, index) => (
                        <li key={index} className="break-words">
                          {t("materials.job.entry", {
                            material: item.material,
                            lot: item.lot,
                            quantity: formatQuantity(item.quantity, item.unit),
                          })}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
