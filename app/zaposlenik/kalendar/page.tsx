import type { Metadata, Route } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { jobTitle } from "@/features/jobs/labels";
import { byDay, monthRange, parseMonth } from "@/features/overview/calendar";
import { dayJobClasses, MonthCalendar } from "@/features/overview/components/month-calendar";
import { ProductionJobCard } from "@/features/production/components/job-card";
import {
  listProductionJobs,
  PRODUCTION_LIST_LIMIT,
  type ProductionJob,
} from "@/features/production/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.calendar.title") };

const BASE = "/zaposlenik/kalendar";

/** A job inside a day of the grid: the patient and what it is, as one short link. */
function DayJob({ job, today }: { job: ProductionJob; today: string }) {
  const late = job.deadline !== null && job.deadline < today;
  return (
    <li>
      <Link
        href={`/zaposlenik/poslovi/${job.id}` as Route}
        className={dayJobClasses(late ? "late" : "plain")}
      >
        <span className="font-semibold">{jobTitle(job)}</span>
        {/* The number is said, not shown: a day of the grid has room for the name. */}
        {job.patientName ? <span className="sr-only">{` ${job.number}`}</span> : null}
        {` ${job.workTypeName}`}
        {late ? <span className="font-medium">{` · ${t("overview.list.overdue")}`}</span> : null}
      </Link>
    </li>
  );
}

// The employees' calendar (the owner, 2027-01-01: "add calendar to workers sidebar (all
// unfinished jobs)"): every job in production by the day it is due, one month at a time.
// A finished job is on no list of an employee's, so it is not here either. Days and dates
// only: nothing on it counts time (SRS 7.3).
export default async function EmployeeCalendarPage({
  searchParams,
}: PageProps<"/zaposlenik/kalendar">) {
  const params = await searchParams;
  // The month shown depends on today: the clock is read only once somebody asks for the
  // page, never while it is prepared ahead of a click.
  await io();
  const today = todayInZagreb();
  const asked = Array.isArray(params.mjesec) ? params.mjesec[0] : params.mjesec;
  const month = parseMonth(asked, today);
  const { from, to } = monthRange(month);
  const reading = begin(() => listProductionJobs({ kind: "due", from, to }));
  const user = await requireRole("employee");
  const { jobs, total } = await reading;

  // By the day, and within a day as the lists are: urgent first.
  const days = byDay(jobs);

  return (
    <Wide>
      <PageHeader title={t("production.calendar.title")} />
      <p className="-mt-2 mb-6 text-slate-700">{t("production.calendar.description")}</p>
      <MonthCalendar
        base={BASE}
        month={month}
        today={today}
        days={days}
        empty={t("production.calendar.empty")}
        card={(job) => (
          <li key={job.id}>
            <ProductionJobCard job={job} userId={user.id} />
          </li>
        )}
        dayJob={(job) => <DayJob key={job.id} job={job} today={today} />}
      />
      {total > jobs.length ? (
        <p className="mt-4 text-center text-slate-600">
          {t("overview.calendar.limited", { count: PRODUCTION_LIST_LIMIT })}
        </p>
      ) : null}
    </Wide>
  );
}
