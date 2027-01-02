"use client";

import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { formatDate, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { jobNamed } from "@/features/jobs/labels";
import { openFinanceOverviewAction } from "../actions";
import type { FinanceOverviewData } from "../schemas";
import { Figure, Figures, FiguresError, FiguresToggle } from "./parts";
import { InvoiceNumberButton } from "./payment-dialogs";
import { DASHBOARD_CLOSE_SECONDS, SECTION_CLOSE_SECONDS, useFigures } from "./use-figures";

const rowLink =
  "flex min-h-12 items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-slate-100 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

function Totals({ overview }: { overview: FinanceOverviewData }) {
  return (
    <Figures>
      <Figure label={t("finance.overview.outstanding")} value={formatMoney(overview.outstanding)} />
      <Figure
        label={t("finance.overview.overdue")}
        value={formatMoney(overview.overdue)}
        tone={overview.overdue > 0 ? "alarm" : "plain"}
      />
      <Figure label={t("finance.overview.credit")} value={formatMoney(overview.credit)} />
      <Figure label={t("finance.overview.unpaidJobs")} value={String(overview.unpaidJobs)} />
    </Figures>
  );
}

function Lists({ overview, onChanged }: { overview: FinanceOverviewData; onChanged: () => void }) {
  return (
    <>
      <section aria-label={t("finance.overview.clinics")} className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("finance.overview.clinics")}</h2>
        {overview.clinics.length === 0 ? (
          <p className="mt-2 text-slate-700">{t("finance.overview.noClinics")}</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {overview.clinics.map((clinic) => (
              <li key={clinic.clinicId}>
                <Link
                  href={`/vlasnik/ordinacije/${clinic.clinicId}/financije` as Route}
                  className={rowLink}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold break-words text-slate-900">
                      {clinic.clinicName}
                    </span>
                    <span className="block text-slate-700">
                      {[
                        t("finance.overview.clinicOutstanding", {
                          amount: formatMoney(clinic.outstanding),
                        }),
                        clinic.overdue > 0
                          ? t("finance.overview.clinicOverdue", {
                              amount: formatMoney(clinic.overdue),
                            })
                          : null,
                        clinic.credit > 0
                          ? t("finance.overview.clinicCredit", {
                              amount: formatMoney(clinic.credit),
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("finance.overview.cash")} className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("finance.overview.cash")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("finance.overview.cashHint")}</p>
        {overview.cash.length === 0 ? (
          <p className="mt-2 text-slate-700">{t("finance.overview.noCash")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {overview.cash.map((payment) => (
              <li
                key={payment.paymentId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="min-w-0">
                  <p className="break-words text-slate-900">
                    {t("finance.overview.cashEntry", {
                      date: formatDate(payment.paidOn),
                      clinic: payment.clinicName,
                    })}
                  </p>
                  <p className="font-semibold text-slate-900">{formatMoney(payment.amount)}</p>
                  {payment.jobNumbers.length > 0 ? (
                    <p className="text-sm text-slate-600">
                      {t("finance.history.jobs", { jobs: payment.jobNumbers.join(", ") })}
                    </p>
                  ) : null}
                </div>
                <InvoiceNumberButton
                  paymentId={payment.paymentId}
                  paidOn={payment.paidOn}
                  amount={payment.amount}
                  onDone={onChanged}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("finance.overview.unpriced")} className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("finance.overview.unpriced")}</h2>
        <p className="mt-1 text-sm text-slate-600">{t("finance.overview.unpricedHint")}</p>
        {overview.unpriced.length === 0 ? (
          <p className="mt-2 text-slate-700">{t("finance.overview.noUnpriced")}</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {overview.unpriced.map((job) => (
              <li key={job.jobId}>
                <Link href={`/vlasnik/poslovi/${job.jobId}` as Route} className={rowLink}>
                  <span className="min-w-0 break-words text-slate-900">
                    {t("finance.overview.unpricedEntry", {
                      number: jobNamed(job),
                      clinic: job.clinicName,
                      workType: job.workTypeName,
                    })}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/**
 * The money of the whole laboratory (SRS 16.2). On the dashboard it is a closed section
 * with four figures: the dashboard is on a monitor in a shared office, so nothing is shown
 * until the owner opens it, and it closes by itself after a minute without activity. On
 * its own page it also lists the clinics, the cash that waits for an invoice (SRS 18.5)
 * and the jobs without a price.
 */
export function FinanceOverview({ variant }: { variant: "dashboard" | "page" }) {
  const figures = useFigures(
    openFinanceOverviewAction,
    t("finance.loadFailed"),
    variant === "dashboard" ? DASHBOARD_CLOSE_SECONDS : SECTION_CLOSE_SECONDS,
  );

  return (
    <Card role="region" aria-label={t("finance.title")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("finance.title")}</CardTitle>
        <FiguresToggle
          isOpen={figures.data !== null}
          pending={figures.pending}
          onOpen={figures.open}
          onClose={figures.close}
        />
      </div>
      <CardDescription className="mt-1">
        {figures.data ? t("finance.autoClose") : t("finance.overview.closedHint")}
      </CardDescription>
      <FiguresError message={figures.error} />
      {figures.data ? (
        <div className="mt-4">
          <Totals overview={figures.data} />
          {variant === "dashboard" ? (
            <div className="mt-4">
              <Link href="/vlasnik/financije" className={buttonClasses({ variant: "secondary" })}>
                {t("finance.overview.openPage")}
              </Link>
            </div>
          ) : (
            <Lists overview={figures.data} onChanged={figures.reload} />
          )}
        </div>
      ) : null}
    </Card>
  );
}
