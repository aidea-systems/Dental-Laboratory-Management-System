"use client";

import { Copy, Mail } from "lucide-react";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import type { InvitationLink } from "../types";

/**
 * Shows a new invitation link, once. The owner copies it or opens their own mail program;
 * this application does not send e-mail by itself (BUILD_PHASES D28).
 */
export function InvitationLinkDialog({
  link,
  onClose,
}: {
  link: InvitationLink;
  onClose: () => void;
}) {
  const [copyState, setCopyState] = useState<Pick<FormState, "status" | "message">>({
    status: "idle",
  });

  // Rendered only after a click, so `window` is always there.
  const url = `${window.location.origin}/pozivnica/${link.token}`;
  const validUntil = formatDate(link.expiresAt);
  const mailto =
    `mailto:${encodeURIComponent(link.email)}` +
    `?subject=${encodeURIComponent(t("invitations.emailSubject"))}` +
    `&body=${encodeURIComponent(t("invitations.emailBody", { link: url, date: validUntil }))}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState({ status: "success", message: t("invitations.copied") });
    } catch {
      setCopyState({ status: "error", message: t("invitations.copyFailed") });
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("invitations.linkTitle")}
      description={t("invitations.linkDescription", { name: link.fullName, date: validUntil })}
      footer={
        <>
          <Button onClick={copy} icon={<Copy aria-hidden="true" className="size-5" />}>
            {t("invitations.copy")}
          </Button>
          <a href={mailto} className={buttonClasses({ variant: "secondary" })}>
            <Mail aria-hidden="true" className="size-5" />
            {t("invitations.sendEmail")}
          </a>
          <Button variant="ghost" onClick={onClose}>
            {t("invitations.done")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Input
          label={t("invitations.linkLabel")}
          value={url}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
        <FormMessage state={copyState} />
        <p className="text-sm text-slate-600">{t("invitations.linkOnce")}</p>
      </div>
    </Dialog>
  );
}
