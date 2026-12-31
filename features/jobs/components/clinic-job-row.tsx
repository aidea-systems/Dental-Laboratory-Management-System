import { ChevronRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { ClinicJobListItem } from "../clinic-queries";
import {
  CLINIC_STATE_TONE,
  clinicJobState,
  isWaitingForClinic,
  type ClinicJobState,
} from "../labels";
import { JobStatusBadge } from "./job-badges";

/**
 * What a job's state means for the dentist, as a badge. Only what waits for the dentist
 * (a question, a prototype to approve) carries an icon: those states ask something of them.
 */
export function ClinicStateBadge({ state }: { state: ClinicJobState }) {
  return (
    <Badge
      tone={CLINIC_STATE_TONE[state]}
      icon={isWaitingForClinic(state) ? <CircleAlert aria-hidden="true" /> : undefined}
    >
      {t(`dentist.jobs.state.${state}`)}
    </Badge>
  );
}

/**
 * One job in a dentist's list: its number, where it stands and what is expected. With
 * `showLaboratory` (the list holds jobs at several laboratories) also who makes it:
 * each laboratory numbers its jobs by itself.
 */
export function ClinicJobRow({
  job,
  showLaboratory = false,
}: {
  job: ClinicJobListItem;
  showLaboratory?: boolean;
}) {
  const state = clinicJobState(job);

  return (
    <li>
      <Link
        href={`/doktor/poslovi/${job.id}`}
        className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold text-slate-900">{job.number}</span>
              <JobStatusBadge status={job.status} />
              <ClinicStateBadge state={state} />
            </p>
            <p className="break-words text-slate-900">{job.workTypeName}</p>
            {showLaboratory ? (
              <p className="break-words text-slate-700">
                {t("connections.from", { name: job.laboratoryName })}
              </p>
            ) : null}
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600">
              <span>{t("dentist.jobs.sent", { date: formatDate(job.receivedDate) })}</span>
              {job.expectedDate ? (
                <span>{t("dentist.jobs.expected", { date: formatDate(job.expectedDate) })}</span>
              ) : job.requestedDate ? (
                <span>{t("dentist.jobs.requested", { date: formatDate(job.requestedDate) })}</span>
              ) : null}
              {job.currentStageName && state === "inProduction" ? (
                <span>{t("jobs.stage", { name: job.currentStageName })}</span>
              ) : null}
              {job.isMine ? null : <span className="break-words">{job.dentistName}</span>}
            </p>
          </div>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
        </Card>
      </Link>
    </li>
  );
}
