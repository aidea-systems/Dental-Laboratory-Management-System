import { ClipboardList, Plus, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { JobFilters } from "@/features/overview/components/job-filters";
import { JobRows } from "@/features/overview/components/job-rows";
import { isFiltered, parseJobFilters } from "@/features/overview/filters";
import { listFilterOptions, listOwnerJobs } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.title") };

const BASE = "/vlasnik/poslovi";

function NewJobLink() {
  return (
    <Link href="/vlasnik/poslovi/novi" className={buttonClasses()}>
      <Plus aria-hidden="true" className="size-5" />
      {t("jobs.new")}
    </Link>
  );
}

// The table of jobs (SRS 17) with its search (SRS 21.1), filters and sorting. Without a
// choice it holds the jobs that are neither archived nor closed, in the default order:
// priority, then the nearest deadline (SRS 14.3). A search also looks through the archive
// and the closed jobs (D10). Everything is in the address, so the numbers of the dashboard
// link straight to the list they count.
//
// Inquiries are not in this list: they are not jobs until the owner accepts them, and have
// a tab of their own. No patient data is shown here: this screen is often open on a
// monitor other people can see.
export default async function JobsPage({ searchParams }: PageProps<"/vlasnik/poslovi">) {
  const filters = parseJobFilters(await searchParams);
  const reading = begin(() =>
    Promise.all([listOwnerJobs(filters, "active"), listFilterOptions(), countInquiriesToDecide()]),
  );
  const owner = await requireRole("owner");
  const [{ jobs, total }, options, toDecide] = await reading;
  const filtered = isFiltered(filters);

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} action={<NewJobLink />} />
      <JobsTabs current="jobs" toDecide={toDecide} free={owner.laboratoryTier === "free"} />
      <JobFilters base={BASE} filters={filters} options={options} />
      {jobs.length === 0 ? (
        <Card>
          {filtered ? (
            <EmptyState
              icon={<SearchX />}
              title={t("overview.list.empty")}
              description={t("overview.list.emptyHint")}
            />
          ) : (
            <EmptyState
              icon={<ClipboardList />}
              title={t("jobs.empty")}
              description={t("jobs.emptyHint")}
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
