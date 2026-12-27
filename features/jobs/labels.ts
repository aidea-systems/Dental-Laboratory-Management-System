import type { BadgeTone } from "@/components/ui/badge";
import { t } from "@/lib/i18n";
import type { Enums, Json } from "@/lib/supabase/database.types";

// Names and colours for what a job and its stages can be. A colour never stands alone: it
// always comes with the name (BUILD_PHASES 3.4).

export type JobStatus = Enums<"job_status">;
export type JobPriority = Enums<"job_priority">;
export type JobClosedReason = Enums<"job_closed_reason">;
export type StageStatus = Enums<"stage_status">;

/** From the usual one to the most pressing, the order they are offered in. */
export const JOB_PRIORITIES = ["normal", "high", "urgent"] as const satisfies JobPriority[];

export const JOB_STATUS_TONE: Record<JobStatus, BadgeTone> = {
  inquiry: "info",
  started: "brand",
  correction: "warning",
  done: "success",
};

export const PRIORITY_TONE: Record<JobPriority, BadgeTone> = {
  normal: "neutral",
  high: "warning",
  urgent: "danger",
};

export const STAGE_STATUS_TONE: Record<StageStatus, BadgeTone> = {
  pending: "neutral",
  available: "info",
  in_progress: "brand",
  awaiting_owner: "warning",
  awaiting_dentist: "warning",
  paused: "neutral",
  completed: "success",
  superseded: "neutral",
};

/** Stages nobody has started on: the only ones the owner can still edit on a job. */
export function isPendingStage(status: StageStatus): boolean {
  return status === "pending";
}

const HISTORY_FIELDS = [
  "dentist",
  "work_type",
  "description",
  "lab_instruction",
  "requested_date",
  "expected_date",
  "priority",
] as const;

type HistoryField = (typeof HISTORY_FIELDS)[number];

function isHistoryField(value: unknown): value is HistoryField {
  return typeof value === "string" && (HISTORY_FIELDS as readonly string[]).includes(value);
}

/**
 * One entry of a job's history as a plain sentence. The entry holds only the names of what
 * changed, never the values, so nothing here can reveal patient data.
 */
export function describeJobEvent(type: string, details: Json): string {
  switch (type) {
    case "job.created":
      return t("jobs.history.created");
    case "job.updated": {
      const fields =
        details && typeof details === "object" && !Array.isArray(details) ? details.fields : null;
      const names = Array.isArray(fields)
        ? fields.filter(isHistoryField).map((field) => t(`jobs.history.fields.${field}`))
        : [];
      return names.length > 0
        ? t("jobs.history.updated", { fields: names.join(", ") })
        : t("jobs.history.updatedPlain");
    }
    case "job.patient_updated":
      return t("jobs.history.patientUpdated");
    case "job.stages_changed":
      return t("jobs.history.stagesChanged");
    default:
      return t("jobs.history.unknown");
  }
}
