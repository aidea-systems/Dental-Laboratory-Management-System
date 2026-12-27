"use client";

import { CircleAlert, RotateCw, Upload, X } from "lucide-react";
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatFileSize } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { cancelUploadAction, finishUploadAction, startUploadAction } from "../actions";
import { acceptAttribute, fileProblem, type FileCategory } from "../rules";
import type { StartedUpload } from "../schemas";
import { createFileTransfer, type FileTransfer } from "../send-file";

// The files a person has chosen and that are on their way to Storage. One queue per job
// card: every "add" button and every "new version" dialog on the card puts files into it,
// and the list under each section shows the ones of that section.
//
// A file goes through three steps (BUILD_PHASES 4.7): the server records it, the browser
// sends the bytes straight to Storage, the server confirms. A finished file leaves the
// queue: the page is refreshed and the file appears in the list of the job's files.

type Phase = "waiting" | "preparing" | "sending" | "finishing" | "failed";

interface QueuedFile {
  key: string;
  category: FileCategory;
  name: string;
  size: number;
  phase: Phase;
  /** Whole per cent of the bytes sent. */
  percent: number;
  /** What went wrong, when the phase is "failed". */
  problem?: string;
  /** False when trying again cannot help (a kind of file that is not accepted). */
  canRetry: boolean;
}

/** What belongs to a queued file and is not shown. Changed in place, never rendered. */
interface Work {
  file: File;
  category: FileCategory;
  fileId?: string;
  description?: string;
  started?: StartedUpload;
  transfer?: FileTransfer;
  /** Every byte is in Storage; only the confirmation is missing. */
  sent: boolean;
  cancelled: boolean;
}

export interface AddOptions {
  /** A new version of this STL file, not a new file. */
  fileId?: string;
  description?: string;
}

interface UploadQueue {
  items: QueuedFile[];
  /** The name of the file that finished last, for the announcement. */
  lastDone: Partial<Record<FileCategory, string>>;
  maxBytes: number;
  add: (category: FileCategory, files: File[], options?: AddOptions) => void;
  retry: (key: string) => void;
  cancel: (key: string) => void;
}

const UploadQueueContext = createContext<UploadQueue | null>(null);

/** Two at a time: on a mobile connection more would only slow each other down. */
const MAX_AT_ONCE = 2;
const RUNNING: Phase[] = ["preparing", "sending", "finishing"];

// The browser asks before the page is closed while a file is still on its way. Kept
// outside React on purpose: a page that is hidden after a navigation has its effects
// switched off, but its uploads carry on.
const uploadsInFlight = new Set<string>();

function askBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

function markInFlight(key: string, inFlight: boolean) {
  const before = uploadsInFlight.size;
  if (inFlight) uploadsInFlight.add(key);
  else uploadsInFlight.delete(key);
  if (before === 0 && uploadsInFlight.size > 0) {
    window.addEventListener("beforeunload", askBeforeLeaving);
  } else if (before > 0 && uploadsInFlight.size === 0) {
    window.removeEventListener("beforeunload", askBeforeLeaving);
  }
}

let nextKey = 1;

function problemText(
  problem: NonNullable<ReturnType<typeof fileProblem>>,
  category: FileCategory,
  maxBytes: number,
): string {
  switch (problem) {
    case "name":
      return t("files.errors.nameInvalid");
    case "type":
      return t(`files.errors.typeNotAllowed.${category}`);
    case "empty":
      return t("files.errors.empty");
    case "tooLarge":
      return t("files.errors.tooLarge", { size: formatFileSize(maxBytes) });
  }
}

