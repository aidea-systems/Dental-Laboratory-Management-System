import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { RetentionCategoryCard } from "@/features/retention/components/retention-category";
import { getRetentionOverview, listRetentionJobs } from "@/features/retention/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("retention.title") };

// Retention (BUILD_PHASES Phase 10, SRS 22.4): a period per category, the jobs whose
// period has ended or ends soon, and deletion by the owner, one job at a time. No period
// is set until the owner enters one, and nothing is ever deleted by itself.
export default async function RetentionPage() {
  const reading = begin(() => getRetentionOverview());
  await requireRole("owner");
  const states = await reading;
  const lists = await Promise.all(
    states.map((state) =>
      state.years === null ? Promise.resolve([]) : listRetentionJobs(state.category),
    ),
  );

  return (
    <>
      <BackLink href="/vlasnik/postavke">{t("retention.back")}</BackLink>
      <PageHeader title={t("retention.title")} />
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-2 text-slate-700">
          <p>{t("retention.intro")}</p>
          <p>{t("retention.never")}</p>
          <p className="font-medium text-slate-900">{t("retention.advice")}</p>
        </div>
        {states.map((state, index) => (
          <RetentionCategoryCard key={state.category} state={state} jobs={lists[index] ?? []} />
        ))}
        <div className="flex flex-col gap-2 text-sm text-slate-600">
          <p>{t("retention.stays")}</p>
          <p>{t("retention.backupNote")}</p>
        </div>
      </div>
    </>
  );
}
