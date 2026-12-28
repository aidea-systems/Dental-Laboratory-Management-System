import { t } from "@/lib/i18n";
import type { Json } from "@/lib/supabase/database.types";

function field(payload: Json, name: string): string {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return "";
  const value = payload[name];
  return typeof value === "string" ? value : "";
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
    default:
      return t("notifications.types.unknown");
  }
}
