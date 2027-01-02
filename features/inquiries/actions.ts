"use server";

import { refresh } from "next/cache";
import type { ClinicKind } from "@/features/clinics/kind";
import { isUuid } from "@/features/clinics/queries";
import { KINDS_FIELD, kindsParam } from "@/features/work-types/job-kinds";
import { getSessionUser, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { numericParam } from "@/lib/supabase/numeric";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import {
  acceptInquirySchema,
  acceptSimpleInquirySchema,
  inquiryMessageSchema,
  inquirySchema,
  partnerInquirySchema,
  type SubmittedInquiry,
} from "./schemas";

// An inquiry is sent, corrected, answered, accepted and rejected only through database
// functions (BUILD_PHASES 4.1). Each checks who is calling and in what state the inquiry
// is, makes the change, and writes the history and the notification in one transaction.
// Nothing here writes to a table.
//
// The clinic is never read from the form: `submit_inquiry` takes it from the account of
// the dentist who is signed in.

function inquiryFields(formData: FormData) {
  return {
    workTypes: text(formData, KINDS_FIELD),
    requestedDate: text(formData, "requestedDate"),
    description: text(formData, "description"),
    patientName: text(formData, "patientName"),
    patientReference: text(formData, "patientReference"),
    caseDescription: text(formData, "caseDescription"),
  };
}

/** The kind of the caller's clinic, from the account that the check has just read. */
async function ownClinicKind(): Promise<ClinicKind | null> {
  return (await getSessionUser())?.clinicKind ?? null;
}

/** A clinic names the patient; a partner laboratory may leave the patient out. */
function inquiryRules(kind: ClinicKind | null) {
  return kind === "laboratory" ? partnerInquirySchema : inquirySchema;
}

/** Method A (SRS 4.1): a dentist sends an inquiry. It gets its number here. */
export async function submitInquiryAction(
  _previous: FormState<SubmittedInquiry>,
  formData: FormData,
): Promise<FormState<SubmittedInquiry>> {
  await requireRole("dentist");
  const kind = await ownClinicKind();
  const values = formValues(formData);
  const parsed = inquiryRules(kind).safeParse(inquiryFields(formData));
  if (!parsed.success) return invalidState(parsed.error, values);
  const inquiry = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("submit_inquiry", {
    p_work_type_id: inquiry.workTypes[0]?.workTypeId ?? "",
    p_work_types: kindsParam(inquiry.workTypes),
    p_description: inquiry.description ?? undefined,
    p_requested_date: inquiry.requestedDate ?? undefined,
    p_patient_name: inquiry.patientName ?? undefined,
    p_patient_reference: inquiry.patientReference ?? undefined,
    p_case_description: inquiry.caseDescription ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  // Only to say the number in the confirmation; the inquiry exists whether or not this works.
  const created = await supabase.from("jobs").select("number").eq("id", id).maybeSingle();
  const number = created.data?.number ?? null;

  refresh();
  return successState(
    number ? t("inquiries.form.sent", { number }) : t("inquiries.form.sentPlain"),
    { id, number },
  );
}

/** The clinic corrects an inquiry the laboratory has not accepted yet. */
export async function updateInquiryAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("dentist");
  const kind = await ownClinicKind();
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = inquiryRules(kind).safeParse(inquiryFields(formData));
  if (!parsed.success) return invalidState(parsed.error, values);
  const inquiry = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_inquiry", {
    p_job_id: jobId,
    p_work_type_id: inquiry.workTypes[0]?.workTypeId ?? "",
    p_work_types: kindsParam(inquiry.workTypes),
    p_description: inquiry.description ?? undefined,
    p_requested_date: inquiry.requestedDate ?? undefined,
    p_patient_name: inquiry.patientName ?? undefined,
    p_patient_reference: inquiry.patientReference ?? undefined,
    p_case_description: inquiry.caseDescription ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("inquiries.edit.saved"));
}

/** The clinic answers the laboratory's request for more information (D11). */
export async function answerInquiryInfoAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("dentist");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = inquiryMessageSchema.safeParse({ message: text(formData, "message") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_inquiry_info", {
    p_job_id: jobId,
    p_message: parsed.data.message,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("inquiries.answer.sent"));
}

/**
 * The owner accepts an inquiry: it becomes a job in production with the stages of the
 * chosen template. Pressed twice (two tabs, a double tap) it still makes one set of
 * stages: the second call is refused by the database and says so. The sentence is shown in
 * the dialog; the page behind it is brought up to date when the dialog closes.
 */
export async function acceptInquiryAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const owner = await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  // The tier chooses the form: a free laboratory types a price and chooses no template.
  if (owner.laboratoryTier === "free") {
    const simple = acceptSimpleInquirySchema.safeParse({
      price: text(formData, "price"),
      expectedDate: text(formData, "expectedDate"),
      priority: text(formData, "priority"),
      labInstruction: text(formData, "labInstruction"),
    });
    if (!simple.success) return invalidState(simple.error, values);

    const supabase = await createClient();
    const { error } = await supabase.rpc("accept_simple_inquiry", {
      p_job_id: jobId,
      p_price: numericParam(simple.data.price),
      p_expected_date: simple.data.expectedDate ?? undefined,
      p_priority: simple.data.priority,
      p_lab_instruction: simple.data.labInstruction ?? undefined,
    });
    if (error) return errorState(databaseErrorMessage(error), values);

    refresh();
    return successState(t("inquiries.accept.done"));
  }
  const parsed = acceptInquirySchema.safeParse({
    templateId: text(formData, "templateId"),
    expectedDate: text(formData, "expectedDate"),
    priority: text(formData, "priority"),
    labInstruction: text(formData, "labInstruction"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const decision = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_inquiry", {
    p_job_id: jobId,
    p_template_id: decision.templateId,
    p_expected_date: decision.expectedDate ?? undefined,
    p_priority: decision.priority,
    p_lab_instruction: decision.labInstruction ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("inquiries.accept.done"));
}

/** The owner rejects an inquiry and tells the clinic why. */
export async function rejectInquiryAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = inquiryMessageSchema.safeParse({ message: text(formData, "message") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_inquiry", {
    p_job_id: jobId,
    p_reason: parsed.data.message,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("inquiries.reject.done"));
}

/** The owner asks the clinic for more information. The inquiry stays an inquiry (D11). */
export async function requestInquiryInfoAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = inquiryMessageSchema.safeParse({ message: text(formData, "message") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("request_inquiry_info", {
    p_job_id: jobId,
    p_message: parsed.data.message,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("inquiries.ask.done"));
}
