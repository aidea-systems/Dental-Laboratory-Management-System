import { Archive, SearchX } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { JobFilters } from "@/features/overview/components/job-filters";
import { JobRows } from "@/features/overview/components/job-rows";
import {
  isFiltered,
  parseJobFilters,
  type JobFilters as Filters,
} from "@/features/overview/filters";
import { listFilterOptions, listOwnerJobs } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.archive.title") };

const BASE = "/vlasnik/poslovi/arhiva";

/** Unless the owner chose an order, the archive shows what was archived last first. */
function archiveOrder(filters: Filters): Filters {
  return filters.sort === "default" ? { ...filters, sort: "archived", descending: true } : filters;
}

// The archive (SRS 13.3, 21.2): jobs the owner moved here after delivery, and closed ones.
// A job opens from here with everything it had: stages, notes, materials, files and both
// conversations. Nothing in the archive can be changed until the job is restored (D18).
export default async function ArchivePage({ searchParams }: PageProps<"/vlasnik/poslovi/arhiva">) {
  const filters = parseJobFilters(await searchParams);
  const reading = begin(() =>
    Promise.all([
      listOwnerJobs(archiveOrder(filters), "archived"),
      listFilterOptions(),
      countInquiriesToDecide(),
    ]),
  );
  const owner = await requireRole("owner");
  const [{ jobs, total }, options, toDecide] = await reading;

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} />
      <JobsTabs current="archive" toDecide={toDecide} free={owner.laboratoryTier === "free"} />
      <p className="-mt-2 mb-6 text-slate-700">{t("overview.archive.description")}</p>
      <JobFilters base={BASE} filters={filters} options={options} archive />
      {jobs.length === 0 ? (
        <Card>
          {isFiltered(filters) ? (
            <EmptyState
              icon={<SearchX />}
              title={t("overview.list.empty")}
              description={t("overview.list.emptyHint")}
            />
          ) : (
            <EmptyState
              icon={<Archive />}
              title={t("overview.archive.empty")}
              description={t("overview.archive.emptyHint")}
            />
          )}
        </Card>
      ) : (
        <>
          <p role="status" className="mb-3 text-slate-700">
            {tPlural("overview.list.found", total)}
          </p>
          <JobRows
            jobs={jobs}
            total={total}
            base={BASE}
            filters={filters}
            today={todayInZagreb()}
            simple={owner.laboratoryTier === "free"}
          />
        </>
      )}
    </Wide>
  );
}
