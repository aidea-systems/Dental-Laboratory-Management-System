import type { BadgeTone } from "@/components/ui/badge";
import {
  deliveryMethodName,
  deliveryStatusName,
  isDeliveryMethod,
  isDeliveryStatus,
  type DeliveryStatus,
} from "@/features/delivery/labels";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk, type MessageKey } from "@/lib/i18n";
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

/**
 * How far a job is, where a list of money names it (the jobs of an obračun, the jobs of
 * an invoice): its status, and the stage it is at while it is being made.
 */
export interface JobPhase {
  status: JobStatus;
  stage: string | null;
}

/** "Završeno", "Korekcija", or "U izradi: Modelacija" with the stage the job is at. */
export function jobPhaseName({ status, stage }: JobPhase): string {
  if (status === "started" && stage) return t("jobs.phase.stage", { stage });
  return t(`jobs.phase.${status}`);
}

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
export function describeJobEvent(type: string, details: Json, kind?: ClinicKind | null): string {
  // A job of a partner laboratory is told in its words ("Kontakt osoba", not "Doktor").
  const say = (key: MessageKey, params?: Record<string, string | number>) => tk(kind, key, params);
  switch (type) {
    case "job.created":
      return say("jobs.history.created");
    case "job.updated": {
      const fields = detail(details, "fields");
      const names = Array.isArray(fields)
        ? fields.filter(isHistoryField).map((field) => say(`jobs.history.fields.${field}`))
        : [];
      return names.length > 0
        ? say("jobs.history.updated", { fields: names.join(", ") })
        : say("jobs.history.updatedPlain");
    }
    case "job.patient_updated":
      return say("jobs.history.patientUpdated");
    case "job.stages_changed":
      return say("jobs.history.stagesChanged");
    // An inquiry (Phase 4). What was asked, answered or given as a reason is not in the
    // history: it is in the messages of the inquiry, which employees cannot read.
    case "inquiry.submitted":
      return say("jobs.history.inquirySubmitted");
    case "inquiry.updated": {
      const fields = detail(details, "fields");
      const names = Array.isArray(fields)
        ? fields.filter(isHistoryField).map((field) => say(`jobs.history.fields.${field}`))
        : [];
      return names.length > 0
        ? say("jobs.history.inquiryUpdated", { fields: names.join(", ") })
        : say("jobs.history.inquiryUpdatedPlain");
    }
    case "inquiry.info_requested":
      return say("jobs.history.inquiryInfoRequested");
    case "inquiry.info_answered":
      return say("jobs.history.inquiryInfoAnswered");
    case "inquiry.accepted":
      return say("jobs.history.inquiryAccepted");
    case "inquiry.rejected":
      return say("jobs.history.inquiryRejected");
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
      return say("jobs.history.jobCompleted");
    // Materials (Phase 6): the stage is named, never the material or the quantity.
    case "material.reversed":
    case "material.added": {
      const stage = textDetail(details, "stage");
      if (stage === "") return say("jobs.history.unknown");
      return type === "material.added"
        ? say("jobs.history.materialAdded", { stage })
        : say("jobs.history.materialReversed", { stage });
    }
    // Approvals and corrections (Phase 7). An entry says that it happened and, when the
    // laboratory entered the dentist's decision, that it did; what the dentist wrote is in
    // the request itself, which employees cannot read.
    case "prototype.ready":
      return say("jobs.history.prototypeReady");
    case "prototype.approved":
      return isOnBehalf(details)
        ? say("jobs.history.prototypeApprovedOnBehalf")
        : say("jobs.history.prototypeApproved");
    case "correction.requested":
      return isOnBehalf(details)
        ? say("jobs.history.correctionRequestedOnBehalf")
        : say("jobs.history.correctionRequested");
    case "correction.returned": {
      const stage = textDetail(details, "stage");
      return stage === ""
        ? say("jobs.history.correctionReturnedPlain")
        : say("jobs.history.correctionReturned", { stage });
    }
    case "correction.declined":
      return say("jobs.history.correctionDeclined");
    case "internal_file.added":
      return say("jobs.history.internalFileAdded");
    // Delivery and archive (Phase 8).
    case "delivery.method_changed": {
      const method = textDetail(details, "method");
      return isDeliveryMethod(method)
        ? say("jobs.history.deliveryMethodChanged", { method: deliveryMethodName(method) })
        : say("jobs.history.unknown");
    }
    case "delivery.status_changed": {
      const status = textDetail(details, "status");
      return isDeliveryStatus(status)
        ? say("jobs.history.deliveryStatusChanged", { status: deliveryStatusName(status) })
        : say("jobs.history.unknown");
    }
    case "job.delivered": {
      const method = textDetail(details, "method");
      return say("jobs.history.delivered", {
        method: deliveryMethodName(isDeliveryMethod(method) ? method : null),
      });
    }
    case "job.archived":
      return say("jobs.history.archived");
    case "job.restored":
      return say("jobs.history.restored");
    // Phase 10: what was deleted after its retention period. The entry says that it
    // happened, never what the data was.
    case "retention.patient_data_deleted":
      return say("jobs.history.patientDataDeleted");
    case "retention.files_deleted":
      return say("jobs.history.filesDeleted");
    // Phase 11: money. The entry says that it happened, never an amount; only the owner
    // reads these.
    case "finance.price_changed":
      return say("jobs.history.priceChanged");
    case "finance.due_date_changed":
      return say("jobs.history.dueDateChanged");
    case "finance.payment_recorded":
      return say("jobs.history.paymentRecorded");
    case "finance.credit_used":
      return say("jobs.history.creditUsed");
    case "finance.payment_reversed":
      return say("jobs.history.paymentReversed");
    case "finance.external_cost_added":
      return say("jobs.history.externalCostAdded");
    case "finance.external_cost_cancelled":
      return say("jobs.history.externalCostCancelled");
    // Phase 12: the job went on an invoice, or its invoice was cancelled. No number and
    // no amount; only the owner reads these.
    case "finance.invoice_created":
      return say("jobs.history.invoiceCreated");
    case "finance.invoice_voided":
      return say("jobs.history.invoiceVoided");
    // The job went on an obračun, or came off one (also when the obračun was cancelled).
    case "finance.statement_added":
      return say("jobs.history.statementAdded");
    case "finance.statement_removed":
      return say("jobs.history.statementRemoved");
    // A file entry says what kind of file it was, never its name: a file name can hold
    // the name of a patient.
    case "file.added":
      return say(`jobs.history.fileAdded.${fileKind(details)}`);
    case "file.version_added":
      return say("jobs.history.fileVersionAdded", { version: versionNumber(details) });
    case "file.shared":
      return say(`jobs.history.fileShared.${fileKind(details)}`);
    case "file.unshared":
      return say(`jobs.history.fileUnshared.${fileKind(details)}`);
    case "file.final_marked":
      return say("jobs.history.fileFinalMarked", { version: versionNumber(details) });
    case "file.final_unmarked":
      return say("jobs.history.fileFinalUnmarked");
    default:
      return say("jobs.history.unknown");
  }
}

