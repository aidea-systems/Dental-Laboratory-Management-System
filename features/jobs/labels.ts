import type { BadgeTone } from "@/components/ui/badge";
import {
  deliveryMethodName,
  deliveryStatusName,
  isDeliveryMethod,
  isDeliveryStatus,
  type DeliveryStatus,
} from "@/features/delivery/labels";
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

/**
 * Where a job stands as its clinic sees it, and so what is expected of the dentist
 * (BUILD_PHASES Phase 4: "clear status and what is expected of them").
 */
export type ClinicJobState =
  | "needsInfo"
  | "waiting"
  | "rejected"
  | "cancelled"
  | "inProduction"
  | "awaitingApproval"
  | "correction"
  | "done"
  | "readyForCollection"
  | "outForDelivery"
  | "delivered";

export function clinicJobState(job: {
  status: JobStatus;
  closedReason: JobClosedReason | null;
  needsInfo: boolean;
  /** The laboratory sent a prototype and waits for the dentist's answer (SRS 9.1). */
  awaitingApproval?: boolean;
  /** Where the delivery of a finished job stands (SRS 13.1). */
  deliveryStatus?: DeliveryStatus | null;
}): ClinicJobState {
  if (job.closedReason === "rejected") return "rejected";
  if (job.closedReason === "cancelled") return "cancelled";
  if (job.status === "inquiry") return job.needsInfo ? "needsInfo" : "waiting";
  // A job is in correction exactly while a request waits for the laboratory's decision.
  if (job.status === "correction") return "correction";
  if (job.status === "done") {
    if (job.deliveryStatus === "ready_for_collection") return "readyForCollection";
    if (job.deliveryStatus === "out_for_delivery") return "outForDelivery";
    if (job.deliveryStatus === "delivered") return "delivered";
    return "done";
  }
  return job.awaitingApproval ? "awaitingApproval" : "inProduction";
}

/** The states that ask something of the dentist: they come first in the list. */
export function isWaitingForClinic(state: ClinicJobState): boolean {
  return state === "needsInfo" || state === "awaitingApproval" || state === "readyForCollection";
}

/** A finished job, wherever its delivery stands. */
export function isFinishedForClinic(state: ClinicJobState): boolean {
  return (
    state === "done" ||
    state === "readyForCollection" ||
    state === "outForDelivery" ||
    state === "delivered"
  );
}

/** What waits for the dentist stands out; the rest is information. */
export const CLINIC_STATE_TONE: Record<ClinicJobState, BadgeTone> = {
  needsInfo: "warning",
  waiting: "info",
  rejected: "danger",
  cancelled: "neutral",
  inProduction: "brand",
  awaitingApproval: "warning",
  correction: "warning",
  done: "success",
  readyForCollection: "warning",
  outForDelivery: "info",
  delivered: "success",
};

/** True while the clinic can still correct the inquiry, add files to it and answer. */
export function isOpenInquiry(job: {
  status: JobStatus;
  closedReason: JobClosedReason | null;
  isArchived: boolean;
}): boolean {
  return job.status === "inquiry" && job.closedReason === null && !job.isArchived;
}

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
  // Named only in entries the clinic itself made, which employees never see.
  "patient",
] as const;

type HistoryField = (typeof HISTORY_FIELDS)[number];

function isHistoryField(value: unknown): value is HistoryField {
  return typeof value === "string" && (HISTORY_FIELDS as readonly string[]).includes(value);
}

const FILE_KINDS = ["stl", "photo", "attachment"] as const;

type FileKind = (typeof FILE_KINDS)[number];

/** One value of an entry's details, when the details are a plain object. */
function detail(details: Json, name: string): Json | undefined {
  return details && typeof details === "object" && !Array.isArray(details)
    ? details[name]
    : undefined;
}

/** The kind of file an entry is about. An unknown kind is described as an attachment. */
function fileKind(details: Json): FileKind {
  const kind = detail(details, "category");
  return FILE_KINDS.find((known) => known === kind) ?? "attachment";
}

function textDetail(details: Json, name: string): string {
  const value = detail(details, name);
  return typeof value === "string" ? value : "";
}

/** True when the laboratory entered a dentist's decision: by telephone, e-mail, in person. */
function isOnBehalf(details: Json): boolean {
  const source = textDetail(details, "source");
  return source !== "" && source !== "portal";
}

function versionNumber(details: Json): string {
  const version = detail(details, "version");
  return typeof version === "number" ? String(version) : "";
}

const STAGE_EVENT_KEYS = {
  "stage.taken": "jobs.history.stageTaken",
  "stage.taken_over": "jobs.history.stageTakenOver",
  "stage.assigned": "jobs.history.stageAssigned",
  "stage.reassigned": "jobs.history.stageReassigned",
  "stage.released": "jobs.history.stageReleased",
  "stage.completed": "jobs.history.stageCompleted",
} as const;

