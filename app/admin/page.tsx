import { MailPlus } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InvitationsList } from "@/features/accounts/components/invitations-list";
import { InviteButton } from "@/features/accounts/components/invite-button";
import { UsersList } from "@/features/accounts/components/users-list";
import { listClinicOptions, listInvitations, listUsers } from "@/features/accounts/queries";
import { adminInvitableRoles } from "@/features/accounts/schemas";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("users.title") };

/**
 * The system administrator's home: every account and every invitation, the owners'
 * included. It is the owner's "Korisnici" with one role more to invite. Nothing of a
 * laboratory's work is here, and the database gives this role none of it.
 */
export default async function AdminAccountsPage() {
  const reading = begin(() => Promise.all([listUsers(), listInvitations(), listClinicOptions()]));
  const admin = await requireRole("admin");
  const [users, invitations, clinics] = await reading;

  return (
    <>
      <PageHeader
        title={t("users.title")}
        action={
          <InviteButton
            clinics={clinics}
            roles={adminInvitableRoles}
            label={t("invitations.new")}
          />
        }
      />
      <p className="mb-6 text-slate-700">{t("admin.accountsHint")}</p>
      <div className="flex flex-col gap-8">
        <section>
          <SectionTitle>{t("users.accounts")}</SectionTitle>
          <UsersList users={users} clinics={clinics} currentUserId={admin.id} viewer="admin" />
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
