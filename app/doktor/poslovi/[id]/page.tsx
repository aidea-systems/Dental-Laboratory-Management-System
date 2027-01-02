import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BackLink } from "@/components/layout/back-link";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/spinner";
import { ExternalThread, preloadExternalThread } from "@/features/communication/components/threads";
import {
  ApprovePrototypeButton,
  RequestCorrectionButton,
} from "@/features/corrections/components/review-actions";
import { ReviewHistory } from "@/features/corrections/components/review-history";
import { listCorrections, listReviews } from "@/features/corrections/queries";
import {
  ClinicJobFiles,
  preloadClinicJobFiles,
} from "@/features/files/components/clinic-job-files";
import {
  AnswerInquiryButton,
  EditInquiryButton,
} from "@/features/inquiries/components/clinic-inquiry-actions";
import { InquiryMessages } from "@/features/inquiries/components/inquiry-messages";
import { listInquiryMessages, listInquiryWorkTypes } from "@/features/inquiries/queries";
import { getClinicJob, getClinicJobPrice } from "@/features/jobs/clinic-queries";
import { ClinicStateBadge } from "@/features/jobs/components/clinic-job-row";
import { JobStatusBadge } from "@/features/jobs/components/job-badges";
import { JobTitle } from "@/features/jobs/components/job-title";
import { deliveryMethodName } from "@/features/delivery/labels";
import { JobOrders } from "@/features/orders/components/job-orders";
import { listJobOrders } from "@/features/orders/queries";
import {
  clinicJobState,
  describeJobEvent,
  isFinishedForClinic,
  isOpenInquiry,
  jobTitle,
} from "@/features/jobs/labels";
import { begin, beginAs, requireRole } from "@/lib/auth/session";
import { EMPTY_VALUE, formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { t, tk } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: t("dentist.home.title") };

function Fact({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">{children ?? EMPTY_VALUE}</dd>
    </div>
  );
}

