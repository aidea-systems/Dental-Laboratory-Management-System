"use client";

import { Download, FilePlus2 } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { acceptAttribute } from "@/features/files/rules";
import type { DownloadLink } from "@/features/files/schemas";
import { t } from "@/lib/i18n";
import { getInternalFileUrlAction } from "../actions";
import { uploadInternalFile } from "../upload-internal-file";

/** "Preuzmi": asks the server for a short-lived link, then downloads from it. */
export function InternalFileDownloadButton({ fileId, name }: { fileId: string; name: string }) {
  return (
    <ActionButton<DownloadLink>
      action={getInternalFileUrlAction.bind(null, fileId)}
      onSuccess={(state) => {
        if (!state.data) return;
        const link = document.createElement("a");
        link.href = state.data.url;
        link.rel = "noopener";
        document.body.append(link);
        link.click();
        link.remove();
      }}
      icon={<Download aria-hidden="true" className="size-5" />}
    >
      {t("comments.files.download")}
      <span className="sr-only">{` ${name}`}</span>
    </ActionButton>
  );
}

/**
 * "Dodaj internu datoteku". The browser's own file button is hidden (it speaks the
 * browser's language); the files are sent one after another, straight to Storage.
 */
export function AddInternalFileButton({ jobId }: { jobId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  async function chosen(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length === 0) return;

    setProblems([]);
    setDone(null);
    const failed: string[] = [];
    for (const file of files) {
      setSending(file.name);
      const result = await uploadInternalFile(jobId, file).catch(() => ({
        ok: false as const,
        message: t("comments.files.failed"),
      }));
      if (result.ok) setDone(file.name);
      else failed.push(`${file.name}: ${result.message}`);
    }
    setSending(null);
    setProblems(failed);
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        aria-hidden="true"
        accept={acceptAttribute("attachment")}
        onChange={(event) => void chosen(event)}
      />
      <div>
        <Button
          variant="secondary"
          loading={sending !== null}
          icon={<FilePlus2 aria-hidden="true" className="size-5" />}
          onClick={() => input.current?.click()}
        >
          {t("comments.files.add")}
        </Button>
      </div>
      {/* Always present, so a screen reader announces a file the moment it is done. */}
      <p role="status" className={sending || done ? "text-slate-800" : "sr-only"}>
        {sending
          ? t("comments.files.sending", { name: sending })
          : done
            ? t("comments.files.added", { name: done })
            : null}
      </p>
      {problems.map((problem) => (
        <p key={problem} role="alert" className="font-medium break-words text-red-800">
          {problem}
        </p>
      ))}
    </div>
  );
}
