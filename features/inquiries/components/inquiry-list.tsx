import { ChevronRight, Hourglass } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { InquiryListItem } from "../queries";

// The owner's view of inquiries: the list itself, and the two tabs that lead from the jobs
// in production to the inquiries and back. No patient data is shown in a list: this screen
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
              <span className="text-lg font-semibold text-slate-900">{inquiry.number}</span>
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
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
    active ? "bg-white text-brand-900 shadow-sm" : "text-slate-700 hover:text-slate-900",
  );

/**
 * "Poslovi u radu" and "Upiti", above both lists. The number is how many inquiries wait
 * for the owner's decision; it is read out in full, not as a bare digit.
 */
export function JobsTabs({
  current,
  toDecide,
}: {
  current: "jobs" | "inquiries";
  toDecide: number;
}) {
  return (
    <nav aria-label={t("inquiries.tabs.label")} className="mb-6">
      <ul className="flex gap-1 rounded-xl bg-slate-200 p-1">
        <li className="flex flex-1">
          <Link
            href="/vlasnik/poslovi"
            aria-current={current === "jobs" ? "page" : undefined}
            className={tabClasses(current === "jobs")}
          >
            {t("inquiries.tabs.jobs")}
          </Link>
        </li>
        <li className="flex flex-1">
          <Link
            href="/vlasnik/poslovi/upiti"
            aria-current={current === "inquiries" ? "page" : undefined}
            className={tabClasses(current === "inquiries")}
          >
            {t("inquiries.tabs.inquiries")}
            {toDecide > 0 ? (
              <Badge tone="warning">
                <span aria-hidden="true">{toDecide}</span>
                <span className="sr-only">{tPlural("inquiries.tabs.toDecide", toDecide)}</span>
              </Badge>
            ) : null}
          </Link>
        </li>
      </ul>
    </nav>
  );
}
