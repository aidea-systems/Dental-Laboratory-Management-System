import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductionJobList } from "@/features/production/components/job-card";
import { listProductionJobs } from "@/features/production/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.all.title") };

// "All employees can see all active production jobs" (SRS 7.1): every job in production,
// whoever works on it, urgent ones and near deadlines first (SRS 14.3). Finished and
// archived jobs are not here; the database does not give them to an employee at all.
export default async function AllJobsPage() {
  const reading = begin(() => listProductionJobs({ kind: "all" }));
  const user = await requireRole("employee");
  const { jobs, total } = await reading;

  return (
    <>
      <PageHeader title={t("production.all.title")} />
      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardList />} title={t("production.all.empty")} />
        </Card>
      ) : (
        <>
          <p className="mb-4 text-slate-700">{t("production.all.hint")}</p>
          <ProductionJobList jobs={jobs} userId={user.id} />
          {total > jobs.length ? (
            <p className="mt-4 text-slate-700">{t("production.all.cut", { count: jobs.length })}</p>
          ) : null}
        </>
      )}
    </>
  );
}
