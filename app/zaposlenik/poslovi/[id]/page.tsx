import { CircleCheck, ClipboardX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink } from "@/components/layout/back-link";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  InternalFiles,
  preloadInternalFiles,
} from "@/features/communication/components/internal-files";
import { InternalThread, preloadInternalThread } from "@/features/communication/components/threads";
import { listCorrectionInstructions } from "@/features/corrections/queries";
import {
  JobStatusBadge,
  PriorityBadge,
  StageStatusBadge,
} from "@/features/jobs/components/job-badges";
import { describeJobEvent, jobSpoken } from "@/features/jobs/labels";
import { StageMaterialsList } from "@/features/materials/components/stage-materials-list";
import { listJobMaterials } from "@/features/materials/queries";
import { JobTitle } from "@/features/jobs/components/job-title";
import { AssignmentHistory } from "@/features/production/components/assignment-history";
import { TakeButton, TakeOverButton } from "@/features/production/components/stage-actions";
import {
  currentStageOf,
  getProductionJob,
  listStageAssignments,
  type ProductionStage,
} from "@/features/production/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { EMPTY_VALUE, formatDate, formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.mine.title") };

function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">{children ?? EMPTY_VALUE}</dd>
    </div>
  );
}

/**
 * An entry a dentist can be the author of. An employee does not know the names of
 * dentists' accounts, so such an entry without a known author is "Ordinacija".
 */
function isClinicEvent(type: string): boolean {
  return type === "correction.requested" || type === "prototype.approved";
}

/** What the person can do with the stage that is on turn, and the one button for it. */
function CurrentStage({
  jobId,
  jobNumber,
  stage,
  userId,
}: {
  jobId: string;
  jobNumber: string;
  stage: ProductionStage;
  userId: string;
}) {
  const unknown = t("production.assignments.unknown");
  let sentence: string;
  let action: ReactNode = null;

  if (stage.status === "available") {
    sentence = t("production.job.free");
    action = <TakeButton stageId={stage.id} jobNumber={jobNumber} />;
  } else if (stage.status === "in_progress" && stage.assigneeId === userId) {
    sentence = t("production.job.yours");
    action = (
      <Link
        href={`/zaposlenik/poslovi/${jobId}/zavrsi`}
        className={buttonClasses({ size: "lg", fullWidth: true })}
      >
        <CircleCheck aria-hidden="true" className="size-6" />
        {t("production.complete.button")}
      </Link>
    );
  } else if (stage.status === "in_progress") {
    const name = stage.assigneeName ?? unknown;
    sentence = t("production.job.others", { name });
    action = <TakeOverButton stage={stage} assigneeName={name} />;
  } else if (stage.status === "awaiting_owner") {
    sentence = t("production.job.awaitingOwner");
  } else if (stage.status === "awaiting_dentist") {
    sentence = t("production.job.awaitingDentist");
  } else {
    // Paused: a dentist asked for a correction, and the owner has not decided yet (D16).
    sentence = t("production.job.pausedHint");
  }

  return (
    <Card className="flex flex-col gap-3 border-brand-300">
      <div>
        <p className="text-sm font-medium text-slate-600">{t("production.job.current")}</p>
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-semibold break-words text-slate-900">
            {t("production.job.currentStage", { stage: stage.name })}
          </span>
          <StageStatusBadge status={stage.status} />
        </p>
        <p className="text-slate-800">{sentence}</p>
        {stage.description ? (
          <p className="mt-1 break-words whitespace-pre-line text-slate-700">{stage.description}</p>
        ) : null}
      </div>
      {action}
    </Card>
  );
}

