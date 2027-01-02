import { ChevronRight, Inbox, UserCheck } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PendingDentists } from "@/features/accounts/components/pending-dentists";
import { BackupState } from "@/features/backups/components/backup-state";
import { getBackupStatus } from "@/features/backups/queries";
import { RetentionNotice } from "@/features/retention/components/retention-notice";
import { getRetentionOverview } from "@/features/retention/queries";
import { listClinicOptions, listPendingDentists } from "@/features/accounts/queries";
import { FinanceOverview } from "@/features/finance/components/finance-overview";
import { InquiryList } from "@/features/inquiries/components/inquiry-list";
import { invoiceListPath } from "@/features/invoices/filters";
import { countOverdueInvoices } from "@/features/invoices/queries";
import { listOpenInquiries } from "@/features/inquiries/queries";
import { JobTitle } from "@/features/jobs/components/job-title";
import { describeJobEvent } from "@/features/jobs/labels";
import { jobListPath, type JobFilters } from "@/features/overview/filters";
import { getDashboard, listRecentActivity } from "@/features/overview/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export const metadata: Metadata = { title: t("owner.home.title") };

const JOBS = "/vlasnik/poslovi";
const jobs = (filters: Partial<JobFilters>) => jobListPath(JOBS, filters) as Route;

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

type Tone = "plain" | "attention" | "alarm";

const TONES: Record<Tone, string> = {
  plain: "border-slate-200 bg-white",
  attention: "border-amber-400 bg-amber-50",
  alarm: "border-red-300 bg-red-50",
};

/** One number of the dashboard. It is a link: pressing it opens the list it counts. */
function Tile({
  href,
  value,
  label,
  tone = "plain",
}: {
  href: Route;
  value: number;
  label: string;
  /** A number that asks for something stands out, but only while it is not zero. */
  tone?: Tone;
}) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "flex h-full min-h-24 flex-col justify-between gap-2 rounded-2xl border p-4 shadow-sm",
          "hover:border-brand-300",
          focusRing,
          TONES[value > 0 ? tone : "plain"],
        )}
      >
        <span className="text-3xl leading-none font-semibold text-slate-900 tabular-nums">
          {value}
        </span>
        <span className="text-slate-800">{label}</span>
      </Link>
    </li>
  );
}

/** A row that leads to a list: a name on the left, a count on the right. */
function CountRow({ href, name, count }: { href: Route; name: string; count: string }) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "flex min-h-12 items-center justify-between gap-3 rounded-lg px-2 hover:bg-slate-100",
          focusRing,
        )}
      >
        <span className="min-w-0 break-words text-slate-900">{name}</span>
        <span className="flex shrink-0 items-center gap-1 text-slate-700">
          {count}
          <ChevronRight aria-hidden="true" className="size-5 text-slate-400" />
        </span>
      </Link>
    </li>
  );
}

const sectionLink = cn(
  "inline-flex min-h-12 items-center rounded-lg font-medium text-brand-800 hover:underline",
  focusRing,
);

