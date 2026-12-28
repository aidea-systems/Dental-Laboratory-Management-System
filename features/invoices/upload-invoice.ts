import { createFileTransfer } from "@/features/files/send-file";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { cancelInvoiceAction, finishInvoiceAction, startInvoiceAction } from "./actions";
import { invoiceFileProblem } from "./rules";

// Uploads an invoice from the browser, in the three steps of every file (BUILD_PHASES
// 4.7): the server checks the data and records what is about to arrive, the bytes go
// straight to Storage, the server confirms. The bytes never pass through a Server Action.
// Until the third step the invoice is listed nowhere, so a failure leaves nothing behind.

/** The form's state after the try: an error to show, or success. */
export async function uploadInvoice(file: File | null, formData: FormData): Promise<FormState> {
  const problem = invoiceFileProblem(file);
  if (problem || !file) {
    return {
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: { file: t(`invoices.file.problems.${problem ?? "missing"}`) },
    };
  }

  const started = await startInvoiceAction(
    { name: file.name, size: file.size, mimeType: file.type },
    formData,
  );
  if (started.status !== "success" || !started.data) {
    return {
      status: "error",
      message: started.message ?? t("invoices.upload.failed"),
      fieldErrors: started.fieldErrors,
    };
  }
  const { invoiceId, bucket, path } = started.data;

  const outcome = await createFileTransfer(file, { bucket, path }, () => {}).run();
  // Asked even after a failure: the last answer of Storage can be lost although every
  // byte arrived, and then this succeeds.
  const finished = await finishInvoiceAction(invoiceId);
  if (finished.status === "success") return finished;

  await cancelInvoiceAction(invoiceId);
  return {
    status: "error",
    message:
      outcome.status === "refused" && outcome.tooLarge
        ? t("invoices.file.problems.tooLarge")
        : t("invoices.upload.failed"),
  };
}
