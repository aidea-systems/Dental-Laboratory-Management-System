import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { JobStatusBadge, PriorityBadge } from "@/features/jobs/components/job-badges";
import { JobTitle } from "@/features/jobs/components/job-title";
import { SimpleStatusBadge } from "@/features/tiers/components/simple-status-badge";
import { simpleStatusOf } from "@/features/tiers/status";
import { EMPTY_VALUE, formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { jobListPath, nextSort, pageCount, type JobFilters, type SortKey } from "../filters";
import type { OwnerJob } from "../queries";

// The table of SRS 17: job, clinic, dentist, type of work, status, current phase, assigned
// employee, deadline, priority. On a wide screen (the page is then a `Wide` one) the rows
// line up under headings that sort
// the list; on a phone each job is a card with the same facts. "Wide" is 1536 px and more
// (`2xl:`): beside the menu, nine columns need that much, and at 1280 px a status ran over
// the name of the stage next to it (seen with the demo data, Phase 9). It is one list either way,
// so nothing is written twice. A job is named by its patient (the owner, 2027-01-01: the
// first column is "Pacijent"), with the job's number small beside the name; nothing else
// of the patient is here.

/** The columns of a wide screen, the same for the headings and for every row. */
const COLUMNS =
  "2xl:grid 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_7.5rem_7.5rem] 2xl:items-center 2xl:gap-x-3";

const HEADINGS: { key: SortKey; label: string }[] = [
  { key: "patient", label: t("overview.sort.patient") },
  { key: "clinic", label: t("overview.sort.clinic") },
  { key: "dentist", label: t("overview.sort.dentist") },
  { key: "work_type", label: t("overview.sort.work_type") },
  { key: "status", label: t("overview.sort.status") },
  { key: "stage", label: t("overview.sort.stage") },
  { key: "assignee", label: t("overview.sort.assignee") },
  { key: "deadline", label: t("overview.sort.deadline") },
  { key: "priority", label: t("overview.sort.priority") },
];

/** True while the job is being made and its deadline has passed. */
export function isOverdue(job: Pick<OwnerJob, "status" | "deadline">, today: string): boolean {
  return (
    (job.status === "started" || job.status === "correction") &&
    job.deadline !== null &&
    job.deadline < today
  );
}

/** What a list says about a job besides its status: archived, closed, where its delivery is. */
export function JobMarks({ job }: { job: OwnerJob }) {
  return (
    <>
      {job.closedReason ? (
        <Badge tone="danger">{t(`jobs.closedReason.${job.closedReason}`)}</Badge>
      ) : null}
      {job.archivedAt ? <Badge>{t("jobs.archived")}</Badge> : null}
      {job.status === "done" && !job.archivedAt && !job.closedReason ? (
        job.deliveryStatus === "delivered" ? (
          <Badge tone="success">{t("overview.list.delivered")}</Badge>
        ) : (
          <Badge tone="info">{t("overview.list.toDeliver")}</Badge>
        )
      ) : null}
    </>
  );
}

/** A fact with its name: the name is read out always and seen where there are no headings. */
function Cell({
  label,
  value,
  className,
}: {
  label: string;
  value: string | null;
  className?: string;
}) {
  if (value === null) {
    // Nothing to say on a phone; on a wide screen the place in the row is kept.
    return (
      <span aria-hidden="true" className={cn("hidden text-slate-500 2xl:block", className)}>
        {EMPTY_VALUE}
      </span>
    );
  }
  return (
    <span className={cn("min-w-0 break-words", className)}>
      <span className="2xl:sr-only">{`${label}: `}</span>
      {value}
    </span>
  );
}

function JobRow({ job, today, simple }: { job: OwnerJob; today: string; simple: boolean }) {
  const late = isOverdue(job, today);
  // A free laboratory reads its four statuses; what is none of them (an inquiry, a
  // correction, a closed or archived job) is said as everywhere.
  const simpleStatus =
    simple && !job.closedReason && !job.archivedAt
      ? simpleStatusOf({
          status: job.status,
          stageStatus: job.stageStatus,
          delivered: job.deliveryStatus === "delivered",
        })
      : null;

  return (
    <li>
      <Link
        href={`/vlasnik/poslovi/${job.id}` as Route}
        className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        <Card
          className={cn(
            "flex min-h-16 items-center gap-3 hover:border-brand-300 2xl:py-3",
            late && "border-red-300",
          )}
        >
          <div className={cn("flex min-w-0 flex-1 flex-col gap-1", COLUMNS)}>
            <p className="flex flex-wrap items-center gap-2 2xl:contents">
              <span className="min-w-0 2xl:order-1">
                <JobTitle
                  number={job.number}
                  patientName={job.patientName}
                  className="text-lg font-semibold text-slate-900 2xl:text-base"
                />
              </span>
              <span className="flex flex-wrap items-center gap-2 2xl:order-5">
                {simpleStatus ? (
                  <SimpleStatusBadge status={simpleStatus} />
                ) : (
                  <>
                    <JobStatusBadge status={job.status} />
                    <JobMarks job={job} />
                  </>
                )}
              </span>
              <span className="2xl:order-9">
                {job.priority === "normal" ? (
                  <span className="hidden text-slate-700 2xl:inline">
                    {t("jobs.priority.normal")}
                  </span>
                ) : (
                  <PriorityBadge priority={job.priority} />
                )}
              </span>
            </p>
            <p className="break-words text-slate-900 2xl:order-4">{job.workTypeName}</p>
            <p className="break-words text-slate-700 2xl:contents">
              <span className="2xl:order-2">{job.clinicName}</span>
              <span aria-hidden="true" className="2xl:hidden">{` · `}</span>
              <span className="2xl:order-3">{job.dentistName}</span>
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 2xl:mt-0 2xl:contents 2xl:text-base 2xl:text-slate-800">
              <span className="flex flex-wrap items-center gap-2 2xl:order-8">
                {job.deadline ? (
                  <Cell label={t("overview.sort.deadline")} value={formatDate(job.deadline)} />
                ) : (
                  <span>{t("jobs.noDeadline")}</span>
                )}
                {late ? <Badge tone="danger">{t("overview.list.overdue")}</Badge> : null}
              </span>
              <Cell
                label={t("overview.sort.stage")}
                value={job.currentStageName}
                className="2xl:order-6"
              />
              <Cell
                label={t("overview.sort.assignee")}
                value={job.assigneeName}
                className="2xl:order-7"
              />
            </p>
          </div>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
        </Card>
      </Link>
    </li>
  );
}

/** The headings of a wide screen. Each sorts the list: once ascending, again descending. */
function Headings({ base, filters }: { base: string; filters: JobFilters }) {
  return (
    <div
      className={cn(
        // The same frame as a row: its border, its padding, and the room of its arrow.
        "mb-2 hidden border border-transparent pr-14 pl-5 text-sm font-semibold text-slate-700",
        COLUMNS,
      )}
    >
      {HEADINGS.map(({ key, label }) => {
        const active = filters.sort === key;
        const Arrow = filters.descending ? ArrowDown : ArrowUp;
        return (
          <Link
            key={key}
            href={jobListPath(base, { ...filters, ...nextSort(filters, key) }) as Route}
            aria-label={
              active
                ? filters.descending
                  ? t("overview.sort.sortedDescending", { column: label })
                  : t("overview.sort.sortedAscending", { column: label })
                : t("overview.sort.sortBy", { column: label })
            }
            className={cn(
              "flex min-h-10 items-center gap-1 rounded-lg hover:text-brand-800 hover:underline",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
              active && "text-brand-900",
            )}
          >
            {label}
            {active ? <Arrow aria-hidden="true" className="size-4 shrink-0" /> : null}
          </Link>
        );
      })}
    </div>
  );
}

const pageLink =
  "inline-flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-4 font-medium text-slate-900 hover:border-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

/** "Prethodna", "Stranica 2 od 7", "Sljedeća". Shown only when there is more than one page. */
function Pages({ base, filters, total }: { base: string; filters: JobFilters; total: number }) {
  const pages = pageCount(total);
  if (pages <= 1) return null;
  const page = Math.min(filters.page, pages);

  return (
    <nav
      aria-label={t("overview.list.pages")}
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Link
          href={jobListPath(base, { ...filters, page: page - 1 }) as Route}
          className={pageLink}
        >
          {t("overview.list.previous")}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-slate-700">{t("overview.list.page", { page, pages })}</p>
      {page < pages ? (
        <Link
          href={jobListPath(base, { ...filters, page: page + 1 }) as Route}
          className={pageLink}
        >
          {t("overview.list.next")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** One page of jobs under sortable headings, with the links to the other pages. */
export function JobRows({
  jobs,
  total,
  base,
  filters,
  today,
  simple = false,
}: {
  jobs: OwnerJob[];
  total: number;
  /** The address of the list these rows belong to: the headings and the pages link to it. */
  base: string;
  filters: JobFilters;
  today: string;
  /** A free laboratory: each job says one of its four statuses. */
  simple?: boolean;
}) {
  return (
    <>
      <Headings base={base} filters={filters} />
      <ul className="flex flex-col gap-3 2xl:gap-2">
        {jobs.map((job) => (
          <JobRow key={job.id} job={job} today={today} simple={simple} />
        ))}
      </ul>
      <Pages base={base} filters={filters} total={total} />
    </>
  );
}
