import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { embeddedPatientName } from "@/features/jobs/labels";
import type { Option } from "@/features/jobs/queries";
import { kindsOf, workLabel, type KindRecord } from "@/features/work-types/job-kinds";
import { byName } from "@/features/work-types/queries";
import type { Enums } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

// Every query runs as the signed-in user, so Row Level Security decides what comes back.
// An employee or the accountant asking for any of this gets nothing.

export type InquiryMessageKind = Enums<"inquiry_message_kind">;

export interface InquiryListItem {
  id: string;
  number: string;
  /** What the inquiry is called on screen. Null for one without a patient's name. */
  patientName: string | null;
  clinicName: string;
  dentistName: string;
  workTypeName: string;
  receivedDate: string;
  requestedDate: string | null;
  /** The laboratory asked for more information and the clinic has not answered yet. */
  needsInfo: boolean;
  /** When the inquiry was rejected; null while it is open. */
  closedAt: string | null;
}

export interface InquiryMessage {
  id: string;
  kind: InquiryMessageKind;
  body: string;
  /** A question or a rejection comes from the laboratory, an answer from the clinic. */
  fromLaboratory: boolean;
  /**
   * For the owner: who wrote it. For a dentist: the colleague who answered, and null for
   * the laboratory, whose people are never named to a clinic (D5).
   */
  authorName: string | null;
  createdAt: string;
}

export const INQUIRY_LIST_LIMIT = 200;

const LIST_COLUMNS = `id, number, received_date, requested_date, needs_info, closed_at,
  clinic:clinics!jobs_clinic_id_fkey(name),
  dentist:dentists!jobs_dentist_in_clinic(full_name),
  kinds:job_work_types(work_type_id, position, quantity, work_type:work_types(name)),
  patient:job_patient_data!job_patient_data_job_id_fkey(patient_name)`;

interface ListRow {
  id: string;
  number: string;
  received_date: string;
  requested_date: string | null;
  needs_info: boolean;
  closed_at: string | null;
  clinic: { name: string };
  dentist: { full_name: string };
  kinds: KindRecord[];
  patient: { patient_name: string | null } | { patient_name: string | null }[] | null;
}

function toListItem(row: ListRow): InquiryListItem {
  return {
    id: row.id,
    number: row.number,
    patientName: embeddedPatientName(row.patient),
    clinicName: row.clinic.name,
    dentistName: row.dentist.full_name,
    workTypeName: workLabel(kindsOf(row.kinds)),
    receivedDate: row.received_date,
    requestedDate: row.requested_date,
    needsInfo: row.needs_info,
    closedAt: row.closed_at,
  };
}

/**
 * Inquiries that wait for a decision, the one that has waited longest first. The ones the
 * laboratory itself is waiting on (an answer from the clinic) come after the rest.
 */
export async function listOpenInquiries(): Promise<InquiryListItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(LIST_COLUMNS)
    .eq("status", "inquiry")
    .is("closed_at", null)
    .is("archived_at", null)
    .order("needs_info", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(INQUIRY_LIST_LIMIT);
  if (error) throw new Error(`Could not load inquiries: ${error.message}`);
  return data.map(toListItem);
}

/** How many inquiries wait for the owner: the ones that are not waiting for the clinic. */
export async function countInquiriesToDecide(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("jobs")
    .select("id", { count: "exact", head: true })
    .eq("status", "inquiry")
    .eq("needs_info", false)
    .is("closed_at", null)
    .is("archived_at", null);
  if (error) throw new Error(`Could not count inquiries: ${error.message}`);
  return count ?? 0;
}

/** The inquiries rejected most recently, newest first. */
export async function listRejectedInquiries(limit = 20): Promise<InquiryListItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(LIST_COLUMNS)
    .eq("status", "inquiry")
    .eq("closed_reason", "rejected")
    .is("archived_at", null)
    .order("closed_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load rejected inquiries: ${error.message}`);
  return data.map(toListItem);
}

/**
 * What the laboratory and the clinic told each other about an inquiry, oldest first.
 * `viewer` decides whose names are looked up: the owner can read every profile, a dentist
 * only the dentists of the own clinic.
 */
