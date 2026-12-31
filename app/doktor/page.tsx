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
// "Samo moji" narrows the list to their own. Patient data is not shown in the list.
export default async function DentistHomePage({ searchParams }: PageProps<"/doktor">) {
  const { moji } = await searchParams;
  const reading = beginAs((me) => Promise.all([getOwnClinic(), listClinicJobs(me)]));
  const kind = (await requireRole("dentist")).clinicKind;
  const [clinic, allJobs] = await reading;
  const onlyMine = moji === "1";
  const jobs = onlyMine ? allJobs.filter((job) => job.isMine) : allJobs;
  // One sign-in shows the jobs at every laboratory the clinic works with (the owner,
  // 2026-12-31); with more than one, each row says whose it is.
  const showLaboratory = (clinic?.laboratoryCount ?? 0) > 1;

  const waitingForYou = jobs.filter(
    (job) => job.closedReason === null && isWaitingForClinic(clinicJobState(job)),
  );
  const closed = jobs.filter((job) => job.closedReason !== null);
  const others = jobs.filter(
    (job) => job.closedReason === null && !isWaitingForClinic(clinicJobState(job)),
  );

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
                  aria-current={onlyMine ? undefined : "true"}
                  className={filterClasses(!onlyMine)}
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
            </ul>
          </nav>

          {jobs.length === 0 ? (
            <Card>
              <EmptyState icon={<ClipboardList />} title={tk(kind, "dentist.home.emptyMine")} />
            </Card>
          ) : null}

          {waitingForYou.length > 0 ? (
            <section aria-label={t("dentist.home.waitingForYou")}>
              <SectionTitle>{t("dentist.home.waitingForYou")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {waitingForYou.map((job) => (
                  <ClinicJobRow key={job.id} job={job} showLaboratory={showLaboratory} />
                ))}
              </ul>
            </section>
          ) : null}

          {others.length > 0 ? (
            <section aria-label={t("dentist.home.open")}>
              <SectionTitle>{t("dentist.home.open")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {others.map((job) => (
                  <ClinicJobRow key={job.id} job={job} showLaboratory={showLaboratory} />
                ))}
              </ul>
            </section>
          ) : null}

          {closed.length > 0 ? (
            <section aria-label={t("dentist.home.closed")}>
              <SectionTitle>{t("dentist.home.closed")}</SectionTitle>
              <ul className="flex flex-col gap-3">
                {closed.map((job) => (
                  <ClinicJobRow key={job.id} job={job} showLaboratory={showLaboratory} />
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
