"use client";

import { Plus, Undo2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { invoiceListPath } from "@/features/invoices/filters";
import { kindLabel } from "@/features/work-types/job-kinds";
import { formatDate, formatMoney, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import {
  addExternalCostAction,
  cancelExternalCostAction,
  openJobFinanceAction,
  setJobPriceAction,
} from "../actions";
import { fromCents, toCents } from "../money";
import {
  COST_DESCRIPTION_MAX,
  NOTE_MAX,
  PRICE_LINE_PREFIX,
  type ExternalCost,
  type JobFinanceData,
} from "../schemas";
import { FiguresError, FiguresToggle, PaymentStatusBadge, moneyInput } from "./parts";
import { useFigures } from "./use-figures";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
        {children}
      </dd>
    </div>
  );
}

function CancelCostButton({ cost, onDone }: { cost: ExternalCost; onDone: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<Undo2 aria-hidden="true" className="size-4" />}
        onClick={() => setOpen(true)}
      >
        {t("finance.costs.cancel")}
        <span className="sr-only">{` ${cost.description}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("finance.costs.cancelTitle")}
          description={t("finance.costs.cancelHint", { subject: cost.description })}
          submitLabel={t("finance.costs.cancelSubmit")}
          action={cancelExternalCostAction.bind(null, cost.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
            onDone();
          }}
        >
          {(state) => (
            <Textarea
              label={t("finance.costs.reason")}
              name="reason"
              rows={2}
              maxLength={NOTE_MAX}
              defaultValue={state.values?.reason ?? ""}
              error={state.fieldErrors?.reason}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

function Opened({
  jobId,
  jobNumber,
  jobIsLive,
  simple,
  finance,
  onChanged,
}: {
  jobId: string;
  jobNumber: string;
  jobIsLive: boolean;
  simple: boolean;
  finance: JobFinanceData;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [dialog, setDialog] = useState<"price" | "cost" | null>(null);
  const done = (state: FormState) => {
    setDialog(null);
    if (state.message) toast.success(state.message);
    onChanged();
  };

  const liveCosts = finance.costs.filter((cost) => cost.cancelReason === null);
  const costTotal = liveCosts.reduce((sum, cost) => sum + toCents(cost.amount), 0);
  const showListPrice = finance.listPrice !== null && finance.listPrice !== finance.price;
  // A job with several kinds of work is priced kind by kind (a free laboratory types one
  // price for the job, whatever its kinds).
  const byKind = !simple && finance.lines.length > 1;
  const split = byKind && finance.lines.every((line) => line.amount !== null);
  // A job with a price that still owes something, on no obračun and on no invoice that
  // stands, can go on an obračun; an invoice is then made from that.
  const canSettle =
    jobIsLive &&
    finance.price !== null &&
    finance.statementNumber === null &&
    (finance.outstanding ?? 0) > 0 &&
    finance.invoices.every((invoice) => invoice.voided);

  return (
    <>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <Fact label={t("finance.job.price")}>
          {finance.price === null ? (
            <span>{t("finance.job.noPrice")}</span>
          ) : (
            <>
              <span>{formatMoney(finance.price)}</span>
              {finance.priceSource ? (
                <Badge>{t(`finance.job.source.${finance.priceSource}`)}</Badge>
              ) : null}
            </>
          )}
        </Fact>
        {simple ? null : (
          <Fact label={t("finance.job.dueDate")}>
            {finance.dueDate ? formatDate(finance.dueDate) : t("finance.job.noDueDate")}
          </Fact>
        )}
        {simple || finance.price === null || finance.status === null ? null : (
          <>
            <Fact label={t("finance.job.paid")}>
              <span>{formatMoney(finance.paid)}</span>
              <PaymentStatusBadge status={finance.status} overdue={finance.overdue} />
            </Fact>
            <Fact label={t("finance.job.outstanding")}>{formatMoney(finance.outstanding)}</Fact>
          </>
        )}
      </dl>
      {showListPrice ? (
        <p className="mt-3 text-slate-700">
          {t("finance.job.listPrice", { price: formatMoney(finance.listPrice) })}
        </p>
      ) : null}
      {split ? (
        <ul aria-label={t("finance.job.lines")} className="mt-3 flex flex-col gap-1">
          {finance.lines.map((line) => (
            <li key={line.workTypeId} className="flex flex-wrap justify-between gap-3">
              <span className="min-w-0 break-words text-slate-800">{kindLabel(line)}</span>
              <span className="font-medium text-slate-900">{formatMoney(line.amount)}</span>
            </li>
          ))}
        </ul>
      ) : byKind && finance.price !== null ? (
        // One figure was typed for the job, or its kinds changed since: the invoice would
        // print one line until the owner says what each kind costs.
        <p className="mt-3 text-slate-700">{t("finance.job.linesUnknown")}</p>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="secondary" onClick={() => setDialog("price")}>
          {finance.price === null ? t("finance.job.enter") : t("finance.job.edit")}
        </Button>
        {simple ? null : (
          <Link
            href={`/vlasnik/ordinacije/${finance.clinicId}/financije` as Route}
            className="inline-flex min-h-12 items-center rounded-xl px-2 font-medium text-brand-800 hover:underline"
          >
            {t("finance.job.toClinic")}
          </Link>
        )}
      </div>

      {/* Payments, invoices, obračuni and external costs are the full tier's. */}
      {simple ? null : (
        <>
          <section
            aria-label={t("finance.job.payments")}
            className="mt-5 border-t border-slate-200 pt-4"
          >
            <h3 className="font-semibold text-slate-900">{t("finance.job.payments")}</h3>
            {finance.payments.length === 0 ? (
              <p className="mt-2 text-slate-700">{t("finance.job.noPayments")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {finance.payments.map((payment) => (
                  <li
                    key={payment.paymentId}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <span className="flex flex-wrap items-center gap-2 text-slate-900">
                      <span
                        className={payment.reversed ? "text-slate-600 line-through" : undefined}
                      >
                        {t("finance.job.payment", {
                          date: formatDate(payment.paidOn),
                          method: t(`finance.methods.${payment.method}`),
                        })}
                      </span>
                      {payment.reversed ? (
                        <Badge tone="warning">{t("finance.history.reversedBadge")}</Badge>
                      ) : null}
                    </span>
                    <span
                      className={
                        payment.reversed
                          ? "text-slate-600 line-through"
                          : "font-semibold text-slate-900"
                      }
                    >
                      {formatMoney(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={t("invoices.job.title")}
            className="mt-5 border-t border-slate-200 pt-4"
          >
            <h3 className="font-semibold text-slate-900">{t("invoices.job.title")}</h3>
            {finance.invoices.length === 0 ? (
              <p className="mt-2 text-slate-700">{t("invoices.job.none")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {finance.invoices.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <span className={invoice.voided ? "text-slate-600 line-through" : undefined}>
                      {t("invoices.job.entry", {
                        number: invoice.number,
                        date: formatDate(invoice.issueDate),
                      })}
                    </span>
                    {invoice.voided ? (
                      <Badge tone="danger">{t("invoices.void.badge")}</Badge>
                    ) : invoice.ready ? null : (
                      <Badge tone="warning">{t("invoices.pending.badge")}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-slate-800">
              {finance.statementNumber
                ? t("statements.job.onStatement", { number: finance.statementNumber })
                : t("statements.job.none")}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              {canSettle ? (
                <Link
                  href={
                    `/vlasnik/racuni/izradi?ordinacija=${finance.clinicId}&posao=${jobId}` as Route
                  }
                  className={buttonClasses({ variant: "secondary" })}
                >
                  {t("statements.job.make")}
                </Link>
              ) : null}
              {finance.statementNumber ? (
                <Link
                  href={invoiceListPath("/vlasnik/racuni", { clinicId: finance.clinicId }) as Route}
                  className="inline-flex min-h-12 items-center rounded-xl px-2 font-medium text-brand-800 hover:underline"
                >
                  {t("statements.job.toList")}
                </Link>
              ) : null}
              {finance.invoices.length > 0 ? (
                <Link
                  href={invoiceListPath("/vlasnik/racuni", { clinicId: finance.clinicId }) as Route}
                  className="inline-flex min-h-12 items-center rounded-xl px-2 font-medium text-brand-800 hover:underline"
                >
                  {t("invoices.job.toList")}
                </Link>
              ) : null}
            </div>
          </section>

          <section
            aria-label={t("finance.costs.title")}
            className="mt-5 border-t border-slate-200 pt-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-slate-900">{t("finance.costs.title")}</h3>
              <Button
                variant="secondary"
                icon={<Plus aria-hidden="true" className="size-5" />}
                onClick={() => setDialog("cost")}
              >
                {t("finance.costs.add")}
              </Button>
            </div>
            <p className="mt-1 text-sm text-slate-600">{t("finance.costs.hint")}</p>
            {finance.costs.length === 0 ? (
              <p className="mt-2 text-slate-700">{t("finance.costs.empty")}</p>
            ) : (
              <>
                <ul className="mt-2 flex flex-col gap-2">
                  {finance.costs.map((cost) => (
                    <li
                      key={cost.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              cost.cancelReason === null
                                ? "break-words text-slate-900"
                                : "break-words text-slate-600 line-through"
                            }
                          >
                            {`${cost.description} · ${formatMoney(cost.amount)}`}
                          </span>
                          {cost.cancelReason === null ? null : (
                            <Badge tone="warning">{t("finance.costs.cancelledBadge")}</Badge>
                          )}
                        </p>
                        <p className="text-sm break-words text-slate-600">
                          {cost.cancelReason === null
                            ? formatDate(cost.costDate)
                            : t("finance.costs.cancelledBecause", { reason: cost.cancelReason })}
                        </p>
                      </div>
                      {cost.cancelReason === null ? (
                        <CancelCostButton cost={cost} onDone={onChanged} />
                      ) : null}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 font-semibold text-slate-900">
                  {t("finance.costs.total", { total: formatMoney(fromCents(costTotal)) })}
                </p>
              </>
            )}
          </section>
        </>
      )}

      {dialog === "price" ? (
        <FormDialog
          title={t("finance.job.dialogTitle", { number: jobNumber })}
          submitLabel={t("common.save")}
          action={setJobPriceAction.bind(null, jobId)}
          onClose={() => setDialog(null)}
          onSuccess={done}
        >
          {(state) => (
            <>
              {byKind ? (
                <>
                  <input type="hidden" name="priceLines" value="on" />
                  <p className="text-slate-700">{t("finance.job.linesHint")}</p>
                  {finance.lines.map((line) => {
                    const name = `${PRICE_LINE_PREFIX}${line.workTypeId}`;
                    return (
                      <Input
                        key={line.workTypeId}
                        label={t("finance.job.lineField", { kind: kindLabel(line) })}
                        hint={
                          line.listAmount === null
                            ? undefined
                            : t("finance.job.lineList", { price: formatMoney(line.listAmount) })
                        }
                        name={name}
                        optional
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={20}
                        defaultValue={state.values?.[name] ?? moneyInput(line.amount)}
                        error={state.fieldErrors?.[name]}
                      />
                    );
                  })}
                </>
              ) : (
                <Input
                  label={t("finance.job.priceField")}
                  hint={
                    showListPrice
                      ? t("finance.job.listPrice", { price: formatMoney(finance.listPrice) })
                      : t("finance.job.priceHint")
                  }
                  name="price"
                  optional
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={20}
                  defaultValue={state.values?.price ?? moneyInput(finance.price)}
                  error={state.fieldErrors?.price}
                />
              )}
              {simple ? null : (
                <DateInput
                  label={t("finance.job.dueDateField")}
                  name="dueDate"
                  optional
                  defaultValue={state.values?.dueDate ?? finance.dueDate}
                  error={state.fieldErrors?.dueDate}
                />
              )}
            </>
          )}
        </FormDialog>
      ) : null}
      {dialog === "cost" ? (
        <FormDialog
          title={t("finance.costs.dialogTitle")}
          submitLabel={t("finance.costs.add")}
          action={addExternalCostAction.bind(null, jobId)}
          onClose={() => setDialog(null)}
          onSuccess={done}
        >
          {(state) => (
            <>
              <Input
                label={t("finance.costs.description")}
                name="description"
                autoComplete="off"
                maxLength={COST_DESCRIPTION_MAX}
                defaultValue={state.values?.description ?? ""}
                error={state.fieldErrors?.description}
              />
              <Input
                label={t("finance.costs.amount")}
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.amount ?? ""}
                error={state.fieldErrors?.amount}
              />
              <DateInput
                label={t("finance.costs.date")}
                name="costDate"
                defaultValue={state.values?.costDate ?? todayInZagreb()}
                error={state.fieldErrors?.costDate}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * The money of a job on the owner's card (SRS 18.1, 18.4, 20.3): its price, what was paid
 * and its external costs. Closed every time the card is shown; the figures are asked for
 * only when the owner opens the section, and it closes by itself after a while
 * (BUILD_PHASES 3.4 and Phase 11).
 */
export function JobFinance({
  jobId,
  jobNumber,
  jobIsLive,
  simple = false,
}: {
  jobId: string;
  jobNumber: string;
  /** Not cancelled: a job in production or a finished one can go on an obračun. */
  jobIsLive: boolean;
  /** A free laboratory: the price alone. It records no payment, cost, obračun or invoice. */
  simple?: boolean;
}) {
  const figures = useFigures(() => openJobFinanceAction(jobId), t("finance.loadFailed"));
  const title = simple ? t("simpleWork.priceTitle") : t("finance.job.title");

  return (
    <Card role="region" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{title}</CardTitle>
        <FiguresToggle
          isOpen={figures.data !== null}
          pending={figures.pending}
          onOpen={figures.open}
          onClose={figures.close}
          showLabel={simple ? t("simpleWork.showPrice") : undefined}
        />
      </div>
      <CardDescription className="mt-1">
        {simple ? t("simpleWork.priceClosedHint") : t("finance.job.closedHint")}
      </CardDescription>
      <FiguresError message={figures.error} />
      {figures.data ? (
        <Opened
          jobId={jobId}
          jobNumber={jobNumber}
          jobIsLive={jobIsLive}
          simple={simple}
          finance={figures.data}
          onChanged={figures.reload}
        />
      ) : null}
    </Card>
  );
}
