import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { PriorityBadge, StageStatusBadge } from "@/features/jobs/components/job-badges";
import { JobTitle } from "@/features/jobs/components/job-title";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { OwnerJob } from "../queries";
import { isOverdue, JobMarks } from "./job-rows";

// The cards and columns of the two boards (SRS 17). The boards are for looking only: a job
// is not dragged from one column to another, because every move has its own required data
// (a note, a material, a decision). A card opens the job. No patient data is shown.

/** One job on a board: its patient, what it is, whose it is and when it is due. */
export function BoardCard({
  job,
  today,
  stage = "name",
}: {
  job: OwnerJob;
  today: string;
  /** What the card says about the current stage: its name, or who has it. */
  stage?: "name" | "holder";
}) {
  const late = isOverdue(job, today);

  return (
    <li>
      <Link
        href={`/vlasnik/poslovi/${job.id}` as Route}
        className={cn(
          "block min-h-12 rounded-xl border bg-white p-3 shadow-sm hover:border-brand-300",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
          late ? "border-red-300" : "border-slate-200",
        )}
      >
        <p className="flex flex-wrap items-center gap-2">
          <span className="min-w-0">
            <JobTitle
              number={job.number}
              patientName={job.patientName}
              className="font-semibold text-slate-900"
            />
          </span>
          {job.priority === "normal" ? null : <PriorityBadge priority={job.priority} />}
          <JobMarks job={job} />
        </p>
        <p className="break-words text-slate-900">{job.workTypeName}</p>
        <p className="text-sm break-words text-slate-700">{job.clinicName}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
          <span>
            {job.deadline
              ? t("jobs.deadline", { date: formatDate(job.deadline) })
              : t("jobs.noDeadline")}
          </span>
          {late ? <Badge tone="danger">{t("overview.list.overdue")}</Badge> : null}
        </p>
        {stage === "name" && job.currentStageName ? (
          <p className="text-sm break-words text-slate-600">
            {t("jobs.stage", { name: job.currentStageName })}
          </p>
        ) : null}
        {stage === "holder" && job.stageStatus ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">
            {job.stageStatus === "available" ? (
              <Badge tone="info">{t("overview.stages.free")}</Badge>
            ) : job.stageStatus === "in_progress" ? (
              <span className="break-words">{job.assigneeName}</span>
            ) : (
              <StageStatusBadge status={job.stageStatus} />
            )}
          </p>
        ) : null}
      </Link>
    </li>
  );
}

/** One column: its name, how many jobs it holds, the cards, and what follows them. */
export function BoardColumn({
  title,
  count,
  children,
  footer,
}: {
  title: string;
  count: number;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col rounded-2xl bg-slate-100 p-3">
      <h2 className="flex flex-wrap items-baseline justify-between gap-2 px-1 pb-3">
        <span className="font-semibold break-words text-slate-900">{title}</span>
        <span className="text-sm text-slate-700">{tPlural("overview.board.count", count)}</span>
      </h2>
      {count === 0 ? (
        <p className="px-1 pb-2 text-slate-600">{t("overview.board.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">{children}</ul>
      )}
      {footer}
    </section>
  );
}
