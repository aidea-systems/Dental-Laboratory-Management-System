"use client";

import { Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatMoney } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { jobNamed } from "@/features/jobs/labels";
import type { FormState } from "@/lib/validation/form-state";
import { openClinicFinanceAction } from "../actions";
import type { ClinicFinanceData, ClinicPayment, OpenJob } from "../schemas";
import { Figure, Figures, FiguresError } from "./parts";
import {
  CreditDialog,
  InvoiceNumberButton,
  PaymentDialog,
  ReversePaymentButton,
} from "./payment-dialogs";
import { useFigures } from "./use-figures";

function OpenJobRow({ job }: { job: OpenJob }) {
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="flex flex-wrap items-center gap-2">
        <Link
          href={`/vlasnik/poslovi/${job.jobId}` as Route}
          className="font-semibold break-words text-brand-800 hover:underline"
        >
          {t("finance.clinic.jobHeading", { number: jobNamed(job), workType: job.workTypeName })}
        </Link>
        {job.overdue ? <Badge tone="danger">{t("finance.status.overdue")}</Badge> : null}
        {job.isClosed ? <Badge tone="warning">{t("finance.clinic.jobCancelled")}</Badge> : null}
      </p>
      <p className="text-slate-700">
        {t("finance.clinic.jobAmounts", {
          price: formatMoney(job.price),
          paid: formatMoney(job.paid),
        })}
      </p>
      <p className="font-semibold text-slate-900">
        {t("finance.clinic.jobOutstanding", { amount: formatMoney(job.outstanding) })}
      </p>
      {job.dueDate ? (
        <p className="text-sm text-slate-600">
          {t("finance.clinic.jobDue", { date: formatDate(job.dueDate) })}
        </p>
      ) : null}
    </li>
  );
}

function PaymentRow({ payment, onChanged }: { payment: ClinicPayment; onChanged: () => void }) {
  const struck = payment.reversed ? "text-slate-600 line-through" : "text-slate-900";
  return (
    <li className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className={struck}>
            {t("finance.history.entry", {
              date: formatDate(payment.paidOn),
              method: t(`finance.methods.${payment.method}`),
            })}
          </span>
          {payment.reversed ? (
            <Badge tone="warning">{t("finance.history.reversedBadge")}</Badge>
          ) : null}
          {payment.invoicePending && !payment.reversed ? (
            <Badge tone="warning">{t("finance.history.pendingBadge")}</Badge>
          ) : null}
        </p>
        <p className={`font-semibold ${struck}`}>{formatMoney(payment.amount)}</p>
      </div>
      <div className="mt-1 text-sm break-words text-slate-600">
        {payment.jobNumbers.length > 0 ? (
          <p>{t("finance.history.jobs", { jobs: payment.jobNumbers.join(", ") })}</p>
        ) : null}
        {payment.unallocated > 0 ? (
          <p>{t("finance.history.unallocated", { amount: formatMoney(payment.unallocated) })}</p>
        ) : null}
        {payment.invoiceNumber ? (
          <p>{t("finance.history.invoice", { number: payment.invoiceNumber })}</p>
        ) : null}
        {payment.note ? <p>{payment.note}</p> : null}
        {payment.reversed ? (
          <p>
            {t("finance.history.reversedOn", {
              date: formatDate(payment.reversedOn),
              reason: payment.reversalReason ?? "",
            })}
          </p>
        ) : null}
      </div>
      {payment.reversed ? null : (
        <div className="mt-2 flex flex-wrap gap-2">
          {payment.invoicePending ? (
            <InvoiceNumberButton
              paymentId={payment.paymentId}
              paidOn={payment.paidOn}
              amount={payment.amount}
              onDone={onChanged}
            />
          ) : null}
          <ReversePaymentButton
            paymentId={payment.paymentId}
            paidOn={payment.paidOn}
            amount={payment.amount}
            onDone={onChanged}
          />
        </div>
      )}
    </li>
  );
}

