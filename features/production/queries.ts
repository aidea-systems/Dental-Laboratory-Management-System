import "server-only";

import { cache } from "react";
import { isUuid } from "@/features/clinics/queries";
import type { JobPriority, JobStatus, StageStatus } from "@/features/jobs/labels";
import { patientNamesByNumber, patientNamesOf } from "@/features/jobs/patient-names";
import type { StageKind } from "@/features/templates/stage-list";
import { kindsOf, workLabel, type NamedJobKind } from "@/features/work-types/job-kinds";
import type { Enums, Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

// What the production screens read. Every query runs as the signed-in person, so Row Level
// Security decides what comes back: an employee gets jobs in production only, without
// the clinic's files and with nothing of the patient but the name (the owner, 2027-01-01:
// a job is known by its patient).
//
// An employee cannot read `profiles`, `clinics`, `dentists` or `job_patient_data`. The
// names they need come from three functions that give names and nothing else:
// `production_staff()` (the laboratory's own people), `job_names()` (clinic and dentist
// of jobs in production) and `job_patient_names()` (the patient of such a job).

export type AssignmentKind = Enums<"stage_assignment_kind">;

export interface StaffMember {
  id: string;
  name: string;
  role: "owner" | "employee";
  /** False for an account that was switched off: still named in the history, never offered. */
  isActive: boolean;
}

/** The stage of a job that is somebody's turn: free, in work, or waiting for a decision. */
export interface CurrentStage {
  id: string;
  name: string;
  kind: StageKind;
  status: StageStatus;
  assigneeId: string | null;
  assigneeName: string | null;
}

export interface ProductionJob {
  id: string;
  number: string;
  /** What the job is called on screen. Null for a job without a patient's name. */
  patientName: string | null;
  status: JobStatus;
  priority: JobPriority;
  deadline: string | null;
  workTypeName: string;
  clinicName: string | null;
  dentistName: string | null;
  stage: CurrentStage | null;
}

export interface ProductionJobs {
  /** The jobs of one view, in the default order (SRS 14.3). */
  jobs: ProductionJob[];
  /** How many there are in all; more than `jobs.length` when the list was cut short. */
  total: number;
}

export interface ProductionStage {
  id: string;
  round: number;
  sequence: number;
  name: string;
  description: string | null;
  kind: StageKind;
  status: StageStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  completedAt: string | null;
  completedByName: string | null;
  note: string | null;
  /** The kind of work the stage was done for, on a job with several. Null: the whole job. */
  workTypeName: string | null;
}

export interface ProductionEvent {
  id: string;
  type: string;
  details: Json;
  actorName: string | null;
  createdAt: string;
}

export interface ProductionJobDetail extends Omit<ProductionJob, "stage"> {
  description: string | null;
  /** The job's kinds of work: "Završi fazu" asks which of them a stage was for. */
  kinds: NamedJobKind[];
  labInstruction: string | null;
  stages: ProductionStage[];
  history: ProductionEvent[];
}

export interface AssignmentItem {
  id: string;
  kind: AssignmentKind;
  stageName: string;
  /** Who had the stage before; for a handover, who handed it over. */
  fromName: string | null;
  toName: string | null;
  /** Who made the change. */
  byName: string | null;
  reason: string | null;
  createdAt: string;
}

export interface NotePhrase {
  id: string;
  body: string;
  isActive: boolean;
}

export interface ActivityItem {
  stageId: string;
  jobNumber: string;
  /** The patient of the job, for the entry's title. Null where there is no name. */
  patientName: string | null;
  stageName: string;
  completedAt: string;
  note: string | null;
  /** What the person recorded on the stage: material, LOT, quantity and unit. */
  materials: ActivityMaterial[];
}

export interface ActivityMaterial {
  material: string;
  lot: string;
  quantity: number;
  unit: string;
}

/** The materials of an activity entry, as the function returns them. */
function activityMaterials(value: Json): ActivityMaterial[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
    const { material, lot, quantity, unit } = item;
    return typeof material === "string" &&
      typeof lot === "string" &&
      typeof quantity === "number" &&
      typeof unit === "string"
      ? [{ material, lot, quantity, unit }]
      : [];
  });
}

