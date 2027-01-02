import { ClipboardX } from "lucide-react";
import type { Metadata, Route } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { jobTitle } from "@/features/jobs/labels";
import { listMaterialOptions } from "@/features/materials/queries";
import { CompleteStageForm } from "@/features/production/components/complete-stage-form";
import {
  assignableStaff,
  currentStageOf,
  getProductionJob,
  listActivePhrases,
  listStaff,
  nextStageOf,
} from "@/features/production/queries";
import { beginAs, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.complete.title") };

// "Završi fazu" (SRS 7.3): a page of its own, so the note has room on a phone and what is
// typed survives a refresh. It is offered only for the stage the person is working on;
// the database checks the same when the form arrives.
export default async function CompleteStagePage({
  params,
}: PageProps<"/zaposlenik/poslovi/[id]/zavrsi">) {
  const { id } = await params;
  const reading = beginAs((me) =>
    Promise.all([getProductionJob(id), listStaff(), listActivePhrases(), listMaterialOptions(me)]),
  );
  const user = await requireRole("employee");
  const [job, staff, phrases, materials] = await reading;

  const current = job ? currentStageOf(job.stages) : null;
  const mine =
    job && current && current.status === "in_progress" && current.assigneeId === user.id
      ? current
      : null;
  const back = (job ? `/zaposlenik/poslovi/${job.id}` : "/zaposlenik") as Route;

  if (!job || !mine) {
    return (
      <>
        <BackLink href={back}>
          {job ? t("production.complete.backToJob") : t("production.job.back")}
        </BackLink>
        <Card>
          <EmptyState
            icon={<ClipboardX />}
            title={t("production.complete.notYours")}
            description={t("production.complete.notYoursHint")}
          />
        </Card>
      </>
    );
  }

  const next = nextStageOf(job.stages);

  return (
    <>
      <BackLink href={back}>{t("production.complete.backToJob")}</BackLink>
      <PageHeader title={t("production.complete.title")} />
      <p className="mb-4 break-words text-slate-700">
        {t("production.complete.forStage", { number: jobTitle(job), stage: mine.name })}
      </p>
      {/* A form per stage: the next stage of the same job starts empty. */}
      <CompleteStageForm
        key={mine.id}
        userId={user.id}
        jobId={job.id}
        stageId={mine.id}
        phrases={phrases}
        materials={materials}
        colleagues={assignableStaff(staff, user.id).map(({ id: personId, name }) => ({
          id: personId,
          name,
        }))}
        next={next ? { name: next.name, kind: next.kind } : null}
        kinds={job.kinds}
      />
    </>
  );
}
