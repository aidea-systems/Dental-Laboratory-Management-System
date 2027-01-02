import { CalendarDays, ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { PageLink } from "@/components/layout/page-link";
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
      {/* The calendar is the same jobs by their day, so it belongs with this page (the
          owner, 2027-01-02: "calendar needs to be under All jobs not my jobs"). It is
          above the list: the list can be long, and on a phone this is the way to it. */}
      <div className="mb-4">
        <PageLink
          href="/zaposlenik/kalendar"
          icon={<CalendarDays aria-hidden="true" className="size-7 shrink-0 text-brand-700" />}
          title={t("production.calendar.title")}
          description={t("production.calendar.link")}
        />
      </div>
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
