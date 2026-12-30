import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductionJobList } from "@/features/production/components/job-card";
import { listProductionJobs } from "@/features/production/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.available.title") };

// "Dostupni poslovi" (SRS 7.1): jobs whose current stage waits for somebody. Each card
// carries its own "Preuzmi", so taking a job is two taps from the home screen: this page,
// then the button.
export default async function AvailableJobsPage() {
  const reading = begin(() => listProductionJobs({ kind: "available" }));
  const user = await requireRole("employee");
  const { jobs: available, total } = await reading;

  return (
    <>
      <PageHeader title={t("production.available.title")} />
      {available.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Inbox />}
            title={t("production.available.empty")}
            description={t("production.available.emptyHint")}
          />
        </Card>
      ) : (
        <>
          <ProductionJobList jobs={available} userId={user.id} />
          {total > available.length ? (
            <p className="mt-4 text-slate-700">
              {t("production.all.cut", { count: available.length })}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}
