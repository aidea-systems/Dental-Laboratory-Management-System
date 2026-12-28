import "server-only";

import { isUuid } from "@/features/clinics/queries";
import type { Option } from "@/features/jobs/queries";
import { byName } from "@/features/work-types/queries";
import type { Enums } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

// Every query runs as the signed-in user, so Row Level Security decides what comes back.
// An employee or the accountant asking for any of this gets nothing.

export type InquiryMessageKind = Enums<"inquiry_message_kind">;

export interface InquiryListItem {
  id: string;
  number: string;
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
  work_type:work_types!jobs_work_type_id_fkey(name)`;

interface ListRow {
  id: string;
  number: string;
  received_date: string;
  requested_date: string | null;
  needs_info: boolean;
  closed_at: string | null;
  clinic: { name: string };
  dentist: { full_name: string };
  work_type: { name: string };
}

function toListItem(row: ListRow): InquiryListItem {
  return {
    id: row.id,
    number: row.number,
    clinicName: row.clinic.name,
    dentistName: row.dentist.full_name,
    workTypeName: row.work_type.name,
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

/**
 * The kinds of work a dentist can ask for: the active ones, plus the one an inquiry
 * already has even if it was switched off in the meantime.
 */
export async function listWorkTypeOptions(currentId?: string): Promise<Option[]> {
  const supabase = await createClient();
  const query = supabase.from("work_types").select("id, name");
  const { data, error } = await (currentId && isUuid(currentId)
    ? query.or(`is_active.eq.true,id.eq.${currentId}`)
    : query.eq("is_active", true));
  if (error) throw new Error(`Could not load work types: ${error.message}`);
  return data.sort(byName);
}
