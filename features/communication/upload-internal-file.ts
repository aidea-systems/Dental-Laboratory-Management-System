import { DEFAULT_MAX_FILE_SIZE_MB, fileProblem } from "@/features/files/rules";
import { createFileTransfer } from "@/features/files/send-file";
import { formatFileSize } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  cancelInternalFileAction,
  finishInternalFileAction,
  startInternalFileAction,
} from "./actions";

// Adds a file of the laboratory's own to a job, from the browser. The same three steps as
// a job's file (BUILD_PHASES 4.7): the server records what is about to arrive, the bytes
// go straight to Storage, the server confirms. What may be uploaded is what a job's
// attachment may be; the database checks again.

export type UploadResult = { ok: true } | { ok: false; message: string };

const MAX_BYTES = DEFAULT_MAX_FILE_SIZE_MB * 1024 * 1024;

export async function uploadInternalFile(jobId: string, file: File): Promise<UploadResult> {
  const problem = fileProblem(file, "attachment", MAX_BYTES);
  if (problem === "name") return { ok: false, message: t("files.errors.nameInvalid") };
  if (problem === "type")
    return { ok: false, message: t("files.errors.typeNotAllowed.attachment") };
  if (problem === "empty") return { ok: false, message: t("files.errors.empty") };
  if (problem === "tooLarge") {
    return { ok: false, message: t("files.errors.tooLarge", { size: formatFileSize(MAX_BYTES) }) };
  }

  const started = await startInternalFileAction(jobId, {
    name: file.name,
    size: file.size,
    mimeType: file.type,
  });
  if (started.status !== "success" || !started.data) {
    return { ok: false, message: started.message ?? t("comments.files.failed") };
  }
  const { fileId, bucket, path } = started.data;

  const outcome = await createFileTransfer(file, { bucket, path }, () => {}).run();
  // Asked even after a failure: the last answer of Storage can be lost although every
  // byte arrived, and then this succeeds.
  const finished = await finishInternalFileAction(fileId);
  if (finished.status === "success") return { ok: true };

  await cancelInternalFileAction(fileId);
  return {
    ok: false,
    message:
      outcome.status === "refused" && outcome.tooLarge
        ? t("files.errors.tooLargePlain")
        : t("comments.files.failed"),
  };
}
