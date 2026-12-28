"use server";

import { refresh } from "next/cache";
import { isUuid } from "@/features/clinics/queries";
import { requireAnyRole, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import { baseName } from "./rules";
import {
  startUploadSchema,
  type CancelledUpload,
  type DownloadLink,
  type StartedUpload,
  type StartUploadInput,
} from "./schemas";

// A file is uploaded in three steps (BUILD_PHASES 4.7): `startUploadAction` records what
// is about to arrive, the browser sends the bytes straight to Storage, `finishUploadAction`
// confirms that they arrived. The bytes never pass through this server.
//
// Every change goes through a database function, which checks who is calling and writes
// the job history. Nothing here writes to a table or to Storage.
//
// Uploading and downloading are shared by two roles: the owner, for any job, and a dentist,
// for an inquiry of their own clinic that is still open (uploading) and for the files
// shared with their clinic (downloading). Which of the two applies is decided in the
// database, not here. Sharing and the "final" mark are the owner's alone.

/** How long a download link works: long enough for the browser to start the download. */
const DOWNLOAD_SECONDS = 60;

/** Step 1: records the upload and says where the bytes must go. */
export async function startUploadAction(
  input: StartUploadInput,
): Promise<FormState<StartedUpload>> {
  await requireAnyRole("owner", "dentist");
  const parsed = startUploadSchema.safeParse(input);
  if (!parsed.success) return errorState(t("files.errors.nameInvalid"));
  const file = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_file_upload", {
      p_job_id: file.jobId,
      p_category: file.category,
      p_original_name: baseName(file.name),
      p_size_bytes: file.size,
      p_mime_type: file.mimeType || undefined,
      p_description: file.description || undefined,
      p_file_id: file.fileId,
    })
    .single();
  if (error) return errorState(databaseErrorMessage(error));

  return successState(undefined, {
    versionId: data.version_id,
    fileId: data.parent_file_id,
    bucket: data.bucket_name,
    path: data.object_path,
  });
}

/**
 * Step 3: the bytes have arrived, show the file. Also called after an upload that seemed
 * to fail: the last answer of Storage can be lost on a bad connection although every byte
 * arrived, and then this succeeds.
 */
export async function finishUploadAction(versionId: string): Promise<FormState> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(versionId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_file_upload", { p_version_id: versionId });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/** The person gave up on an upload that has not finished. */
export async function cancelUploadAction(versionId: string): Promise<FormState<CancelledUpload>> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(versionId)) return successState(undefined, { removed: true });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_file_upload", { p_version_id: versionId });
  if (error) return errorState(databaseErrorMessage(error));

  // False: every byte had already arrived, so the upload was finished instead.
  if (data === false) {
    refresh();
    return successState(t("files.upload.alreadyFinished"), { removed: false });
  }
  return successState(undefined, { removed: true });
}

/** "Podijeli s ordinacijom" (D8): shows a file to the dentists of the clinic, or hides it. */
export async function setFileSharedAction(fileId: string, shared: boolean): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(fileId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_file_shared", {
    p_file_id: fileId,
    p_shared: shared === true,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/** "Konačna verzija": marks one version of an STL file, or takes the mark away. */
export async function setFinalVersionAction(versionId: string, final: boolean): Promise<FormState> {
  await requireRole("owner");
  if (!isUuid(versionId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_final_version", {
    p_version_id: versionId,
    p_final: final === true,
  });
  if (error) return errorState(databaseErrorMessage(error));

  refresh();
  return successState();
}

/**
 * A short-lived link that downloads one version of a file under its original name. The
 * version is read as the signed-in user first, and Storage checks again when it makes the
 * link, so a link exists only for a file the caller may read.
 */
export async function getDownloadUrlAction(versionId: string): Promise<FormState<DownloadLink>> {
  await requireAnyRole("owner", "dentist");
  if (!isUuid(versionId)) return errorState(t("files.errors.notFound"));

  const supabase = await createClient();
  const version = await supabase
    .from("job_file_versions")
    .select("bucket, storage_path, original_name")
    .eq("id", versionId)
    .eq("status", "ready")
    .maybeSingle();
  if (version.error) return errorState(databaseErrorMessage(version.error));
  if (!version.data) return errorState(t("files.errors.notFound"));

  const link = await supabase.storage
    .from(version.data.bucket)
    .createSignedUrl(version.data.storage_path, DOWNLOAD_SECONDS, {
      download: version.data.original_name,
    });
  if (link.error) {
    console.error("Could not make a download link:", link.error.message);
    return errorState(t("files.errors.downloadFailed"));
  }

  return successState(undefined, { url: link.data.signedUrl });
}
