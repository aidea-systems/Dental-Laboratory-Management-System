import type { ClinicKind } from "@/features/clinics/kind";
import { Lock, MessagesSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDate, formatDateTime } from "@/lib/format";
import { beginAs } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { getExternalThread, getInternalThread, type ThreadComment } from "../queries";
import {
  ExternalCommentForm,
  InternalCommentForm,
  MarkExternalRead,
  MarkInternalRead,
} from "./comment-forms";

// The two threads of a job card (SRS 10). For the owner, who has both on one page, they
// must not be mistaken for each other: each has its own colour, its own icon, a badge that
// names who reads it, a sentence that says the same in words, and a send button that names
// the audience. They are two components over two tables; nothing switches one into the
// other.

function CommentList({
  comments,
  label,
  empty,
  authorOf,
  withTime,
}: {
  comments: ThreadComment[];
  label: string;
  empty: string;
  authorOf: (comment: ThreadComment) => string;
  /** False on an employee's screen, which shows no time of day (SRS 7.3). */
  withTime: boolean;
}) {
  if (comments.length === 0) return <p className="mt-4 text-slate-700">{empty}</p>;

  return (
    <ol aria-label={label} className="mt-4 flex flex-col gap-3">
      {comments.map((comment) => (
        <li
          key={comment.id}
          className={cn(
            "rounded-xl border bg-white p-3",
            comment.mine ? "border-slate-300 sm:ml-8" : "border-slate-200 sm:mr-8",
          )}
        >
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-semibold text-slate-900">{authorOf(comment)}</span>
            <span>
              {withTime ? formatDateTime(comment.createdAt) : formatDate(comment.createdAt)}
            </span>
            {comment.unread ? <Badge tone="brand">{t("comments.unread")}</Badge> : null}
          </p>
          <p className="mt-1 break-words whitespace-pre-line text-slate-900">{comment.body}</p>
        </li>
      ))}
    </ol>
  );
}

/**
 * Starts reading the conversation with the clinic, beside the page's role check. The
 * person is the one in the session, the same the page later gives `ExternalThread`.
 */
export function preloadExternalThread(jobId: string, viewer: "owner" | "dentist") {
  void beginAs((me) => getExternalThread(jobId, viewer, me));
}

/** Starts reading the laboratory's own notes, beside the page's role check. */
export function preloadInternalThread(jobId: string) {
  void beginAs((me) => getInternalThread(jobId, me));
}

/**
 * "Poruke s ordinacijom" on the owner's card, "Poruke s laboratorijem" on a dentist's
 * page. To a dentist the laboratory is "Laboratorij", whoever wrote (D5).
 */
export async function ExternalThread({
  jobId,
  viewer,
  userId,
  clinicName,
  canSend,
  kind,
}: {
  jobId: string;
  viewer: "owner" | "dentist";
  userId: string;
  /** For the owner: the clinic that reads the thread. */
  clinicName?: string;
  canSend: boolean;
  /** Whose job it is: a clinic's, or a partner laboratory's. */
  kind?: ClinicKind | null;
}) {
  const thread = await getExternalThread(jobId, viewer, userId);
  const owner = viewer === "owner";

  const authorOf = (comment: ThreadComment) => {
    if (comment.mine) return t("comments.you");
    if (comment.fromLaboratory && !owner) return t("comments.laboratory");
    return (
      comment.authorName ??
      (comment.fromLaboratory ? t("comments.laboratory") : tk(kind, "comments.clinic"))
    );
  };

  return (
    <Card id="poruke" className="scroll-mt-20 border-blue-300 bg-blue-50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CardTitle className="flex items-center gap-2">
          <MessagesSquare aria-hidden="true" className="size-6 shrink-0 text-blue-800" />
          {owner ? t("comments.external.titleOwner") : t("comments.external.titleDentist")}
        </CardTitle>
        {owner ? <Badge tone="info">{t("comments.external.badgeOwner")}</Badge> : null}
      </div>
      <CardDescription className="mt-1 text-slate-800">
        {owner
          ? t("comments.external.audienceOwner", { clinic: clinicName ?? "" })
          : tk(kind, "comments.external.audienceDentist")}
      </CardDescription>
      <CommentList
        comments={thread.comments}
        label={owner ? t("comments.external.listLabel") : t("comments.external.listLabelDentist")}
        empty={t("comments.external.empty")}
        authorOf={authorOf}
        withTime
      />
      {canSend ? (
        <ExternalCommentForm jobId={jobId} viewer={viewer} />
      ) : (
        <p className="mt-4 text-slate-700">{t("comments.external.closed")}</p>
      )}
      {thread.unreadCount > 0 ? <MarkExternalRead jobId={jobId} lastSeq={thread.lastSeq} /> : null}
    </Card>
  );
}

/**
 * "Interne napomene": the owner and the employees. A dentist's page never renders it, and
 * the database would give a dentist nothing if it did.
 */
export async function InternalThread({
  jobId,
  viewer,
  userId,
  canSend,
}: {
  jobId: string;
  viewer: "owner" | "employee";
  userId: string;
  canSend: boolean;
}) {
  const thread = await getInternalThread(jobId, userId);
  const owner = viewer === "owner";

  const authorOf = (comment: ThreadComment) =>
    comment.mine ? t("comments.you") : (comment.authorName ?? t("comments.unknownAuthor"));

  return (
    <Card id="napomene" className="scroll-mt-20 border-amber-400 bg-amber-50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CardTitle className="flex items-center gap-2">
          <Lock aria-hidden="true" className="size-6 shrink-0 text-amber-800" />
          {t("comments.internal.title")}
        </CardTitle>
        <Badge tone="warning">{t("comments.internal.badge")}</Badge>
      </div>
      <CardDescription className="mt-1 text-slate-800">
        {owner ? t("comments.internal.audienceOwner") : t("comments.internal.audienceEmployee")}
      </CardDescription>
      <CommentList
        comments={thread.comments}
        label={t("comments.internal.listLabel")}
        empty={t("comments.internal.empty")}
        authorOf={authorOf}
        withTime={owner}
      />
      {canSend ? <InternalCommentForm jobId={jobId} viewer={viewer} /> : null}
      {thread.unreadCount > 0 ? <MarkInternalRead jobId={jobId} lastSeq={thread.lastSeq} /> : null}
    </Card>
  );
}
