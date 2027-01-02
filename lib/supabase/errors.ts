import { formatMoney, formatQuantity } from "@/lib/format";
import { t, type MessageKey } from "@/lib/i18n";

/**
 * Turns an error from Supabase into one plain Croatian sentence. Nothing technical is ever
 * shown to the user; the technical detail goes to the server log instead.
 */

/** Codes raised by our own database functions (see the migrations). */
const DATABASE_MESSAGES: Record<string, MessageKey> = {
  not_allowed: "errors.notAllowed",
  // A write to a row of another laboratory, or a link to one (20270123100000).
  other_laboratory: "errors.notAllowed",
  // The login of the demo's visitor keeps its password and address (20270118100000).
  view_only_account: "errors.viewOnly",
  profile_not_pending: "owner.approve.notPending",
  clinic_required: "owner.approve.clinicRequired",
  clinic_not_found: "owner.approve.clinicNotFound",
  dentist_not_linkable: "owner.approve.dentistNotLinkable",
  cannot_change_self: "users.cannotChangeSelf",
  cannot_change_owner: "errors.notAllowed",
  cannot_change_admin: "errors.notAllowed",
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
  // Laboratories (20270126100000): the administrator makes one and invites into one.
  laboratory_required: "admin.laboratories.required",
  laboratory_not_found: "admin.laboratories.notFound",
  // The free tier (20270201100000): what a free laboratory cannot write, what only a
  // free one does, and the price it types every time.
  full_tier_required: "errors.fullTierRequired",
  free_tier_only: "errors.freeTierOnly",
  price_required: "errors.priceRequired",
  laboratory_name_required: "validation.required",
  laboratory_name_taken: "admin.laboratories.nameTaken",
  // Connections (20270127100000): a laboratory and a clinic find each other by code.
  clinic_not_connected: "connections.end.notConnected",
  clinic_independent: "connections.owner.independent",
  dentist_account_by_admin: "invitations.dentistByAdmin",
  clinic_edits_itself: "connections.owner.ownDetails",
  clinic_without_account: "connections.end.noAccount",
  connection_not_found: "connections.end.notFound",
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
  work_types_invalid: "jobs.errors.workTypesInvalid",
  work_type_used_on_stage: "jobs.errors.workTypeUsedOnStage",
  work_type_not_on_job: "jobs.errors.workTypeNotOnJob",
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
  // Messages, approvals and corrections (Phase 7).
  job_not_open: "errors.jobNotOpen",
  // Delivery, archive and deadlines (Phase 8).
  job_not_finished: "errors.jobNotFinished",
  job_not_delivered: "errors.jobNotDelivered",
  retention_not_set: "retention.errors.notSet",
  retention_not_expired: "retention.errors.notExpired",
  retention_years_invalid: "retention.errors.years",
  confirmation_mismatch: "retention.errors.mismatch",
  job_not_archived: "errors.jobNotArchived",
  already_delivered: "errors.alreadyDelivered",
  delivery_method_required: "errors.deliveryMethodRequired",
  delivery_status_invalid: "errors.deliveryStatusInvalid",
  delivery_nothing_given: "errors.deliveryNothingGiven",
  warning_days_invalid: "errors.warningDaysInvalid",
  source_required: "reviews.source.required",
  stage_not_awaiting_owner: "errors.stageNotAwaitingOwner",
  review_not_found: "errors.notFoundRecord",
  review_not_pending: "errors.reviewNotPending",
  correction_not_found: "errors.notFoundRecord",
  correction_already_resolved: "errors.correctionAlreadyResolved",
  stage_required: "corrections.return.stageRequired",
  // Materials and LOTs (Phase 6).
  value_too_long: "validation.tooLong",
  quantity_invalid: "materials.errors.quantityInvalid",
  unit_invalid: "materials.form.unitRequired",
  material_exists: "materials.errors.exists",
  material_not_found: "materials.errors.notFound",
  material_not_active: "materials.errors.notActive",
  unit_in_use: "materials.errors.unitInUse",
  lot_not_found: "materials.errors.lotNotFound",
  lot_number_required: "validation.required",
  lot_expired: "materials.errors.lotExpired",
  lot_stock_too_low: "materials.errors.stockTooLow",
  lot_cost_from_purchases: "materials.errors.costFromPurchases",
  materials_required: "materials.step.required",
  materials_invalid: "materials.errors.listInvalid",
  too_many_materials: "materials.errors.listInvalid",
  supplier_required: "validation.required",
  price_invalid: "materials.errors.priceInvalid",
  purchase_date_required: "validation.date.empty",
  date_in_future: "materials.errors.dateInFuture",
  stock_unchanged: "materials.errors.stockUnchanged",
  stock_would_be_negative: "materials.errors.wouldBeNegative",
  transaction_not_found: "materials.errors.entryNotFound",
  transaction_not_reversible: "materials.errors.notReversible",
  transaction_already_reversed: "materials.errors.alreadyReversed",
  stage_not_completed: "materials.errors.stageNotCompleted",
  purchase_not_found: "materials.errors.purchaseNotFound",
  document_type_not_allowed: "materials.documents.problems.type",
  document_too_large: "materials.documents.problems.tooLarge",
  // Phase 9: invoices
  invoice_not_found: "invoices.errors.notFound",
  invoice_number_required: "invoices.errors.numberRequired",
  invoice_number_invalid: "invoices.errors.numberInvalid",
  invoice_number_taken: "invoices.errors.numberTaken",
  invoice_date_required: "invoices.errors.dateRequired",
  invoice_date_in_future: "invoices.errors.dateInFuture",
  invoice_due_before_issue: "invoices.errors.dueBeforeIssue",
  invoice_amount_invalid: "invoices.errors.amountInvalid",
  invoice_note_too_long: "invoices.errors.noteTooLong",
  invoice_type_not_allowed: "invoices.file.problems.type",
  // Phase 11: prices and payments
  prices_invalid: "finance.errors.pricesInvalid",
  job_not_accepted: "finance.errors.jobNotAccepted",
  price_below_paid: "finance.errors.priceBelowPaid",
  price_lines_invalid: "finance.errors.priceLinesInvalid",
  amount_invalid: "finance.errors.amountInvalid",
  finance_date_in_future: "finance.errors.dateInFuture",
  cost_not_found: "errors.notFoundRecord",
  cost_already_cancelled: "finance.errors.costAlreadyCancelled",
  invoice_choice_required: "finance.pay.invoiceChoice",
  invoice_number_too_long: "finance.errors.invoiceNumberTooLong",
  job_not_in_clinic: "finance.errors.jobNotInClinic",
  job_has_no_price: "finance.errors.jobHasNoPrice",
  allocation_over_outstanding: "finance.errors.allocationOver",
  allocations_over_amount: "finance.errors.allocationsOverAmount",
  allocations_invalid: "finance.errors.allocationsInvalid",
  payment_not_found: "errors.notFoundRecord",
  payment_already_reversed: "finance.errors.paymentAlreadyReversed",
  payment_not_cash: "finance.errors.paymentNotCash",
  credit_not_enough: "finance.errors.creditNotEnough",
  // Phase 12: invoices made from jobs
  invoice_settings_missing: "invoices.errors.settingsMissing",
  invoice_jobs_invalid: "invoices.errors.jobsInvalid",
  invoice_kind_invalid: "invoices.errors.kindRequired",
  invoice_one_patient: "invoices.errors.onePatient",
  order_not_found: "orders.notFound",
  // A clinic's purchase order made from a job.
  order_items_invalid: "orders.errors.itemsInvalid",
  order_item_taken: "orders.errors.itemTaken",
  order_job_not_accepted: "orders.errors.jobNotAccepted",
  order_item_invoiced: "orders.errors.itemInvoiced",
  work_type_ordered: "orders.errors.workTypeOrdered",
  // The declaration that goes with an invoice.
  declaration_not_possible: "declarations.errors.notPossible",
  declaration_number_invalid: "declarations.errors.numberInvalid",
  // Raised by the function as it was until the place stopped being typed.
  declaration_place_invalid: "declarations.errors.placeInvalid",
  declaration_date_invalid: "declarations.errors.dateInvalid",
  allocation_kind_unknown: "finance.errors.allocationKindUnknown",
  invoice_parts_changed: "invoices.errors.partsChanged",
  job_kinds_invoiced: "jobs.errors.kindsInvoiced",
  job_not_done: "invoices.errors.jobNotDone",
  job_already_invoiced: "invoices.errors.jobAlreadyInvoiced",
  invoice_delivery_in_future: "invoices.errors.deliveryInFuture",
  invoice_issued: "invoices.errors.issued",
  // Invoices sent by e-mail (20270119100000).
  invoice_email_invalid: "invoices.email.errors.selectionPlain",
  invoice_not_sendable: "invoices.email.errors.notSendable",
  invoice_email_not_pending: "invoices.email.errors.notPending",
  too_many_addresses: "invoices.email.errors.tooManyAddresses",
  address_not_found: "invoices.email.errors.addressNotFound",
  logo_not_found: "logos.errors.notFound",
  invoice_already_voided: "invoices.errors.alreadyVoided",
  job_invoiced: "invoices.errors.jobInvoiced",
  iban_invalid: "invoices.errors.ibanInvalid",
  invoice_format_invalid: "invoices.errors.formatInvalid",
  // The obračun (20270116100000) and "a job always has a patient".
  patient_required: "jobs.errors.patientRequired",
  statement_not_found: "statements.errors.notFound",
  statement_jobs_invalid: "statements.errors.jobsInvalid",
  statement_one_dentist: "statements.errors.oneDentist",
  statement_one_patient: "statements.errors.onePatient",
  statement_job_invoiced: "statements.errors.jobInvoiced",
  statement_job_paid: "statements.errors.jobPaid",
  statement_last_job: "statements.errors.lastJob",
  statement_in_use: "statements.errors.inUse",
  job_on_statement: "statements.errors.jobOnStatement",
  job_not_on_statement: "statements.errors.jobNotOnStatement",
  job_not_for_statement: "statements.errors.jobNotForStatement",
  job_no_patient: "statements.errors.jobNoPatient",
  job_paid_in_full: "statements.errors.jobPaidInFull",
  job_already_paid: "statements.errors.jobAlreadyPaid",
  salary_month_invalid: "salaries.errors.monthInvalid",
  salary_rows_invalid: "salaries.errors.rowsInvalid",
  salary_employee_invalid: "salaries.errors.employeeInvalid",
  salary_hours_invalid: "salaries.errors.hoursInvalid",
  year_invalid: "salaries.errors.yearInvalid",
  payment_days_invalid: "invoices.errors.paymentDaysInvalid",
  oib_invalid: "invoices.errors.oibInvalid",
};

