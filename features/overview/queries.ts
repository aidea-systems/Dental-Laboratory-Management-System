import "server-only";

import type { DeliveryMethod, DeliveryStatus } from "@/features/delivery/labels";
import {
  embeddedPatientName,
  type JobClosedReason,
  type JobPriority,
  type JobStatus,
  type StageStatus,
} from "@/features/jobs/labels";
import { listStaff } from "@/features/production/queries";
import { todayInZagreb } from "@/lib/format";
import type { Database, Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { PAGE_SIZE, scopeOf, statusesOf, type JobFilters } from "./filters";

// The owner's lists, boards, calendar and dashboard (SRS 16, 17, 21). All of them read
// through two database functions, `owner_jobs` and `owner_dashboard`, which check that the
// caller is the owner. No amount of money comes back from either (BUILD_PHASES 3.4).

export interface OwnerJob {
  id: string;
  number: string;
  /** What the job is called on screen. Null for a job without a patient's name. */
  patientName: string | null;
  status: JobStatus;
  priority: JobPriority;
  deadline: string | null;
  receivedDate: string;
  completedAt: string | null;
  archivedAt: string | null;
  closedReason: JobClosedReason | null;
  currentStageName: string | null;
  /** D22: the stage's name without case, extra spaces and marks; "" without a stage. */
  stageKey: string;
  stageStatus: StageStatus | null;
  stageSequence: number | null;
  assigneeId: string | null;
  assigneeName: string | null;
  clinicName: string;
  dentistName: string;
  workTypeName: string;
  deliveryStatus: DeliveryStatus | null;
  deliveryMethod: DeliveryMethod | null;
}

export interface OwnerJobList {
  jobs: OwnerJob[];
  /** How many jobs match, on all pages together. */
  total: number;
}

type ListArgs = Database["public"]["Functions"]["owner_jobs"]["Args"];
type ListRow = Database["public"]["Functions"]["owner_jobs"]["Returns"][number];

/** The generated types call every returned column present; many can be empty. */
function orNull<Value>(value: Value): Value | null {
  return value ?? null;
}

function toJob(row: ListRow): OwnerJob {
  return {
    id: row.id,
    number: row.number,
    patientName: orNull(row.patient_name),
    status: row.status,
    priority: row.priority,
    deadline: orNull(row.deadline),
    receivedDate: row.received_date,
    completedAt: orNull(row.completed_at),
    archivedAt: orNull(row.archived_at),
    closedReason: orNull(row.closed_reason),
    currentStageName: orNull(row.current_stage_name),
    stageKey: row.stage_key ?? "",
    stageStatus: orNull(row.stage_status),
    stageSequence: orNull(row.stage_sequence),
    assigneeId: orNull(row.assignee_id),
    assigneeName: orNull(row.assignee_name),
    clinicName: row.clinic_name,
    dentistName: row.dentist_name,
    workTypeName: row.work_type_name,
    deliveryStatus: orNull(row.delivery_status),
    deliveryMethod: orNull(row.delivery_method),
  };
}

async function ownerJobs(args: ListArgs): Promise<OwnerJobList> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("owner_jobs", args);
  if (error) throw new Error(`Could not load the jobs: ${error.message}`);
  return { jobs: data.map(toJob), total: data[0]?.total ?? 0 };
}

/** The first day of the month of a day such as "2026-12-27". */
function firstOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/**
 * One page of the table (SRS 17) or of the archive, with the filters, the search and the
 * order of the address. The default order is priority, then the nearest deadline (14.3).
 */
export async function listOwnerJobs(
  filters: JobFilters,
  base: "active" | "archived",
): Promise<OwnerJobList> {
  return ownerJobs({
    p_scope: scopeOf(filters, base),
    p_query: filters.query || undefined,
    p_statuses: statusesOf(filters.status) ?? undefined,
    p_clinic_id: filters.clinicId ?? undefined,
    p_work_type_id: filters.workTypeId ?? undefined,
    p_assignee_id: filters.assigneeId ?? undefined,
    p_priority: filters.priority ?? undefined,
    p_due: filters.due ?? undefined,
    p_stage_key: filters.stageKey ?? undefined,
    p_delivery: filters.delivery ?? undefined,
    p_completed_from: filters.completedThisMonth ? firstOfMonth(todayInZagreb()) : undefined,
    p_sort: filters.sort,
    p_descending: filters.descending,
    p_limit: PAGE_SIZE,
    p_offset: (filters.page - 1) * PAGE_SIZE,
  });
}

/** How many cards a column of the status board shows before "Prikaži sve". */
export const BOARD_COLUMN_LIMIT = 30;

/** One column of the status board (SRS 17): open jobs of one status, in the default order. */
export async function listBoardColumn(status: JobStatus): Promise<OwnerJobList> {
  return ownerJobs({ p_scope: "open", p_statuses: [status], p_limit: BOARD_COLUMN_LIMIT });
}

