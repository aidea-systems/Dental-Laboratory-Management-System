import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BackLink } from "@/components/layout/back-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/spinner";
import {
  InternalFiles,
  preloadInternalFiles,
} from "@/features/communication/components/internal-files";
import {
  ExternalThread,
  InternalThread,
  preloadExternalThread,
  preloadInternalThread,
} from "@/features/communication/components/threads";
import {
  DeclineCorrectionButton,
  MarkPrototypeReadyButton,
  RecordApprovalButton,
  RecordCorrectionButton,
  ReturnCorrectionButton,
} from "@/features/corrections/components/review-actions";
import { ReviewHistory } from "@/features/corrections/components/review-history";
import {
  ArchiveClosedCard,
  ArchivedBanner,
  DeliveryCard,
  preloadDeliveryCard,
} from "@/features/delivery/components/delivery-card";
import { planStagesOf } from "@/features/corrections/plan";
import { listCorrections, listReviews } from "@/features/corrections/queries";
import { JobFiles, preloadJobFiles } from "@/features/files/components/job-files";
import { JobOrders } from "@/features/orders/components/job-orders";
import { listJobOrders } from "@/features/orders/queries";
import { InquiryDecision } from "@/features/inquiries/components/inquiry-decision";
import { InquiryMessages } from "@/features/inquiries/components/inquiry-messages";
import { listInquiryMessages, listTemplateOptions } from "@/features/inquiries/queries";
import {
  JobStatusBadge,
  PriorityBadge,
  StageStatusBadge,
} from "@/features/jobs/components/job-badges";
import { JobSummaryButton } from "@/features/jobs/components/job-summary-button";
import { JobTitle } from "@/features/jobs/components/job-title";
import { EditJobButton, EditStagesButton } from "@/features/jobs/components/job-card-actions";
import { describeJobEvent, jobTitle, type StageStatus } from "@/features/jobs/labels";
import { getJob, getJobEditOptions, upcomingStagesOf } from "@/features/jobs/queries";
import { JobFinance } from "@/features/finance/components/job-finance";
import { JobMaterials } from "@/features/materials/components/job-materials";
import { listJobMaterials, listMaterialOptions } from "@/features/materials/queries";
import { AssignmentHistory } from "@/features/production/components/assignment-history";
import {
  AssignStageButton,
  OwnerCompleteStageButton,
  TakeButton,
} from "@/features/production/components/stage-actions";
import {
  assignableStaff,
  listActivePhrases,
  listStaff,
  listStageAssignments,
  nextStageOf,
  type StaffMember,
} from "@/features/production/queries";
import { listDeliveries } from "@/features/delivery/queries";
import { listStageNames } from "@/features/templates/queries";
import { SimpleWork } from "@/features/tiers/components/simple-work";
import { simpleStatusOf } from "@/features/tiers/status";
import { begin, beginAs, requireRole } from "@/lib/auth/session";
import { EMPTY_VALUE, formatDate, formatDateTime } from "@/lib/format";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.title") };

/** A stage the owner can give to somebody or complete: free, or in somebody's hands. */
function isAssignable(status: StageStatus): boolean {
  return status === "available" || status === "in_progress";
}