/** Holds the uploads of one job card. Wrap the whole "Datoteke" section in it. */
export function UploadQueueProvider({
  jobId,
  maxBytes,
  children,
}: {
  jobId: string;
  maxBytes: number;
  children: ReactNode;
}) {
  const toast = useToast();
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [lastDone, setLastDone] = useState<Partial<Record<FileCategory, string>>>({});

  // The queue as it is right now. Uploads run outside React's rendering and must never
  // read a stale copy, so the truth is kept here and copied into state to be shown.
  const queue = useRef<QueuedFile[]>([]);
  const work = useRef(new Map<string, Work>());

  const api = useMemo(() => {
    function show() {
      setItems(queue.current);
    }

    function update(key: string, changes: Partial<QueuedFile>) {
      queue.current = queue.current.map((item) =>
        item.key === key ? { ...item, ...changes } : item,
      );
      show();
    }

    function remove(key: string) {
      queue.current = queue.current.filter((item) => item.key !== key);
      work.current.delete(key);
      markInFlight(key, false);
      show();
    }

    function fail(key: string, problem: string, canRetry = true) {
      markInFlight(key, false);
      update(key, { phase: "failed", problem, canRetry });
    }

    /** Takes one file through its three steps. Called again to try a failed one anew. */
    async function process(key: string) {
      const job = work.current.get(key);
      if (!job) return;
      markInFlight(key, true);
      try {
        if (!job.started) {
          update(key, { phase: "preparing", problem: undefined });
          const started = await startUploadAction({
            jobId,
            category: job.category,
            name: job.file.name,
            size: job.file.size,
            mimeType: job.file.type || undefined,
            description: job.description,
            fileId: job.fileId,
          });
          if (job.cancelled) {
            if (started.data) void cancelUploadAction(started.data.versionId).catch(() => {});
            return;
          }
          if (started.status !== "success" || !started.data) {
            fail(key, started.message ?? t("files.upload.failed"));
            return;
          }
          job.started = started.data;
        }

        let refused = false;
        let tooLarge = false;
        if (!job.sent) {
          update(key, { phase: "sending", problem: undefined });
          job.transfer ??= createFileTransfer(job.file, job.started, (bytesSent) => {
            const percent = Math.min(100, Math.floor((bytesSent / job.file.size) * 100));
            const current = queue.current.find((item) => item.key === key);
            if (current && current.phase === "sending" && current.percent !== percent) {
              update(key, { percent });
            }
          });
          const outcome = await job.transfer.run();
          if (outcome.status === "aborted" || job.cancelled) return;
          job.sent = outcome.status === "sent";
          refused = outcome.status === "refused";
          tooLarge = outcome.status === "refused" && outcome.tooLarge;
        }

        // Also after a failure: on a bad connection the last answer of Storage can be lost
        // although every byte arrived, and then the upload can simply be confirmed.
        if (job.sent) update(key, { phase: "finishing", percent: 100 });
        const finished = await finishUploadAction(job.started.versionId);
        if (finished.status === "success") {
          const name = job.file.name;
          const category = job.category;
          remove(key);
          setLastDone((current) => ({ ...current, [category]: name }));
          return;
        }
        if (job.cancelled) return;

        if (refused) {
          // Storage will not take this upload any more (it was removed, or it expired).
          // Forget it, so that trying again starts a new one.
          void cancelUploadAction(job.started.versionId).catch(() => {});
          job.started = undefined;
          job.transfer = undefined;
        }
        if (tooLarge) {
          fail(key, t("files.errors.tooLargePlain"), false);
          return;
        }
        fail(
          key,
          job.sent ? (finished.message ?? t("files.upload.failed")) : t("files.upload.failed"),
        );
      } catch {
        // A request to our own server failed: the connection is down.
        if (!job.cancelled) fail(key, t("files.upload.failed"));
      } finally {
        if (job.cancelled) markInFlight(key, false);
        pump();
      }
    }

    function pump() {
      let free = MAX_AT_ONCE - queue.current.filter((item) => RUNNING.includes(item.phase)).length;
      for (const item of queue.current) {
        if (free <= 0) break;
        if (item.phase !== "waiting") continue;
        free -= 1;
        // Marked at once, so that the next pass does not start it a second time.
        update(item.key, { phase: "preparing" });
        void process(item.key);
      }
    }

    function add(category: FileCategory, files: File[], options: AddOptions = {}) {
      setLastDone((current) => ({ ...current, [category]: undefined }));
      for (const file of files) {
        const key = `upload-${nextKey++}`;
        const problem = fileProblem(file, category, maxBytes);
        work.current.set(key, { file, category, ...options, sent: false, cancelled: false });
        queue.current = [
          ...queue.current,
          {
            key,
            category,
            name: file.name,
            size: file.size,
            percent: 0,
            phase: problem ? "failed" : "waiting",
            problem: problem ? problemText(problem, category, maxBytes) : undefined,
            canRetry: !problem,
          },
        ];
      }
      show();
      pump();
    }

    function retry(key: string) {
      const item = queue.current.find((entry) => entry.key === key);
      if (!item || item.phase !== "failed" || !item.canRetry) return;
      update(key, { phase: "waiting", problem: undefined });
      pump();
    }

    function cancel(key: string) {
      const job = work.current.get(key);
      if (!job) return;
      job.cancelled = true;
      const { started, transfer } = job;
      remove(key);
      pump();
      if (!started) return;
      // Stop sending first, then discard the record. If every byte had already arrived the
      // upload is finished instead, and the person is told that the file was added.
      void (async () => {
        await transfer?.abort();
        const result = await cancelUploadAction(started.versionId);
        if (result.data?.removed === false && result.message) toast.info(result.message);
      })().catch(() => {});
    }

    return { add, retry, cancel };
  }, [jobId, maxBytes, toast]);

  const value = useMemo<UploadQueue>(
    () => ({ items, lastDone, maxBytes, ...api }),
    [items, lastDone, maxBytes, api],
  );

  return <UploadQueueContext.Provider value={value}>{children}</UploadQueueContext.Provider>;
}

