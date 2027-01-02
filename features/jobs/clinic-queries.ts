import "server-only";

import { isUuid } from "@/features/clinics/queries";
import type { DeliveryMethod, DeliveryStatus } from "@/features/delivery/labels";
import { clinicDeliveryStatuses, getClinicDelivery } from "@/features/delivery/queries";
import { kindsOf, workLabel, type NamedJobKind } from "@/features/work-types/job-kinds";
import type { Json } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { embeddedPatientName, type JobClosedReason, type JobStatus } from "./labels";

// Jobs as a dentist sees them (SRS 8.4). Every query runs as the signed-in dentist, so Row
// Level Security gives the jobs of the dentist's own clinic and nothing else (D4).
//
// Left out on purpose: the priority (the laboratory's own ordering), the stages and who
// works on them (D5: only the name of the current stage), and the laboratory's instruction
// for its employees, which a dentist cannot read at all.

export interface ClinicJobListItem {
  id: string;
  number: string;
  status: JobStatus;
  closedReason: JobClosedReason | null;
  needsInfo: boolean;
  workTypeName: string;
  /**
   * The laboratory that makes it. A clinic can work with several, and each numbers its
   * jobs by itself, so two jobs of one clinic can carry the same number.
   */
  laboratoryId: string;
  laboratoryName: string;
  dentistName: string;
  /**
   * The patient of the job, which the clinic's own people read (the owner, 2027-01-01:
   * the doctor's list names the laboratory and the patient). Null for a partner
   * laboratory's job without one.
   */
  patientName: string | null;
  /** Sent by, or registered for, the dentist who is signed in. */
  isMine: boolean;
  receivedDate: string;
  requestedDate: string | null;
  expectedDate: string | null;
  currentStageName: string | null;
  /** The laboratory sent a prototype and waits for the dentist's answer. */
  awaitingApproval: boolean;
  /** Where the delivery of the job stands; null while it has no delivery record. */
  deliveryStatus: DeliveryStatus | null;
}

/** A job on the doctor's list. */
export interface ListedClinicJob extends ClinicJobListItem {
  /**
   * Nothing is left to invoice or pay: every part of the job is on an invoice that stands
   * or paid in full (a free laboratory's job: it is delivered). Such a job is under
   * "Završeni poslovi" (the owner, 2027-01-02).
   */
  settled: boolean;
}

export interface ClinicHistoryItem {
  id: string;
  type: string;
  details: Json;
  /** Null for anything the laboratory did: its people are never named to a clinic (D5). */
  actorName: string | null;
  createdAt: string;
}

export interface ClinicJobDetail extends ClinicJobListItem {
  description: string | null;
  /** The kinds of work that were asked for, in their order, each with its quantity. */
  kinds: NamedJobKind[];
  isArchived: boolean;
  patientName: string | null;
  patientReference: string | null;
  caseDescription: string | null;
  deliveryMethod: DeliveryMethod | null;
  deliveredAt: string | null;
  history: ClinicHistoryItem[];
}

export const CLINIC_JOB_LIST_LIMIT = 200;

