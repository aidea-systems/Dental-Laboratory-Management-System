import "server-only";

import { cache } from "react";
import { isUuid } from "@/features/clinics/queries";
import { patientNamesOf } from "@/features/jobs/patient-names";
import { listStaff } from "@/features/production/queries";
import { createClient } from "@/lib/supabase/server";

// The two threads of a job (SRS 10) are two tables, and they are read by two functions
// here that never meet: the external thread (the laboratory's owner and the clinic's
// dentists) and the internal one (the owner and the employees). Every query runs as the
// signed-in person, so Row Level Security decides what comes back: an employee asking for
// the external thread gets nothing, and so does a dentist asking for the internal one.

export interface ThreadComment {
  id: string;
  body: string;
  /**
   * Who wrote it. Null when the reader is not told: to a dentist the laboratory has no
   * names (D5), and an employee does not know the names of dentists.
   */
  authorName: string | null;
  /** External thread only: written by the laboratory, not by the clinic. */
  fromLaboratory: boolean;
  /** Written by the person who is reading. */
  mine: boolean;
  /** Written by somebody else after the reader last opened the thread. */
  unread: boolean;
  createdAt: string;
}

export interface Thread {
  comments: ThreadComment[];
  unreadCount: number;
  /** The newest message, so the page knows when there is something new to mark as read. */
  lastSeq: number;
}

export interface Conversation {
  jobId: string;
  jobNumber: string;
  /** What the job is called on screen. Null for a job without a patient's name. */
  patientName: string | null;
  lastBody: string;
  lastFromLaboratory: boolean;
  lastAt: string;
  unreadCount: number;
}

export interface InternalFile {
  id: string;
  name: string;
  sizeBytes: number;
  uploaderName: string | null;
  uploadedAt: string;
}

const EMPTY_THREAD: Thread = { comments: [], unreadCount: 0, lastSeq: 0 };

/** Up to which message the signed-in person has read a thread of a job. */
async function lastReadSeq(
  jobId: string,
  userId: string,
  channel: "external" | "internal",
): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("comment_reads")
    .select("last_seq")
    .eq("job_id", jobId)
    .eq("profile_id", userId)
    .eq("channel", channel)
    .maybeSingle();
  if (error) throw new Error(`Could not load the read mark: ${error.message}`);
  return data?.last_seq ?? 0;
}

/**
 * The messages between the laboratory and the clinic about one job, oldest first. `viewer`
 * decides whose names are looked up: the owner reads every profile, a dentist only the
 * dentists of the own clinic, so the laboratory's people stay unnamed to a dentist.
 */
export const getExternalThread = cache(
  async (jobId: string, viewer: "owner" | "dentist", userId: string): Promise<Thread> => {
    if (!isUuid(jobId)) return EMPTY_THREAD;
    const supabase = await createClient();
    const [comments, readSeq] = await Promise.all([
      supabase
        .from("external_comments")
        .select("id, seq, body, from_laboratory, author_id, created_at")
        .eq("job_id", jobId)
        .order("seq"),
      lastReadSeq(jobId, userId, "external"),
    ]);
    if (comments.error) throw new Error(`Could not load the messages: ${comments.error.message}`);

    const authorIds = [
      ...new Set(
        comments.data
          .filter((comment) => viewer === "owner" || !comment.from_laboratory)
          .map((comment) => comment.author_id),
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

    const list = comments.data.map((comment) => ({
      id: comment.id,
      body: comment.body,
      authorName: names.get(comment.author_id) ?? null,
      fromLaboratory: comment.from_laboratory,
      mine: comment.author_id === userId,
      unread: comment.author_id !== userId && comment.seq > readSeq,
      createdAt: comment.created_at,
    }));
    return {
      comments: list,
      unreadCount: list.filter((comment) => comment.unread).length,
      lastSeq: comments.data.at(-1)?.seq ?? 0,
    };
  },
);

/**
 * The notes inside the laboratory about one job, oldest first: for the owner, and for an
 * employee while the job is in production. Names come from `production_staff()`, which
 * both may call.
 */
export const getInternalThread = cache(async (jobId: string, userId: string): Promise<Thread> => {
  if (!isUuid(jobId)) return EMPTY_THREAD;
  const supabase = await createClient();
  const [comments, readSeq, staff] = await Promise.all([
    supabase
      .from("internal_comments")
      .select("id, seq, body, author_id, created_at")
      .eq("job_id", jobId)
      .order("seq"),
    lastReadSeq(jobId, userId, "internal"),
    listStaff(),
  ]);
  if (comments.error) throw new Error(`Could not load the notes: ${comments.error.message}`);

  const names = new Map(staff.map((person) => [person.id, person.name]));
  const list = comments.data.map((comment) => ({
    id: comment.id,
    body: comment.body,
    authorName: names.get(comment.author_id) ?? null,
    fromLaboratory: true,
    mine: comment.author_id === userId,
    unread: comment.author_id !== userId && comment.seq > readSeq,
    createdAt: comment.created_at,
  }));
  return {
    comments: list,
    unreadCount: list.filter((comment) => comment.unread).length,
    lastSeq: comments.data.at(-1)?.seq ?? 0,
  };
});

/**
 * "Poruke" of a dentist: every job of the clinic that has messages, the one with the
 * newest message first, with how many the dentist has not read.
 */
export async function listConversations(): Promise<Conversation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("external_conversations");
  if (error) throw new Error(`Could not load the conversations: ${error.message}`);
  const patients = await patientNamesOf(data.map((row) => row.job_id));

  return data.map((row) => ({
    jobId: row.job_id,
    jobNumber: row.job_number,
    patientName: patients.get(row.job_id) ?? null,
    lastBody: row.last_body,
    lastFromLaboratory: row.last_from_laboratory,
    lastAt: row.last_at,
    unreadCount: Number(row.unread_count),
  }));
}

/** The laboratory's own files of a job that have arrived, oldest first. */
export const listInternalFiles = cache(async (jobId: string): Promise<InternalFile[]> => {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const [files, staff] = await Promise.all([
    supabase
      .from("internal_files")
      .select("id, original_name, size_bytes, uploaded_by, completed_at, created_at")
      .eq("job_id", jobId)
      .eq("status", "ready")
      .order("created_at"),
    listStaff(),
  ]);
  if (files.error) throw new Error(`Could not load the internal files: ${files.error.message}`);

  const names = new Map(staff.map((person) => [person.id, person.name]));
  return files.data.map((file) => ({
    id: file.id,
    name: file.original_name,
    sizeBytes: file.size_bytes,
    uploaderName: names.get(file.uploaded_by) ?? null,
    uploadedAt: file.completed_at ?? file.created_at,
  }));
});
