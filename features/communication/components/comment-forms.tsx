"use client";

import { Lock, Send } from "lucide-react";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import {
  markExternalReadAction,
  markInternalReadAction,
  sendExternalCommentAction,
  sendInternalCommentAction,
} from "../actions";
import { COMMENT_MAX_LENGTH } from "../schemas";

// Two forms, one per thread, each tied to its own action. There is deliberately no
// property that chooses the thread: a form that can send to the doctor cannot be turned
// into one that sends to the employees, or the other way round (BUILD_PHASES Phase 7:
// "Never use one box with a switch"). The button of each names who will read the text.

type SendAction = (previous: FormState, formData: FormData) => Promise<FormState>;

/** The box and the button. Not exported: only the two forms below decide what it sends. */
function CommentBox({
  action,
  label,
  submitLabel,
  sentMessage,
  variant,
  icon,
  onSent,
}: {
  action: SendAction;
  label: string;
  submitLabel: string;
  sentMessage: string;
  variant: ButtonVariant;
  icon: ReactNode;
  onSent: () => void;
}) {
  const toast = useToast();
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await action(previous, formData);
      if (result.status === "success") {
        toast.success(sentMessage);
        onSent();
      }
      return result;
    },
    idleState,
  );

  return (
    <form action={formAction} noValidate className="mt-4 flex flex-col gap-3">
      <FormMessage state={state.status === "error" ? state : { status: "idle" }} />
      <Textarea
        label={label}
        name="body"
        rows={3}
        maxLength={COMMENT_MAX_LENGTH}
        defaultValue={state.values?.body ?? ""}
        error={state.fieldErrors?.body}
      />
      <div>
        <Button type="submit" variant={variant} loading={pending} icon={icon}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/**
 * The external thread: the owner writes to the doctor ("Pošalji doktoru"), a dentist to
 * the laboratory.
 */
export function ExternalCommentForm({
  jobId,
  viewer,
}: {
  jobId: string;
  viewer: "owner" | "dentist";
}) {
  // A new box after each message, so the text that was sent is gone from it.
  const [sent, setSent] = useState(0);
  const owner = viewer === "owner";

  return (
    <CommentBox
      key={sent}
      action={sendExternalCommentAction.bind(null, jobId)}
      label={owner ? t("comments.external.fieldOwner") : t("comments.external.fieldDentist")}
      submitLabel={owner ? t("comments.external.sendOwner") : t("comments.external.sendDentist")}
      sentMessage={owner ? t("comments.external.sentOwner") : t("comments.external.sentDentist")}
      variant="primary"
      icon={<Send aria-hidden="true" className="size-5" />}
      onSent={() => setSent((count) => count + 1)}
    />
  );
}

/**
 * The internal thread: the owner writes to the employees ("Pošalji zaposlenicima"), an
 * employee to the laboratory.
 */
export function InternalCommentForm({
  jobId,
  viewer,
}: {
  jobId: string;
  viewer: "owner" | "employee";
}) {
  const [sent, setSent] = useState(0);
  const owner = viewer === "owner";

  return (
    <CommentBox
      key={sent}
      action={sendInternalCommentAction.bind(null, jobId)}
      label={owner ? t("comments.internal.fieldOwner") : t("comments.internal.fieldEmployee")}
      submitLabel={owner ? t("comments.internal.sendOwner") : t("comments.internal.sendEmployee")}
      sentMessage={owner ? t("comments.internal.sentOwner") : t("comments.internal.sentEmployee")}
      variant="secondary"
      icon={<Lock aria-hidden="true" className="size-5" />}
      onSent={() => setSent((count) => count + 1)}
    />
  );
}

/**
 * Records that the person has the external thread in front of them. It runs in the
 * browser, once the page is really shown: a page that is only fetched ahead of a click
 * marks nothing as read. `lastSeq` makes it run again when a new message arrives.
 */
export function MarkExternalRead({ jobId, lastSeq }: { jobId: string; lastSeq: number }) {
  useEffect(() => {
    void markExternalReadAction(jobId).catch(() => {});
  }, [jobId, lastSeq]);
  return null;
}

/** The same for the internal thread. */
export function MarkInternalRead({ jobId, lastSeq }: { jobId: string; lastSeq: number }) {
  useEffect(() => {
    void markInternalReadAction(jobId).catch(() => {});
  }, [jobId, lastSeq]);
  return null;
}
