import { createFileTransfer } from "@/features/files/send-file";
import { t } from "@/lib/i18n";
import {
  cancelPurchaseDocumentAction,
  finishPurchaseDocumentAction,
  startPurchaseDocumentAction,
} from "./actions";
import { purchaseDocumentProblem } from "./rules";

// Attaches an invoice or a delivery note to a purchase, from the browser. The same three
// steps as a job's file (BUILD_PHASES 4.7): the server records what is about to arrive,
// the bytes go straight to Storage, the server confirms. The bytes never pass through a
// Server Action.

export type UploadResult = { ok: true } | { ok: false; message: string };

export async function uploadPurchaseDocument(
  purchaseId: string,
  file: File,
): Promise<UploadResult> {
  const problem = purchaseDocumentProblem(file);
  if (problem) return { ok: false, message: t(`materials.documents.problems.${problem}`) };

  const started = await startPurchaseDocumentAction(purchaseId, {
    name: file.name,
    size: file.size,
    mimeType: file.type,
  });
  if (started.status !== "success" || !started.data) {
    return { ok: false, message: started.message ?? t("materials.documents.failed") };
  }
  const { documentId, bucket, path } = started.data;

  const outcome = await createFileTransfer(file, { bucket, path }, () => {}).run();
  // Asked even after a failure: the last answer of Storage can be lost although every
  // byte arrived, and then this succeeds.
  const finished = await finishPurchaseDocumentAction(documentId);
  if (finished.status === "success") return { ok: true };

  await cancelPurchaseDocumentAction(documentId);
  return {
    ok: false,
    message:
      outcome.status === "refused" && outcome.tooLarge
        ? t("materials.documents.problems.tooLarge")
        : t("materials.documents.failed"),
  };
}
