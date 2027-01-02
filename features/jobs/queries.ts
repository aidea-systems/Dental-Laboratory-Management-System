import "server-only";

import { toClinicKind, type ClinicKind } from "@/features/clinics/kind";
import { isUuid } from "@/features/clinics/queries";
import type { StageInput, StageKind } from "@/features/templates/stage-list";
import { kindsOf, workLabel, type NamedJobKind } from "@/features/work-types/job-kinds";
import { byName } from "@/features/work-types/queries";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import type { JobClosedReason, JobPriority, JobStatus, StageStatus } from "./labels";

// Owner screens. Every query runs as the signed-in user, so Row Level Security decides
// what comes back: an employee asking for the same rows would get jobs in production
// without any patient data, a dentist only their own clinic's jobs.

export interface JobListItem {
  id: string;
  number: string;
  status: JobStatus;
  priority: JobPriority;
  deadline: string | null;
  currentStageName: string | null;
  clinicName: string;
  dentistName: string;
  workTypeName: string;
}

export interface JobList {
  jobs: JobListItem[];
  /** How many jobs there are in all; more than `jobs.length` when the list was cut short. */
  total: number;
}

export interface JobStageItem {
  id: string;
  round: number;
  sequence: number;
  name: string;
  description: string | null;
  kind: StageKind;
  status: StageStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  startedAt: string | null;
  completedAt: string | null;
  /** Who completed the stage: usually its assignee, sometimes the owner. */
  completedByName: string | null;
  /** The production note left when the stage was completed. */
  note: string | null;
  /**
   * The kind of work the stage was done for, on a job with several: said when the stage
   * is completed. Null: the whole job, or nothing said yet.
   */
  workTypeName: string | null;
}

export interface JobHistoryItem {
  id: string;
  type: string;
  details: Json;
  actorName: string | null;
  createdAt: string;
}

export interface JobDetail {
  id: string;
  number: string;
  status: JobStatus;
  priority: JobPriority;
  description: string | null;
  receivedDate: string;
  requestedDate: string | null;
  expectedDate: string | null;
  deadline: string | null;
  currentStageName: string | null;
  closedReason: JobClosedReason | null;
  /** D11: the laboratory asked the clinic for more information and waits for the answer. */
  needsInfo: boolean;
  isArchived: boolean;
  clinicId: string;
  clinicName: string;
  /** A dental practice, or a partner laboratory (its jobs need no patient). */
  clinicKind: ClinicKind;
  dentistId: string;
  dentistName: string;
  /** The job's kinds of work in their order, each with its quantity. At least one. */
  kinds: NamedJobKind[];
  /** All of them as one text: "ALLON4, Keramička krunica × 3". */
  workTypeName: string;
  templateName: string | null;
  patientName: string | null;
  patientReference: string | null;
  caseDescription: string | null;
  labInstruction: string | null;
  stages: JobStageItem[];
  history: JobHistoryItem[];
  /** False once the job is archived, rejected or cancelled. */
  canEdit: boolean;
  /** True while the job is in production: only then can upcoming stages change. */
  canEditStages: boolean;
}

export interface Option {
  id: string;
  name: string;
}

export interface JobFormOptions {
  clinics: (Option & { kind: ClinicKind; dentists: Option[] })[];
  workTypes: Option[];
  templates: (Option & { stageCount: number })[];
}

export interface JobEditOptions {
  dentists: Option[];
  workTypes: Option[];
}

export const JOB_LIST_LIMIT = 200;

/**
 * Jobs that are not archived, rejected or cancelled, in the default order (SRS 14.3):
 * urgent, then high, then normal; within a priority the nearest deadline first, and jobs
 * without a deadline last. Inquiries are not jobs yet and have a list of their own
 * (`features/inquiries/queries.ts`).
 */
