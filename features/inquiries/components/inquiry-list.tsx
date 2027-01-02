import { ChevronRight, Hourglass, Lock } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { JobTitle } from "@/features/jobs/components/job-title";
import { isFullTierPath } from "@/lib/auth/tiers";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { InquiryListItem } from "../queries";

// The owner's view of inquiries: the list itself, and the tabs that lead from one view of
// the jobs to another. No patient data is shown in a list: this screen
// is often open on a monitor other people can see.

/** One inquiry in the owner's list. */
function InquiryRow({ inquiry }: { inquiry: InquiryListItem }) {
  return (
    <li>
      <Link
        href={`/vlasnik/poslovi/${inquiry.id}`}
        className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="min-w-0">
                <JobTitle
                  number={inquiry.number}
                  patientName={inquiry.patientName}
                  className="text-lg font-semibold text-slate-900"
                />
              </span>
              {inquiry.closedAt ? (
                <Badge tone="danger">{t("jobs.closedReason.rejected")}</Badge>
              ) : inquiry.needsInfo ? (
                <Badge tone="warning" icon={<Hourglass aria-hidden="true" />}>
                  {t("inquiries.list.waitingForClinic")}
                </Badge>
              ) : (
                <Badge tone="info">{t("inquiries.list.toDecide")}</Badge>
              )}
            </p>
            <p className="break-words text-slate-900">{inquiry.workTypeName}</p>
            <p className="break-words text-slate-700">
              {`${inquiry.clinicName} · ${inquiry.dentistName}`}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-600">
              <span>
                {t("inquiries.list.received", { date: formatDate(inquiry.receivedDate) })}
              </span>
              {inquiry.requestedDate ? (
                <span>
                  {t("inquiries.list.requested", { date: formatDate(inquiry.requestedDate) })}
                </span>
              ) : null}
            </p>
          </div>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
        </Card>
      </Link>
    </li>
  );
}

export function InquiryList({ inquiries }: { inquiries: InquiryListItem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {inquiries.map((inquiry) => (
        <InquiryRow key={inquiry.id} inquiry={inquiry} />
      ))}
    </ul>
  );
}

const tabClasses = (active: boolean) =>
  cn(
    "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg px-3 text-center font-medium",
    "whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2",
    "focus-visible:outline-brand-700",
    active ? "bg-white text-brand-900 shadow-sm" : "text-slate-700 hover:text-slate-900",
  );

export type JobsView = "jobs" | "board" | "stages" | "calendar" | "inquiries" | "archive";

const VIEWS: { view: JobsView; href: Route; label: string }[] = [
  { view: "jobs", href: "/vlasnik/poslovi", label: t("inquiries.tabs.jobs") },
  { view: "board", href: "/vlasnik/poslovi/statusi", label: t("overview.views.board") },
  { view: "stages", href: "/vlasnik/poslovi/faze", label: t("overview.views.stages") },
  { view: "calendar", href: "/vlasnik/poslovi/kalendar", label: t("overview.views.calendar") },
  { view: "inquiries", href: "/vlasnik/poslovi/upiti", label: t("inquiries.tabs.inquiries") },
  { view: "archive", href: "/vlasnik/poslovi/arhiva", label: t("overview.views.archive") },
];

/**
 * The owner's views of the jobs (SRS 17), above each of them: the list, the two boards,
 * the calendar, the inquiries and the archive. On a phone the row scrolls sideways. The
 * number is how many inquiries wait for the owner's decision; it is read out in full, not
 * as a bare digit.
 */
export function JobsTabs({
  current,
  toDecide,
  free = false,
}: {
  current: JobsView;
  toDecide: number;
  /** A free laboratory: its jobs have no stages, so the board of stages is locked. */
  free?: boolean;
}) {
  return (
    <nav aria-label={t("inquiries.tabs.label")} className="mb-6">
      {/* `relative`: the row scrolls sideways on a phone, and the label for screen readers
          inside a tab is positioned. Without it that label would count as part of the
          page, not of this row, and make the whole page wider than the screen. */}
      <ul className="relative flex gap-1 overflow-x-auto rounded-xl bg-slate-200 p-1">
        {VIEWS.map(({ view, href, label }) => (
          <li key={view} className="flex flex-1">
            {free && isFullTierPath(href) ? (
              // Text with a lock: there is nothing to press (lib/auth/tiers.ts).
              <span
                data-locked="true"
                className={cn(tabClasses(false), "cursor-not-allowed text-slate-400")}
              >
                {label}
                <Lock aria-hidden="true" className="size-4 shrink-0" />
                <span className="sr-only">{t("tier.lockedItem")}</span>
              </span>
            ) : (
              <Link
                href={href}
                aria-current={current === view ? "page" : undefined}
                className={tabClasses(current === view)}
              >
                {label}
                {view === "inquiries" && toDecide > 0 ? (
                  <Badge tone="warning">
                    <span aria-hidden="true">{toDecide}</span>
                    <span className="sr-only">{tPlural("inquiries.tabs.toDecide", toDecide)}</span>
                  </Badge>
                ) : null}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
