import { Badge } from "@/components/ui/badge";
import { t } from "@/lib/i18n";
import {
  JOB_STATUS_TONE,
  PRIORITY_TONE,
  STAGE_STATUS_TONE,
  jobPhaseName,
  type JobPhase,
  type JobPriority,
  type JobStatus,
  type StageStatus,
} from "../labels";

/** UPIT, ZAPOČETO, KOREKCIJA or GOTOVO (SRS 5.1). */
export function JobStatusBadge({ status }: { status: JobStatus }) {
  return <Badge tone={JOB_STATUS_TONE[status]}>{t(`jobs.status.${status}`)}</Badge>;
}

/** How far a job is, in words: "Završeno", or the stage it is at. */
export function JobPhaseBadge({ phase }: { phase: JobPhase }) {
  return <Badge tone={JOB_STATUS_TONE[phase.status]}>{jobPhaseName(phase)}</Badge>;
}

export function PriorityBadge({ priority }: { priority: JobPriority }) {
  return <Badge tone={PRIORITY_TONE[priority]}>{t(`jobs.priority.${priority}`)}</Badge>;
}

export function StageStatusBadge({ status }: { status: StageStatus }) {
  return <Badge tone={STAGE_STATUS_TONE[status]}>{t(`stages.status.${status}`)}</Badge>;
}
