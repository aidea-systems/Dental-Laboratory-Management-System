import { t, type MessageKey } from "@/lib/i18n";

/**
 * Turns an error from Supabase into one plain Croatian sentence. Nothing technical is ever
 * shown to the user; the technical detail goes to the server log instead.
 */

/** Codes raised by our own database functions (see the migrations). */
const DATABASE_MESSAGES: Record<string, MessageKey> = {
  not_allowed: "errors.notAllowed",
  profile_not_pending: "owner.approve.notPending",
  clinic_required: "owner.approve.clinicRequired",
  clinic_not_found: "owner.approve.clinicNotFound",
  dentist_not_linkable: "owner.approve.dentistNotLinkable",
  cannot_change_self: "users.cannotChangeSelf",
  cannot_change_owner: "errors.notAllowed",
  profile_not_active: "users.stateChanged",
  profile_not_deactivated: "users.stateChanged",
  profile_not_found: "errors.notFoundRecord",
  email_invalid: "validation.email",
  email_taken: "invitations.emailTaken",
  role_not_allowed: "errors.notAllowed",
  name_required: "validation.required",
  invitation_closed: "invitations.closed",
  invitation_invalid: "auth.invitation.expired",
  invitation_mismatch: "auth.invitation.notFound",
  // Templates and jobs (Phase 2).
  name_taken: "templates.nameTaken",
  template_not_found: "templates.notFound",
  template_empty: "templates.emptyTemplate",
  stages_required: "stages.required",
  stages_invalid: "stages.invalid",
  stage_name_required: "stages.nameRequired",
  stage_kind_invalid: "stages.invalid",
  too_many_stages: "stages.tooMany",
  dentist_not_found: "jobs.errors.dentistNotFound",
  work_type_not_found: "jobs.errors.workTypeNotFound",
  job_not_found: "errors.notFoundRecord",
  job_closed: "jobs.errors.closed",
  job_not_editable: "jobs.errors.stagesNotEditable",
  priority_required: "validation.required",
  // Files (Phase 3).
  job_archived: "files.errors.jobArchived",
  file_name_invalid: "files.errors.nameInvalid",
  file_type_not_allowed: "files.errors.typeNotAllowed.attachment",
  file_empty: "files.errors.empty",
  file_too_large: "files.errors.tooLargePlain",
  file_not_found: "files.errors.notFound",
  file_has_no_versions: "files.errors.noVersions",
  upload_incomplete: "files.errors.uploadIncomplete",
  // Inquiries (Phase 4).
  clinic_missing: "dentist.home.noClinic",
  clinic_inactive: "inquiries.errors.clinicInactive",
  date_in_past: "inquiries.form.dateInPast",
  inquiry_not_open: "inquiries.errors.notOpen",
  inquiry_closed: "inquiries.errors.closed",
  inquiry_already_accepted: "inquiries.errors.alreadyAccepted",
  message_required: "validation.required",
  message_too_long: "validation.tooLong",
  info_not_requested: "inquiries.errors.infoNotRequested",
  file_from_clinic: "files.errors.fromClinic",
  // Production (Phase 5).
  stage_not_found: "errors.stageNotFound",
  job_not_in_production: "errors.jobNotInProduction",
  stage_not_available: "errors.stageNotAvailable",
  stage_not_in_progress: "errors.stageNotInProgress",
  stage_already_yours: "errors.stageAlreadyYours",
  stage_not_yours: "errors.stageNotYours",
  note_required: "errors.noteRequired",
  note_too_long: "validation.tooLong",
  handover_not_possible: "errors.handoverNotPossible",
  assignee_not_found: "errors.assigneeNotFound",
  stage_not_assignable: "errors.stageNotAssignable",
  stage_already_assigned: "errors.stageAlreadyAssigned",
  reason_required: "errors.reasonRequired",
  reason_too_long: "validation.tooLong",
};

/** Every code our database functions can raise has a sentence here (checked by a test). */
export const KNOWN_DATABASE_CODES = Object.keys(DATABASE_MESSAGES);

/** Codes from Supabase Auth. */
const AUTH_MESSAGES: Record<string, MessageKey> = {
  invalid_credentials: "auth.login.invalid",
  email_not_confirmed: "auth.login.emailNotConfirmed",
  user_already_exists: "auth.register.exists",
  email_exists: "auth.register.exists",
  weak_password: "auth.password.weak",
  same_password: "auth.password.same",
  over_request_rate_limit: "errors.rateLimited",
  over_email_send_rate_limit: "errors.rateLimited",
  otp_expired: "auth.login.linkInvalid",
  // A deactivated account is handled by our own status, not by an Auth ban. If a project
  // bans a user by hand, the login page still must not say more than "wrong details".
  user_banned: "auth.login.invalid",
};

interface ErrorLike {
  code?: string | null;
  message?: string | null;
  name?: string | null;
  status?: number | null;
}

function isNetworkFailure(error: ErrorLike): boolean {
  const message = String(error.message ?? "").toLowerCase();
  return (
    error.name === "AuthRetryableFetchError" ||
    message.includes("fetch failed") ||
    message.includes("failed to fetch") ||
    message.includes("econnrefused") ||
    message.includes("network")
  );
}

/** For errors returned by `.from(...)` and `.rpc(...)`. */
export function databaseErrorMessage(error: ErrorLike): string {
  if (isNetworkFailure(error)) return t("errors.unavailable");

  const known = DATABASE_MESSAGES[String(error.message ?? "")];
  if (known) return t(known);

  // 42501: refused by a grant or by Row Level Security.
  if (error.code === "42501") return t("errors.notAllowed");
  // PGRST116: asked for one row, found none (it was removed or is not visible).
  if (error.code === "PGRST116") return t("errors.notFoundRecord");

  console.error("Unexpected database error:", error.code, error.message);
  return t("errors.generic");
}

/** For errors returned by `supabase.auth.*`. */
export function authErrorMessage(error: ErrorLike): string {
  if (isNetworkFailure(error)) return t("errors.unavailable");

  const known = AUTH_MESSAGES[String(error.code ?? "")];
  if (known) return t(known);

  if (error.status === 429) return t("errors.rateLimited");

  console.error("Unexpected auth error:", error.code, error.status, error.message);
  return t("errors.generic");
}
