import Link from "next/link";
import type { Route } from "next";
import { Badge } from "@/components/ui/badge";
import { fromCents, toCents } from "@/features/finance/money";
import { jobNamed } from "@/features/jobs/labels";
import { formatDate, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { ClinicDebtJob } from "../schemas";

/**
 * What the dentist's own clinic owes the laboratory: the total, and each job that is not
 * paid in full with its day of payment (the owner's words of 2026-12-29). The clinic's own
 * debt is on the page as it loads: it is not the laboratory's finances. A clinic that
 * owes several laboratories is told how much each, under the total.
 */
export function ClinicDebt({
  jobs,
  several = false,
}: {
  jobs: ClinicDebtJob[];
  /** The clinic works with more than one laboratory: each row says whom it owes. */
  several?: boolean;
}) {
  if (jobs.length === 0) {
    return <p className="text-slate-700">{t("invoices.clinic.debt.none")}</p>;
  }
  // Added up in cents, never as floating-point euros.
  const total = fromCents(jobs.reduce((sum, job) => sum + toCents(job.outstanding), 0));
  const perLaboratory = new Map<string, number>();
  for (const job of jobs) {
    perLaboratory.set(
      job.laboratoryName,
      (perLaboratory.get(job.laboratoryName) ?? 0) + toCents(job.outstanding),
    );
  }

  return (
    <>
      <p className="text-xl font-semibold text-slate-900">
        {t("invoices.clinic.debt.total", { amount: formatMoney(total) })}
      </p>
      {several ? (
        <ul className="mt-1 text-slate-900">
          {[...perLaboratory.entries()].map(([name, cents]) => (
            <li key={name} className="break-words">
              {t("connections.debtTo", { name, amount: formatMoney(fromCents(cents)) })}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 mb-3 text-sm text-slate-600">{t("invoices.clinic.debt.hint")}</p>
      <ul className="flex flex-col gap-2">
        {jobs.map((job) => (
          <li
            key={job.jobId}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <Link
              href={`/doktor/poslovi/${job.jobId}` as Route}
              className="inline-flex min-h-12 items-center font-semibold break-words text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              {t("invoices.clinic.debt.job", { number: jobNamed(job), workType: job.workTypeName })}
              {several ? <span className="sr-only">{`, ${job.laboratoryName}`}</span> : null}
            </Link>
            <p className="flex flex-wrap items-center gap-2 text-slate-900">
              {several ? (
                <span aria-hidden="true" className="break-words text-slate-700">
                  {job.laboratoryName}
                </span>
              ) : null}
              <span className="font-medium">
                {toCents(job.paid) > 0
                  ? t("invoices.clinic.debt.owedOf", {
                      outstanding: formatMoney(job.outstanding),
                      price: formatMoney(job.price),
                    })
                  : t("invoices.clinic.debt.owed", { outstanding: formatMoney(job.outstanding) })}
              </span>
              {job.dueDate ? (
                <span className="text-slate-700">
                  {t("invoices.clinic.debt.due", { date: formatDate(job.dueDate) })}
                </span>
              ) : null}
              {job.overdue ? <Badge tone="danger">{t("finance.status.overdue")}</Badge> : null}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
