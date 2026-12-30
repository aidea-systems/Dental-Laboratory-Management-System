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

// The owner's "Poruke": every conversation with a clinic, one per job, the one with the
// newest message first, with what the owner has not read yet. Only the conversations with
// clinics are here: what the laboratory says among itself stays on the job's page. A
// message can name a patient, so this page is reached on purpose and is not part of the
// dashboard.
export default async function OwnerMessagesPage() {
  const reading = begin(() => listConversations());
  await requireRole("owner");
  const conversations = await reading;

  return (
    <>
      <PageHeader title={t("comments.inbox.title")} />
      <p className="-mt-3 mb-6 text-slate-700">{t("comments.ownerInbox.description")}</p>
      {conversations.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessagesSquare />}
            title={t("comments.inbox.empty")}
            description={t("comments.ownerInbox.emptyHint")}
          />
        </Card>
      ) : (
        <ConversationList conversations={conversations} jobPath="/vlasnik/poslovi" />
      )}
    </>
  );
}
