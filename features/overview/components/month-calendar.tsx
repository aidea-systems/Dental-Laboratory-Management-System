import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { monthOf, monthParts, monthWeeks, shiftMonth, weekdayOf } from "../calendar";

// One month of jobs by the day they are due (D12: the expected completion, or the date
// the dentist asked for). On a wide screen it is a month grid, Monday first; on a phone, a
// list of the days that have jobs. The owner's calendar and the employees' are this one
// piece: each says which jobs it holds and how one of them is drawn.

const WEEKDAYS = ["1", "2", "3", "4", "5", "6", "7"] as const;
type Weekday = (typeof WEEKDAYS)[number];
type MonthNumber = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "11" | "12";

/** How many jobs a day of the month grid lists before "još N". */
const DAY_LIMIT = 5;

const monthLink =
  "inline-flex min-h-12 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-900 hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

function weekdayName(day: string): string {
  return t(`overview.calendar.weekdays.${String(weekdayOf(day)) as Weekday}`);
}

/** "Siječanj 2027." */
export function monthTitle(month: string): string {
  const parts = monthParts(month);
  return t("overview.calendar.heading", {
    month: t(`overview.calendar.months.${String(parts.month) as MonthNumber}`),
    year: parts.year,
  });
}

/** The look of a job inside a day of the grid: one short line that opens the job. */
export function dayJobClasses(tone: "plain" | "late" | "done"): string {
  return cn(
    "block rounded-md border px-1.5 py-1 text-sm leading-snug break-words hover:border-brand-300",
    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-700",
    tone === "done"
      ? "border-green-300 bg-green-50 text-green-900"
      : tone === "late"
        ? "border-red-300 bg-red-50 text-red-900"
        : "border-slate-200 bg-white text-slate-900",
  );
}

export function MonthCalendar<Job extends { id: string }>({
  base,
  month,
  today,
  days,
  empty,
  card,
  dayJob,
  moreHref,
}: {
  /** The calendar's own address; a month is `?mjesec=2027-01`. */
  base: string;
  /** `2027-01`. */
  month: string;
  today: string;
  /** The month's jobs by their day, each day's in the order they are to be listed. */
  days: Map<string, Job[]>;
  /** What is said when no job of the month has a day. */
  empty: string;
  /** A job in the list of a phone: a list item. */
  card: (job: Job) => ReactNode;
  /** A job inside a day of the grid: a list item. */
  dayJob: (job: Job) => ReactNode;
  /** Where "još N" of a full day leads, when there is such a list. */
  moreHref?: (day: string) => Route;
}) {
  const title = monthTitle(month);
  const monthPath = (value: string) => `${base}?mjesec=${value}` as Route;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
        <nav aria-label={t("overview.calendar.title")} className="flex flex-wrap gap-2">
          <Link href={monthPath(shiftMonth(month, -1))} className={monthLink}>
            <ChevronLeft aria-hidden="true" className="size-5" />
            {t("overview.calendar.previous")}
          </Link>
          {month === monthOf(today) ? null : (
            <Link href={base as Route} className={monthLink}>
              {t("overview.calendar.thisMonth")}
            </Link>
          )}
          <Link href={monthPath(shiftMonth(month, 1))} className={monthLink}>
            {t("overview.calendar.next")}
            <ChevronRight aria-hidden="true" className="size-5" />
          </Link>
        </nav>
      </div>

      {days.size === 0 ? (
        <Card>
          <EmptyState icon={<CalendarDays />} title={empty} />
        </Card>
      ) : (
        <>
          {/* A phone: the days that have jobs, one under another. */}
          <div className="flex flex-col gap-5 lg:hidden">
            {[...days.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([day, list]) => (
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
                  <ul className="flex flex-col gap-2">{list.map((job) => card(job))}</ul>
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
                            {(moreHref ? list.slice(0, DAY_LIMIT) : list).map((job) => dayJob(job))}
                          </ul>
                        ) : null}
                        {moreHref && list.length > DAY_LIMIT ? (
                          <Link
                            href={moreHref(day)}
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
        </>
      )}
    </>
  );
}