/** What a dialog needs of the people it offers. */
function people(staff: StaffMember[]): { id: string; name: string }[] {
  return staff.map(({ id, name }) => ({ id, name }));
}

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
//
// An inquiry a dentist sent is the same card before the job exists: it has no stages and
// no instruction yet, and at its top the owner decides: accept, ask for more, or reject.
//
// While the job is in production the owner can give the current stage to an employee, move
// it, or complete it (SRS 7.5, BUILD_PHASES 4.3); who had which stage is listed under the
// stages.
//
// From Phase 6 the card also lists what each stage used (SRS 12.4), with "Storniraj" for a
// wrong entry, and what the materials cost, in a section that is closed until it is opened.
//
// From Phase 7 the card holds the two conversations of a job, which must never be mistaken
// for each other: "Poruke s ordinacijom" (blue, "Pošalji doktoru") and "Interne napomene"
// (amber, "Pošalji zaposlenicima"). A prototype is sent for approval from its stage, and a
// correction a dentist asked for waits at the top of the card until the owner returns the
// job to production or declines it (BUILD_PHASES 4.4).
export default async function JobPage({ params }: PageProps<"/vlasnik/poslovi/[id]">) {
  const { id } = await params;
  // The card is asked for as a whole, beside the role check: none of this needs the job
  // first, only its number in the address. For an inquiry, and for an address that is no
  // job, each of these comes back empty.
  const reading = begin(() => getJob(id));
  const beside = begin(() =>
    Promise.all([
      listInquiryMessages(id, "owner"),
      listStageAssignments(id),
      listJobMaterials(id),
      listReviews(id, "owner"),
      listCorrections(id, "owner"),
      listStageNames(),
      listStaff(),
      listActivePhrases(),
      // The purchase orders the clinic made for this job.
      listJobOrders(id),
    ]),
  );
  const options = beginAs((me) => listMaterialOptions(me));
  // The parts of the card that read by themselves.
  preloadJobFiles(id);
  preloadInternalFiles(id);
  preloadDeliveryCard(id);
  preloadExternalThread(id, "owner");
  preloadInternalThread(id);

  const owner = await requireRole("owner");
  const job = await reading;
  if (!job) notFound();
  // A free laboratory (lib/auth/tiers.ts): a job has one step and four statuses, and
  // nothing of employees, materials, payments or invoices.
  const simple = owner.laboratoryTier === "free";
  // A job of a partner laboratory is told in its words: "Laboratorij", "Kontakt osoba".
  const kind = job.clinicKind;

  const isInquiry = job.status === "inquiry";
  const toDecide = isInquiry && job.canEdit;
  const [
    [
      messages,
      allAssignments,
      allUsedMaterials,
      allReviews,
      allCorrections,
      allStageNames,
      allStaff,
      allPhrases,
      orders,
    ],
    allMaterialOptions,
    editOptions,
    templates,
  ] = await Promise.all([
    beside,
    options,
    // An inquiry is the clinic's to correct until it is accepted; then the owner's.
    job.canEdit && !isInquiry ? getJobEditOptions(job) : null,
    toDecide ? listTemplateOptions() : null,
  ]);
  // What the card uses of it depends on where the job stands.
  const stageNames = job.canEditStages ? allStageNames : null;
  const staff = job.canEditStages ? allStaff : null;
  const phrases = job.canEditStages ? allPhrases : null;
  const assignments = isInquiry ? null : allAssignments;
  const usedMaterials = isInquiry ? null : allUsedMaterials;
  const materialOptions = isInquiry ? null : allMaterialOptions;
  const reviews = isInquiry ? [] : allReviews;
  const corrections = isInquiry ? [] : allCorrections;
  const openCorrections = corrections.filter((correction) => correction.status === "open");
  const pendingReview = reviews.find((review) => review.result === "pending");
  const plan = planStagesOf(job.stages);
  // A correction can be asked for while the job is in production, in correction or done,
  // until it is archived (D18).
  const canRecordCorrection = !isInquiry && job.canEdit;
  const upcoming = upcomingStagesOf(job.stages);
  // Of the four statuses, "delivered" is the delivery record's: the read the delivery
  // card started is shared here.
  const deliveries = simple && !isInquiry ? await listDeliveries(job.id) : [];
  const activeStep =
    [...job.stages].reverse().find((stage) => stage.status !== "superseded") ?? null;
  const simpleStatus = simpleStatusOf({
    status: job.status,
    stageStatus: activeStep?.status ?? null,
    delivered: deliveries.some((record) => record.isCurrent && record.status === "delivered"),
  });
  const nextStage = nextStageOf(job.stages);
  const next = nextStage ? { name: nextStage.name, kind: nextStage.kind } : null;
  const hasPatientData = Boolean(job.patientName || job.patientReference || job.caseDescription);
  // SRS 13: how the work leaves the laboratory. On a finished job it is the next thing to
  // do, so it comes first; while the job is being made it sits further down.
  const delivery =
    isInquiry || job.closedReason ? null : (
      <DeliveryCard
        simple={simple}
        job={{
          id: job.id,
          // What the dialogs of a delivery call the job: its patient.
          number: jobTitle(job),
          status: job.status,
          isArchived: job.isArchived,
          closedReason: job.closedReason,
        }}
      />
    );

  return (
    <>
      {isInquiry ? (
        <BackLink href="/vlasnik/poslovi/upiti">{t("inquiries.backToList")}</BackLink>
      ) : (
        <BackLink href="/vlasnik/poslovi">{t("jobs.backToList")}</BackLink>
      )}
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold text-slate-900">
          <JobTitle number={job.number} patientName={job.patientName} />
        </h1>
        <JobStatusBadge status={job.status} />
        {/* The priority is the owner's to set, when the inquiry is accepted. */}
        {isInquiry ? null : <PriorityBadge priority={job.priority} />}
        {job.needsInfo ? (
          <Badge tone="warning">{t("inquiries.list.waitingForClinic")}</Badge>
        ) : null}
        {job.closedReason ? (
          <Badge tone="danger">{t(`jobs.closedReason.${job.closedReason}`)}</Badge>
        ) : null}
        {job.isArchived ? <Badge>{t("jobs.archived")}</Badge> : null}
      </div>

      <div className="flex flex-col gap-6">
        {job.isArchived ? <ArchivedBanner jobId={job.id} /> : null}
        {job.closedReason && !job.isArchived ? <ArchiveClosedCard jobId={job.id} /> : null}
        {toDecide && templates ? (
          <Card className="border-brand-300">
            <CardTitle>
              {job.needsInfo ? t("inquiries.decide.waitingTitle") : t("inquiries.decide.title")}
            </CardTitle>
            <CardDescription className="mt-1 mb-4">
              {job.needsInfo ? t("inquiries.decide.waitingHint") : t("inquiries.decide.hint")}
            </CardDescription>
            <InquiryDecision inquiry={job} templates={templates} simple={simple} />
          </Card>
        ) : null}

        {/* What waits for the owner comes first: every request is answered on its own. */}
        {openCorrections.length > 0 ? (
          <Card className="border-amber-400 bg-amber-50">
            <CardTitle>{t("corrections.open.title")}</CardTitle>
            <CardDescription className="mt-1 text-slate-800">
              {t("corrections.open.hint")}
            </CardDescription>
            <ul aria-label={t("corrections.open.title")} className="mt-4 flex flex-col gap-3">
              {openCorrections.map((correction, index) => {
                const subject = `${t("corrections.item.title")} ${index + 1}`;
                return (
                  <li
                    key={correction.id}
                    className="rounded-xl border border-amber-300 bg-white p-3"
                  >
                    <p className="text-sm text-slate-600">
                      {correction.source === "portal"
                        ? t("corrections.item.byDentist", {
                            name: correction.dentistName ?? t("reviews.history.unknownDentist"),
                            time: formatDateTime(correction.createdAt),
                          })
                        : t("corrections.item.onBehalfOwner", {
                            name: correction.dentistName ?? t("reviews.history.unknownDentist"),
                            time: formatDateTime(correction.createdAt),
                            by: correction.enteredByName ?? t("jobs.history.unknownActor"),
                            source: t(`reviews.source.${correction.source}`),
                          })}
                    </p>
                    <p className="mt-1 break-words whitespace-pre-line text-slate-900">
                      {correction.description}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <ReturnCorrectionButton
                        jobId={job.id}
                        correctionId={correction.id}
                        subject={subject}
                        stages={plan}
                        employees={people(assignableStaff(staff ?? []))}
                        simple={simple}
                      />
                      <DeclineCorrectionButton
                        jobId={job.id}
                        correctionId={correction.id}
                        subject={subject}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ) : null}

        {job.status === "done" ? delivery : null}

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("jobs.card.overview")}</CardTitle>
            <div className="flex flex-wrap gap-2">
              {/* "Posao skraćeno" (the owner, 2027-01-01): this box and the patient's, as
                  a PDF. Stages and every other box are left out on purpose. */}
              <JobSummaryButton
                number={job.number}
                summary={{
                  // The sheet shows no job number: a job without a patient (a partner
                  // laboratory's) is headed by its kind of work.
                  title: job.patientName ?? job.workTypeName,
                  sections: [
                    {
                      heading: t("jobs.card.overview"),
                      rows: [
                        [tk(kind, "jobs.fields.clinic"), job.clinicName],
                        [tk(kind, "jobs.fields.dentist"), job.dentistName],
                        [t("jobs.fields.workType"), job.workTypeName],
                        [t("jobs.fields.receivedDate"), formatDate(job.receivedDate)],
                        [t("jobs.fields.requestedDate"), formatDate(job.requestedDate)],
                        [t("jobs.fields.expectedDate"), formatDate(job.expectedDate)],
                        [
                          t("jobs.fields.deadline"),
                          job.deadline ? formatDate(job.deadline) : t("jobs.noDeadline"),
                        ],
                        [t("jobs.fields.description"), job.description ?? ""],
                      ],
                    },
                    {
                      heading: t("jobs.card.patient"),
                      rows: [
                        [t("jobs.fields.patientName"), job.patientName ?? ""],
                        [t("jobs.fields.patientReference"), job.patientReference ?? ""],
                        [t("jobs.fields.caseDescription"), job.caseDescription ?? ""],
                      ],
                    },
                  ],
                }}
              />
              {editOptions ? <EditJobButton job={job} options={editOptions} /> : null}
            </div>
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={tk(kind, "jobs.fields.clinic")}>{job.clinicName}</Fact>
            <Fact label={tk(kind, "jobs.fields.dentist")}>{job.dentistName}</Fact>
            <Fact label={t("jobs.fields.workType")}>{job.workTypeName}</Fact>
            {isInquiry || simple ? null : (
              <>
                <Fact label={t("jobs.fields.template")}>{job.templateName}</Fact>
                <Fact label={t("jobs.fields.currentStage")}>{job.currentStageName}</Fact>
              </>
            )}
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
          <CardDescription className="mt-1">{tk(kind, "jobs.card.patientNote")}</CardDescription>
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

        <InquiryMessages messages={messages} viewer="owner" kind={kind} />

        {/* Written when the inquiry is accepted: until then there is nothing to show. */}
        {isInquiry ? null : (
          <Card>
            <CardTitle>{t("jobs.fields.labInstruction")}</CardTitle>
            <CardDescription className="mt-1">{t("jobs.card.labInstructionNote")}</CardDescription>
            <p className="mt-4 break-words whitespace-pre-line text-slate-900">
              {job.labInstruction ?? t("jobs.card.noInstruction")}
            </p>
          </Card>
        )}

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

        {/* Beside the files (the owner, 2027-01-02): the purchase orders the clinic made
            for this job, to download. Each says which kinds of work it is for. */}
        {isInquiry ? null : (
          <JobOrders
            jobId={job.id}
            jobName={jobTitle(job)}
            orders={orders}
            kinds={job.kinds}
            viewer="owner"
            kind={kind}
          />
        )}

        {isInquiry ? null : <InternalFiles jobId={job.id} canAdd={job.canEdit} />}

        {/* An inquiry has no stages: they are copied from a template when it is accepted. */}
        {job.stages.length === 0 ? null : simple ? (
          <SimpleWork
            jobId={job.id}
            status={simpleStatus}
            canAct={job.canEditStages && !job.closedReason}
          />
        ) : (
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
                            {/* A prototype stage is not worked on: it ends with the approval. */}
                            {stage.kind === "prototype_approval"
                              ? t("jobs.card.approvedOn", {
                                  time: formatDateTime(stage.completedAt),
                                })
                              : t("jobs.card.completedAt", {
                                  time: formatDateTime(stage.completedAt),
                                })}
                          </span>
                        ) : null}
                        {stage.completedByName ? (
                          <span>{t("jobs.card.completedBy", { name: stage.completedByName })}</span>
                        ) : null}
                      </p>
                    ) : null}
                    {/* On a job with several kinds: the kind this stage was done for. */}
                    {stage.workTypeName ? (
                      <p className="mt-1 text-sm break-words text-slate-600">
                        {t("production.job.stageKind", { name: stage.workTypeName })}
                      </p>
                    ) : null}
                    {stage.note ? (
                      <p className="mt-1 break-words whitespace-pre-line text-slate-800">
                        {t("jobs.card.stageNote", { note: stage.note })}
                      </p>
                    ) : null}
                    {/* The stage that is on turn: the owner gives it to somebody, moves
                        it, or completes it. */}
                    {staff && phrases && isAssignable(stage.status) ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {/* The owner works as well (2027-01-01): a free stage is taken
                            with one press, as an employee takes it. */}
                        {stage.status === "available" && stage.kind === "production" ? (
                          <TakeButton stageId={stage.id} jobNumber={stage.name} size="md" />
                        ) : null}
                        <AssignStageButton
                          stage={stage}
                          assigneeName={
                            stage.assigneeId
                              ? (stage.assigneeName ?? t("production.assignments.unknown"))
                              : null
                          }
                          employees={[
                            // The owner can name themself, unless the stage is theirs.
                            ...(stage.assigneeId === owner.id
                              ? []
                              : [
                                  {
                                    id: owner.id,
                                    name: t("production.assign.me", { name: owner.fullName }),
                                  },
                                ]),
                            ...people(assignableStaff(staff, stage.assigneeId)),
                          ]}
                        />
                        <OwnerCompleteStageButton
                          jobId={job.id}
                          stage={stage}
                          phrases={phrases}
                          materials={materialOptions ?? []}
                          employees={people(assignableStaff(staff))}
                          next={next}
                          kinds={job.kinds}
                        />
                      </div>
                    ) : null}
                    {/* The prototype is made: the owner sends it to the dentist (SRS 9.1). */}
                    {job.canEditStages && stage.status === "awaiting_owner" ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <MarkPrototypeReadyButton
                          stageId={stage.id}
                          stageName={stage.name}
                          dentistName={job.dentistName}
                        />
                      </div>
                    ) : null}
                    {/* The dentist has not answered yet. An answer given by telephone, by
                        e-mail or in person is entered by the owner (D15). */}
                    {job.canEditStages && stage.status === "awaiting_dentist" && pendingReview ? (
                      <>
                        <p className="mt-3 text-slate-700">{t("reviews.owner.waiting")}</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <RecordApprovalButton
                            reviewId={pendingReview.id}
                            dentistName={job.dentistName}
                          />
                        </div>
                      </>
                    ) : null}
                    {stage.status === "paused" ? (
                      <p className="mt-3 text-slate-700">{t("jobs.card.correctionWaiting")}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        )}

        {usedMaterials && materialOptions && !simple ? (
          <JobMaterials
            jobId={job.id}
            stages={job.stages.map((stage) => ({ id: stage.id, name: stage.name }))}
            completedStages={job.stages
              .filter((stage) => stage.status === "completed")
              .map((stage) => ({ id: stage.id, name: stage.name }))}
            items={usedMaterials}
            options={materialOptions}
          />
        ) : null}

        {isInquiry ? null : (
          <JobFinance
            jobId={job.id}
            jobNumber={jobTitle(job)}
            jobIsLive={!job.closedReason}
            simple={simple}
          />
        )}

        {job.status === "done" ? null : delivery}

        {assignments && !simple ? <AssignmentHistory assignments={assignments} /> : null}

        {isInquiry ? null : (
          <ReviewHistory reviews={reviews} corrections={corrections}>
            {canRecordCorrection ? (
              <>
                <p className="text-slate-700">{t("corrections.record.card")}</p>
                <div>
                  <RecordCorrectionButton jobId={job.id} dentistName={job.dentistName} />
                </div>
              </>
            ) : null}
          </ReviewHistory>
        )}

        {/* Two conversations, two cards, two buttons: what is written in one can never be
            sent to the readers of the other. */}
        {isInquiry ? null : (
          <>
            <ExternalThread
              jobId={job.id}
              viewer="owner"
              userId={owner.id}
              clinicName={job.clinicName}
              canSend={job.canEdit}
              kind={kind}
            />
            {/* A free laboratory is its owner alone: there is nobody to write to. */}
            {simple ? null : (
              <InternalThread
                jobId={job.id}
                viewer="owner"
                userId={owner.id}
                canSend={job.canEdit}
              />
            )}
          </>
        )}

        <Card>
          <CardTitle>{t("jobs.card.history")}</CardTitle>
          {job.history.length === 0 ? (
            <p className="mt-4 text-slate-700">{t("jobs.card.noHistory")}</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {job.history.map((entry) => (
                <li key={entry.id} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-slate-900">
                    {describeJobEvent(entry.type, entry.details, kind)}
                  </p>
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