export async function listJobs(): Promise<JobList> {
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("jobs")
    .select(
      `id, number, status, priority, deadline, current_stage_name,
       clinic:clinics!jobs_clinic_id_fkey(name),
       dentist:dentists!jobs_dentist_in_clinic(full_name),
       kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name))`,
      { count: "exact" },
    )
    .is("archived_at", null)
    .is("closed_at", null)
    .neq("status", "inquiry")
    .order("priority", { ascending: false })
    .order("deadline", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(JOB_LIST_LIMIT);
  if (error) throw new Error(`Could not load jobs: ${error.message}`);

  return {
    total: count ?? data.length,
    jobs: data.map((job) => ({
      id: job.id,
      number: job.number,
      status: job.status,
      priority: job.priority,
      deadline: job.deadline,
      currentStageName: job.current_stage_name,
      clinicName: job.clinic.name,
      dentistName: job.dentist.full_name,
      workTypeName: workLabel(kindsOf(job.kinds)),
    })),
  };
}

/** The whole job card. Null when the job does not exist or is not visible to the user. */
export async function getJob(id: string): Promise<JobDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();

  const [job, patient, instruction, stages, events] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        `id, number, status, priority, description, received_date, requested_date,
         expected_date, deadline, current_stage_name, closed_reason, closed_at, archived_at,
         needs_info, clinic_id, dentist_id,
         clinic:clinics!jobs_clinic_id_fkey(name, kind),
         dentist:dentists!jobs_dentist_in_clinic(full_name),
         kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name)),
         template:production_templates!jobs_template_id_fkey(name)`,
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("job_patient_data")
      .select("patient_name, patient_reference, case_description")
      .eq("job_id", id)
      .maybeSingle(),
    supabase.from("job_lab_instructions").select("instruction").eq("job_id", id).maybeSingle(),
    supabase
      .from("job_stages")
      .select(
        `id, round, sequence, name, description, kind, status, assignee_id, started_at,
         completed_at, completed_by, note, work_type_id`,
      )
      .eq("job_id", id)
      .order("round")
      .order("sequence"),
    supabase
      .from("job_events")
      .select("id, type, details, actor_id, created_at")
      .eq("job_id", id)
      .order("created_at", { ascending: false })
      .order("id"),
  ]);
  if (job.error) throw new Error(`Could not load the job: ${job.error.message}`);
  if (patient.error) throw new Error(`Could not load patient data: ${patient.error.message}`);
  if (instruction.error) {
    throw new Error(`Could not load the lab instruction: ${instruction.error.message}`);
  }
  if (stages.error) throw new Error(`Could not load stages: ${stages.error.message}`);
  if (events.error) throw new Error(`Could not load the history: ${events.error.message}`);
  if (!job.data) return null;

  // Names of the people in the stages and in the history.
  const personIds = [
    ...new Set(
      [
        ...stages.data.map((stage) => stage.assignee_id),
        ...stages.data.map((stage) => stage.completed_by),
        ...events.data.map((event) => event.actor_id),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const names = new Map<string, string>();
  if (personIds.length > 0) {
    const people = await supabase.from("profiles").select("id, full_name").in("id", personIds);
    if (people.error) throw new Error(`Could not load names: ${people.error.message}`);
    for (const person of people.data) names.set(person.id, person.full_name);
  }

  const data = job.data;
  const open = data.archived_at === null && data.closed_at === null;
  const kinds = kindsOf(data.kinds);
  // A stage names its kind only where the job has several to tell apart.
  const kindName = (id: string | null) =>
    id && kinds.length > 1 ? (kinds.find((kind) => kind.workTypeId === id)?.name ?? null) : null;

  return {
    id: data.id,
    number: data.number,
    status: data.status,
    priority: data.priority,
    description: data.description,
    receivedDate: data.received_date,
    requestedDate: data.requested_date,
    expectedDate: data.expected_date,
    deadline: data.deadline,
    currentStageName: data.current_stage_name,
    closedReason: data.closed_reason,
    needsInfo: data.needs_info,
    isArchived: data.archived_at !== null,
    clinicId: data.clinic_id,
    clinicName: data.clinic.name,
    clinicKind: toClinicKind(data.clinic.kind),
    dentistId: data.dentist_id,
    dentistName: data.dentist.full_name,
    kinds,
    workTypeName: workLabel(kinds),
    templateName: data.template?.name ?? null,
    patientName: patient.data?.patient_name ?? null,
    patientReference: patient.data?.patient_reference ?? null,
    caseDescription: patient.data?.case_description ?? null,
    labInstruction: instruction.data?.instruction ?? null,
    stages: stages.data.map((stage) => ({
      id: stage.id,
      round: stage.round,
      sequence: stage.sequence,
      name: stage.name,
      description: stage.description,
      kind: stage.kind,
      status: stage.status,
      assigneeId: stage.assignee_id,
      assigneeName: stage.assignee_id ? (names.get(stage.assignee_id) ?? null) : null,
      startedAt: stage.started_at,
      completedAt: stage.completed_at,
      completedByName: stage.completed_by ? (names.get(stage.completed_by) ?? null) : null,
      note: stage.note,
      workTypeName: kindName(stage.work_type_id),
    })),
    history: events.data.map((event) => ({
      id: event.id,
      type: event.type,
      details: event.details,
      actorName: event.actor_id ? (names.get(event.actor_id) ?? null) : null,
      createdAt: event.created_at,
    })),
    canEdit: open,
    canEditStages: open && (data.status === "started" || data.status === "correction"),
  };
}

export interface UpcomingStages {
  /** Stages of the current round that have started or finished: shown, not editable. */
  fixed: { number: number; name: string }[];
  /** Stages nobody has started on, as the stage editor takes them. */
  pending: StageInput[];
  /** The number the first pending stage is shown with. */
  firstNumber: number;
}

/**
 * Splits the current round of a job's stages the way `save_job_stages` does: everything up
 * to the last stage that has started stays, what comes after it can be replaced.
 */
export function upcomingStagesOf(stages: JobStageItem[]): UpcomingStages {
  const lastRound = Math.max(1, ...stages.map((stage) => stage.round));
  const current = stages.filter((stage) => stage.round === lastRound);
  const fixed = current.filter((stage) => stage.status !== "pending");

  return {
    fixed: fixed.map((stage) => ({ number: stage.sequence, name: stage.name })),
    pending: current
      .filter((stage) => stage.status === "pending")
      .map((stage) => ({ name: stage.name, description: stage.description, kind: stage.kind })),
    firstNumber: Math.max(0, ...fixed.map((stage) => stage.sequence)) + 1,
  };
}

/**
 * What a new job can be made of: only active clinics, dentists, work types and
 * templates, and only clinics the laboratory works with today (`create_job` refuses one
 * it parted with).
 */
export async function getJobFormOptions(): Promise<JobFormOptions> {
  const supabase = await createClient();
  const [clinics, dentists, workTypes, templates, stages] = await Promise.all([
    supabase
      .from("clinics")
      .select(
        `id, name, kind,
         connections:laboratory_clinics!laboratory_clinics_clinic_id_fkey(disconnected_at)`,
      )
      .eq("is_active", true),
    supabase.from("dentists").select("id, clinic_id, full_name").eq("is_active", true),
    supabase.from("work_types").select("id, name").eq("is_active", true),
    supabase.from("production_templates").select("id, name").eq("is_active", true),
    supabase.from("template_stages").select("template_id"),
  ]);
  if (clinics.error) throw new Error(`Could not load clinics: ${clinics.error.message}`);
  if (dentists.error) throw new Error(`Could not load dentists: ${dentists.error.message}`);
  if (workTypes.error) throw new Error(`Could not load work types: ${workTypes.error.message}`);
  if (templates.error) throw new Error(`Could not load templates: ${templates.error.message}`);
  if (stages.error) throw new Error(`Could not load template stages: ${stages.error.message}`);

  const stageCounts = new Map<string, number>();
  for (const stage of stages.data) {
    stageCounts.set(stage.template_id, (stageCounts.get(stage.template_id) ?? 0) + 1);
  }

  return {
    clinics: clinics.data
      .filter((clinic) =>
        clinic.connections.some((connection) => connection.disconnected_at === null),
      )
      .map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        kind: toClinicKind(clinic.kind),
        dentists: dentists.data
          .filter((dentist) => dentist.clinic_id === clinic.id)
          .map((dentist) => ({ id: dentist.id, name: dentist.full_name }))
          .sort(byName),
      }))
      .sort(byName),
    workTypes: workTypes.data.sort(byName),
    templates: templates.data
      .map((template) => ({ ...template, stageCount: stageCounts.get(template.id) ?? 0 }))
      // A template without stages cannot start a job; the editor does not allow one.
      .filter((template) => template.stageCount > 0)
      .sort(byName),
  };
}

