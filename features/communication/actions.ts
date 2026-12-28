"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { baseName } from "@/features/files/rules";
import type { DownloadLink } from "@/features/files/schemas";
import { requireAnyRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import { commentSchema, type InternalFileInput, type StartedInternalFile } from "./schemas";

// The two threads have two actions each, and neither takes an argument that says which
// thread it writes to: "Pošalji doktoru" can only ever reach the external thread and
// "Pošalji zaposlenicima" only the internal one (BUILD_PHASES Phase 7: never one box with
// a switch). The database functions behind them are separate in the same way.

/** How long a download link works: long enough for the browser to start the download. */
const DOWNLOAD_SECONDS = 60;

/**
 * A message between the laboratory and the clinic: the owner writes to the dentists of the
 * job's clinic, a dentist to the laboratory. Employees cannot call it, and never see it.
 */
export async function sendExternalCommentAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = commentSchema.safeParse({ body: text(formData, "body") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("send_external_comment", {
    p_job_id: jobId,
    p_body: parsed.data.body,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState();
}

/**
 * A note inside the laboratory: the owner and the employees. Dentists cannot call it, and
 * never see it.
 */
export async function sendInternalCommentAction(
  jobId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAnyRole("owner", "employee");
  const values = formValues(formData);
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"), values);
  const parsed = commentSchema.safeParse({ body: text(formData, "body") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("send_internal_comment", {
    p_job_id: jobId,
    p_body: parsed.data.body,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  refresh();
  return successState();
}

/**
 * The person has the external thread on screen: everything in it counts as read. The page
 * is not read again, so the "Novo" marks stay until the person leaves.
 */
export async function markExternalReadAction(jobId: string): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(jobId)) return successState();

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_external_comments_read", { p_job_id: jobId });
  if (error) return errorState(databaseErrorMessage(error));
  return successState();
}

/** The same for the internal thread. */
export async function markInternalReadAction(jobId: string): Promise<FormState> {
  await requireAnyRole("owner", "employee");
  if (!isUuid(jobId)) return successState();

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_internal_comments_read", { p_job_id: jobId });
  if (error) return errorState(databaseErrorMessage(error));
  return successState();
}

// An internal file is uploaded in the same three steps as every other file
// (BUILD_PHASES 4.7): the server records what is about to arrive, the browser sends the
// bytes straight to Storage, the server confirms. The bytes never pass through here.

/** Step 1: records the upload and says where the bytes must go. */
export async function startInternalFileAction(
  jobId: string,
  input: InternalFileInput,
): Promise<FormState<StartedInternalFile>> {
  await requireAnyRole("owner", "employee");
  if (!isUuid(jobId)) return errorState(t("errors.notFoundRecord"));
  const name = typeof input?.name === "string" ? baseName(input.name) : "";
  const size = typeof input?.size === "number" ? input.size : 0;
  if (name === "" || name.length > 1000) return errorState(t("files.errors.nameInvalid"));

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_internal_file", {
      p_job_id: jobId,
      p_original_name: name,
      p_size_bytes: size,
      p_mime_type:
        typeof input.mimeType === "string" && input.mimeType ? input.mimeType : undefined,
    })
    .single();
  if (error) return errorState(databaseErrorMessage(error));

  return successState(undefined, {
    fileId: data.file_id,
    bucket: data.bucket_name,
    path: data.object_path,
  });
}

/** Step 3: the bytes have arrived, show the file. */
export async function finishInternalFileAction(fileId: string): Promise<FormState> {
  await requireAnyRole("owner", "employee");
  if (!isUuid(fileId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_internal_file", { p_file_id: fileId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/** The upload did not arrive: its record is removed. */
export async function cancelInternalFileAction(fileId: string): Promise<FormState> {
  await requireAnyRole("owner", "employee");
  if (!isUuid(fileId)) return successState();

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_internal_file", { p_file_id: fileId });
  if (error) return errorState(databaseErrorMessage(error));
  return successState();
}

/**
 * A short-lived link that downloads one internal file under its original name. The record
 * is read as the signed-in person first, and Storage checks again when it makes the link,
 * so a link exists only for a file the caller may read.
 */
export async function getInternalFileUrlAction(fileId: string): Promise<FormState<DownloadLink>> {
  await requireAnyRole("owner", "employee");
  if (!isUuid(fileId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const file = await supabase
    .from("internal_files")
    .select("bucket, storage_path, original_name")
    .eq("id", fileId)
    .eq("status", "ready")
    .maybeSingle();
  if (file.error) return errorState(databaseErrorMessage(file.error));
  if (!file.data) return errorState(t("files.errors.notFound"));

  const link = await supabase.storage
    .from(file.data.bucket)
    .createSignedUrl(file.data.storage_path, DOWNLOAD_SECONDS, {
      download: file.data.original_name,
    });
  if (link.error) {
    console.error("Could not make a download link:", link.error.message);
    return errorState(t("files.errors.downloadFailed"));
  }

  return successState(undefined, { url: link.data.signedUrl });
}