/** An entry about a stage. Without the name of the stage there is nothing to say of it. */
function describeStageEvent(type: keyof typeof STAGE_EVENT_KEYS, details: Json): string {
  const stage = textDetail(details, "stage");
  if (stage === "") return t("jobs.history.unknown");
  const next = type === "stage.completed" ? textDetail(details, "next") : "";
  return next
    ? t("jobs.history.stageCompletedNext", { stage, next })
    : t(STAGE_EVENT_KEYS[type], { stage });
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
      const fields = detail(details, "fields");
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
    // An inquiry (Phase 4). What was asked, answered or given as a reason is not in the
    // history: it is in the messages of the inquiry, which employees cannot read.
    case "inquiry.submitted":
      return t("jobs.history.inquirySubmitted");
    case "inquiry.updated": {
      const fields = detail(details, "fields");
      const names = Array.isArray(fields)
        ? fields.filter(isHistoryField).map((field) => t(`jobs.history.fields.${field}`))
        : [];
      return names.length > 0
        ? t("jobs.history.inquiryUpdated", { fields: names.join(", ") })
        : t("jobs.history.inquiryUpdatedPlain");
    }
    case "inquiry.info_requested":
      return t("jobs.history.inquiryInfoRequested");
    case "inquiry.info_answered":
      return t("jobs.history.inquiryInfoAnswered");
    case "inquiry.accepted":
      return t("jobs.history.inquiryAccepted");
    case "inquiry.rejected":
      return t("jobs.history.inquiryRejected");
    // Production (Phase 5). An entry names the stage; who did it stands under the entry,
    // and who got the stage and why is in the assignment history.
    case "stage.taken":
    case "stage.taken_over":
    case "stage.assigned":
    case "stage.reassigned":
    case "stage.released":
    case "stage.completed":
      return describeStageEvent(type, details);
    case "job.completed":
      return t("jobs.history.jobCompleted");
    // Materials (Phase 6): the stage is named, never the material or the quantity.
    case "material.reversed":
    case "material.added": {
      const stage = textDetail(details, "stage");
      if (stage === "") return t("jobs.history.unknown");
      return type === "material.added"
        ? t("jobs.history.materialAdded", { stage })
        : t("jobs.history.materialReversed", { stage });
    }
    // Approvals and corrections (Phase 7). An entry says that it happened and, when the
    // laboratory entered the dentist's decision, that it did; what the dentist wrote is in
    // the request itself, which employees cannot read.
    case "prototype.ready":
      return t("jobs.history.prototypeReady");
    case "prototype.approved":
      return isOnBehalf(details)
        ? t("jobs.history.prototypeApprovedOnBehalf")
        : t("jobs.history.prototypeApproved");
    case "correction.requested":
      return isOnBehalf(details)
        ? t("jobs.history.correctionRequestedOnBehalf")
        : t("jobs.history.correctionRequested");
    case "correction.returned": {
      const stage = textDetail(details, "stage");
      return stage === ""
        ? t("jobs.history.correctionReturnedPlain")
        : t("jobs.history.correctionReturned", { stage });
    }
    case "correction.declined":
      return t("jobs.history.correctionDeclined");
    case "internal_file.added":
      return t("jobs.history.internalFileAdded");
    // Delivery and archive (Phase 8).
    case "delivery.method_changed": {
      const method = textDetail(details, "method");
      return isDeliveryMethod(method)
        ? t("jobs.history.deliveryMethodChanged", { method: deliveryMethodName(method) })
        : t("jobs.history.unknown");
    }
    case "delivery.status_changed": {
      const status = textDetail(details, "status");
      return isDeliveryStatus(status)
        ? t("jobs.history.deliveryStatusChanged", { status: deliveryStatusName(status) })
        : t("jobs.history.unknown");
    }
    case "job.delivered": {
      const method = textDetail(details, "method");
      return t("jobs.history.delivered", {
        method: deliveryMethodName(isDeliveryMethod(method) ? method : null),
      });
    }
    case "job.archived":
      return t("jobs.history.archived");
    case "job.restored":
      return t("jobs.history.restored");
    // Phase 10: what was deleted after its retention period. The entry says that it
    // happened, never what the data was.
    case "retention.patient_data_deleted":
      return t("jobs.history.patientDataDeleted");
    case "retention.files_deleted":
      return t("jobs.history.filesDeleted");
    // Phase 11: money. The entry says that it happened, never an amount; only the owner
    // reads these.
    case "finance.price_changed":
      return t("jobs.history.priceChanged");
    case "finance.due_date_changed":
      return t("jobs.history.dueDateChanged");
    case "finance.payment_recorded":
      return t("jobs.history.paymentRecorded");
    case "finance.credit_used":
      return t("jobs.history.creditUsed");
    case "finance.payment_reversed":
      return t("jobs.history.paymentReversed");
    case "finance.external_cost_added":
      return t("jobs.history.externalCostAdded");
    case "finance.external_cost_cancelled":
      return t("jobs.history.externalCostCancelled");
    // Phase 12: the job went on an invoice, or its invoice was cancelled. No number and
    // no amount; only the owner reads these.
    case "finance.invoice_created":
      return t("jobs.history.invoiceCreated");
    case "finance.invoice_voided":
      return t("jobs.history.invoiceVoided");
    // The job went on an obračun, or came off one (also when the obračun was cancelled).
    case "finance.statement_added":
      return t("jobs.history.statementAdded");
    case "finance.statement_removed":
      return t("jobs.history.statementRemoved");
    // A file entry says what kind of file it was, never its name: a file name can hold
    // the name of a patient.
    case "file.added":
      return t(`jobs.history.fileAdded.${fileKind(details)}`);
    case "file.version_added":
      return t("jobs.history.fileVersionAdded", { version: versionNumber(details) });
    case "file.shared":
      return t(`jobs.history.fileShared.${fileKind(details)}`);
    case "file.unshared":
      return t(`jobs.history.fileUnshared.${fileKind(details)}`);
    case "file.final_marked":
      return t("jobs.history.fileFinalMarked", { version: versionNumber(details) });
    case "file.final_unmarked":
      return t("jobs.history.fileFinalUnmarked");
    default:
      return t("jobs.history.unknown");
  }
}