export function useUploadQueue(): UploadQueue {
  const queue = useContext(UploadQueueContext);
  if (!queue) throw new Error("useUploadQueue must be used inside UploadQueueProvider");
  return queue;
}

/** The button that opens the device's file chooser (on a phone: camera, photos or files). */
export function AddFilesButton({ category }: { category: FileCategory }) {
  const { add } = useUploadQueue();
  const input = useRef<HTMLInputElement>(null);

  function chosen(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    // Emptied, so that choosing the same file again is noticed.
    event.target.value = "";
    if (files.length > 0) add(category, files);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={acceptAttribute(category)}
        onChange={chosen}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      <Button
        variant="secondary"
        icon={<Upload aria-hidden="true" className="size-5" />}
        onClick={() => input.current?.click()}
      >
        {t(`files.add.${category}`)}
      </Button>
    </>
  );
}

/**
 * Around one section: files dragged from the computer and dropped anywhere on it are
 * added to that section.
 */
export function DropArea({ category, children }: { category: FileCategory; children: ReactNode }) {
  const { add } = useUploadQueue();
  // Counts enter and leave events, which also fire for every element inside the area.
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const carriesFiles = (event: DragEvent) => [...event.dataTransfer.types].includes("Files");

  function entered(event: DragEvent) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth.current += 1;
    setOver(true);
  }

  function left(event: DragEvent) {
    if (!carriesFiles(event)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  }

  function dropped(event: DragEvent) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    depth.current = 0;
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) add(category, files);
  }

  return (
    <div
      onDragEnter={entered}
      onDragOver={(event) => {
        if (carriesFiles(event)) event.preventDefault();
      }}
      onDragLeave={left}
      onDrop={dropped}
      className={cn(
        "relative rounded-xl border border-dashed p-3 sm:p-4",
        over ? "border-brand-700 bg-brand-50" : "border-slate-300",
      )}
    >
      {children}
      {over ? (
        <p className="pointer-events-none mt-3 text-center font-medium text-brand-900">
          {t("files.dropHere")}
        </p>
      ) : null}
    </div>
  );
}

function statusText(item: QueuedFile): string {
  switch (item.phase) {
    case "waiting":
      return t("files.upload.waiting");
    case "preparing":
      return t("files.upload.preparing");
    case "sending":
      return t("files.upload.sending", { percent: item.percent });
    case "finishing":
      return t("files.upload.finishing");
    case "failed":
      return item.problem ?? t("files.upload.failed");
  }
}

/** The files of one section that are on their way, each with its progress. */
export function UploadList({ category }: { category: FileCategory }) {
  const { items, lastDone, retry, cancel } = useUploadQueue();
  const own = items.filter((item) => item.category === category);
  const done = lastDone[category];

  return (
    <>
      {/* Always present, so a screen reader announces a file the moment it is done. */}
      <p role="status" className={done && own.length === 0 ? "mt-3 text-green-800" : "sr-only"}>
        {done ? t("files.upload.done", { name: done }) : null}
      </p>
      {own.length > 0 ? (
        <ul aria-label={t("files.upload.listLabel")} className="mt-3 flex flex-col gap-2">
          {own.map((item) => {
            const failed = item.phase === "failed";
            return (
              <li
                key={item.key}
                className={cn(
                  "rounded-xl border p-3",
                  failed ? "border-red-300 bg-red-50" : "border-slate-200 bg-slate-50",
                )}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium break-words text-slate-900">{item.name}</p>
                    <p className="text-sm text-slate-600">{formatFileSize(item.size)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {failed && item.canRetry ? (
                      <Button
                        variant="secondary"
                        icon={<RotateCw aria-hidden="true" className="size-5" />}
                        onClick={() => retry(item.key)}
                      >
                        {t("files.upload.retry")}
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      icon={<X aria-hidden="true" className="size-5" />}
                      onClick={() => cancel(item.key)}
                    >
                      {failed ? t("files.upload.remove") : t("files.upload.cancel")}
                    </Button>
                  </div>
                </div>
                {failed ? (
                  <p
                    role="alert"
                    className="mt-2 flex items-start gap-1.5 font-medium text-red-800"
                  >
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                    <span>{statusText(item)}</span>
                  </p>
                ) : (
                  <div className="mt-2">
                    <progress
                      className="block h-2 w-full appearance-none overflow-hidden rounded-full bg-slate-200 [&::-moz-progress-bar]:bg-brand-700 [&::-webkit-progress-bar]:bg-slate-200 [&::-webkit-progress-value]:bg-brand-700"
                      max={100}
                      value={
                        item.phase === "sending" || item.phase === "finishing" ? item.percent : 0
                      }
                      aria-label={t("files.upload.progressLabel", { name: item.name })}
                    />
                    <p className="mt-1 text-sm text-slate-700">{statusText(item)}</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}
