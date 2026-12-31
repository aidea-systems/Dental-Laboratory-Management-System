"use client";

import { Copy, RefreshCw } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { replaceCodeAction } from "../actions";
import { formatCode, type ConnectionSide } from "../code";

/**
 * The code of the reader's own laboratory or clinic: shown in full, so that it can be
 * read out over the phone, with a button that copies it. Replacing it asks first: the old
 * code stops working at once, and whoever was given it would be turned away.
 */
export function ConnectionCode({ code, side }: { code: string; side: ConnectionSide }) {
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatCode(code));
      toast.success(t("connections.code.copied"));
    } catch {
      toast.error(t("connections.code.copyFailed"));
    }
  }

  return (
    <>
      <p className="text-slate-700">
        {t(side === "owner" ? "connections.code.hintOwner" : "connections.code.hintClinic")}
      </p>
      <p className="mt-4">
        <span className="sr-only">{`${t("connections.code.title")}: `}</span>
        <span
          data-connection-code
          className="inline-block rounded-xl bg-slate-100 px-4 py-2 font-mono text-2xl font-semibold tracking-widest text-slate-900 select-all"
        >
          {formatCode(code)}
        </span>
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button
          variant="secondary"
          icon={<Copy aria-hidden="true" className="size-5" />}
          onClick={() => void copy()}
        >
          {t("connections.code.copy")}
        </Button>
        <ActionButton
          action={replaceCodeAction}
          successMessage={t("connections.code.replaced")}
          icon={<RefreshCw aria-hidden="true" className="size-5" />}
          confirm={{
            title: t("connections.code.replaceTitle"),
            description: t("connections.code.replaceDescription"),
            confirmLabel: t("connections.code.replace"),
          }}
        >
          {t("connections.code.replace")}
        </ActionButton>
      </div>
    </>
  );
}
