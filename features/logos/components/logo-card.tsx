"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { removeLogoAction } from "../actions";
import { LOGO_MIME_TYPE, LOGO_SOURCE_MAX_MB } from "../rules";
import { uploadLogo } from "../upload-logo";

/**
 * The logo of whoever is signed in, with "Učitaj logo" and "Ukloni logo": the
 * laboratory's on the owner's "Podaci za račun", a clinic's on the dentist's page. Whose
 * it is comes from the account, so this part is the same for both.
 */
export function LogoCard({
  preview,
  description,
}: {
  /** A link to the logo of the moment, or null when there is none. */
  preview: string | null;
  /** Where the logo is drawn, in a sentence. */
  description: string;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [removing, startRemoving] = useTransition();

  // The page is hidden, not removed, when the person goes elsewhere: an old message must
  // not be there on the way back.
  useLayoutEffect(() => () => setError(null), []);

  async function chosen() {
    const file = input.current?.files?.[0];
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(null);
    setSending(true);
    try {
      const result = await uploadLogo(file);
      if (result.ok) toast.success(result.message);
      else setError(result.message);
    } catch {
      setError(t("logos.errors.failed"));
    } finally {
      setSending(false);
    }
  }

  function remove() {
    setError(null);
    startRemoving(async () => {
      const result = await removeLogoAction();
      if (result.status === "success") toast.success(result.message ?? t("logos.removed"));
      else setError(result.message ?? t("logos.errors.failed"));
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-slate-700">{description}</p>
      {preview ? (
        <div className="flex w-fit max-w-full items-center rounded-xl border border-slate-200 bg-white p-3">
          {/* A plain <img> with a signed link, not next/image: the optimiser would keep a
              copy of the picture. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t("logos.alt")} className="max-h-24 max-w-full object-contain" />
        </div>
      ) : (
        <p className="font-medium text-slate-900">{t("logos.none")}</p>
      )}
      {error ? (
        <p role="alert" className="font-medium text-red-800">
          {error}
        </p>
      ) : null}
      {/* The browser's own file button says "Choose File" in the browser's language: the
          input is hidden and opened from a button of ours. */}
      <input
        ref={input}
        type="file"
        accept={LOGO_MIME_TYPE}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={() => void chosen()}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          loading={sending}
          disabled={removing}
          icon={<ImageUp aria-hidden="true" className="size-5" />}
          onClick={() => input.current?.click()}
        >
          {preview ? t("logos.replace") : t("logos.upload")}
        </Button>
        {preview ? (
          <Button
            variant="ghost"
            loading={removing}
            disabled={sending}
            icon={<Trash2 aria-hidden="true" className="size-5" />}
            onClick={remove}
          >
            {t("logos.remove")}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-slate-600">{t("logos.hint", { max: LOGO_SOURCE_MAX_MB })}</p>
    </div>
  );
}