export const PRODUCTION_LIST_LIMIT = 200;

/** A stage in one of these states is the one stage of its job that is anybody's turn. */
const ACTIVE_STAGE_STATUSES = [
  "available",
  "in_progress",
  "awaiting_owner",
  "awaiting_dentist",
  "paused",
] as const satisfies StageStatus[];

function byText(a: string, b: string): number {
  return a.localeCompare(b, "hr", { sensitivity: "base" });
}

/**
 * The laboratory's people by name: the owner and every employee, also former ones. Asked
 * once per request, however many parts of a page need it.
 */
export const listStaff = cache(async (): Promise<StaffMember[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("production_staff");
  if (error) throw new Error(`Could not load the staff names: ${error.message}`);

  return data
    .filter(
      (row): row is typeof row & { role: "owner" | "employee" } =>
        row.role === "owner" || row.role === "employee",
    )
    .map((row) => ({ id: row.id, name: row.full_name, role: row.role, isActive: row.is_active }))
    .sort((a, b) => byText(a.name, b.name));
});

/** Who a stage can be given to: employees whose account is in use (D21). */
export function assignableStaff(staff: StaffMember[], exceptId?: string | null): StaffMember[] {
  return staff.filter(
    (person) => person.role === "employee" && person.isActive && person.id !== exceptId,
  );
}

function nameMap(staff: StaffMember[]): Map<string, string> {
  return new Map(staff.map((person) => [person.id, person.name]));
}

/** Which jobs a list holds. */
export type ProductionView =
  /** "Moji poslovi": the current stage is this person's. */
  | { kind: "mine"; userId: string }
  /** "Dostupni": the current stage waits for somebody to take it. */
  | { kind: "available" }
  /** "Svi poslovi": every job in production. */
  | { kind: "all" }
  /** "Kalendar": every job in production that is due between two days. */
  | { kind: "due"; from: string; to: string };

// The same columns twice: with `!inner` a job is listed only if it has a stage that passes
// the filter, without it every job is listed and only its stages are filtered.
const JOB_WITH_MATCHING_STAGE = `id, number, status, priority, deadline,
  kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name)),
  stages:job_stages!inner(id, name, kind, status, assignee_id)` as const;
const JOB_WITH_CURRENT_STAGE = `id, number, status, priority, deadline,
  kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name)),
  stages:job_stages(id, name, kind, status, assignee_id)` as const;

/**
 * Jobs in production with the stage that is on turn, in the default order (SRS 14.3):
 * urgent first, then the nearest deadline, jobs without a deadline last.
 *
 * The database chooses the jobs of a view, so "Moji poslovi" is complete however many jobs
 * the laboratory has in work: it is never a slice of a longer list.
 */
