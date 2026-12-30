import type { ClinicKind } from "@/features/clinics/kind";
import { CircleCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatFileSize } from "@/lib/format";
import { begin } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";
import { getMaxFileSizeBytes, listJobFiles, type JobFile, type JobFileVersion } from "../queries";
import { FILE_CATEGORIES, type FileCategory } from "../rules";
import { DownloadButton, NewVersionButton, PhotoTile } from "./file-actions";
import { AddFilesButton, DropArea, UploadList, UploadQueueProvider } from "./upload-queue";

// "Datoteke" on a dentist's job page: what the clinic uploaded and what the laboratory
// chose to share with it (D8). Row Level Security decides which files come back; nothing
// here filters. The clinic adds files while its inquiry is still waiting for the
// laboratory, and again while a correction it asked for waits for the laboratory's
// decision (`canAdd`, and `during` for the sentence that says until when).

/** Laboratory staff are never named to a dentist (D5). */
const addedBy = (version: JobFileVersion) =>
  t("files.uploadedBy", {
    name: version.uploaderName ?? t("files.laboratory"),
    time: formatDateTime(version.uploadedAt),
  });

function StlFile({ file, canAdd }: { file: JobFile; canAdd: boolean }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="font-semibold break-words text-slate-900">{file.name}</p>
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
              </div>
            </li>
          );
        })}
      </ol>
      {/* A corrected scan is a new version of the clinic's own file, not a second file. */}
      {canAdd && file.fromClinic ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
          <NewVersionButton fileId={file.id} name={file.name} />
        </div>
      ) : null}
    </li>
  );
}

function Attachment({ file }: { file: JobFile }) {
  const [version] = file.versions;
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="font-semibold break-words text-slate-900">{file.name}</p>
      <p className="text-sm text-slate-600">
        {`${formatFileSize(version.sizeBytes)} · ${addedBy(version)}`}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <DownloadButton versionId={version.id} subject={file.name} />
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
              shared
              manage={false}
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

/** The files of one job as its clinic sees them. */
/** Starts reading what `ClinicJobFiles` shows, beside the page's role check. */
export function preloadClinicJobFiles(jobId: string) {
  void begin(() => listJobFiles(jobId, "dentist"));
  void begin(() => getMaxFileSizeBytes());
}

export async function ClinicJobFiles({
  jobId,
  canAdd,
  during = "inquiry",
  kind,
}: {
  jobId: string;
  canAdd: boolean;
  /** Why the clinic can add files now: its inquiry is open, or its correction request is. */
  during?: "inquiry" | "correction";
  /** Who reads this: a clinic, or a partner laboratory. */
  kind?: ClinicKind | null;
}) {
  const [files, maxBytes] = await Promise.all([
    listJobFiles(jobId, "dentist"),
    getMaxFileSizeBytes(),
  ]);
  const none = FILE_CATEGORIES.every((category) => files[category].length === 0);

  // Once the laboratory has taken the job over, sections with nothing in them would only
  // be empty boxes: one sentence says it instead.
  if (!canAdd && none) {
    return (
      <Card>
        <CardTitle>{t("files.title")}</CardTitle>
        <p className="mt-2 text-slate-700">{tk(kind, "files.clinic.none")}</p>
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle>{t("files.title")}</CardTitle>
      <CardDescription className="mt-1">
        {!canAdd
          ? tk(kind, "files.clinic.noteClosed")
          : during === "correction"
            ? tk(kind, "files.clinic.noteCorrection")
            : tk(kind, "files.clinic.noteOpen")}
      </CardDescription>
      <UploadQueueProvider jobId={jobId} maxBytes={maxBytes}>
        <div className="mt-4 flex flex-col gap-4">
          {FILE_CATEGORIES.filter((category) => canAdd || files[category].length > 0).map(
            (category) => (
              <Section
                key={category}
                category={category}
                files={files[category]}
                canAdd={canAdd}
                maxBytes={maxBytes}
              />
            ),
          )}
        </div>
      </UploadQueueProvider>
    </Card>
  );
}
