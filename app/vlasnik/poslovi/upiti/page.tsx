import { Inbox, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { InquiryList, JobsTabs } from "@/features/inquiries/components/inquiry-list";
import {
  INQUIRY_LIST_LIMIT,
  listOpenInquiries,
  listRejectedInquiries,
} from "@/features/inquiries/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("inquiries.title") };

// The inquiries dentists have sent (SRS 4.1, Method A): the ones that wait, the one that has
// waited longest first, and below them the ones rejected most recently. An inquiry that is
// accepted leaves this list and appears among the jobs in production.
export default async function InquiriesPage() {
  const reading = begin(() => Promise.all([listOpenInquiries(), listRejectedInquiries()]));
  const owner = await requireRole("owner");
  const [open, rejected] = await reading;
  const toDecide = open.filter((inquiry) => !inquiry.needsInfo).length;

  return (
    <>
      <PageHeader
        title={t("jobs.title")}
        action={
          <Link href="/vlasnik/poslovi/novi" className={buttonClasses()}>
            <Plus aria-hidden="true" className="size-5" />
            {t("jobs.new")}
          </Link>
        }
      />
      <JobsTabs current="inquiries" toDecide={toDecide} free={owner.laboratoryTier === "free"} />

      {open.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Inbox />}
            title={t("inquiries.list.empty")}
            description={t("inquiries.list.emptyHint")}
          />
        </Card>
      ) : (
        <>
          <InquiryList inquiries={open} />
          {open.length >= INQUIRY_LIST_LIMIT ? (
            <p className="mt-4 text-center text-slate-600">
              {t("inquiries.list.limited", { count: open.length })}
            </p>
          ) : null}
        </>
      )}

      {rejected.length > 0 ? (
        <section className="mt-8" aria-label={t("inquiries.list.rejectedTitle")}>
          <SectionTitle>{t("inquiries.list.rejectedTitle")}</SectionTitle>
          <InquiryList inquiries={rejected} />
        </section>
      ) : null}
    </>
  );
}