/**
 * Codes whose sentence names what the database found: the function puts the names in the
 * error's details, as JSON. BUILD_PHASES 4.3: "the message names that LOT".
 */
const DETAILED_MESSAGES: Record<string, (details: Record<string, unknown>) => string | null> = {
  lot_stock_too_low: ({ material, lot, remaining, unit }) =>
    typeof material === "string" && typeof lot === "string" && typeof unit === "string"
      ? t("materials.errors.stockTooLowNamed", {
          material,
          lot,
          remaining: formatQuantity(remaining as number, unit),
        })
      : null,
  lot_expired: ({ material, lot }) =>
    typeof material === "string" && typeof lot === "string"
      ? t("materials.errors.lotExpiredNamed", { material, lot })
      : null,
  material_not_active: ({ material }) =>
    typeof material === "string" ? t("materials.errors.notActiveNamed", { material }) : null,
  // Phase 11: the sentence names the job and the amount it is about.
  price_below_paid: ({ paid }) =>
    typeof paid === "number"
      ? t("finance.errors.priceBelowPaidNamed", { paid: formatMoney(paid) })
      : null,
  job_has_no_price: ({ number }) =>
    typeof number === "string" ? t("finance.errors.jobHasNoPriceNamed", { number }) : null,
  allocation_over_outstanding: ({ number, outstanding }) =>
    typeof number === "string" && typeof outstanding === "number"
      ? t("finance.errors.allocationOverNamed", { number, outstanding: formatMoney(outstanding) })
      : null,
  // Phase 12: the sentence names the job, or the invoice that holds the job.
  job_not_done: ({ number }) =>
    typeof number === "string" ? t("invoices.errors.jobNotDoneNamed", { number }) : null,
  job_already_invoiced: ({ number }) =>
    typeof number === "string" ? t("invoices.errors.jobAlreadyInvoicedNamed", { number }) : null,
  job_invoiced: ({ invoice }) =>
    typeof invoice === "string" ? t("invoices.errors.jobInvoicedNamed", { invoice }) : null,
  job_kinds_invoiced: ({ invoice }) =>
    typeof invoice === "string" ? t("jobs.errors.kindsInvoicedNamed", { invoice }) : null,
  // A clinic's purchase order: the sentence names the order, or the invoice, in the way.
  order_item_taken: ({ order }) =>
    typeof order === "string" ? t("orders.errors.itemTakenNamed", { order }) : null,
  order_item_invoiced: ({ invoice }) =>
    typeof invoice === "string" ? t("orders.errors.itemInvoicedNamed", { invoice }) : null,
  work_type_ordered: ({ order }) =>
    typeof order === "string" ? t("orders.errors.workTypeOrderedNamed", { order }) : null,
  // The obračun: the sentence names the job that stands in the way.
  job_on_statement: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobOnStatementNamed", { number }) : null,
  job_not_for_statement: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobNotForStatementNamed", { number }) : null,
  job_no_patient: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobNoPatientNamed", { number }) : null,
  job_paid_in_full: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobPaidInFullNamed", { number }) : null,
  job_already_paid: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobAlreadyPaidNamed", { number }) : null,
  statement_job_invoiced: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobInvoicedNamed", { number }) : null,
  statement_job_paid: ({ number }) =>
    typeof number === "string" ? t("statements.errors.jobPaidNamed", { number }) : null,
};

