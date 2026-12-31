import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Json } from "@/lib/supabase/database.types";

function field(payload: Json, name: string): string {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return "";
  const value = payload[name];
  return typeof value === "string" ? value : "";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Where a notification about materials leads, for the owner: an entry that waits for
 * review to the review list, a material that is running low to its page.
 */
export function materialNotificationPath(type: string, payload: Json): string | null {
  // A backup that failed (Phase 10) leads to the log of backups.
  if (type === "backup_failed") return "/vlasnik/postavke/sigurnosne-kopije";
  if (type === "material_needs_review" || type === "lot_needs_review") {
    return "/vlasnik/materijali/pregled";
  }
  const materialId = field(payload, "material_id");
  if (type === "material_low_stock" && UUID.test(materialId)) {
    return `/vlasnik/materijali/${materialId}`;
  }
  return null;
}

/**
 * Where a notification about a connection leads (a laboratory and a clinic found each
 * other by code, or parted): for an owner the clinic's page, for a doctor the page of
 * the own clinic, where its laboratories are listed.
 */
export function connectionNotificationPath(
  role: string,
  type: string,
  payload: Json,
): string | null {
  if (type !== "connection_made" && type !== "connection_ended") return null;
  if (role === "dentist") return "/doktor/ordinacija";
  const clinicId = field(payload, "clinic_id");
  if (role === "owner") {
    return UUID.test(clinicId) ? `/vlasnik/ordinacije/${clinicId}` : "/vlasnik/ordinacije";
  }
  return null;
}

/**
 * The sentence shown for a notification. Types are added phase by phase; a type this
 * version does not know yet still gets a neutral sentence instead of a blank row.
 */
export function describeNotification(type: string, payload: Json): string {
  switch (type) {
    case "dentist_pending":
      return t("notifications.types.dentistPending", { name: field(payload, "full_name") });
    case "account_approved":
      return t("notifications.types.accountApproved");
    case "invitation_accepted":
      return t("notifications.types.invitationAccepted", { name: field(payload, "full_name") });
    // Inquiries (Phase 4). The payload names the job, the clinic and the dentist; it never
    // holds anything about the patient, nor the text of a question or a reason.
    case "inquiry_new":
      return t("notifications.types.inquiryNew", {
        number: field(payload, "number"),
        clinic: field(payload, "clinic"),
        dentist: field(payload, "dentist"),
      });
    case "inquiry_info_answered":
      return t("notifications.types.inquiryInfoAnswered", {
        number: field(payload, "number"),
        clinic: field(payload, "clinic"),
      });
    case "inquiry_accepted":
      return t("notifications.types.inquiryAccepted", { number: field(payload, "number") });
    case "inquiry_rejected":
      return t("notifications.types.inquiryRejected", { number: field(payload, "number") });
    case "inquiry_info_requested":
      return t("notifications.types.inquiryInfoRequested", { number: field(payload, "number") });
    // Production (Phase 5): the job, the stage and, where it matters, the colleague.
    case "stage_assigned":
      return t("notifications.types.stageAssigned", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
      });
    case "stage_handed_over":
      return t("notifications.types.stageHandedOver", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
        from: field(payload, "from"),
      });
    case "stage_reassigned":
      return t("notifications.types.stageReassigned", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
      });
    case "stage_taken_over":
      return t("notifications.types.stageTakenOver", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
        by: field(payload, "by"),
      });
    // Materials (Phase 6), for the owner. Never a price or a quantity.
    case "material_needs_review":
      return t("notifications.types.materialNeedsReview", {
        material: field(payload, "material"),
      });
    case "lot_needs_review":
      return t("notifications.types.lotNeedsReview", {
        material: field(payload, "material"),
        lot: field(payload, "lot"),
      });
    case "material_low_stock":
      return t("notifications.types.materialLowStock", { material: field(payload, "material") });
    // Messages, approvals and corrections (Phase 7). A notification says that something
    // arrived and on which job; it never holds the text of a message, of a correction or
    // of an instruction, and nothing about the patient.
    case "laboratory_comment":
      return t("notifications.types.laboratoryComment", { number: field(payload, "number") });
    case "clinic_comment":
      return t("notifications.types.clinicComment", {
        number: field(payload, "number"),
        clinic: field(payload, "clinic"),
        dentist: field(payload, "dentist"),
      });
    case "internal_comment":
      return t("notifications.types.internalComment", {
        number: field(payload, "number"),
        from: field(payload, "from"),
      });
    case "prototype_ready":
      return t("notifications.types.prototypeReady", { number: field(payload, "number") });
    case "prototype_approved":
      return t("notifications.types.prototypeApproved", {
        number: field(payload, "number"),
        dentist: field(payload, "dentist"),
      });
    case "correction_requested":
      return t("notifications.types.correctionRequested", {
        number: field(payload, "number"),
        clinic: field(payload, "clinic"),
        dentist: field(payload, "dentist"),
      });
    case "correction_accepted":
      return t("notifications.types.correctionAccepted", { number: field(payload, "number") });
    case "correction_declined":
      return t("notifications.types.correctionDeclined", { number: field(payload, "number") });
    case "stage_paused":
      return t("notifications.types.stagePaused", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
      });
    case "stage_resumed":
      return t("notifications.types.stageResumed", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
      });
    case "stage_superseded":
      return t("notifications.types.stageSuperseded", {
        number: field(payload, "number"),
        stage: field(payload, "stage"),
      });
    // Completion, delivery and deadlines (Phase 8). The payload names the job and, for a
    // deadline, the date.
    case "job_completed":
      return t("notifications.types.jobCompleted", { number: field(payload, "number") });
    case "job_ready_for_collection":
      return t("notifications.types.jobReadyForCollection", {
        number: field(payload, "number"),
      });
    case "job_out_for_delivery":
      return t("notifications.types.jobOutForDelivery", { number: field(payload, "number") });
    case "job_deadline_approaching":
      return t("notifications.types.jobDeadlineApproaching", {
        number: field(payload, "number"),
        date: formatDate(field(payload, "deadline")),
      });
    case "job_deadline_overdue":
      return t("notifications.types.jobDeadlineOverdue", {
        number: field(payload, "number"),
        date: formatDate(field(payload, "deadline")),
      });
    // Connections (2026-12-31). The other side is told, and the payload names whoever
    // acted: a laboratory for a clinic's doctors, a clinic for a laboratory's owners.
    case "connection_made":
      return field(payload, "laboratory_name")
        ? t("notifications.types.connectionMadeClinic", {
            name: field(payload, "laboratory_name"),
          })
        : t("notifications.types.connectionMadeOwner", { name: field(payload, "clinic_name") });
    case "connection_ended":
      return field(payload, "laboratory_name")
        ? t("notifications.types.connectionEndedClinic", {
            name: field(payload, "laboratory_name"),
          })
        : t("notifications.types.connectionEndedOwner", { name: field(payload, "clinic_name") });
    // Phase 10: the backup script reported a failure. The reason is in the log of backups.
    case "backup_failed":
      return t("notifications.types.backupFailed");
    default:
      return t("notifications.types.unknown");
  }
}