function Opened({
  clinicId,
  finance,
  onChanged,
  onClose,
}: {
  clinicId: string;
  finance: ClinicFinanceData;
  onChanged: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [dialog, setDialog] = useState<"payment" | "credit" | null>(null);
  const done = (state: FormState) => {
    setDialog(null);
    if (state.message) toast.success(state.message);
    onChanged();
  };

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button
          icon={<Plus aria-hidden="true" className="size-5" />}
          onClick={() => setDialog("payment")}
        >
          {t("finance.pay.button")}
        </Button>
        {finance.credit > 0 && finance.openJobs.length > 0 ? (
          <Button variant="secondary" onClick={() => setDialog("credit")}>
            {t("finance.credit.button")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClose}>
          {t("finance.hide")}
        </Button>
      </div>

      <div className="mt-5">
        <Figures>
          <Figure
            label={t("finance.clinic.outstanding")}
            value={formatMoney(finance.outstanding)}
          />
          <Figure
            label={t("finance.clinic.overdue")}
            value={formatMoney(finance.overdue)}
            tone={finance.overdue > 0 ? "alarm" : "plain"}
          />
          {finance.credit > 0 ? (
            <Figure
              label={t("finance.clinic.credit")}
              value={formatMoney(finance.credit)}
              tone="good"
            />
          ) : null}
          <Figure label={t("finance.clinic.unpaidJobs")} value={String(finance.unpaidJobs)} />
          <Figure label={t("finance.clinic.jobsValue")} value={formatMoney(finance.jobsValue)} />
          <Figure label={t("finance.clinic.invoiced")} value={formatMoney(finance.invoiced)} />
          <Figure label={t("finance.clinic.paid")} value={formatMoney(finance.paid)} />
        </Figures>
        {finance.unpricedJobs > 0 ? (
          <p className="mt-3 text-slate-700">
            {tPlural("finance.clinic.unpriced", finance.unpricedJobs)}
          </p>
        ) : null}
      </div>

      <section aria-label={t("finance.clinic.openJobs")} className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("finance.clinic.openJobs")}</h2>
        {finance.openJobs.length === 0 ? (
          <p className="mt-2 text-slate-700">{t("finance.clinic.noOpenJobs")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {finance.openJobs.map((job) => (
              <OpenJobRow key={job.jobId} job={job} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label={t("finance.history.title")} className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">{t("finance.history.title")}</h2>
        {finance.payments.length === 0 ? (
          <p className="mt-2 text-slate-700">{t("finance.history.empty")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {finance.payments.map((payment) => (
              <PaymentRow key={payment.paymentId} payment={payment} onChanged={onChanged} />
            ))}
          </ul>
        )}
      </section>

      {dialog === "payment" ? (
        <PaymentDialog
          clinicId={clinicId}
          jobs={finance.openJobs}
          today={finance.today}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      ) : null}
      {dialog === "credit" ? (
        <CreditDialog
          clinicId={clinicId}
          jobs={finance.openJobs}
          credit={finance.credit}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      ) : null}
    </>
  );
}

/**
 * The financial profile of a clinic (SRS 18.6, 18.7), made for the phone: the owner opens
 * it at the dentist's, shows what is not paid and records a payment on the spot. It holds
 * this clinic's figures only, and no cost or margin of the laboratory (BUILD_PHASES
 * Phase 11). Closed when the page loads, like every financial section.
 */
export function ClinicFinance({ clinicId }: { clinicId: string }) {
  const figures = useFigures(() => openClinicFinanceAction(clinicId), t("finance.loadFailed"));

  return (
    <Card role="region" aria-label={t("finance.clinic.pageTitle")}>
      {figures.data ? (
        <Opened
          clinicId={clinicId}
          finance={figures.data}
          onChanged={figures.reload}
          onClose={figures.close}
        />
      ) : (
        <>
          <CardTitle>{t("finance.clinic.pageTitle")}</CardTitle>
          <CardDescription className="mt-1 mb-4">{t("finance.clinic.closedHint")}</CardDescription>
          <Button loading={figures.pending} onClick={figures.open}>
            {t("finance.show")}
          </Button>
        </>
      )}
      <FiguresError message={figures.error} />
    </Card>
  );
}
