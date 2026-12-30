import { MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ConversationList } from "@/features/communication/components/conversation-list";
import { listConversations } from "@/features/communication/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("comments.inbox.title") };

// "Poruke" (SRS 3.3, 10.1): every conversation of the clinic with the laboratory, one per
// job, the one with the newest message first, with what the dentist has not read yet. A
// conversation is opened on the page of its job, where it is also marked as read.
export default async function MessagesPage() {
  const reading = begin(() => listConversations());
  await requireRole("dentist");
  const conversations = await reading;

  return (
    <>
      <PageHeader title={t("comments.inbox.title")} />
      <p className="-mt-3 mb-6 text-slate-700">{t("comments.inbox.description")}</p>
      {conversations.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessagesSquare />}
            title={t("comments.inbox.empty")}
            description={t("comments.inbox.emptyHint")}
          />
        </Card>
      ) : (
        <ConversationList conversations={conversations} jobPath="/doktor/poslovi" />
      )}
    </>
  );
}
