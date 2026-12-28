import { Inbox, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PendingDentists } from "@/features/accounts/components/pending-dentists";
import { listClinicOptions, listPendingDentists } from "@/features/accounts/queries";
import { InquiryList } from "@/features/inquiries/components/inquiry-list";
import { listOpenInquiries } from "@/features/inquiries/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("owner.home.title") };

// The owner's home: what is waiting for the owner. Inquiries dentists have sent, and
// dentists waiting for approval. The operational dashboard arrives with the owner's views
// (Phase 8). No financial figures are ever shown here.
export default async function OwnerHomePage() {
  const user = await requireRole("owner");
  const [pending, clinics, inquiries] = await Promise.all([
    listPendingDentists(),
    listClinicOptions(),
    listOpenInquiries(),
  ]);
  // The ones the owner has to answer; those waiting for a clinic's answer are not shown.
  const toDecide = inquiries.filter((inquiry) => !inquiry.needsInfo);
  const HOME_INQUIRIES = 5;

  return (
    <>
      <PageHeader title={t("common.welcome", { name: user.fullName })} />
      <section className="mb-8" aria-label={t("inquiries.home.title")}>
        <SectionTitle
          action={
            <Link
              href="/vlasnik/poslovi/upiti"
              className="inline-flex min-h-12 items-center rounded-lg font-medium text-brand-800 hover:underline"
            >
              {t("inquiries.home.all")}
            </Link>
          }
        >
          {t("inquiries.home.title")}
        </SectionTitle>
        {toDecide.length === 0 ? (
          <Card>
            <EmptyState icon={<Inbox />} title={t("inquiries.home.empty")} />
          </Card>
        ) : (
          <>
            <InquiryList inquiries={toDecide.slice(0, HOME_INQUIRIES)} />
            {toDecide.length > HOME_INQUIRIES ? (
              <p className="mt-3 text-slate-600">
                {t("inquiries.home.more", { count: toDecide.length - HOME_INQUIRIES })}
              </p>
            ) : null}
          </>
        )}
      </section>
      <section aria-label={t("owner.home.pendingTitle")}>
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
