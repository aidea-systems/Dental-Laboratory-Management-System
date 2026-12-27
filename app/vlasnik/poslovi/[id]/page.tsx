import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BackLink } from "@/components/layout/back-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/spinner";
import { JobFiles } from "@/features/files/components/job-files";
import {
  JobStatusBadge,
  PriorityBadge,
  StageStatusBadge,
} from "@/features/jobs/components/job-badges";
import { EditJobButton, EditStagesButton } from "@/features/jobs/components/job-card-actions";
import { describeJobEvent } from "@/features/jobs/labels";
import { getJob, getJobEditOptions, upcomingStagesOf } from "@/features/jobs/queries";
import { listStageNames } from "@/features/templates/queries";
import { requireRole } from "@/lib/auth/session";
import { EMPTY_VALUE, formatDate, formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.title") };

function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">{children ?? EMPTY_VALUE}</dd>
    </div>
  );
}

// The job card (SRS 4.3): overview, patient, the laboratory's instruction, files, stages
// and history. Sections that have nothing behind them yet (messages, documents, finances)
// are not shown at all; each arrives with its own phase.
export default async function JobPage({ params }: PageProps<"/vlasnik/poslovi/[id]">) {
  await requireRole("owner");
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();

  const [editOptions, stageNames] = await Promise.all([
    job.canEdit ? getJobEditOptions(job) : null,
    job.canEditStages ? listStageNames() : null,
  ]);
  const upcoming = upcomingStagesOf(job.stages);
  const hasPatientData = Boolean(job.patientName || job.patientReference || job.caseDescription);

  return (
    <>
      <BackLink href="/vlasnik/poslovi">{t("jobs.backToList")}</BackLink>
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold text-slate-900">{job.number}</h1>
        <JobStatusBadge status={job.status} />
        <PriorityBadge priority={job.priority} />
        {job.closedReason ? (
          <Badge tone="danger">{t(`jobs.closedReason.${job.closedReason}`)}</Badge>
        ) : null}
        {job.isArchived ? <Badge>{t("jobs.archived")}</Badge> : null}
      </div>

      <div className="flex flex-col gap-6">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("jobs.card.overview")}</CardTitle>
            {editOptions ? <EditJobButton job={job} options={editOptions} /> : null}
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={t("jobs.fields.clinic")}>{job.clinicName}</Fact>
            <Fact label={t("jobs.fields.dentist")}>{job.dentistName}</Fact>
            <Fact label={t("jobs.fields.workType")}>{job.workTypeName}</Fact>
            <Fact label={t("jobs.fields.template")}>{job.templateName}</Fact>
            <Fact label={t("jobs.fields.currentStage")}>{job.currentStageName}</Fact>
            <Fact label={t("jobs.fields.receivedDate")}>{formatDate(job.receivedDate)}</Fact>
            <Fact label={t("jobs.fields.requestedDate")}>{formatDate(job.requestedDate)}</Fact>
            <Fact label={t("jobs.fields.expectedDate")}>{formatDate(job.expectedDate)}</Fact>
            <Fact label={t("jobs.fields.deadline")}>
              {job.deadline ? formatDate(job.deadline) : t("jobs.noDeadline")}
            </Fact>
            <Fact label={t("jobs.fields.description")} wide>
              {job.description}
            </Fact>
          </dl>
        </Card>

        <Card>
          <CardTitle>{t("jobs.card.patient")}</CardTitle>
          <CardDescription className="mt-1">{t("jobs.card.patientNote")}</CardDescription>
          {hasPatientData ? (
            <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <Fact label={t("jobs.fields.patientName")}>{job.patientName}</Fact>
              <Fact label={t("jobs.fields.patientReference")}>{job.patientReference}</Fact>
              <Fact label={t("jobs.fields.caseDescription")} wide>
                {job.caseDescription}
              </Fact>
            </dl>
          ) : (
            <p className="mt-4 text-slate-700">{t("jobs.card.noPatient")}</p>
          )}
        </Card>

        <Card>
          <CardTitle>{t("jobs.fields.labInstruction")}</CardTitle>
          <CardDescription className="mt-1">{t("jobs.card.labInstructionNote")}</CardDescription>
          <p className="mt-4 break-words whitespace-pre-line text-slate-900">
            {job.labInstruction ?? t("jobs.card.noInstruction")}
          </p>
        </Card>

        {/* The files load on their own: the rest of the card does not wait for the links
            to the photographs. */}
        <Suspense
          fallback={
            <Card>
              <CardTitle>{t("files.title")}</CardTitle>
              <LoadingState />
            </Card>
          }
        >
          <JobFiles jobId={job.id} canAdd={!job.isArchived} />
        </Suspense>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("jobs.card.stages")}</CardTitle>
            {stageNames ? (
              <EditStagesButton job={job} upcoming={upcoming} suggestions={stageNames} />
            ) : null}
          </div>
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
                  {stage.assigneeName || stage.startedAt || stage.completedAt ? (
                    <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600">
                      {stage.assigneeName ? (
                        <span>{t("jobs.card.assignee", { name: stage.assigneeName })}</span>
                      ) : null}
                      {stage.startedAt ? (
                        <span>
                          {t("jobs.card.startedAt", { time: formatDateTime(stage.startedAt) })}
                        </span>
                      ) : null}
                      {stage.completedAt ? (
                        <span>
                          {t("jobs.card.completedAt", {
                            time: formatDateTime(stage.completedAt),
                          })}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>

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
                    {`${entry.actorName ?? t("jobs.history.unknownActor")} · ${formatDateTime(entry.createdAt)}`}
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
