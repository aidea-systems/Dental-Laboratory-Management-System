import { MailPlus } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InvitationsList } from "@/features/accounts/components/invitations-list";
import { InviteButton } from "@/features/accounts/components/invite-button";
import { UsersList } from "@/features/accounts/components/users-list";
import { listClinicOptions, listInvitations, listUsers } from "@/features/accounts/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("users.title") };

export default async function UsersPage() {
  const reading = begin(() =>
    Promise.all([listUsers(), listInvitations(), listClinicOptions("kept")]),
  );
  const owner = await requireRole("owner");
  requireFullTier(owner);
  const [users, invitations, clinics] = await reading;

  return (
    <>
      <PageHeader title={t("users.title")} action={<InviteButton label={t("invitations.new")} />} />
      {/* Why "Doktor" is not among the roles: the owner of the platform, 2026-12-31. */}
      <p className="mb-6 text-slate-700">{t("users.dentistsHint")}</p>
      <div className="flex flex-col gap-8">
        <section>
          <SectionTitle>{t("users.accounts")}</SectionTitle>
          <UsersList users={users} clinics={clinics} currentUserId={owner.id} />
        </section>

        <section>
          <SectionTitle>{t("invitations.title")}</SectionTitle>
          {invitations.length === 0 ? (
            <Card>
              <EmptyState icon={<MailPlus />} title={t("invitations.empty")} />
            </Card>
          ) : (
            <InvitationsList invitations={invitations} />
          )}
        </section>
      </div>
    </>
  );
}
