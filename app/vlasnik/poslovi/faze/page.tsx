import { Factory } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { BoardCard, BoardColumn } from "@/features/overview/components/board";
import { groupByStage } from "@/features/overview/stages";
import { listJobsInProduction, OVERVIEW_LIMIT } from "@/features/overview/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.stages.title") };

// The phase board (SRS 17, D22): the jobs in production, one column per stage name. Stages
// with the same name from different templates share a column: the name counts without
// case, extra spaces and marks. Read-only, because completing a stage requires a note and
// the material that was used.
export default async function StageBoardPage() {
  const reading = begin(() => Promise.all([listJobsInProduction(), countInquiriesToDecide()]));
  requireFullTier(await requireRole("owner"));
  const [{ jobs, total }, toDecide] = await reading;
  const columns = groupByStage(jobs, t("overview.stages.none"));
  const today = todayInZagreb();

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} />
      <JobsTabs current="stages" toDecide={toDecide} />
      <p className="-mt-2 mb-6 text-slate-700">{t("overview.stages.description")}</p>
      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon={<Factory />} title={t("overview.stages.empty")} />
        </Card>
      ) : (
        <>
          <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {columns.map((column) => (
              <BoardColumn key={column.key} title={column.name} count={column.jobs.length}>
                {column.jobs.map((job) => (
                  <BoardCard key={job.id} job={job} today={today} stage="holder" />
                ))}
              </BoardColumn>
            ))}
          </div>
          {total > jobs.length ? (
            <p className="mt-4 text-center text-slate-600">
              {t("overview.stages.limited", { count: OVERVIEW_LIMIT })}
            </p>
          ) : null}
        </>
      )}
    </Wide>
  );
}