/** The jobs of the clinic whose prototype waits for a dentist's answer. */
async function jobsAwaitingApproval(jobId?: string): Promise<Set<string>> {
  const supabase = await createClient();
  let query = supabase.from("prototype_reviews").select("job_id").eq("result", "pending");
  if (jobId) query = query.eq("job_id", jobId);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load the approvals: ${error.message}`);
  return new Set(data.map((review) => review.job_id));
}

/** The jobs of the clinic that are not archived, the newest first. */
export async function listClinicJobs(userId: string): Promise<ListedClinicJob[]> {
  const supabase = await createClient();
  const [awaiting, settled, { data, error }] = await Promise.all([
    jobsAwaitingApproval(),
    supabase.rpc("clinic_settled_jobs"),
    supabase
      .from("jobs")
      .select(
        `id, number, status, closed_reason, needs_info, received_date, requested_date,
         expected_date, current_stage_name, laboratory_id,
         patient:job_patient_data!job_patient_data_job_id_fkey(patient_name),
         laboratory:laboratories!jobs_laboratory_id_fkey(name),
         dentist:dentists!jobs_dentist_in_clinic(full_name, profile_id),
         kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name))`,
      )
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(CLINIC_JOB_LIST_LIMIT),
  ]);
  if (error) throw new Error(`Could not load the clinic's jobs: ${error.message}`);
  if (settled.error) throw new Error("Could not load the settled jobs of the clinic");
  const settledJobs = new Set(settled.data);
  // Only a finished job has a delivery worth showing.
  const deliveries = await clinicDeliveryStatuses(
    data.filter((job) => job.status === "done").map((job) => job.id),
  );

  return data.map((job) => ({
    id: job.id,
    number: job.number,
    status: job.status,
    closedReason: job.closed_reason,
    needsInfo: job.needs_info,
    workTypeName: workLabel(kindsOf(job.kinds)),
    laboratoryId: job.laboratory_id,
    laboratoryName: job.laboratory.name,
    dentistName: job.dentist.full_name,
    patientName: embeddedPatientName(job.patient),
    isMine: job.dentist.profile_id === userId,
    receivedDate: job.received_date,
    requestedDate: job.requested_date,
    expectedDate: job.expected_date,
    currentStageName: job.current_stage_name,
    awaitingApproval: awaiting.has(job.id),
    deliveryStatus: deliveries.get(job.id) ?? null,
    settled: settledJobs.has(job.id),
  }));
}

/** One job of the clinic. Null when it does not exist or belongs to another clinic. */
export async function getClinicJob(id: string, userId: string): Promise<ClinicJobDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();

  const [job, patient, history, awaiting, delivery] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        `id, number, status, closed_reason, needs_info, description, received_date,
         requested_date, expected_date, current_stage_name, archived_at,
         laboratory_id, laboratory:laboratories!jobs_laboratory_id_fkey(name),
         dentist:dentists!jobs_dentist_in_clinic(full_name, profile_id),
         kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name))`,
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("job_patient_data")
      .select("patient_name, patient_reference, case_description")
      .eq("job_id", id)
      .maybeSingle(),
    // Not the history table itself, which a dentist cannot read: a function that returns
    // the entries meant for the clinic, without the names of laboratory staff.
    supabase.rpc("job_history_for_dentist", { p_job_id: id }),
    jobsAwaitingApproval(id),
    getClinicDelivery(id),
  ]);
  if (job.error) throw new Error(`Could not load the job: ${job.error.message}`);
  if (patient.error) throw new Error(`Could not load patient data: ${patient.error.message}`);
  if (history.error) throw new Error(`Could not load the history: ${history.error.message}`);
  if (!job.data) return null;

  const data = job.data;
  const kinds = kindsOf(data.kinds);
  return {
    id: data.id,
    number: data.number,
    status: data.status,
    closedReason: data.closed_reason,
    needsInfo: data.needs_info,
    kinds,
    workTypeName: workLabel(kinds),
    laboratoryId: data.laboratory_id,
    laboratoryName: data.laboratory.name,
    dentistName: data.dentist.full_name,
    isMine: data.dentist.profile_id === userId,
    receivedDate: data.received_date,
    requestedDate: data.requested_date,
    expectedDate: data.expected_date,
    currentStageName: data.current_stage_name,
    awaitingApproval: awaiting.has(data.id),
    deliveryStatus: delivery?.status ?? null,
    deliveryMethod: delivery?.method ?? null,
    deliveredAt: delivery?.deliveredAt ?? null,
    description: data.description,
    isArchived: data.archived_at !== null,
    patientName: patient.data?.patient_name ?? null,
    patientReference: patient.data?.patient_reference ?? null,
    caseDescription: patient.data?.case_description ?? null,
    history: history.data.map((entry) => ({
      id: entry.id,
      type: entry.type,
      details: entry.details,
      actorName: entry.by_laboratory ? null : entry.actor_name,
      createdAt: entry.created_at,
    })),
  };
}

/**
 * The price a free laboratory typed on the clinic's own job; null for every other job.
 * A full laboratory's prices are on the clinic's page of what it owes, with what was
 * paid: a free one records no payments, so its price is said beside the job instead.
 */
export async function getClinicJobPrice(jobId: string): Promise<number | null> {
  if (!isUuid(jobId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("clinic_job_price", { p_job_id: jobId });
  if (error) throw new Error("Could not read the price of the job");
  return data;
}
