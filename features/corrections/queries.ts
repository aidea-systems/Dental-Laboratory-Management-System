import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { listStaff } from "@/features/production/queries";
import type { Enums } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

// Approvals of prototypes and correction requests (SRS 9), as the owner and as a dentist
// read them. Every query runs as the signed-in person: a dentist gets the rows of the own
// clinic, an employee none. What the owner told the employees about a correction (D3) is
// in a table of its own, which a dentist cannot read at all.

export type DecisionSource = Enums<"decision_source">;
export type ReviewResult = Enums<"review_result">;
export type CorrectionStatus = Enums<"correction_status">;

export interface ReviewItem {
  id: string;
  round: number;
  /** What the laboratory wrote to the dentist with the prototype. */
  note: string | null;
  result: ReviewResult;
  requestedAt: string;
  decidedAt: string | null;
  source: DecisionSource | null;
  /** Whose decision it is. */
  dentistName: string | null;
  /** Owner only: who entered it, when it was not the dentist. */
  enteredByName: string | null;
}

export interface CorrectionItem {
  id: string;
  description: string;
  status: CorrectionStatus;
  source: DecisionSource;
  dentistName: string | null;
  /** Owner only: who entered it, when it was not the dentist. */
  enteredByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  declineReason: string | null;
  /** Owner only: what the employees were told, and the stage the work continued at. */
  instruction: string | null;
  stageName: string | null;
}

export interface CorrectionInstruction {
  id: string;
  stageId: string;
  stageName: string | null;
  instruction: string;
  createdAt: string;
}

type Viewer = "owner" | "dentist";

/** Names of dentists by the id of their record. Both the owner and a dentist may ask. */
async function dentistNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const names = new Map<string, string>();
  if (wanted.length === 0) return names;
  const supabase = await createClient();
  const { data, error } = await supabase.from("dentists").select("id, full_name").in("id", wanted);
  if (error) throw new Error(`Could not load dentist names: ${error.message}`);
  for (const dentist of data) names.set(dentist.id, dentist.full_name);
  return names;
}

/** Names of the laboratory's people, for the owner. A dentist is never given them (D5). */
async function staffNames(viewer: Viewer): Promise<Map<string, string>> {
  if (viewer !== "owner") return new Map();
  return new Map((await listStaff()).map((person) => [person.id, person.name]));
}

/** Every approval round of a job's prototype, the first one first. */
export async function listReviews(jobId: string, viewer: Viewer): Promise<ReviewItem[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("prototype_reviews")
    .select("id, round, note, result, requested_at, decided_at, decided_by, dentist_id, source")
    .eq("job_id", jobId)
    .order("round");
  if (error) throw new Error(`Could not load the approvals: ${error.message}`);

  const [dentists, staff] = await Promise.all([
    dentistNames(data.map((review) => review.dentist_id)),
    staffNames(viewer),
  ]);
  return data.map((review) => ({
    id: review.id,
    round: review.round,
    note: review.note,
    result: review.result,
    requestedAt: review.requested_at,
    decidedAt: review.decided_at,
    source: review.source,
    dentistName: review.dentist_id ? (dentists.get(review.dentist_id) ?? null) : null,
    enteredByName:
      review.source && review.source !== "portal" && review.decided_by
        ? (staff.get(review.decided_by) ?? null)
        : null,
  }));
}

/** Every correction asked for on a job, the first one first. */
export async function listCorrections(jobId: string, viewer: Viewer): Promise<CorrectionItem[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("correction_requests")
    .select(
      `id, description, status, source, dentist_id, requested_by, created_at, resolved_at,
       decline_reason`,
    )
    .eq("job_id", jobId)
    .order("created_at")
    .order("id");
  if (error) throw new Error(`Could not load the corrections: ${error.message}`);

  const [dentists, staff, instructions] = await Promise.all([
    dentistNames(data.map((request) => request.dentist_id)),
    staffNames(viewer),
    viewer === "owner" ? listCorrectionInstructions(jobId) : [],
  ]);
  const instructionOf = new Map(instructions.map((item) => [item.id, item]));

  return data.map((request) => {
    const instruction = instructionOf.get(request.id);
    return {
      id: request.id,
      description: request.description,
      status: request.status,
      source: request.source,
      dentistName: dentists.get(request.dentist_id) ?? null,
      enteredByName: request.source === "portal" ? null : (staff.get(request.requested_by) ?? null),
      createdAt: request.created_at,
      resolvedAt: request.resolved_at,
      declineReason: request.decline_reason,
      instruction: instruction?.instruction ?? null,
      stageName: instruction?.stageName ?? null,
    };
  });
}

/**
 * What the owner told the employees to fix (D3), keyed by the request it answers: for the
 * owner, and for an employee while the job is in production. Newest last.
 */
export async function listCorrectionInstructions(jobId: string): Promise<CorrectionInstruction[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("correction_instructions")
    .select("correction_id, stage_id, instruction, created_at")
    .eq("job_id", jobId)
    .order("created_at")
    .order("correction_id");
  if (error) throw new Error(`Could not load the instructions: ${error.message}`);
  if (data.length === 0) return [];

  const stages = await supabase
    .from("job_stages")
    .select("id, name")
    .in("id", [...new Set(data.map((row) => row.stage_id))]);
  if (stages.error) throw new Error(`Could not load stage names: ${stages.error.message}`);
  const stageName = new Map(stages.data.map((stage) => [stage.id, stage.name]));

  return data.map((row) => ({
    id: row.correction_id,
    stageId: row.stage_id,
    stageName: stageName.get(row.stage_id) ?? null,
    instruction: row.instruction,
    createdAt: row.created_at,
  }));
}