/** A list of `{id, name}` out of what a function returned as JSON. */
function optionsOf(value: Json | undefined): Option[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
    const { id, name } = item;
    return typeof id === "string" && typeof name === "string" ? [{ id, name }] : [];
  });
}

/**
 * The same lists for an employee who can create jobs ("Može kreirati poslove"). An
 * employee reads no clinic, no doctor and no template, so they come from a function that
 * gives ids and names and nothing else, to whoever may create a job. Null for everybody
 * else: the page then does not exist.
 */
export async function getJobFormOptionsByRight(): Promise<JobFormOptions | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_form_options");
  if (error) {
    if (error.code === "42501") return null;
    throw new Error(`Could not load the lists of the job form: ${error.message}`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;

  const clinics = Array.isArray(data.clinics) ? data.clinics : [];
  const templates = Array.isArray(data.templates) ? data.templates : [];
  return {
    clinics: clinics
      .flatMap((clinic) => {
        if (typeof clinic !== "object" || clinic === null || Array.isArray(clinic)) return [];
        const { id, name, kind, dentists } = clinic;
        if (typeof id !== "string" || typeof name !== "string") return [];
        return [
          {
            id,
            name,
            kind: toClinicKind(typeof kind === "string" ? kind : null),
            dentists: optionsOf(dentists).sort(byName),
          },
        ];
      })
      .sort(byName),
    workTypes: optionsOf(data.work_types).sort(byName),
    templates: templates
      .flatMap((template) => {
        if (typeof template !== "object" || template === null || Array.isArray(template)) {
          return [];
        }
        const { id, name, stages } = template;
        if (typeof id !== "string" || typeof name !== "string") return [];
        return [{ id, name, stageCount: typeof stages === "number" ? stages : 0 }];
      })
      .filter((template) => template.stageCount > 0)
      .sort(byName),
  };
}

/**
 * Who and what an existing job can be changed to: the active dentists of its clinic and
 * the active work types, plus the ones the job already has even if they were deactivated.
 */
export async function getJobEditOptions(
  job: Pick<JobDetail, "clinicId" | "dentistId" | "kinds">,
): Promise<JobEditOptions> {
  const own = job.kinds.map((kind) => kind.workTypeId).join(",");
  const supabase = await createClient();
  const [dentists, workTypes] = await Promise.all([
    supabase
      .from("dentists")
      .select("id, full_name, is_active")
      .eq("clinic_id", job.clinicId)
      .or(`is_active.eq.true,id.eq.${job.dentistId}`),
    supabase
      .from("work_types")
      .select("id, name, is_active")
      .or(own ? `is_active.eq.true,id.in.(${own})` : "is_active.eq.true"),
  ]);
  if (dentists.error) throw new Error(`Could not load dentists: ${dentists.error.message}`);
  if (workTypes.error) throw new Error(`Could not load work types: ${workTypes.error.message}`);

  return {
    dentists: dentists.data
      .map((dentist) => ({ id: dentist.id, name: dentist.full_name }))
      .sort(byName),
    workTypes: workTypes.data
      .map((workType) => ({ id: workType.id, name: workType.name }))
      .sort(byName),
  };
}