// The owner's dashboard (SRS 16.1): active jobs, new inquiries, jobs completed this month,
// overdue jobs, jobs approaching their deadline, jobs by production phase, employee
// workload and recent activity. Clear numbers, no charts (16.3), and every number opens
// the list it counts.
//
// No amount of money is ever shown here (SRS 16.2, BUILD_PHASES 3.4): this screen is often
// open on a monitor in the office. For the same reason it shows no patient and no text of
// a message.
export default async function OwnerHomePage() {
  const reading = begin(() =>
    Promise.all([
      getDashboard(),
      listRecentActivity(),
      listPendingDentists(),
      listClinicOptions("kept"),
      listOpenInquiries(),
      getBackupStatus(),
      getRetentionOverview(),
      countOverdueInvoices(),
    ]),
  );
  const user = await requireRole("owner");
  const [dashboard, activity, pending, clinics, inquiries, backups, retention, overdueInvoices] =
    await reading;
  // The ones the owner has to answer; those waiting for a clinic's answer are not shown.
  const toDecide = inquiries.filter((inquiry) => !inquiry.needsInfo);
  const HOME_INQUIRIES = 5;

  return (
    <>
      <PageHeader title={t("common.welcome", { name: user.fullName })} />

      {/* The alarm of Phase 10: a backup that failed, is late, or was never set up. */}
      {backups.state === "ok" ? null : (
        <div className="mb-6">
          <BackupState status={backups} link />
        </div>
      )}
      {/* Phase 10: jobs that have passed a retention period, or will within thirty days. */}
      {retention.some((state) => state.expired > 0 || state.soon > 0) ? (
        <div className="mb-6">
          <RetentionNotice states={retention} />
        </div>
      ) : null}

      {/* Phase 12: invoices past their day of payment. How many, never how much. */}
      {overdueInvoices > 0 ? (
        <p className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 text-amber-950">
          <span className="font-medium">{tPlural("invoices.overdue.notice", overdueInvoices)}</span>
          <Link
            href={invoiceListPath("/vlasnik/racuni", { overdue: true }) as Route}
            className={cn(
              "inline-flex min-h-12 items-center font-medium text-brand-800 hover:underline",
              focusRing,
            )}
          >
            {t("invoices.overdue.open")}
          </Link>
        </p>
      ) : null}

      <section className="mb-8" aria-label={t("overview.dashboard.numbers")}>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            href={jobs({ status: "production" })}
            value={dashboard.active}
            label={t("overview.dashboard.active")}
          />
          <Tile
            href="/vlasnik/poslovi/upiti"
            value={dashboard.inquiries}
            label={t("overview.dashboard.inquiries")}
            tone="attention"
          />
          <Tile
            href={jobs({ due: "overdue" })}
            value={dashboard.overdue}
            label={t("overview.dashboard.overdue")}
            tone="alarm"
          />
          <Tile
            href={jobs({ due: "soon" })}
            value={dashboard.soon}
            label={
              dashboard.warningDays === 0
                ? t("overview.dashboard.soonToday")
                : tPlural("overview.dashboard.soon", dashboard.warningDays)
            }
            tone="attention"
          />
          <Tile
            href={jobs({ status: "correction" })}
            value={dashboard.corrections}
            label={t("overview.dashboard.corrections")}
            tone="attention"
          />
          <Tile
            href={jobs({ delivery: "waiting" })}
            value={dashboard.toDeliver}
            label={t("overview.dashboard.toDeliver")}
            tone="attention"
          />
          <Tile
            href="/vlasnik/poruke"
            value={dashboard.unreadConversations}
            label={t("overview.dashboard.unread")}
            tone="attention"
          />
          <Tile
            href={jobs({ completedThisMonth: true })}
            value={dashboard.completedThisMonth}
            label={t("overview.dashboard.completedMonth")}
          />
        </ul>
      </section>

      {/* Jobs by stage and who holds how many: a free laboratory has neither. */}
      {user.laboratoryTier === "free" ? null : (
        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          <section aria-label={t("overview.dashboard.byStage")}>
            <SectionTitle
              action={
                <Link href="/vlasnik/poslovi/faze" className={sectionLink}>
                  {t("overview.views.stages")}
                </Link>
              }
            >
              {t("overview.dashboard.byStage")}
            </SectionTitle>
            <Card className="p-2 sm:p-3">
              {dashboard.byStage.length === 0 ? (
                <p className="p-2 text-slate-700">{t("overview.dashboard.byStageEmpty")}</p>
              ) : (
                <ul className="flex flex-col">
                  {dashboard.byStage.map((stage) => (
                    <CountRow
                      key={stage.key}
                      href={jobs({ stageKey: stage.key })}
                      name={stage.name}
                      count={tPlural("overview.dashboard.jobsInStage", stage.count)}
                    />
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <section aria-label={t("overview.dashboard.workload")}>
            <SectionTitle>{t("overview.dashboard.workload")}</SectionTitle>
            <Card className="p-2 sm:p-3">
              {dashboard.workload.length === 0 ? (
                <p className="p-2 text-slate-700">{t("overview.dashboard.workloadEmpty")}</p>
              ) : (
                <>
                  <p className="px-2 pt-1 pb-2 text-sm text-slate-600">
                    {t("overview.dashboard.workloadHint")}
                  </p>
                  <ul className="flex flex-col">
                    {dashboard.workload.map((person) => (
                      <CountRow
                        key={person.id}
                        href={jobs({ assigneeId: person.id })}
                        name={person.name}
                        count={tPlural("overview.dashboard.stagesHeld", person.count)}
                      />
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </section>
        </div>
      )}

      <section className="mb-8" aria-label={t("inquiries.home.title")}>
        <SectionTitle
          action={
            <Link href="/vlasnik/poslovi/upiti" className={sectionLink}>
              {t("inquiries.home.all")}
            </Link>
          }
        >
          {t("inquiries.home.title")}
        </SectionTitle>
        {toDecide.length === 0 ? (
          <Card>
            <EmptyState icon={<Inbox />} title={t("inquiries.home.empty")} />
          </Card>
        ) : (
          <>
            <InquiryList inquiries={toDecide.slice(0, HOME_INQUIRIES)} />
            {toDecide.length > HOME_INQUIRIES ? (
              <p className="mt-3 text-slate-600">
                {t("inquiries.home.more", { count: toDecide.length - HOME_INQUIRIES })}
              </p>
            ) : null}
          </>
        )}
      </section>

      <section className="mb-8" aria-label={t("owner.home.pendingTitle")}>
        <SectionTitle>{t("owner.home.pendingTitle")}</SectionTitle>
        {pending.length === 0 ? (
          <Card>
            <EmptyState icon={<UserCheck />} title={t("owner.home.pendingEmpty")} />
          </Card>
        ) : (
          <PendingDentists dentists={pending} clinics={clinics} />
        )}
      </section>

      <div className="mb-8">
        <FinanceOverview variant="dashboard" />
      </div>

      <section aria-label={t("overview.dashboard.recent")}>
        <SectionTitle>{t("overview.dashboard.recent")}</SectionTitle>
        <Card className="p-2 sm:p-3">
          {activity.length === 0 ? (
            <p className="p-2 text-slate-700">{t("overview.dashboard.recentEmpty")}</p>
          ) : (
            <ul className="flex flex-col">
              {activity.map((entry) => (
                <li key={entry.id}>
                  <Link
                    href={`/vlasnik/poslovi/${entry.jobId}` as Route}
                    className={cn(
                      "flex min-h-12 flex-col justify-center rounded-lg px-2 py-1.5 hover:bg-slate-100",
                      focusRing,
                    )}
                  >
                    <span className="break-words text-slate-900">
                      <JobTitle
                        number={entry.jobNumber}
                        patientName={entry.patientName}
                        className="font-semibold"
                      />
                      {` · ${describeJobEvent(entry.type, entry.details)}`}
                    </span>
                    <span className="text-sm text-slate-600">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}