/** The most jobs the phase board and one month of the calendar show. */
export const OVERVIEW_LIMIT = 500;

/** Every job in production, for the phase board (D22). */
export async function listJobsInProduction(): Promise<OwnerJobList> {
  return ownerJobs({
    p_scope: "active",
    p_statuses: ["started", "correction"],
    p_limit: OVERVIEW_LIMIT,
  });
}

/** The jobs whose deadline is between two days, for the calendar; the nearest first. */
export async function listJobsDue(from: string, to: string): Promise<OwnerJobList> {
  return ownerJobs({
    p_scope: "active",
    p_deadline_from: from,
    p_deadline_to: to,
    p_sort: "deadline",
    p_limit: OVERVIEW_LIMIT,
  });
}

export interface StageCount {
  key: string;
  name: string;
  count: number;
}

export interface PersonLoad {
  id: string;
  name: string;
  count: number;
}

/** SRS 16.1. Counts of jobs only. */
export interface Dashboard {
  active: number;
  inquiries: number;
  completedThisMonth: number;
  overdue: number;
  soon: number;
  corrections: number;
  toDeliver: number;
  unreadConversations: number;
  warningDays: number;
  byStage: StageCount[];
  workload: PersonLoad[];
}

function field(json: Json | undefined, name: string): Json | undefined {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return undefined;
  return json[name];
}

function count(json: Json | undefined, name: string): number {
  const value = field(json, name);
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function label(json: Json | undefined, name: string): string {
  const value = field(json, name);
  return typeof value === "string" ? value : "";
}

function list(json: Json | undefined, name: string): Json[] {
  const value = field(json, name);
  return Array.isArray(value) ? value : [];
}

export async function getDashboard(): Promise<Dashboard> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("owner_dashboard");
  if (error) throw new Error(`Could not load the dashboard: ${error.message}`);

  return {
    active: count(data, "active"),
    inquiries: count(data, "inquiries"),
    completedThisMonth: count(data, "completed_this_month"),
    overdue: count(data, "overdue"),
    soon: count(data, "soon"),
    corrections: count(data, "corrections"),
    toDeliver: count(data, "to_deliver"),
    unreadConversations: count(data, "unread_conversations"),
    warningDays: count(data, "warning_days"),
    byStage: list(data, "by_stage").map((stage) => ({
      key: label(stage, "key"),
      name: label(stage, "name"),
      count: count(stage, "count"),
    })),
    workload: list(data, "workload").map((person) => ({
      id: label(person, "id"),
      name: label(person, "name"),
      count: count(person, "count"),
    })),
  };
}

export interface ActivityEntry {
  id: string;
  jobId: string;
  jobNumber: string;
  patientName: string | null;
  type: string;
  details: Json;
  createdAt: string;
}

/** The newest entries of all jobs' histories: "recent activity" on the dashboard. */
export async function listRecentActivity(limit = 8): Promise<ActivityEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_events")
    .select(
      `id, type, details, created_at,
       job:jobs!job_events_job_id_fkey(
         id, number, patient:job_patient_data!job_patient_data_job_id_fkey(patient_name)
       )`,
    )
    // The dashboard is on a monitor in a shared office (SRS 16.2): that a payment came
    // or a price changed is not shown there. The job's own history has it.
    .not("type", "like", "finance.%")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error) throw new Error(`Could not load the recent activity: ${error.message}`);

  return data.map((entry) => ({
    id: entry.id,
    jobId: entry.job.id,
    jobNumber: entry.job.number,
    patientName: embeddedPatientName(entry.job.patient),
    type: entry.type,
    details: entry.details,
    createdAt: entry.created_at,
  }));
}

export interface FilterOption {
  id: string;
  name: string;
}

export interface FilterOptions {
  clinics: FilterOption[];
  workTypes: FilterOption[];
  employees: FilterOption[];
}

/** What the filters of the table offer: every clinic, type of work and employee by name. */
export async function listFilterOptions(): Promise<FilterOptions> {
  const supabase = await createClient();
  const [clinics, workTypes, staff] = await Promise.all([
    supabase.from("clinics").select("id, name").order("name"),
    supabase.from("work_types").select("id, name").order("name"),
    listStaff(),
  ]);
  if (clinics.error) throw new Error(`Could not load clinics: ${clinics.error.message}`);
  if (workTypes.error) throw new Error(`Could not load work types: ${workTypes.error.message}`);

  return {
    clinics: clinics.data,
    workTypes: workTypes.data,
    employees: staff
      .filter((person) => person.isActive)
      .map((person) => ({ id: person.id, name: person.name })),
  };
}

/** How many days before a deadline the owner is warned (SRS 15.4); 2 unless changed. */
export async function getWarningDays(): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settings")
    .select("value")
    .eq("key", "deadline_warning_days")
    .maybeSingle();
  if (error) throw new Error(`Could not load the settings: ${error.message}`);
  return typeof data?.value === "number" ? data.value : 2;
}
