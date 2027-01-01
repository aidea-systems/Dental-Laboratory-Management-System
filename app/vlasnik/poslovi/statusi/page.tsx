import type { Metadata, Route } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import type { JobStatus } from "@/features/jobs/labels";
import { BoardCard, BoardColumn } from "@/features/overview/components/board";
import { jobListPath, type StatusFilter } from "@/features/overview/filters";
import { listBoardColumn } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.board.title") };

/** UPIT, ZAPOČETO, KOREKCIJA, GOTOVO (SRS 5.1, 17), and the full list behind each. */
const COLUMNS: { status: JobStatus; all: string }[] = [
  { status: "inquiry", all: "/vlasnik/poslovi/upiti" },
  ...(["started", "correction", "done"] satisfies StatusFilter[]).map((status) => ({
    status,
    all: jobListPath("/vlasnik/poslovi", { status }),
  })),
];

// The status board (SRS 17): one column per status, each in the default order (priority,
// then the nearest deadline). Jobs that are archived, rejected or cancelled are not on it
// (D10). It is read-only: BUILD_PHASES Phase 8 leaves drag and drop out, because each move
// has its own required data.
export default async function StatusBoardPage() {
  const reading = begin(() =>
    Promise.all([
      Promise.all(COLUMNS.map((column) => listBoardColumn(column.status))),
      countInquiriesToDecide(),
    ]),
  );
  const owner = await requireRole("owner");
  const [columns, toDecide] = await reading;
  const today = todayInZagreb();

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} />
      <JobsTabs current="board" toDecide={toDecide} free={owner.laboratoryTier === "free"} />
      <p className="-mt-2 mb-6 text-slate-700">{t("overview.board.description")}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((column, index) => {
          const { jobs, total } = columns[index] ?? { jobs: [], total: 0 };
          return (
            <BoardColumn
              key={column.status}
              title={t(`jobs.status.${column.status}`)}
              count={total}
              footer={
                total > jobs.length ? (
                  <Link
                    href={column.all as Route}
                    className="mt-2 inline-flex min-h-12 items-center rounded-lg px-1 font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                  >
                    {t("overview.board.more", { count: total })}
                  </Link>
                ) : null
              }
            >
              {jobs.map((job) => (
                <BoardCard key={job.id} job={job} today={today} />
              ))}
            </BoardColumn>
          );
        })}
      </div>
    </Wide>
  );
}
