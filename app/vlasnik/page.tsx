import { UserCheck } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PendingDentists } from "@/features/accounts/components/pending-dentists";
import { listClinicOptions, listPendingDentists } from "@/features/accounts/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("owner.home.title") };

// The owner's home. In this phase: dentists waiting for approval. The operational
// dashboard arrives with jobs (Phase 8). No financial figures are ever shown here.
export default async function OwnerHomePage() {
  const user = await requireRole("owner");
  const [pending, clinics] = await Promise.all([listPendingDentists(), listClinicOptions()]);

  return (
    <>
      <PageHeader title={t("common.welcome", { name: user.fullName })} />
      <section>
        <SectionTitle>{t("owner.home.pendingTitle")}</SectionTitle>
        {pending.length === 0 ? (
          <Card>
            <EmptyState icon={<UserCheck />} title={t("owner.home.pendingEmpty")} />
          </Card>
        ) : (
          <PendingDentists dentists={pending} clinics={clinics} />
        )}
      </section>
    </>
  );
}