export async function listProductionJobs(view: ProductionView): Promise<ProductionJobs> {
  const supabase = await createClient();

  const jobsOfView = () => {
    if (view.kind === "all" || view.kind === "due") {
      const every = supabase
        .from("jobs")
        .select(JOB_WITH_CURRENT_STAGE, { count: "exact" })
        .in("stages.status", ACTIVE_STAGE_STATUSES);
      return view.kind === "due"
        ? every.gte("deadline", view.from).lte("deadline", view.to)
        : every;
    }
    const matching = supabase.from("jobs").select(JOB_WITH_MATCHING_STAGE, { count: "exact" });
    return view.kind === "mine"
      ? matching
          .eq("stages.assignee_id", view.userId)
          .in("stages.status", ["in_progress", "paused"])
      : matching.eq("stages.status", "available");
  };

  const [jobs, staff] = await Promise.all([
    jobsOfView()
      .in("status", ["started", "correction"])
      .is("archived_at", null)
      .is("closed_at", null)
      .order("priority", { ascending: false })
      .order("deadline", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(PRODUCTION_LIST_LIMIT),
    listStaff(),
  ]);
  if (jobs.error) throw new Error(`Could not load jobs: ${jobs.error.message}`);

  const ids = jobs.data.map((job) => job.id);
  const [names, patients] = await Promise.all([
    supabase.rpc("job_names", { p_job_ids: ids }),
    patientNamesOf(ids),
  ]);
  if (names.error) throw new Error(`Could not load clinic names: ${names.error.message}`);

  const people = nameMap(staff);
  const namesOf = new Map(names.data.map((row) => [row.job_id, row]));

  return {
    total: jobs.count ?? jobs.data.length,
    jobs: jobs.data.map((job) => {
      // At most one stage of a job is on turn (the database allows no second one).
      const stage = job.stages[0];
      const jobNames = namesOf.get(job.id);
      return {
        id: job.id,
        number: job.number,
        patientName: patients.get(job.id) ?? null,
        status: job.status,
        priority: job.priority,
        deadline: job.deadline,
        workTypeName: workLabel(kindsOf(job.kinds)),
        clinicName: jobNames?.clinic_name ?? null,
        dentistName: jobNames?.dentist_name ?? null,
        stage: stage
          ? {
              id: stage.id,
              name: stage.name,
              kind: stage.kind,
              status: stage.status,
              assigneeId: stage.assignee_id,
              assigneeName: stage.assignee_id ? (people.get(stage.assignee_id) ?? null) : null,
            }
          : null,
      };
    }),
  };
}

/** How many stages wait for somebody to take them. */
export async function countAvailableStages(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("job_stages")
    .select("id", { count: "exact", head: true })
    .eq("status", "available");
  if (error) throw new Error(`Could not count the free stages: ${error.message}`);
  return count ?? 0;
}

/**
 * A job in production as an employee sees it (D1): the work, the owner's instruction, the
 * stages with their notes, and the history. Null when the job is not in production any
 * more, or never was visible.
 */
export async function getProductionJob(id: string): Promise<ProductionJobDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();

  const [job, instruction, stages, events, names, staff, patients] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        `id, number, status, priority, deadline, description,
         kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name))`,
      )
      .eq("id", id)
      .in("status", ["started", "correction"])
      .is("archived_at", null)
      .is("closed_at", null)
      .maybeSingle(),
    supabase.from("job_lab_instructions").select("instruction").eq("job_id", id).maybeSingle(),
    supabase
      .from("job_stages")
      .select(
        `id, round, sequence, name, description, kind, status, assignee_id, completed_at,
         completed_by, note, work_type_id`,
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
    supabase.rpc("job_names", { p_job_ids: [id] }),
    listStaff(),
    patientNamesOf([id]),
  ]);
  if (job.error) throw new Error(`Could not load the job: ${job.error.message}`);
  if (instruction.error) {
    throw new Error(`Could not load the lab instruction: ${instruction.error.message}`);
  }
  if (stages.error) throw new Error(`Could not load stages: ${stages.error.message}`);
  if (events.error) throw new Error(`Could not load the history: ${events.error.message}`);
  if (names.error) throw new Error(`Could not load clinic names: ${names.error.message}`);
  if (!job.data) return null;

  const people = nameMap(staff);
  const nameOf = (personId: string | null) => (personId ? (people.get(personId) ?? null) : null);
  const jobNames = names.data[0];
  const kinds = kindsOf(job.data.kinds);
  // A stage names its kind only where the job has several to tell apart.
  const kindName = (kindId: string | null) =>
    kindId && kinds.length > 1
      ? (kinds.find((kind) => kind.workTypeId === kindId)?.name ?? null)
      : null;

  return {
    id: job.data.id,
    number: job.data.number,
    patientName: patients.get(id) ?? null,
    status: job.data.status,
    priority: job.data.priority,
    deadline: job.data.deadline,
    description: job.data.description,
    kinds,
    workTypeName: workLabel(kinds),
    clinicName: jobNames?.clinic_name ?? null,
    dentistName: jobNames?.dentist_name ?? null,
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
      assigneeName: nameOf(stage.assignee_id),
      completedAt: stage.completed_at,
      completedByName: nameOf(stage.completed_by),
      note: stage.note,
      workTypeName: kindName(stage.work_type_id),
    })),
    history: events.data.map((event) => ({
      id: event.id,
      type: event.type,
      details: event.details,
      actorName: nameOf(event.actor_id),
      createdAt: event.created_at,
    })),
  };
}