// A job in production as an employee sees it (D1, SRS 7.7): what is made, for which clinic
// and dentist, the owner's instruction, the stages with the notes left on them, and who
// had which stage. Nothing about the patient and none of the clinic's files: the database
// does not give either to an employee.
//
// From Phase 7 the page also holds what the owner wrote about a correction (D3: the
// employee reads the owner's instruction, never the dentist's words), the laboratory's
// internal notes and its internal files. The messages with the clinic are not here, and
// the database gives an employee none of them.
export default async function EmployeeJobPage({ params }: PageProps<"/zaposlenik/poslovi/[id]">) {
  const { id } = await params;
  const reading = begin(() =>
    Promise.all([
      getProductionJob(id),
      listStageAssignments(id),
      listJobMaterials(id),
      listCorrectionInstructions(id),
    ]),
  );
  // The two parts of the page that read by themselves.
  preloadInternalThread(id);
  preloadInternalFiles(id);
  const user = await requireRole("employee");
  const [job, assignments, usedMaterials, instructions] = await reading;

  // A finished job, or one reached through an old notification: said plainly, with the way
  // back, instead of a "page not found".
  if (!job) {
    return (
      <>
        <BackLink href="/zaposlenik">{t("production.job.back")}</BackLink>
        <Card>
          <EmptyState
            icon={<ClipboardX />}
            title={t("production.job.gone")}
            description={t("production.job.goneHint")}
          />
        </Card>
      </>
    );
  }

  const current = currentStageOf(job.stages);

  return (
    <>
      <BackLink href="/zaposlenik">{t("production.job.back")}</BackLink>
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold text-slate-900">
          <JobTitle number={job.number} patientName={job.patientName} />
        </h1>
        <JobStatusBadge status={job.status} />
        <PriorityBadge priority={job.priority} />
      </div>

      <div className="flex flex-col gap-6">
        {current ? (
          <CurrentStage
            jobId={job.id}
            jobNumber={jobSpoken(job)}
            stage={current}
            userId={user.id}
          />
        ) : job.status === "correction" ? (
          // A finished job a dentist wants corrected: no stage is on turn until the owner
          // says where the work continues.
          <Card className="border-brand-300">
            <p className="text-slate-800">{t("production.job.correctionNoStage")}</p>
          </Card>
        ) : null}

        {/* What to fix, in the owner's words. The newest instruction first: it is the one
            the work continues with. Only the day is shown (SRS 7.3). */}
        {instructions.length > 0 ? (
          <Card className="border-amber-400 bg-amber-50">
            <CardTitle>{t("production.job.correctionInstructions")}</CardTitle>
            <ul
              aria-label={t("production.job.correctionInstructions")}
              className="mt-4 flex flex-col gap-3"
            >
              {instructions.toReversed().map((item) => (
                <li key={item.id} className="rounded-xl border border-amber-300 bg-white p-3">
                  <p className="text-sm text-slate-600">
                    {t("production.job.correctionInstructionFor", {
                      stage: item.stageName ?? EMPTY_VALUE,
                      date: formatDate(item.createdAt),
                    })}
                  </p>
                  <p className="mt-1 break-words whitespace-pre-line text-slate-900">
                    {item.instruction}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card>
          <CardTitle>{t("production.job.work")}</CardTitle>
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={t("jobs.fields.workType")}>{job.workTypeName}</Fact>
            <Fact label={t("jobs.fields.deadline")}>
              {job.deadline ? formatDate(job.deadline) : t("jobs.noDeadline")}
            </Fact>
            <Fact label={t("jobs.fields.clinic")}>{job.clinicName}</Fact>
            <Fact label={t("jobs.fields.dentist")}>{job.dentistName}</Fact>
            <Fact label={t("jobs.fields.description")} wide>
              {job.description}
            </Fact>
          </dl>
        </Card>

        <Card>
          <CardTitle>{t("production.job.instruction")}</CardTitle>
          <p className="mt-4 break-words whitespace-pre-line text-slate-900">
            {job.labInstruction ?? t("production.job.noInstruction")}
          </p>
        </Card>

        <Card>
          <CardTitle>{t("production.job.stages")}</CardTitle>
          <ol className="mt-4 flex flex-col gap-2">
            {job.stages.map((stage) => (
              <li
                key={stage.id}
                className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-slate-700 ring-1 ring-slate-300"
                >
                  {stage.sequence}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold break-words text-slate-900">{stage.name}</span>
                    <StageStatusBadge status={stage.status} />
                    {stage.kind === "prototype_approval" ? (
                      <Badge tone="info">{t("stages.kind.prototype_approval")}</Badge>
                    ) : null}
                    {stage.round > 1 ? (
                      <Badge>{t("jobs.card.round", { round: stage.round })}</Badge>
                    ) : null}
                  </p>
                  {stage.description ? (
                    <p className="break-words whitespace-pre-line text-slate-700">
                      {stage.description}
                    </p>
                  ) : null}
                  {/* Who and on which day. No start and no duration: nothing here counts
                      time (SRS 7.3). */}
                  {stage.status === "completed" && stage.kind === "prototype_approval" ? (
                    // Nobody of the laboratory completes it: it ends with the approval.
                    <p className="mt-1 text-sm text-slate-600">
                      {t("production.job.approvedOn", { date: formatDate(stage.completedAt) })}
                    </p>
                  ) : stage.status === "completed" ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {t("production.job.completedBy", {
                        name: stage.completedByName ?? t("production.assignments.unknown"),
                        date: formatDate(stage.completedAt),
                      })}
                    </p>
                  ) : stage.assigneeName ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {t("production.job.assignee", { name: stage.assigneeName })}
                    </p>
                  ) : null}
                  {stage.workTypeName ? (
                    <p className="mt-1 text-sm break-words text-slate-600">
                      {t("production.job.stageKind", { name: stage.workTypeName })}
                    </p>
                  ) : null}
                  {stage.note ? (
                    <p className="mt-1 break-words whitespace-pre-line text-slate-800">
                      {t("production.job.stageNote", { note: stage.note })}
                    </p>
                  ) : null}
                  {/* Material, LOT and quantity; never a price (BUILD_PHASES 4.8). */}
                  <StageMaterialsList
                    items={usedMaterials.filter((item) => item.stageId === stage.id)}
                  />
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <AssignmentHistory assignments={assignments} />

        <InternalThread jobId={job.id} viewer="employee" userId={user.id} canSend />
        <InternalFiles jobId={job.id} canAdd />

        <Card>
          <CardTitle>{t("jobs.card.history")}</CardTitle>
          {job.history.length === 0 ? (
            <p className="mt-4 text-slate-700">{t("jobs.card.noHistory")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {job.history.map((entry) => (
                <li key={entry.id} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-slate-900">{describeJobEvent(entry.type, entry.details)}</p>
                  <p className="text-sm text-slate-600">
                    {`${entry.actorName ?? (isClinicEvent(entry.type) ? t("comments.clinic") : t("jobs.history.unknownActor"))} · ${formatDateTime(entry.createdAt)}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
