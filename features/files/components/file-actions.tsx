"use client";

import { Building2, CircleAlert, Download, FilePlus2, ImageOff, Share2, Undo2 } from "lucide-react";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldShell } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatFileSize } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { FormState } from "@/lib/validation/form-state";
import { getDownloadUrlAction, setFileSharedAction } from "../actions";
import { acceptAttribute, fileProblem, MAX_VERSION_DESCRIPTION_LENGTH } from "../rules";
import type { DownloadLink } from "../schemas";
import { useUploadQueue } from "./upload-queue";

/**
 * Starts a download from a link made a moment ago. Storage answers with "this is a file to
 * save" and the name the file had when it was uploaded, so the page itself stays put.
 */
function startDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

/**
 * Whether the clinic can see a file. Text and icon, never colour alone. A file the clinic
 * uploaded itself says so instead: it is always visible to the clinic (D8).
 */
export function SharedBadge({ shared, fromClinic }: { shared: boolean; fromClinic?: boolean }) {
  if (fromClinic) {
    return (
      <Badge tone="info" icon={<Building2 aria-hidden="true" />}>
        {t("files.fromClinic")}
      </Badge>
    );
  }
  return shared ? (
    <Badge tone="info" icon={<Share2 aria-hidden="true" />}>
      {t("files.shared")}
    </Badge>
  ) : (
    <Badge>{t("files.notShared")}</Badge>
  );
}

/** "Preuzmi": asks the server for a short-lived link, then downloads from it. */
export function DownloadButton({
  versionId,
  /** What is downloaded, for a screen reader: the visible text is the same on every row. */
  subject,
}: {
  versionId: string;
  subject: string;
}) {
  return (
    <ActionButton<DownloadLink>
      action={getDownloadUrlAction.bind(null, versionId)}
      onSuccess={(state) => {
        if (state.data) startDownload(state.data.url);
      }}
      icon={<Download aria-hidden="true" className="size-5" />}
    >
      {t("files.download")}
      <span className="sr-only">{` ${subject}`}</span>
    </ActionButton>
  );
}