/** The stage that is on turn, if any. */
export function currentStageOf<Stage extends { status: StageStatus }>(
  stages: Stage[],
): Stage | null {
  return (
    stages.find((stage) =>
      (ACTIVE_STAGE_STATUSES as readonly StageStatus[]).includes(stage.status),
    ) ?? null
  );
}

/** The stage that opens when the current one is completed: the first that has not started. */
export function nextStageOf<Stage extends { status: StageStatus; round: number; sequence: number }>(
  stages: Stage[],
): Stage | null {
  return (
    stages
      .filter((stage) => stage.status === "pending")
      .sort((a, b) => a.round - b.round || a.sequence - b.sequence)[0] ?? null
  );
}

/**
 * Who had the stages of a job, from whom, when and why (SRS 7.5), newest first. For the
 * owner, and for employees while the job is in production.
 */
export async function listStageAssignments(jobId: string): Promise<AssignmentItem[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const [assignments, staff] = await Promise.all([
    supabase
      .from("stage_assignments")
      .select(
        `id, kind, from_profile_id, to_profile_id, reason, created_at, created_by,
         stage:job_stages!stage_assignments_stage_id_fkey(name)`,
      )
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .order("id"),
    listStaff(),
  ]);
  if (assignments.error) {
    throw new Error(`Could not load the assignment history: ${assignments.error.message}`);
  }

  const people = nameMap(staff);
  const nameOf = (personId: string | null) => (personId ? (people.get(personId) ?? null) : null);

  return assignments.data.map((row) => ({
    id: row.id,
    kind: row.kind,
    stageName: row.stage.name,
    fromName: nameOf(row.from_profile_id),
    toName: nameOf(row.to_profile_id),
    byName: nameOf(row.created_by),
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

/** The owner's list of quick phrases, the ones in use first. */
export async function listPhrases(): Promise<NotePhrase[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("note_phrases").select("id, body, is_active");
  if (error) throw new Error(`Could not load the quick phrases: ${error.message}`);

  return data
    .map((row) => ({ id: row.id, body: row.body, isActive: row.is_active }))
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || byText(a.body, b.body));
}

/** The phrases offered beside a production note. */
export async function listActivePhrases(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("note_phrases").select("body").eq("is_active", true);
  if (error) throw new Error(`Could not load the quick phrases: ${error.message}`);

  return data.map((row) => row.body).sort(byText);
}

/**
 * "Moja aktivnost" (D7): the stages the person completed, with their own note and their
 * own materials. Also of
 * jobs that are finished, which is why it comes from a function and does not open the job.
 */
export async function listMyActivity(limit = 50): Promise<ActivityItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_activity", { p_limit: limit });
  if (error) throw new Error(`Could not load the activity: ${error.message}`);
  // The patient of each job: of those in production, and of those this person worked on.
  const patients = await patientNamesByNumber(data.map((row) => row.job_number));

  return data.map((row) => ({
    stageId: row.stage_id,
    jobNumber: row.job_number,
    patientName: patients.get(row.job_number) ?? null,
    stageName: row.stage_name,
    completedAt: row.completed_at,
    note: row.note,
    materials: activityMaterials(row.materials),
  }));
}