function detailedMessage(error: ErrorLike): string | null {
  const describe = DETAILED_MESSAGES[String(error.message ?? "")];
  if (!describe || !error.details) return null;
  try {
    const details: unknown = JSON.parse(error.details);
    return typeof details === "object" && details !== null
      ? describe(details as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Every code our database functions can raise has a sentence here (checked by a test). */
export const KNOWN_DATABASE_CODES = Object.keys(DATABASE_MESSAGES);

/** Codes from Supabase Auth. */
const AUTH_MESSAGES: Record<string, MessageKey> = {
  invalid_credentials: "auth.login.invalid",
  email_not_confirmed: "auth.login.emailNotConfirmed",
  user_already_exists: "auth.accountExists",
  email_exists: "auth.accountExists",
  weak_password: "auth.password.weak",
  same_password: "auth.password.same",
  over_request_rate_limit: "errors.rateLimited",
  over_email_send_rate_limit: "errors.rateLimited",
  otp_expired: "auth.login.linkInvalid",
  // A deactivated account is handled by our own status, not by an Auth ban. If a project
  // bans a user by hand, the login page still must not say more than "wrong details".
  user_banned: "auth.login.invalid",
  // The owner's second step (Phase 10). A wrong code and a code that came too late get
  // the same sentence: the person does the same thing in both cases.
  mfa_verification_failed: "secondStep.wrongCode",
  mfa_verification_rejected: "secondStep.wrongCode",
  mfa_challenge_expired: "secondStep.wrongCode",
  mfa_factor_not_found: "secondStep.wrongCode",
  insufficient_aal: "secondStep.needed",
  mfa_factor_name_conflict: "secondStep.setup.nameTaken",
  too_many_enrolled_mfa_factors: "secondStep.setup.tooMany",
  mfa_totp_enroll_not_enabled: "secondStep.disabled",
  mfa_totp_verify_not_enabled: "secondStep.disabled",
};

interface ErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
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

  const detailed = detailedMessage(error);
  if (detailed) return detailed;
  const known = DATABASE_MESSAGES[String(error.message ?? "")];
  if (known) return t(known);

  // 25006: the request is read-only. The demo's visitor tried to change something
  // (20270118100000_demo_viewer.sql).
  if (error.code === "25006") return t("errors.viewOnly");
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