export async function listInquiryMessages(
  jobId: string,
  viewer: "owner" | "dentist",
): Promise<InquiryMessage[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("job_inquiry_messages")
    .select("id, kind, body, created_by, created_at")
    .eq("job_id", jobId)
    .order("created_at", { ascending: true })
    .order("id");
  if (error) throw new Error(`Could not load the messages: ${error.message}`);

  const authorIds = [
    ...new Set(
      data
        // To a dentist the laboratory has no names, so there is nothing to look up for it.
        .filter((message) => viewer === "owner" || message.kind === "info_answer")
        .map((message) => message.created_by)
        .filter((id): id is string => id !== null),
    ),
  ];
  const names = new Map<string, string>();
  if (authorIds.length > 0 && viewer === "owner") {
    const people = await supabase.from("profiles").select("id, full_name").in("id", authorIds);
    if (people.error) throw new Error(`Could not load names: ${people.error.message}`);
    for (const person of people.data) names.set(person.id, person.full_name);
  }
  if (authorIds.length > 0 && viewer === "dentist") {
    const colleagues = await supabase
      .from("dentists")
      .select("profile_id, full_name")
      .in("profile_id", authorIds);
    if (colleagues.error) throw new Error(`Could not load names: ${colleagues.error.message}`);
    for (const colleague of colleagues.data) {
      if (colleague.profile_id) names.set(colleague.profile_id, colleague.full_name);
    }
  }

  return data.map((message) => ({
    id: message.id,
    kind: message.kind,
    body: message.body,
    fromLaboratory: message.kind !== "info_answer",
    authorName: message.created_by ? (names.get(message.created_by) ?? null) : null,
    createdAt: message.created_at,
  }));
}

/** The templates an inquiry can be accepted with: active ones that have stages. */
export async function listTemplateOptions(): Promise<(Option & { stageCount: number })[]> {
  const supabase = await createClient();
  const [templates, stages] = await Promise.all([
    supabase.from("production_templates").select("id, name").eq("is_active", true),
    supabase.from("template_stages").select("template_id"),
  ]);
  if (templates.error) throw new Error(`Could not load templates: ${templates.error.message}`);
  if (stages.error) throw new Error(`Could not load template stages: ${stages.error.message}`);

  const stageCounts = new Map<string, number>();
  for (const stage of stages.data) {
    stageCounts.set(stage.template_id, (stageCounts.get(stage.template_id) ?? 0) + 1);
  }
  return templates.data
    .map((template) => ({ ...template, stageCount: stageCounts.get(template.id) ?? 0 }))
    .filter((template) => template.stageCount > 0)
    .sort(byName);
}

/** A kind of work with the laboratory that makes it: an inquiry goes to that laboratory. */
export interface WorkTypeOption extends Option {
  laboratoryId: string;
  laboratoryName: string;
}

/** What "Novi upit" can be made of. */
export interface InquiryOptions {
  /** How many laboratories the clinic works with today; with none, nothing can be sent. */
  laboratoryCount: number;
  workTypes: WorkTypeOption[];
}

/**
 * The kinds of work a dentist can ask for in a new inquiry: the active ones of the
 * laboratories the clinic works with today. (The clinic still reads the names of a
 * laboratory it parted with, for its old jobs; `submit_inquiry` sends that one nothing.)
 */
export async function getInquiryOptions(): Promise<InquiryOptions> {
  const supabase = await createClient();
  const [workTypes, connections] = await Promise.all([
    supabase.from("work_types").select("id, name, laboratory_id").eq("is_active", true),
    supabase
      .from("laboratory_clinics")
      .select("laboratory:laboratories!laboratory_clinics_laboratory_id_fkey(id, name)")
      .is("disconnected_at", null),
  ]);
  if (workTypes.error) throw new Error(`Could not load work types: ${workTypes.error.message}`);
  if (connections.error) throw new Error("Could not load the laboratories of the clinic");

  const laboratories = new Map(
    connections.data.map((row) => [row.laboratory.id, row.laboratory.name]),
  );
  const offered = workTypes.data
    .flatMap((workType) => {
      const laboratoryName = laboratories.get(workType.laboratory_id);
      return laboratoryName === undefined
        ? []
        : [
            {
              id: workType.id,
              name: workType.name,
              laboratoryId: workType.laboratory_id,
              laboratoryName,
            },
          ];
    })
    .sort(byName);
  return { laboratoryCount: laboratories.size, workTypes: offered };
}

/**
 * The kinds of work an open inquiry can be changed to: the active ones of its own
 * laboratory, plus those it has even if one was switched off in the meantime. An
 * inquiry stays at the laboratory it was sent to (`update_inquiry` refuses another's).
 */
export async function listInquiryWorkTypes(
  currentIds: string[],
  laboratoryId: string,
): Promise<Option[]> {
  if (!currentIds.every(isUuid) || !isUuid(laboratoryId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_types")
    .select("id, name")
    .eq("laboratory_id", laboratoryId)
    .or(
      currentIds.length > 0
        ? `is_active.eq.true,id.in.(${currentIds.join(",")})`
        : "is_active.eq.true",
    );
  if (error) throw new Error(`Could not load work types: ${error.message}`);
  return data.sort(byName);
}
