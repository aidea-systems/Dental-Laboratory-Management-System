import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { JobTitle } from "@/features/jobs/components/job-title";
import { formatDateTime } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import type { Conversation } from "../queries";

/**
 * "Poruke": the conversations between the laboratory and a clinic, one per job, the one
 * with the newest message first, with what the reader has not read yet. A conversation is
 * opened on the page of its job, where it is also marked as read.
 */
export function ConversationList({
  conversations,
  jobPath,
}: {
  conversations: Conversation[];
  /** Where a job's page is for this reader, for example "/doktor/poslovi". */
  jobPath: string;
}) {
  return (
    <ul aria-label={t("comments.inbox.title")} className="flex flex-col gap-3">
      {conversations.map((conversation) => (
        <li key={conversation.jobId}>
          <Link
            href={`${jobPath}/${conversation.jobId}#poruke` as Route}
            className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0">
                    <JobTitle
                      number={conversation.jobNumber}
                      patientName={conversation.patientName}
                      className="text-lg font-semibold text-slate-900"
                    />
                  </span>
                  {conversation.unreadCount > 0 ? (
                    <Badge tone="brand">
                      {tPlural("comments.inbox.unread", conversation.unreadCount)}
                    </Badge>
                  ) : null}
                </p>
                <p
                  className={
                    conversation.unreadCount > 0
                      ? "line-clamp-2 font-semibold break-words text-slate-900"
                      : "line-clamp-2 break-words text-slate-700"
                  }
                >
                  {conversation.lastFromLaboratory
                    ? t("comments.inbox.fromLaboratory", { text: conversation.lastBody })
                    : t("comments.inbox.fromClinic", { text: conversation.lastBody })}
                </p>
                <p className="mt-1 text-sm text-slate-600">{formatDateTime(conversation.lastAt)}</p>
              </div>
              <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}
