import { ChevronRight, ClipboardList, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { JobStatusBadge, PriorityBadge } from "@/features/jobs/components/job-badges";
import { listJobs } from "@/features/jobs/queries";
import { requireRole } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.title") };

function NewJobLink() {
  return (
    <Link href="/vlasnik/poslovi/novi" className={buttonClasses()}>
      <Plus aria-hidden="true" className="size-5" />
      {t("jobs.new")}
    </Link>
  );
}

// The basic job list, in the default order: priority, then the nearest deadline, with jobs
// that have no deadline last in their priority (SRS 14.3). Boards, the table with filters
// and the calendar arrive with the owner's views (Phase 8). No patient data is shown here:
// this screen is often open on a monitor other people can see.
//
// Inquiries are not in this list: they are not jobs until the owner accepts them, and have
// the tab next to this one.
export default async function JobsPage() {
  await requireRole("owner");
  const [{ jobs, total }, toDecide] = await Promise.all([listJobs(), countInquiriesToDecide()]);

  return (
    <>
      <PageHeader title={t("jobs.title")} action={<NewJobLink />} />
      <JobsTabs current="jobs" toDecide={toDecide} />
      {jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title={t("jobs.empty")}
            description={t("jobs.emptyHint")}
          />
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link
                  href={`/vlasnik/poslovi/${job.id}`}
                  className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                >
                  <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold text-slate-900">{job.number}</span>
                        <JobStatusBadge status={job.status} />
                        {job.priority === "normal" ? null : (
                          <PriorityBadge priority={job.priority} />
                        )}
                      </p>
                      <p className="break-words text-slate-900">{job.workTypeName}</p>
                      <p className="break-words text-slate-700">
                        {`${job.clinicName} · ${job.dentistName}`}
                      </p>
                      <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600">
                        <span>
                          {job.deadline
                            ? t("jobs.deadline", { date: formatDate(job.deadline) })
                            : t("jobs.noDeadline")}
                        </span>
                        {job.currentStageName ? (
                          <span>{t("jobs.stage", { name: job.currentStageName })}</span>
                        ) : null}
                      </p>
                    </div>
                    <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          {total > jobs.length ? (
            <p className="mt-4 text-center text-slate-600">
              {t("jobs.limited", { count: jobs.length })}
            </p>
          ) : null}
        </>
      )}
    </>
  );
}
