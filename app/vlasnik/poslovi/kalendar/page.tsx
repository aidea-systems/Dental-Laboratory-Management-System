import type { Metadata, Route } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { jobTitle } from "@/features/jobs/labels";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { BoardCard } from "@/features/overview/components/board";
import { isOverdue } from "@/features/overview/components/job-rows";
import { byDay, monthRange, parseMonth } from "@/features/overview/calendar";
import { dayJobClasses, MonthCalendar } from "@/features/overview/components/month-calendar";
import { jobListPath } from "@/features/overview/filters";
import { listJobsDue, OVERVIEW_LIMIT, type OwnerJob } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDate, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("overview.calendar.title") };

const BASE = "/vlasnik/poslovi/kalendar";

/** A job inside a day of the grid: the patient and what it is, as one short link. */
function DayJob({ job, today }: { job: OwnerJob; today: string }) {
  const late = isOverdue(job, today);
  const mark =
    job.status === "done" ? t("jobs.status.done") : late ? t("overview.list.overdue") : null;

  return (
    <li>
      <Link
        href={`/vlasnik/poslovi/${job.id}` as Route}
        className={dayJobClasses(job.status === "done" ? "done" : late ? "late" : "plain")}
      >
        <span className="font-semibold">{jobTitle(job)}</span>
        {/* The number is said, not shown: a day of the grid has room for the name. */}
        {job.patientName ? <span className="sr-only">{` ${job.number}`}</span> : null}
        {` ${job.workTypeName}`}
        {mark ? <span className="font-medium">{` · ${mark}`}</span> : null}
      </Link>
    </li>
  );
}

// The calendar (SRS 17): jobs by the day they are due (D12: the expected completion, or
// the date the dentist asked for). One month at a time. On a wide screen it is a month
// grid; on a phone, a list of the days that have jobs. Archived and closed jobs are not
// shown; finished ones are, marked GOTOVO.
export default async function CalendarPage({
  searchParams,
}: PageProps<"/vlasnik/poslovi/kalendar">) {
  const params = await searchParams;
  // The month shown depends on today: the clock is read only once somebody asks for the
  // page, never while it is prepared ahead of a click.
  await io();
  const today = todayInZagreb();
  const asked = Array.isArray(params.mjesec) ? params.mjesec[0] : params.mjesec;
  const month = parseMonth(asked, today);
  const { from, to } = monthRange(month);
  const reading = begin(() => Promise.all([listJobsDue(from, to), countInquiriesToDecide()]));
  const owner = await requireRole("owner");
  const [{ jobs, total }, toDecide] = await reading;

  const days = byDay(jobs);

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} />
      <JobsTabs current="calendar" toDecide={toDecide} free={owner.laboratoryTier === "free"} />
      <p className="-mt-2 mb-6 text-slate-700">{t("overview.calendar.description")}</p>

      <MonthCalendar
        base={BASE}
        month={month}
        today={today}
        days={days}
        empty={t("overview.calendar.empty")}
        card={(job) => <BoardCard key={job.id} job={job} today={today} />}
        dayJob={(job) => <DayJob key={job.id} job={job} today={today} />}
        moreHref={(day) => jobListPath("/vlasnik/poslovi", { query: formatDate(day) }) as Route}
      />
      {total > jobs.length ? (
        <p className="mt-4 text-center text-slate-600">
          {t("overview.calendar.limited", { count: OVERVIEW_LIMIT })}
        </p>
      ) : null}
    </Wide>
  );
}
