import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata, Route } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { JobsTabs } from "@/features/inquiries/components/inquiry-list";
import { countInquiriesToDecide } from "@/features/inquiries/queries";
import { BoardCard } from "@/features/overview/components/board";
import { isOverdue } from "@/features/overview/components/job-rows";
import {
  byDay,
  monthOf,
  monthParts,
  monthRange,
  monthWeeks,
  parseMonth,
  shiftMonth,
  weekdayOf,
} from "@/features/overview/calendar";
import { jobListPath } from "@/features/overview/filters";
import { listJobsDue, OVERVIEW_LIMIT, type OwnerJob } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDate, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: t("overview.calendar.title") };

const BASE = "/vlasnik/poslovi/kalendar";
const WEEKDAYS = ["1", "2", "3", "4", "5", "6", "7"] as const;
type Weekday = (typeof WEEKDAYS)[number];
type MonthNumber = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12";

/** How many jobs a day of the month grid lists before "još N". */
const DAY_LIMIT = 5;

const monthLink =
  "inline-flex min-h-12 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-900 hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

function monthPath(month: string): Route {
  return `${BASE}?mjesec=${month}` as Route;
}

function weekdayName(day: string): string {
  return t(`overview.calendar.weekdays.${String(weekdayOf(day)) as Weekday}`);
}

/** A job inside a day of the grid: the number and what it is, as one short link. */
function DayJob({ job, today }: { job: OwnerJob; today: string }) {
  const late = isOverdue(job, today);
  const mark =
    job.status === "done" ? t("jobs.status.done") : late ? t("overview.list.overdue") : null;

  return (
    <li>
      <Link
        href={`/vlasnik/poslovi/${job.id}` as Route}
        className={cn(
          "block rounded-md border px-1.5 py-1 text-sm leading-snug break-words hover:border-brand-300",
          "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700",
          job.status === "done"
            ? "border-green-300 bg-green-50 text-green-900"
            : late
              ? "border-red-300 bg-red-50 text-red-900"
              : "border-slate-200 bg-white text-slate-900",
        )}
      >
        <span className="font-semibold">{job.number}</span>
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
  const parts = monthParts(month);
  const title = t("overview.calendar.heading", {
    month: t(`overview.calendar.months.${String(parts.month) as MonthNumber}`),
    year: parts.year,
  });

  return (
    <Wide>
      <PageHeader title={t("jobs.title")} />
      <JobsTabs current="calendar" toDecide={toDecide} free={owner.laboratoryTier === "free"} />
      <p className="-mt-2 mb-6 text-slate-700">{t("overview.calendar.description")}</p>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        <nav aria-label={t("overview.calendar.title")} className="flex flex-wrap gap-2">
          <Link href={monthPath(shiftMonth(month, -1))} className={monthLink}>
            <ChevronLeft aria-hidden="true" className="size-5" />
            {t("overview.calendar.previous")}
          </Link>
          {month === monthOf(today) ? null : (
            <Link href={BASE} className={monthLink}>
              {t("overview.calendar.thisMonth")}
            </Link>
          )}
          <Link href={monthPath(shiftMonth(month, 1))} className={monthLink}>
            {t("overview.calendar.next")}
            <ChevronRight aria-hidden="true" className="size-5" />
          </Link>
        </nav>
      </div>

      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays />} title={t("overview.calendar.empty")} />
        </Card>
      ) : (
        <>
          {/* A phone: the days that have jobs, one under another. */}
          <div className="flex flex-col gap-5 lg:hidden">
            {[...days.entries()].map(([day, list]) => (
              <section key={day} aria-label={formatDate(day)}>
                <h3 className="mb-2 flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  {t("overview.calendar.dayLabel", {
                    weekday: weekdayName(day),
                    date: formatDate(day),
                  })}
                  {day === today ? (
                    <Badge tone="brand">{t("overview.calendar.today")}</Badge>
                  ) : null}
                </h3>
                <ul className="flex flex-col gap-2">
                  {list.map((job) => (
                    <BoardCard key={job.id} job={job} today={today} />
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {/* A wide screen: the month, Monday first. */}
          <table className="hidden w-full table-fixed border-separate border-spacing-1 lg:table">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                {WEEKDAYS.map((weekday) => (
                  <th
                    key={weekday}
                    scope="col"
                    className="pb-1 text-left text-sm font-semibold text-slate-700"
                  >
                    <span aria-hidden="true">
                      {t(`overview.calendar.weekdaysShort.${weekday}`)}
                    </span>
                    <span className="sr-only">{t(`overview.calendar.weekdays.${weekday}`)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month).map((week, index) => (
                <tr key={index}>
                  {week.map((day, position) => {
                    if (day === null) return <td key={position} className="rounded-lg" />;
                    const list = days.get(day) ?? [];
                    return (
                      <td
                        key={day}
                        className={cn(
                          "h-28 rounded-lg border p-1.5 align-top",
                          day === today
                            ? "border-brand-500 bg-brand-50"
                            : "border-slate-200 bg-slate-50",
                        )}
                      >
                        <p className="mb-1 flex flex-wrap items-center gap-1 text-sm text-slate-700">
                          <span className="font-semibold" aria-hidden="true">
                            {Number(day.slice(8, 10))}
                          </span>
                          <span className="sr-only">{formatDate(day)}</span>
                          {day === today ? (
                            <Badge tone="brand">{t("overview.calendar.today")}</Badge>
                          ) : null}
                        </p>
                        {list.length > 0 ? (
                          <ul className="flex flex-col gap-1">
                            {list.slice(0, DAY_LIMIT).map((job) => (
                              <DayJob key={job.id} job={job} today={today} />
                            ))}
                          </ul>
                        ) : null}
                        {list.length > DAY_LIMIT ? (
                          <Link
                            href={
                              jobListPath("/vlasnik/poslovi", { query: formatDate(day) }) as Route
                            }
                            className="mt-1 inline-block rounded-md text-sm font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700"
                          >
                            {t("overview.board.more", { count: list.length })}
                          </Link>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {total > jobs.length ? (
            <p className="mt-4 text-center text-slate-600">
              {t("overview.calendar.limited", { count: OVERVIEW_LIMIT })}
            </p>
          ) : null}
        </>
      )}
    </Wide>
  );
}
