"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { parseStageList } from "@/features/templates/stage-list";
import { KINDS_FIELD, kindsParam, type JobKind } from "@/features/work-types/job-kinds";
import { requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { numericParam } from "@/lib/supabase/numeric";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  fieldErrorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import {
  createJobSchema,
  createPartnerJobSchema,
  createSimpleJobSchema,
  createSimplePartnerJobSchema,
  updateJobSchema,
  updatePartnerJobSchema,
  type CreatedJob,
} from "./schemas";

// A job is created and changed only through database functions (BUILD_PHASES 4.1). They
// check that the caller is the owner, give the job its number, copy the stages from the
// template and write the history, all in one transaction. Nothing here writes to a table.
//
// An empty optional field is left out of the call (`?? undefined`): the function then uses
// its default, null.

function detailFields(formData: FormData) {
  return {
    priority: text(formData, "priority"),
    requestedDate: text(formData, "requestedDate"),
    expectedDate: text(formData, "expectedDate"),
    description: text(formData, "description"),
    labInstruction: text(formData, "labInstruction"),
    patientName: text(formData, "patientName"),
    patientReference: text(formData, "patientReference"),
    caseDescription: text(formData, "caseDescription"),
  };
}

/**
 * Whether the form was drawn for a partner laboratory, whose jobs need no patient. It only
 * chooses which fields the form's own check asks for: the database refuses a clinic's job
 * without a patient whatever is sent here.
 */
function forPartner(formData: FormData): boolean {
  return text(formData, "clinicKind") === "laboratory";
}

/**
 * A job's kinds of work as the database functions take them: the first kind by itself,
 * and the whole list with the quantities beside it.
 */
function kindParams(kinds: JobKind[]) {
  return { p_work_type_id: kinds[0]?.workTypeId ?? "", p_work_types: kindsParam(kinds) };
}

/** What the confirmation says: the job's number, which the database gave it. */
async function announceCreated(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
): Promise<FormState<CreatedJob>> {
  // Only to say the number in the confirmation; the job exists whether or not this works.
  const created = await supabase.from("jobs").select("number").eq("id", id).maybeSingle();
  const number = created.data?.number ?? null;

  refresh();
  return successState(number ? t("jobs.form.created", { number }) : t("jobs.form.createdPlain"), {
    id,
    number,
  });
}

/** A job of a free laboratory: one step, and its price in the same request. */
async function createSimpleJob(
  formData: FormData,
  values: Record<string, string>,
): Promise<FormState<CreatedJob>> {
  const parsed = (
    forPartner(formData) ? createSimplePartnerJobSchema : createSimpleJobSchema
  ).safeParse({
    clinicId: text(formData, "clinicId"),
    dentistId: text(formData, "dentistId"),
    workTypes: text(formData, KINDS_FIELD),
    price: text(formData, "price"),
    ...detailFields(formData),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const job = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_simple_job", {
    p_clinic_id: job.clinicId,
    p_dentist_id: job.dentistId,
    ...kindParams(job.workTypes),
    p_price: numericParam(job.price),
    p_priority: job.priority,
    p_requested_date: job.requestedDate ?? undefined,
    p_expected_date: job.expectedDate ?? undefined,
    p_description: job.description ?? undefined,
    p_lab_instruction: job.labInstruction ?? undefined,
    p_patient_name: job.patientName ?? undefined,
    p_patient_reference: job.patientReference ?? undefined,
    p_case_description: job.caseDescription ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);
  return announceCreated(supabase, id);
}

/**
 * Method B (SRS 4.1): the owner registers a job, which starts at once. An employee the
 * owner gave the right to ("Može kreirati poslove") does the same; whether this employee
 * has the right is the database's to say (`create_job` answers the others `not_allowed`).
 */
export async function createJobAction(
  _previous: FormState<CreatedJob>,
  formData: FormData,
): Promise<FormState<CreatedJob>> {
  const user = await requireAnyRole("owner", "employee");
  const values = formValues(formData);
  // The tier chooses the form: a free laboratory has no template to choose and types a
  // price. Whether it is one is the database's to say (`free_tier_only`).
  if (user.role === "owner" && user.laboratoryTier === "free") {
    return createSimpleJob(formData, values);
  }
  const parsed = (forPartner(formData) ? createPartnerJobSchema : createJobSchema).safeParse({
    clinicId: text(formData, "clinicId"),
    dentistId: text(formData, "dentistId"),
    workTypes: text(formData, KINDS_FIELD),
    templateId: text(formData, "templateId"),
    ...detailFields(formData),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const job = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_job", {
    p_clinic_id: job.clinicId,
    p_dentist_id: job.dentistId,
    ...kindParams(job.workTypes),
    p_template_id: job.templateId,
    p_priority: job.priority,
    p_requested_date: job.requestedDate ?? undefined,
    p_expected_date: job.expectedDate ?? undefined,
    p_description: job.description ?? undefined,
    p_lab_instruction: job.labInstruction ?? undefined,
    p_patient_name: job.patientName ?? undefined,
    p_patient_reference: job.patientReference ?? undefined,
    p_case_description: job.caseDescription ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);
  return announceCreated(supabase, id);
}

/** The owner corrects the details of a job. Status and stages are not touched. */
export async function updateJobAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = (forPartner(formData) ? updatePartnerJobSchema : updateJobSchema).safeParse({
    dentistId: text(formData, "dentistId"),
    workTypes: text(formData, KINDS_FIELD),
    ...detailFields(formData),
  });
  if (!parsed.success) return invalidState(parsed.error, values);
  const job = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_job", {
    p_job_id: jobId,
    p_dentist_id: job.dentistId,
    ...kindParams(job.workTypes),
    p_priority: job.priority,
    p_requested_date: job.requestedDate ?? undefined,
    p_expected_date: job.expectedDate ?? undefined,
    p_description: job.description ?? undefined,
    p_lab_instruction: job.labInstruction ?? undefined,
    p_patient_name: job.patientName ?? undefined,
    p_patient_reference: job.patientReference ?? undefined,
    p_case_description: job.caseDescription ?? undefined,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("jobs.card.saved"));
}

/**
 * Replaces the stages of a job that have not started yet. Stages that are running or
 * finished stay as they are, and so does the template the job was made from.
 */
export async function saveJobStagesAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const stages = parseStageList(text(formData, "stages"), 0);
  if (!stages.ok) return fieldErrorState("stages", stages.message, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_job_stages", {
    p_job_id: jobId,
    p_stages: stages.stages,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState(t("jobs.card.stagesSaved"));
}
