import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { buttonClasses } from "@/components/ui/button";
import { YearResult } from "@/features/salaries/components/year-result";
import { isUsableYear, readYear, resultPath } from "@/features/salaries/months";
import { requireFullTier, requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("salaries.result.title") };

const HOW = [
  "salaries.result.how.invoiced",
  "salaries.result.how.collected",
  "salaries.result.how.materials",
  "salaries.result.how.salaries",
  "salaries.result.how.external",
  "salaries.result.how.result",
  "salaries.result.how.overhead",
] as const;

/**
 * "Mjesečni rezultat" (BUILD_PHASES Phase 14, SRS 20.4): what each month of a year
 * earned and cost. An internal estimate, and the page says so; it also says which month
 * each figure belongs to. The figures themselves are asked for when the owner opens the
 * section (BUILD_PHASES 3.4). The year is in the address.
 */
export default async function MonthlyResultPage({
  searchParams,
}: PageProps<"/vlasnik/financije/rezultat">) {
  requireFullTier(await requireRole("owner"));
  const today = todayInZagreb();
  const year = readYear((await searchParams).godina, today);
  const link = buttonClasses({ variant: "secondary" });

  return (
    <Wide>
      <BackLink href="/vlasnik/financije">{t("finance.title")}</BackLink>
      <PageHeader
        title={t("salaries.result.title")}
        action={
          <Link href="/vlasnik/zaposlenici" className={link}>
            {t("salaries.result.employeesLink")}
          </Link>
        }
      />
      <p className="-mt-2 mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 font-medium text-slate-900">
        {t("salaries.result.notice")}
      </p>

      <nav
        aria-label={t("salaries.result.year.nav")}
        className="mb-4 flex flex-wrap items-center gap-3"
      >
        {isUsableYear(year - 1, today) ? (
          <Link href={resultPath(year - 1, today)} className={link}>
            <ChevronLeft aria-hidden="true" className="size-5" />
            {t("salaries.result.year.previous")}
          </Link>
        ) : null}
        {isUsableYear(year + 1, today) ? (
          <Link href={resultPath(year + 1, today)} className={link}>
            {t("salaries.result.year.next")}
            <ChevronRight aria-hidden="true" className="size-5" />
          </Link>
        ) : null}
      </nav>
      <h2 className="mb-3 text-xl font-semibold text-slate-900">
        {t("salaries.result.year.name", { year })}
      </h2>

      {/* A new year is a new section: closed, with nothing of the year before in it. */}
      <YearResult key={year} year={year} />

      <section aria-label={t("salaries.result.how.title")} className="mt-6">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">
          {t("salaries.result.how.title")}
        </h2>
        <ul className="flex list-disc flex-col gap-1 pl-6 text-slate-700">
          {HOW.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </section>
    </Wide>
  );
}