/** Opens the dialog in which the owner uploads a new version of an STL file. */
export function NewVersionButton({ fileId, name }: { fileId: string; name: string }) {
  const { add, maxBytes } = useUploadQueue();
  const fieldId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();

  function close() {
    setOpen(false);
    setDescription("");
    setChosen(null);
    setError(undefined);
  }

  function submit() {
    const file = input.current?.files?.[0];
    if (!file) {
      setError(t("files.fileRequired"));
      return;
    }
    const problem = fileProblem(file, "stl", maxBytes);
    if (problem) {
      setError(
        problem === "type"
          ? t("files.errors.typeNotAllowed.stl")
          : problem === "tooLarge"
            ? t("files.errors.tooLarge", { size: formatFileSize(maxBytes) })
            : problem === "empty"
              ? t("files.errors.empty")
              : t("files.errors.nameInvalid"),
      );
      return;
    }
    // The dialog closes at once; the progress is shown in the list on the page.
    add("stl", [file], { fileId, description: description.trim() || undefined });
    close();
  }

  return (
    <>
      <Button
        variant="secondary"
        icon={<FilePlus2 aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("files.newVersion")}
        <span className="sr-only">{` ${name}`}</span>
      </Button>
      {open ? (
        <Dialog
          open
          onClose={close}
          title={t("files.newVersionTitle", { name })}
          description={t("files.newVersionHint")}
          footer={
            <>
              <Button onClick={submit}>{t("files.uploadVersion")}</Button>
              <Button variant="secondary" onClick={close}>
                {t("common.cancel")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <FieldShell id={fieldId} label={t("files.fileField")} error={error}>
              <div
                className={cn(
                  "relative flex flex-wrap items-center gap-3 rounded-xl border p-2",
                  error ? "border-red-600" : "border-slate-300",
                )}
              >
                {/* The browser's own file button reads "Choose File" in the language of the
                    browser, not of this application: it is hidden, and the button beside it
                    opens the same chooser. */}
                <input
                  ref={input}
                  id={fieldId}
                  type="file"
                  accept={acceptAttribute("stl")}
                  onChange={(event) => {
                    setError(undefined);
                    setChosen(event.target.files?.[0]?.name ?? null);
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${fieldId}-error` : undefined}
                  className="peer sr-only"
                />
                <label
                  htmlFor={fieldId}
                  className={cn(
                    buttonClasses({ variant: "secondary" }),
                    "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-700",
                  )}
                >
                  {t("files.chooseFile")}
                </label>
                <span className="min-w-0 flex-1 basis-32 break-words text-slate-700">
                  {chosen ?? t("files.noFileChosen")}
                </span>
              </div>
            </FieldShell>
            <Textarea
              label={t("files.descriptionLabel")}
              hint={t("files.descriptionHint")}
              optional
              maxLength={MAX_VERSION_DESCRIPTION_LENGTH}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

export interface PhotoTileProps {
  fileId: string;
  versionId: string;
  name: string;
  /** Size, who added it and when, already as text. */
  details: string;
  shared: boolean;
  /** Uploaded by the clinic itself: it cannot be hidden from the clinic. */
  fromClinic?: boolean;
  /**
   * The owner's view: says who can see the photograph and offers to share it. Left out on
   * a dentist's screen, where every photograph shown is one the clinic can see.
   */
  manage?: boolean;
  /** Null for a picture the browser cannot show (HEIC), or when no link could be made. */
  previewUrl: string | null;
}

/**
 * One photograph in the gallery. A tap opens it large, with the button to download it and,
 * for the owner, the one to share it with the clinic.
 */
export function PhotoTile({
  fileId,
  versionId,
  name,
  details,
  shared,
  fromClinic = false,
  manage = true,
  previewUrl,
}: PhotoTileProps) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();
  const picture = broken ? null : previewUrl;

  // Run inside the dialog: a toast would be hidden behind it, so a failure is shown as text.
  function run<Data>(
    action: () => Promise<FormState<Data>>,
    then: (state: FormState<Data>) => void,
  ) {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.status === "error") setError(result.message ?? t("errors.generic"));
        else then(result);
      } catch {
        setError(t("errors.unavailable"));
      }
    });
  }

  function close() {
    setOpen(false);
    setError(undefined);
  }

  let large: ReactNode;
  if (picture) {
    large = (
      // A plain <img>, not next/image: the optimiser would fetch the picture through this
      // application's server and keep a copy in its cache. A patient's photograph goes from
      // Storage to the browser and nowhere else.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={picture}
        alt={name}
        className="mx-auto max-h-[70vh] max-w-full rounded-lg object-contain"
      />
    );
  } else {
    large = (
      <p className="flex items-start gap-2 rounded-xl bg-slate-100 p-4 text-slate-800">
        <ImageOff aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <span>{t("files.noPreview")}</span>
      </p>
    );
  }

  return (
    <li className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("files.openPhoto", { name })}
        className="block aspect-square w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={picture}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
            className="size-full object-cover"
          />
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-sm text-slate-700">
            <ImageOff aria-hidden="true" className="size-8 text-slate-500" />
            <span>{t("files.noPreviewShort")}</span>
          </span>
        )}
      </button>
      <p className="truncate text-sm text-slate-800" title={name}>
        {name}
      </p>
      {manage ? (
        <p>
          <SharedBadge shared={shared} fromClinic={fromClinic} />
        </p>
      ) : null}
      {open ? (
        <Dialog
          open
          onClose={close}
          title={name}
          description={details}
          dismissible={!pending}
          className="sm:max-w-3xl"
          footer={
            <>
              <Button
                icon={<Download aria-hidden="true" className="size-5" />}
                disabled={pending}
                onClick={() =>
                  run(getDownloadUrlAction.bind(null, versionId), (state) => {
                    if (state.data) startDownload(state.data.url);
                  })
                }
              >
                {t("files.download")}
              </Button>
              {manage && !fromClinic ? (
                <Button
                  variant="secondary"
                  icon={
                    shared ? (
                      <Undo2 aria-hidden="true" className="size-5" />
                    ) : (
                      <Share2 aria-hidden="true" className="size-5" />
                    )
                  }
                  disabled={pending}
                  onClick={() =>
                    run(setFileSharedAction.bind(null, fileId, !shared), () => {
                      close();
                      toast.success(shared ? t("files.unsharedDone") : t("files.sharedDone"));
                    })
                  }
                >
                  {shared ? t("files.unshare") : t("files.share")}
                </Button>
              ) : null}
              <Button variant="ghost" disabled={pending} onClick={close}>
                {t("common.close")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {large}
            {manage ? (
              <p>
                <SharedBadge shared={shared} fromClinic={fromClinic} />
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="flex items-start gap-1.5 font-medium text-red-700">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <span>{error}</span>
              </p>
            ) : null}
          </div>
        </Dialog>
      ) : null}
    </li>
  );
}
