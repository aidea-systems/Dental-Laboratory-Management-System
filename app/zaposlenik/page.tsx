import {
  CalendarDays,
  ChevronRight,
  CirclePlus,
  ClipboardList,
  History,
  Inbox,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProductionJobList } from "@/features/production/components/job-card";
import { countAvailableStages, listProductionJobs } from "@/features/production/queries";
import { beginAs, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.mine.title") };

function PageLink({
  href,
  icon,
  title,
  description,
}: {
  href: Route;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
    >
      <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
        {icon}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-slate-900">{title}</p>
          <p className="text-slate-700">{description}</p>
        </div>
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
      </Card>
    </Link>
  );
}

// "Moji poslovi" (SRS 3.2, 7.1): the first thing an employee sees is the work that is
// theirs. A job stays here until its stage is completed, also overnight (SRS 7.6).
export default async function MyJobsPage() {
  const reading = beginAs((me) =>
    Promise.all([listProductionJobs({ kind: "mine", userId: me }), countAvailableStages()]),
  );
  const user = await requireRole("employee");
  const [{ jobs: mine }, waiting] = await reading;
  const icon = "size-6 shrink-0 text-slate-600";

  return (
    <>
      <PageHeader title={t("production.mine.title")} />
      <div className="flex flex-col gap-3">
        {mine.length === 0 ? (
          <Card>
            <EmptyState
              icon={<ClipboardList />}
              title={t("production.mine.empty")}
              description={t("production.mine.emptyHint")}
              action={
                <Link href="/zaposlenik/dostupni" className={buttonClasses({ size: "lg" })}>
                  {t("production.mine.toAvailable")}
                </Link>
              }
            />
          </Card>
        ) : (
          <ProductionJobList jobs={mine} userId={user.id} />
        )}

        {mine.length > 0 && waiting > 0 ? (
          <PageLink
            href="/zaposlenik/dostupni"
            icon={<Inbox aria-hidden="true" className={icon} />}
            title={t("production.mine.toAvailable")}
            description={tPlural("production.mine.waiting", waiting)}
          />
        ) : null}
        {user.canCreateJobs ? (
          <PageLink
            href="/zaposlenik/novi-posao"
            icon={<CirclePlus aria-hidden="true" className={icon} />}
            title={t("jobs.new")}
            description={t("production.newJob.link")}
          />
        ) : null}
        <PageLink
          href="/zaposlenik/kalendar"
          icon={<CalendarDays aria-hidden="true" className={icon} />}
          title={t("production.calendar.title")}
          description={t("production.calendar.link")}
        />
        <PageLink
          href="/zaposlenik/aktivnost"
          icon={<History aria-hidden="true" className={icon} />}
          title={t("production.activity.title")}
          description={t("production.activity.link")}
        />
      </div>
    </>
  );
}