// A job as its clinic sees it (SRS 8.4): where it stands and what is expected of the
// dentist, the order itself, the patient, what was said with the laboratory, the files and
// the course of events. Nothing of the laboratory's inner work is here: no stages beyond
// the name of the current one, no names of its people, no instruction for its employees.
//
// From Phase 7 the dentist approves a prototype or asks for a correction here (SRS 9), and
// writes with the laboratory about the job. The laboratory's internal notes are not on
// this page, and the database gives a dentist none of them.
export default async function ClinicJobPage({ params }: PageProps<"/doktor/poslovi/[id]">) {
  const { id } = await params;
  // Everything the page shows is asked for at once, beside the role check: none of it
  // needs the job first, only its number in the address. For an inquiry there are no
  // reviews and no corrections, so those two come back empty.
  const reading = beginAs((me) => getClinicJob(id, me));
  const beside = begin(() =>
    Promise.all([
      listInquiryMessages(id, "dentist"),
      listReviews(id, "dentist"),
      listCorrections(id, "dentist"),
      // Only a free laboratory's job has a price here (the function says nothing of any
      // other): what the clinic owes a full laboratory is on "Ordinacija".
      getClinicJobPrice(id),
      // The clinic's purchase orders for this job.
      listJobOrders(id),
    ]),
  );
  preloadClinicJobFiles(id);
  preloadExternalThread(id, "dentist");

  const user = await requireRole("dentist");
  const kind = user.clinicKind;
  const job = await reading;
  if (!job) notFound();

  const state = clinicJobState(job);
  const finished = isFinishedForClinic(state);
  const open = isOpenInquiry(job);
  // Past the inquiry, and neither closed nor archived: the clinic can write to the
  // laboratory and ask for a correction, also after the work is done (D18).
  const active = job.status !== "inquiry" && job.closedReason === null && !job.isArchived;
  const [[messages, allReviews, allCorrections, price, orders], workTypes] = await Promise.all([
    beside,
    open
      ? listInquiryWorkTypes(
          job.kinds.map((item) => item.workTypeId),
          job.laboratoryId,
        )
      : null,
  ]);
  const reviews = job.status === "inquiry" ? [] : allReviews;
  const corrections = job.status === "inquiry" ? [] : allCorrections;
  const pendingReview = reviews.find((review) => review.result === "pending");
  // The question the clinic is asked to answer: the last one the laboratory sent.
  const question = job.needsInfo
    ? messages.filter((message) => message.kind === "info_request").at(-1)
    : undefined;
  const hasPatientData = Boolean(job.patientName || job.patientReference || job.caseDescription);

  return (
    <>
      <BackLink href="/doktor">{t("dentist.jobs.backToList")}</BackLink>
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-semibold text-slate-900">
          <JobTitle number={job.number} patientName={job.patientName} />
        </h1>
        <JobStatusBadge status={job.status} />
        <ClinicStateBadge state={state} />
        {/* Whose job it is: a clinic can work with several laboratories, and each
            numbers its jobs by itself. */}
        <p className="basis-full break-words text-slate-700">
          {t("connections.from", { name: job.laboratoryName })}
        </p>
      </div>

      <div className="flex flex-col gap-6">
        {/* First on the page: where the job stands and what, if anything, to do about it. */}
        <Card
          className={cn(
            (state === "needsInfo" ||
              state === "awaitingApproval" ||
              state === "readyForCollection") &&
              "border-amber-400 bg-amber-50",
            state === "rejected" && "border-red-300 bg-red-50",
          )}
        >
          <CardTitle>{t(`dentist.jobs.state.${state}`)}</CardTitle>
          <p className="mt-1 text-slate-800">{t(`dentist.jobs.stateHint.${state}`)}</p>
          {question ? (
            <>
              <p className="mt-3 rounded-xl border border-amber-300 bg-white p-3 break-words whitespace-pre-line text-slate-900">
                {question.body}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <AnswerInquiryButton inquiry={job} />
              </div>
            </>
          ) : null}
          {state === "awaitingApproval" && pendingReview ? (
            <>
              {pendingReview.note ? (
                <div className="mt-3 rounded-xl border border-amber-300 bg-white p-3">
                  <p className="text-sm text-slate-600">{t("reviews.dentist.noteLabel")}</p>
                  <p className="break-words whitespace-pre-line text-slate-900">
                    {pendingReview.note}
                  </p>
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <ApprovePrototypeButton reviewId={pendingReview.id} />
                <RequestCorrectionButton jobId={job.id} jobNumber={jobTitle(job)} />
              </div>
            </>
          ) : null}
          {state === "inProduction" ||
          state === "awaitingApproval" ||
          state === "correction" ||
          finished ? (
            <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {finished ? null : (
                <Fact label={t("jobs.fields.currentStage")}>{job.currentStageName}</Fact>
              )}
              {state === "delivered" ? (
                <Fact label={t("dentist.jobs.deliveredOn")}>{formatDate(job.deliveredAt)}</Fact>
              ) : (
                <Fact label={t("jobs.fields.expectedDate")}>{formatDate(job.expectedDate)}</Fact>
              )}
              {finished && job.deliveryMethod ? (
                <Fact label={t("dentist.jobs.deliveryMethod")}>
                  {deliveryMethodName(job.deliveryMethod)}
                </Fact>
              ) : null}
            </dl>
          ) : null}
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{t("dentist.jobs.order")}</CardTitle>
            {open && workTypes ? (
              <EditInquiryButton inquiry={job} workTypes={workTypes} kind={kind} />
            ) : null}
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={t("jobs.fields.workType")}>{job.workTypeName}</Fact>
            <Fact label={tk(kind, "jobs.fields.dentist")}>{job.dentistName}</Fact>
            <Fact label={t("dentist.jobs.sentLabel")}>{formatDate(job.receivedDate)}</Fact>
            <Fact label={t("inquiries.form.requestedDate")}>{formatDate(job.requestedDate)}</Fact>
            {price === null ? null : (
              <Fact label={t("simpleWork.clinicPrice")}>
                {formatMoney(price)}
                <span className="block text-sm text-slate-600">
                  {t("simpleWork.clinicPriceHint")}
                </span>
              </Fact>
            )}
            <Fact label={t("jobs.fields.description")} wide>
              {job.description}
            </Fact>
          </dl>
        </Card>

        {/* "Kreiraj narudžbenicu" (the owner, 2027-01-02): once the laboratory has accepted
            the work, the clinic orders it, kind of work by kind of work. */}
        {job.status !== "inquiry" && (active || orders.length > 0) ? (
          <JobOrders
            jobId={job.id}
            jobName={jobTitle(job)}
            orders={orders}
            kinds={job.kinds}
            viewer="dentist"
            canCreate={active}
            kind={kind}
          />
        ) : null}

        <Card>
          <CardTitle>{t("jobs.card.patient")}</CardTitle>
          <CardDescription className="mt-1">{tk(kind, "dentist.jobs.patientNote")}</CardDescription>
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

        <InquiryMessages messages={messages} viewer="dentist" kind={kind} />

        {/* The files load on their own: the rest of the page does not wait for the links
            to the photographs. */}
        <Suspense
          fallback={
            <Card>
              <CardTitle>{t("files.title")}</CardTitle>
              <LoadingState />
            </Card>
          }
        >
          {/* While a correction waits for the laboratory, the clinic can add what shows
              the problem: a photograph, a scan. */}
          <ClinicJobFiles
            jobId={job.id}
            canAdd={open || (active && job.status === "correction")}
            during={open ? "inquiry" : "correction"}
            kind={kind}
          />
        </Suspense>

        {job.status === "inquiry" ? null : (
          <ReviewHistory reviews={reviews} corrections={corrections}>
            {/* While a prototype waits, the same button is at the top of the page. */}
            {active && state !== "awaitingApproval" ? (
              <>
                <p className="text-slate-700">{t("dentist.jobs.correctionHint")}</p>
                <div>
                  <RequestCorrectionButton jobId={job.id} jobNumber={jobTitle(job)} />
                </div>
              </>
            ) : null}
          </ReviewHistory>
        )}

        {job.status === "inquiry" ? null : (
          <ExternalThread
            jobId={job.id}
            viewer="dentist"
            userId={user.id}
            canSend={active}
            kind={kind}
          />
        )}

        {job.history.length > 0 ? (
          <Card>
            <CardTitle>{t("dentist.jobs.history")}</CardTitle>
            <ul className="mt-4 flex flex-col gap-3">
              {job.history.map((entry) => (
                <li key={entry.id} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-slate-900">
                    {describeJobEvent(entry.type, entry.details, kind)}
                  </p>
                  <p className="text-sm text-slate-600">
                    {`${entry.actorName ?? t("inquiries.messages.laboratory")} · ${formatDateTime(entry.createdAt)}`}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
