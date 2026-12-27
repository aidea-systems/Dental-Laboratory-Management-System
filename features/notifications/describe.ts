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
    default:
      return t("notifications.types.unknown");
  }
}
