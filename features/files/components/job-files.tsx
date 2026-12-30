import { CircleCheck, Share2, Undo2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatFileSize } from "@/lib/format";
import { begin } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { setFileSharedAction, setFinalVersionAction } from "../actions";
import { getMaxFileSizeBytes, listJobFiles, type JobFile, type JobFileVersion } from "../queries";
import { FILE_CATEGORIES, type FileCategory } from "../rules";
import { DownloadButton, NewVersionButton, PhotoTile, SharedBadge } from "./file-actions";
import { AddFilesButton, DropArea, UploadList, UploadQueueProvider } from "./upload-queue";

// "Datoteke" on the owner's job card (SRS 4.3, 11): STL files with their versions,
// photographs, attachments. The dentist's screen has its own, simpler list
// (`clinic-job-files.tsx`); an employee never sees these files (SRS 7.7).

const addedBy = (version: JobFileVersion) =>
  t("files.uploadedBy", {
    name: version.uploaderName ?? t("files.unknownUploader"),
    time: formatDateTime(version.uploadedAt),
  });

/**
 * "Podijeli s ordinacijom" (D8), or its opposite. Not offered for a file the clinic
 * uploaded itself: that one cannot be hidden from the clinic.
 */
function ShareButton({ file }: { file: JobFile }) {
  const shared = file.sharedWithClinic;
  if (file.fromClinic) return null;
  return (
    <ActionButton
      action={setFileSharedAction.bind(null, file.id, !shared)}
      successMessage={shared ? t("files.unsharedDone") : t("files.sharedDone")}
      icon={
        shared ? (
          <Undo2 aria-hidden="true" className="size-5" />
        ) : (
          <Share2 aria-hidden="true" className="size-5" />
        )
      }
    >
      {shared ? t("files.unshare") : t("files.share")}
      <span className="sr-only">{` ${file.name}`}</span>
    </ActionButton>
  );
}

