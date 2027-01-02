import type { Route } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { fromCents, toCents } from "@/features/finance/money";
import { formatDate, formatMoney } from "@/lib/format";
import type { ClinicKind } from "@/features/clinics/kind";
import { jobNamed } from "@/features/jobs/labels";
import { t, tk } from "@/lib/i18n";
import type { ClinicStatement, ClinicStatementJob } from "../schemas";

/** Neither on an invoice nor paid in full: the job still waits. */
function isOpen(job: ClinicStatementJob): boolean {
  return !job.invoiced && (job.price === null || toCents(job.paid) < toCents(job.price));
}

/**
 * The obračuni of the dentist's own clinic (the owner, 2026-12-30: "it needs to be visible
 * on dentist profile as well"): each with its patient, its jobs, what each costs, what is
 * paid of it and whether it is on an invoice. The clinic's own debt is on the page as it
 * loads: it is not the laboratory's finances. Nothing of the payments themselves.
 */
export function ClinicStatements({
  statements,
  kind,
  several = false,
}: {
  statements: ClinicStatement[];
  /**
   * The clinic works with more than one laboratory: each numbers its obračuni by itself,
   * so each says whose it is.
   */
  several?: boolean;
  /** Who reads this: a clinic, or a partner laboratory (its obračun names no patient). */
  kind?: ClinicKind | null;
}) {
  if (statements.length === 0) {
    return <p className="text-slate-700">{tk(kind, "statements.clinic.empty")}</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {statements.map((statement) => {
        // Added up in cents, never as floating-point euros.
        const total = statement.jobs.reduce((sum, job) => sum + toCents(job.price ?? 0), 0);
        const paid = statement.jobs.reduce((sum, job) => sum + toCents(job.paid), 0);
        const closed = !statement.jobs.some(isOpen);
        return (
          <li
            key={statement.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold break-words text-slate-900">
                {t("statements.clinic.heading", { number: statement.number })}
              </h3>
              {closed ? (
                <Badge tone="success">{t("statements.status.closed")}</Badge>
              ) : (
                <Badge tone="warning">{t("statements.status.open")}</Badge>
              )}
            </div>
            {several ? (
              <p className="break-words text-slate-700">
                {t("connections.from", { name: statement.laboratoryName })}
              </p>
            ) : null}
            {statement.patient && kind !== "laboratory" ? (
              <p className="font-medium break-words text-slate-900">
                {t("statements.clinic.patient", { name: statement.patient })}
              </p>
            ) : null}
            <p className="break-words text-slate-700">
              {`${tk(kind, "statements.clinic.dentist", { name: statement.dentistName })} · ${t(
                "statements.clinic.created",
                { date: formatDate(statement.createdOn) },
              )}`}
            </p>
            <ul className="mt-2 flex flex-col divide-y divide-slate-200">
              {statement.jobs.map((job) => (
                <li
                  key={job.key}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/doktor/poslovi/${job.id}` as Route}
                      className="inline-flex min-h-12 items-center font-medium break-words text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                    >
                      {t("statements.clinic.job", {
                        number: jobNamed({
                          number: job.number,
                          // A partner laboratory's obračun names no patient.
                          patientName: kind === "laboratory" ? null : statement.patient,
                        }),
                        workType: job.workType,
                      })}
                    </Link>
                    <span className="flex flex-wrap items-center gap-2">
                      {job.inProduction ? (
                        <Badge tone="info">{t("statements.clinic.inProduction")}</Badge>
                      ) : null}
                      <Badge tone="neutral">
                        {job.invoiced
                          ? job.invoiceNumber
                            ? t("statements.clinic.onInvoice", { number: job.invoiceNumber })
                            : t("statements.clinic.onInvoicePlain")
                          : t("statements.clinic.noInvoice")}
                      </Badge>
                      {job.orderNumbers ? (
                        <Badge tone="info">
                          {t("orders.onOrder", { numbers: job.orderNumbers })}
                        </Badge>
                      ) : null}
                    </span>
                  </div>
                  <p className="text-slate-900">
                    <span className="font-semibold">
                      {t("statements.clinic.price", { price: formatMoney(job.price) })}
                    </span>
                    {toCents(job.paid) > 0 ? (
                      <span className="text-slate-700">
                        {`, ${t("statements.clinic.paid", { paid: formatMoney(job.paid) })}`}
                      </span>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex flex-wrap justify-end gap-x-8 gap-y-1 border-t border-slate-300 pt-2 text-lg font-semibold text-slate-900">
              <span>{t("statements.clinic.total", { total: formatMoney(fromCents(total)) })}</span>
              <span>
                {t("statements.clinic.paidTotal", { paid: formatMoney(fromCents(paid)) })}
              </span>
              <span>
                {t("statements.clinic.leftTotal", {
                  left: formatMoney(fromCents(Math.max(total - paid, 0))),
                })}
              </span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
