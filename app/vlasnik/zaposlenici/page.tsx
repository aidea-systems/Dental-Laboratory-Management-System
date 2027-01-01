import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { SalaryMonth } from "@/features/salaries/components/salary-month";
import {
  isUsableMonth,
  monthName,
  monthOfDay,
  readMonth,
  resultPath,
  salaryPath,
  shiftMonth,
} from "@/features/salaries/months";
import { requireFullTier, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("salaries.title") };

/**
 * "Zaposlenici" (BUILD_PHASES Phase 14, SRS 20.1): for a month, the salary, the working
 * time and the amount paid out of each employee, typed by the owner. The page itself
 * holds no figure: they are asked for when the owner opens the section
 * (BUILD_PHASES 3.4). The month is in the address.
 */
export default async function EmployeesPage({ searchParams }: PageProps<"/vlasnik/zaposlenici">) {
  requireFullTier(await requireRole("owner"));
  const today = todayInZagreb();
  const month = readMonth((await searchParams).mjesec, today);
  const next = shiftMonth(month, 1);
  const link = buttonClasses({ variant: "secondary" });

  return (
    <>
      <PageHeader
        title={t("salaries.title")}
        action={
          <Link href={resultPath(Number(month.slice(0, 4)), today)} className={link}>
            {t("salaries.resultLink")}
          </Link>
        }
      />
      <p className="-mt-2 mb-6 text-slate-700">{t("salaries.intro")}</p>

      <nav aria-label={t("salaries.month.nav")} className="mb-4 flex flex-wrap items-center gap-3">
        <Link href={salaryPath(shiftMonth(month, -1), today)} className={link}>
          <ChevronLeft aria-hidden="true" className="size-5" />
          {t("salaries.month.previous")}
        </Link>
        {isUsableMonth(next, today) ? (
          <Link href={salaryPath(next, today)} className={link}>
            {t("salaries.month.next")}
            <ChevronRight aria-hidden="true" className="size-5" />
          </Link>
        ) : null}
        {month === monthOfDay(today) ? null : (
          <Link href={salaryPath(monthOfDay(today), today)} className={link}>
            {t("salaries.month.current")}
          </Link>
        )}
      </nav>
      <h2 className="mb-3 text-xl font-semibold text-slate-900">{monthName(month)}</h2>

      {/* A new month is a new section: closed, with nothing of the month before in it. */}
      <SalaryMonth key={month} month={month} />
    </>
  );
}
