import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDate, formatFileSize } from "@/lib/format";
import { begin } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { listInternalFiles } from "../queries";
import { AddInternalFileButton, InternalFileDownloadButton } from "./internal-file-buttons";

/**
 * "Interne datoteke" (SRS 10.2): sketches, photographs and documents of the laboratory's
 * own, for the owner and the employees. They live in a bucket of their own that no dentist
 * can read. Only the day is shown: the same list is on an employee's screen.
 */
/** Starts reading what `InternalFiles` shows, beside the page's role check. */
export function preloadInternalFiles(jobId: string) {
  void begin(() => listInternalFiles(jobId));
}

export async function InternalFiles({ jobId, canAdd }: { jobId: string; canAdd: boolean }) {
  const files = await listInternalFiles(jobId);

  return (
    <Card>
      <CardTitle>{t("comments.files.title")}</CardTitle>
      <CardDescription className="mt-1">{t("comments.files.note")}</CardDescription>
      {files.length === 0 ? (
        <p className="mt-4 text-slate-700">{t("comments.files.empty")}</p>
      ) : (
        <ul aria-label={t("comments.files.listLabel")} className="mt-4 flex flex-col gap-2">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
            >
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold break-words text-slate-900">{file.name}</p>
                <p className="text-sm text-slate-600">
                  {t("comments.files.details", {
                    size: formatFileSize(file.sizeBytes),
                    name: file.uploaderName ?? t("comments.unknownAuthor"),
                    date: formatDate(file.uploadedAt),
                  })}
                </p>
              </div>
              <InternalFileDownloadButton fileId={file.id} name={file.name} />
            </li>
          ))}
        </ul>
      )}
      {canAdd ? <AddInternalFileButton jobId={jobId} /> : null}
    </Card>
  );
}