function StlFile({ file, canAdd }: { file: JobFile; canAdd: boolean }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold break-words text-slate-900">{file.name}</p>
        <SharedBadge shared={file.sharedWithClinic} fromClinic={file.fromClinic} />
      </div>
      {/* Every version stays, newest first (SRS 11.1). */}
      <ol className="mt-3 flex flex-col gap-3">
        {file.versions.map((version) => {
          const subject = t("files.ofVersion", { name: file.name, number: version.number });
          return (
            <li key={version.id} className="border-l-2 border-slate-300 pl-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">
                  {t("files.version", { number: version.number })}
                </span>
                {version.isFinal ? (
                  <Badge tone="success" icon={<CircleCheck aria-hidden="true" />}>
                    {t("files.final")}
                  </Badge>
                ) : null}
              </p>
              <p className="text-sm break-words text-slate-600">
                {`${version.name} · ${formatFileSize(version.sizeBytes)}`}
              </p>
              {version.description ? (
                <p className="break-words whitespace-pre-line text-slate-800">
                  {version.description}
                </p>
              ) : null}
              <p className="text-sm text-slate-600">{addedBy(version)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <DownloadButton versionId={version.id} subject={subject} />
                <ActionButton
                  action={setFinalVersionAction.bind(null, version.id, !version.isFinal)}
                  successMessage={
                    version.isFinal
                      ? t("files.unmarkedFinal")
                      : t("files.markedFinal", { number: version.number })
                  }
                  icon={
                    version.isFinal ? (
                      <Undo2 aria-hidden="true" className="size-5" />
                    ) : (
                      <CircleCheck aria-hidden="true" className="size-5" />
                    )
                  }
                >
                  {version.isFinal ? t("files.unmarkFinal") : t("files.markFinal")}
                  <span className="sr-only">{` ${subject}`}</span>
                </ActionButton>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
        {canAdd ? <NewVersionButton fileId={file.id} name={file.name} /> : null}
        <ShareButton file={file} />
      </div>
    </li>
  );
}

function Attachment({ file }: { file: JobFile }) {
  const [version] = file.versions;
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold break-words text-slate-900">{file.name}</p>
        <SharedBadge shared={file.sharedWithClinic} fromClinic={file.fromClinic} />
      </div>
      <p className="text-sm text-slate-600">
        {`${formatFileSize(version.sizeBytes)} · ${addedBy(version)}`}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <DownloadButton versionId={version.id} subject={file.name} />
        <ShareButton file={file} />
      </div>
    </li>
  );
}

function FileList({
  category,
  files,
  canAdd,
}: {
  category: FileCategory;
  files: JobFile[];
  canAdd: boolean;
}) {
  if (files.length === 0) {
    return <p className="mt-3 text-slate-700">{t(`files.empty.${category}`)}</p>;
  }
  if (category === "photo") {
    return (
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {files.map((file) => {
          const [version] = file.versions;
          return (
            <PhotoTile
              key={file.id}
              fileId={file.id}
              versionId={version.id}
              name={file.name}
              details={`${formatFileSize(version.sizeBytes)} · ${addedBy(version)}`}
              shared={file.sharedWithClinic}
              fromClinic={file.fromClinic}
              previewUrl={file.previewUrl}
            />
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="mt-3 flex flex-col gap-3">
      {files.map((file) =>
        category === "stl" ? (
          <StlFile key={file.id} file={file} canAdd={canAdd} />
        ) : (
          <Attachment key={file.id} file={file} />
        ),
      )}
    </ul>
  );
}

function Section({
  category,
  files,
  canAdd,
  maxBytes,
}: {
  category: FileCategory;
  files: JobFile[];
  canAdd: boolean;
  maxBytes: number;
}) {
  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{t(`files.category.${category}`)}</h3>
        {canAdd ? <AddFilesButton category={category} /> : null}
      </div>
      {canAdd ? (
        <p className="mt-1 text-sm text-slate-600">
          {t(`files.allowed.${category}`, { size: formatFileSize(maxBytes) })}
          {/* Dragging is for a mouse; on a touch screen the sentence would only confuse. */}
          <span className="hidden pointer-fine:inline">{` ${t("files.dropHint")}`}</span>
        </p>
      ) : null}
      <FileList category={category} files={files} canAdd={canAdd} />
      <UploadList category={category} />
    </>
  );

  return (
    <section aria-label={t(`files.category.${category}`)}>
      {canAdd ? (
        <DropArea category={category}>{body}</DropArea>
      ) : (
        <div className="rounded-xl border border-slate-200 p-3 sm:p-4">{body}</div>
      )}
    </section>
  );
}

/** The files of one job. `canAdd` is false once the job is archived. */
/**
 * Starts reading what `JobFiles` shows. The page calls it beside its role check, so the
 * files are on their way before the job itself has arrived.
 */
export function preloadJobFiles(jobId: string) {
  void begin(() => listJobFiles(jobId));
  void begin(() => getMaxFileSizeBytes());
}

export async function JobFiles({ jobId, canAdd }: { jobId: string; canAdd: boolean }) {
  const [files, maxBytes] = await Promise.all([listJobFiles(jobId), getMaxFileSizeBytes()]);

  return (
    <Card>
      <CardTitle>{t("files.title")}</CardTitle>
      <CardDescription className="mt-1">
        {canAdd ? t("files.note") : `${t("files.note")} ${t("files.archivedNote")}`}
      </CardDescription>
      <UploadQueueProvider jobId={jobId} maxBytes={maxBytes}>
        <div className="mt-4 flex flex-col gap-4">
          {FILE_CATEGORIES.map((category) => (
            <Section
              key={category}
              category={category}
              files={files[category]}
              canAdd={canAdd}
              maxBytes={maxBytes}
            />
          ))}
        </div>
      </UploadQueueProvider>
    </Card>
  );
}
