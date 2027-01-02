import { ChevronRight, CircleCheck } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  JobStatusBadge,
  PriorityBadge,
  StageStatusBadge,
} from "@/features/jobs/components/job-badges";
import { JobTitle } from "@/features/jobs/components/job-title";
import { jobSpoken } from "@/features/jobs/labels";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { ProductionJob } from "../queries";
import { TakeButton } from "./stage-actions";

/** Who works on the current stage, said to the person who is looking. */
export function assigneeText(
  stage: { assigneeId: string | null; assigneeName: string | null },
  userId: string,
): string | null {
  if (stage.assigneeId === null) return null;
  if (stage.assigneeId === userId) return t("production.card.you");
  return t("production.card.assignee", {
    name: stage.assigneeName ?? t("production.assignments.unknown"),
  });
}

/**
 * One job on an employee's list (SRS 24.1: "clear job cards", "easy job claiming"): what
 * is made and for whom, the stage that is on turn, the deadline, and the one thing the
 * person can do with it: take it when it is free, complete the stage when it is theirs.
 *
 * Nothing on it counts time: a deadline is a date, and the card shows no start and no
 * duration (SRS 7.3: no timer).
 */
export function ProductionJobCard({ job, userId }: { job: ProductionJob; userId: string }) {
  const stage = job.stage;
  const who = stage ? assigneeText(stage, userId) : null;
  const mine = stage?.assigneeId === userId && stage.status === "in_progress";
  const clinic = [job.clinicName, job.dentistName].filter(Boolean).join(" · ");

  return (
    <Card className="flex flex-col gap-3">
      <Link
        href={`/zaposlenik/poslovi/${job.id}`}
        className="-m-1 flex min-h-12 items-center gap-2 rounded-xl p-1 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span>
              <JobTitle
                number={job.number}
                patientName={job.patientName}
                className="text-lg font-semibold text-slate-900"
              />
            </span>
            {job.priority === "normal" ? null : <PriorityBadge priority={job.priority} />}
            {job.status === "correction" ? <JobStatusBadge status={job.status} /> : null}
          </span>
          <span className="block break-words text-slate-900">{job.workTypeName}</span>
          {clinic ? <span className="block break-words text-slate-700">{clinic}</span> : null}
          <span className="sr-only">{` ${t("production.card.open")}`}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
      </Link>

      <div className="flex flex-col gap-1 text-slate-800">
        <p className="flex flex-wrap items-center gap-2">
          <span className="break-words">
            {stage
              ? t("production.card.stage", { stage: stage.name })
              : t("production.card.noStage")}
          </span>
          {stage ? <StageStatusBadge status={stage.status} /> : null}
        </p>
        {who ? <p>{who}</p> : null}
        {/* A dentist asked for a correction: the stage cannot be completed (D16). */}
        {stage?.status === "paused" ? (
          <p className="font-medium">{t("production.card.paused")}</p>
        ) : null}
        <p>
          {job.deadline
            ? t("production.card.deadline", { date: formatDate(job.deadline) })
            : t("production.card.noDeadline")}
        </p>
      </div>

      {stage?.status === "available" ? (
        <TakeButton stageId={stage.id} jobNumber={jobSpoken(job)} />
      ) : mine ? (
        <Link
          href={`/zaposlenik/poslovi/${job.id}/zavrsi`}
          className={buttonClasses({ size: "lg", fullWidth: true })}
        >
          <CircleCheck aria-hidden="true" className="size-6" />
          {t("production.complete.button")}
          <span className="sr-only">{` ${jobSpoken(job)}`}</span>
        </Link>
      ) : null}
    </Card>
  );
}

export function ProductionJobList({ jobs, userId }: { jobs: ProductionJob[]; userId: string }) {
  return (
    <ul className="flex flex-col gap-3">
      {jobs.map((job) => (
        <li key={job.id}>
          <ProductionJobCard job={job} userId={userId} />
        </li>
      ))}
    </ul>
  );
}
