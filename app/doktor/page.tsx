import { ClipboardList, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/form-message";
import { getOwnClinic } from "@/features/clinics/queries";
import { CLINIC_JOB_LIST_LIMIT, listClinicJobs } from "@/features/jobs/clinic-queries";
import { ClinicJobRow } from "@/features/jobs/components/clinic-job-row";
import { clinicJobState, isWaitingForClinic } from "@/features/jobs/labels";
import { beginAs, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: t("dentist.home.title") };

function NewInquiryLink() {
  return (
    <Link href="/doktor/novi-upit" className={buttonClasses()}>
      <Plus aria-hidden="true" className="size-5" />
      {t("dentist.home.new")}
    </Link>
  );
}

const filterClasses = (active: boolean) =>
  cn(
    "flex min-h-12 flex-1 items-center justify-center rounded-lg px-3 text-center font-medium",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
    active ? "bg-white text-brand-900 shadow-sm" : "text-slate-700 hover:text-slate-900",
  );

// The dentist's home (SRS 8.4): the jobs of the clinic, with what the laboratory is waiting
// for at the top. A dentist sees the jobs of colleagues in the same clinic too (D4);
// "Samo moji" narrows the list to their own. Each row names the laboratory and the patient.
//
// "Završeni poslovi" (the owner, 2027-01-02) holds the jobs with nothing left to invoice or
// pay: every part is on an invoice or was paid. Such a job is on that tab alone. The one
// exception: a job that waits for the doctor (a question, a prototype, a finished work to
// collect) also stays under "Čeka vaš odgovor" on the other two, so that it is not missed.
export default async function DentistHomePage({ searchParams }: PageProps<"/doktor">) {
  const { moji, zavrseni } = await searchParams;
  const reading = beginAs((me) => Promise.all([getOwnClinic(), listClinicJobs(me)]));
  const kind = (await requireRole("dentist")).clinicKind;
  const [clinic, allJobs] = await reading;
  const finished = zavrseni === "1";
  const onlyMine = !finished && moji === "1";
  const waits = (job: (typeof allJobs)[number]) =>
    job.closedReason === null && isWaitingForClinic(clinicJobState(job));
  const jobs = finished
    ? allJobs.filter((job) => job.settled)
    : allJobs.filter((job) => (!job.settled || waits(job)) && (!onlyMine || job.isMine));
  // One sign-in shows the jobs at every laboratory the clinic works with (the owner,
  // 2026-12-31); each row names its laboratory and its patient (2027-01-01).

  const waitingForYou = finished ? [] : jobs.filter(waits);
  const closed = finished ? [] : jobs.filter((job) => job.closedReason !== null);
  const others = finished ? [] : jobs.filter((job) => job.closedReason === null && !waits(job));

  return (
    <>
      <PageHeader title={t("dentist.home.title")} action={clinic ? <NewInquiryLink /> : null} />
      {clinic ? null : (
        <FormMessage
          className="mb-4"
          state={{ status: "error", message: tk(kind, "dentist.home.noClinic") }}
        />
      )}

      {allJobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title={t("dentist.home.empty")}
            description={clinic ? t("dentist.home.emptyHint") : undefined}
            action={clinic ? <NewInquiryLink /> : undefined}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          <nav aria-label={t("dentist.home.filterLabel")}>
            <ul className="flex gap-1 rounded-xl bg-slate-200 p-1">
              <li className="flex flex-1">
                <Link
                  href="/doktor"
                  aria-current={onlyMine || finished ? undefined : "true"}
                  className={filterClasses(!onlyMine && !finished)}
                >
                  {tk(kind, "dentist.home.filterAll")}
                </Link>
              </li>
              <li className="flex flex-1">
                <Link
                  href={{ pathname: "/doktor", query: { moji: "1" } }}
                  aria-current={onlyMine ? "true" : undefined}
                  className={filterClasses(onlyMine)}
                >
                  {t("dentist.home.filterMine")}
                </Link>
              </li>
              <li className="flex flex-1">
                <Link
                  href={{ pathname: "/doktor", query: { zavrseni: "1" } }}
                  aria-current={finished ? "true" : undefined}
                  className={filterClasses(finished)}
                >
                  {t("dentist.home.filterFinished")}
                </Link>
              </li>
            </ul>
          </nav>

          {jobs.length === 0 ? (
            <Card>
              <EmptyState
                icon={<ClipboardList />}
                title={
                  finished
                    ? t("dentist.home.emptyFinished")
                    : onlyMine
                      ? tk(kind, "dentist.home.emptyMine")
                      : t("dentist.home.emptyOpen")
                }
                description={finished ? t("dentist.home.finishedHint") : undefined}
              />
            </Card>
          ) : null}

          {finished && jobs.length > 0 ? (
            <section aria-label={t("dentist.home.filterFinished")}>
              <p className="mb-3 text-slate-700">{t("dentist.home.finishedHint")}</p>
              <ul className="flex flex-col gap-3">
                {jobs.map((job) => (
                  <ClinicJobRow key={job.id} job={job} />
                ))}
              </ul>
            </section>
          ) : null}

          {waitingForYou.length > 0 ? (
            <section aria-label={t("dentist.home.waitingForYou")}>
              <SectionTitle>{t("dentist.home.waitingForYou")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {waitingForYou.map((job) => (
                  <ClinicJobRow key={job.id} job={job} />
                ))}
              </ul>
            </section>
          ) : null}

          {others.length > 0 ? (
            <section aria-label={t("dentist.home.open")}>
              <SectionTitle>{t("dentist.home.open")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {others.map((job) => (
                  <ClinicJobRow key={job.id} job={job} />
                ))}
              </ul>
            </section>
          ) : null}

          {closed.length > 0 ? (
            <section aria-label={t("dentist.home.closed")}>
              <SectionTitle>{t("dentist.home.closed")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {closed.map((job) => (
                  <ClinicJobRow key={job.id} job={job} />
                ))}
              </ul>
            </section>
          ) : null}

          {allJobs.length >= CLINIC_JOB_LIST_LIMIT ? (
            <p className="text-center text-slate-600">
              {t("jobs.limited", { count: allJobs.length })}
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}