/**
 * What a job is called on screen (the owner, 2027-01-01): its patient. The number stands
 * in where there is no name: a partner laboratory's job without a patient, a patient whose
 * data was deleted, a job whose patient the reader may not know.
 */
export function jobTitle(job: { number: string; patientName?: string | null }): string {
  return job.patientName ? job.patientName : job.number;
}

/**
 * How a button that repeats on a page names its job for a screen reader: the number,
 * which tells two jobs of one patient apart, and then the patient.
 */
/**
 * A job in a list where one patient can have several (money, obračuni): the patient with
 * the number beside, "Ana Primjer (JOB-0027)", so that two jobs of one patient differ.
 */
export function jobNamed(job: { number: string; patientName?: string | null }): string {
  return job.patientName ? `${job.patientName} (${job.number})` : job.number;
}

export function jobSpoken(job: { number: string; patientName?: string | null }): string {
  return job.patientName ? `${job.number}, ${job.patientName}` : job.number;
}

/**
 * The patient's name out of a job's embedded row of patient data. A job has one such row
 * at most; the Data API hands it over as an object or as a list of one.
 */
export function embeddedPatientName(
  patient: { patient_name: string | null } | { patient_name: string | null }[] | null,
): string | null {
  const row = Array.isArray(patient) ? (patient[0] ?? null) : patient;
  return row?.patient_name?.trim() || null;
}
