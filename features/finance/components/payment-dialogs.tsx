"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatMoney, parseMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { jobNamed } from "@/features/jobs/labels";
import type { FormState } from "@/lib/validation/form-state";
import {
  allocateCreditAction,
  recordPaymentAction,
  reversePaymentAction,
  setPaymentInvoiceAction,
} from "../actions";
import { fromCents, sharesJson, spread, toCents } from "../money";
import {
  INVOICE_NUMBER_MAX,
  NOTE_MAX,
  PAYMENT_METHODS,
  isPaymentMethod,
  type OpenJob,
  type PaymentMethod,
} from "../schemas";

/**
 * What a payment can pay, each row with a tick: a job, or a kind of work of a job whose
 * price is known kind by kind. A ticked row shows what it gets.
 */
function JobTicks({
  jobs,
  ticked,
  onChange,
  shareOf,
}: {
  jobs: OpenJob[];
  ticked: string[];
  onChange: (ticked: string[]) => void;
  /** What the row gets, in cents; nothing when it gets nothing. */
  shareOf: (key: string) => number | undefined;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium text-slate-900">{t("finance.pay.jobs")}</legend>
      <p className="text-sm text-slate-600">{t("finance.pay.jobsHint")}</p>
      {jobs.map((job) => {
        const share = shareOf(job.key);
        return (
          <Checkbox
            key={job.key}
            label={t("finance.pay.jobOption", {
              number: jobNamed(job),
              workType: job.workTypeName,
              amount: formatMoney(job.outstanding),
            })}
            hint={
              share === undefined
                ? undefined
                : t("finance.pay.share", { amount: formatMoney(fromCents(share)) })
            }
            checked={ticked.includes(job.key)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? // Kept in the order of the list: the job due first is paid first.
                    jobs
                      .map((item) => item.key)
                      .filter((key) => key === job.key || ticked.includes(key))
                  : ticked.filter((key) => key !== job.key),
              )
            }
          />
        );
      })}
    </fieldset>
  );
}

function owedOf(jobs: OpenJob[], ticked: string[]) {
  return jobs
    .filter((job) => ticked.includes(job.key))
    .map((job) => ({ jobId: job.key, owed: toCents(job.outstanding) }));
}

/** What the form of a payment opens with, when it is opened for one invoice. */
export interface PaymentStart {
  /** As it is typed: `120,00`. */
  amount: string;
  method: PaymentMethod | "";
  invoiceNumber: string;
  /** The rows that are ticked, by their key (`OpenJob.key`). */
  ticked: string[];
}

function PaymentFields({
  state,
  jobs,
  today,
  start,
}: {
  state: FormState;
  jobs: OpenJob[];
  today: string;
  start?: PaymentStart;
}) {
  // One key for the whole life of the dialog: a second press sends the same payment.
  const [requestKey] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(start?.amount ?? "");
  const [method, setMethod] = useState<PaymentMethod | "">(start?.method ?? "");
  const [invoicePending, setInvoicePending] = useState(false);
  const [ticked, setTicked] = useState<string[]>(start?.ticked ?? []);

  const typed = parseMoney(amount);
  const cents = typed.ok ? toCents(typed.normalized) : 0;
  const { shares, rest } = spread(cents, owedOf(jobs, ticked));
  const shareOf = (key: string) => shares.find((share) => share.jobId === key)?.cents;

  return (
    <>
      <Input
        label={t("finance.pay.amount")}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        maxLength={20}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        error={state.fieldErrors?.amount}
      />
      <DateInput
        label={t("finance.pay.date")}
        name="paidOn"
        defaultValue={state.values?.paidOn ?? today}
        error={state.fieldErrors?.paidOn}
      />
      <Select
        label={t("finance.pay.method")}
        name="method"
        placeholder={t("finance.pay.selectMethod")}
        value={method}
        onChange={(event) =>
          setMethod(isPaymentMethod(event.target.value) ? event.target.value : "")
        }
        error={state.fieldErrors?.method}
      >
        {PAYMENT_METHODS.map((option) => (
          <option key={option} value={option}>
            {t(`finance.methods.${option}`)}
          </option>
        ))}
      </Select>
      {method === "cash" ? (
        <Checkbox
          label={t("finance.pay.invoicePending")}
          hint={t("finance.pay.invoicePendingHint")}
          name="invoicePending"
          checked={invoicePending}
          onChange={(event) => setInvoicePending(event.target.checked)}
        />
      ) : null}
      {method === "cash" && invoicePending ? null : (
        <Input
          label={t("finance.pay.invoiceNumber")}
          hint={t("finance.pay.invoiceNumberHint")}
          name="invoiceNumber"
          optional={method !== "cash"}
          autoComplete="off"
          maxLength={INVOICE_NUMBER_MAX}
          defaultValue={state.values?.invoiceNumber ?? start?.invoiceNumber ?? ""}
          error={state.fieldErrors?.invoiceNumber}
        />
      )}

      {jobs.length === 0 ? (
        <p className="text-slate-700">{t("finance.pay.noJobs")}</p>
      ) : (
        <JobTicks jobs={jobs} ticked={ticked} onChange={setTicked} shareOf={shareOf} />
      )}
      {rest > 0 && jobs.length > 0 ? (
        <p role="status" className="font-medium text-slate-900">
          {t("finance.pay.rest", { amount: formatMoney(fromCents(rest)) })}
        </p>
      ) : null}

      <Textarea
        label={t("finance.pay.note")}
        name="note"
        optional
        rows={2}
        maxLength={NOTE_MAX}
        defaultValue={state.values?.note ?? ""}
        error={state.fieldErrors?.note}
      />
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="allocations" value={sharesJson(shares)} />
    </>
  );
}

/**
 * A new payment of a clinic (SRS 18.7): the amount, how it was paid, and the jobs it pays.
 * The amount is spread over the ticked jobs in the order of the list; what is left over
 * stays as the clinic's credit.
 */
export function PaymentDialog({
  clinicId,
  jobs,
  today,
  title,
  description,
  start,
  onClose,
  onDone,
}: {
  clinicId: string;
  jobs: OpenJob[];
  today: string;
  /** Another title and a sentence under it, when the form is opened for one invoice. */
  title?: string;
  description?: string;
  start?: PaymentStart;
  onClose: () => void;
  onDone: (state: FormState) => void;
}) {
  return (
    <FormDialog
      title={title ?? t("finance.pay.title")}
      description={description}
      submitLabel={t("finance.pay.submit")}
      action={recordPaymentAction.bind(null, clinicId)}
      onClose={onClose}
      onSuccess={onDone}
    >
      {(state) => <PaymentFields state={state} jobs={jobs} today={today} start={start} />}
    </FormDialog>
  );
}

function CreditFields({ jobs, credit }: { jobs: OpenJob[]; credit: number }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const { shares } = spread(toCents(credit), owedOf(jobs, ticked));
  return (
    <>
      <JobTicks
        jobs={jobs}
        ticked={ticked}
        onChange={setTicked}
        shareOf={(key) => shares.find((share) => share.jobId === key)?.cents}
      />
      <input type="hidden" name="allocations" value={sharesJson(shares)} />
    </>
  );
}

/** Pays jobs from what the clinic has paid too much before. */
export function CreditDialog({
  clinicId,
  jobs,
  credit,
  onClose,
  onDone,
}: {
  clinicId: string;
  jobs: OpenJob[];
  credit: number;
  onClose: () => void;
  onDone: (state: FormState) => void;
}) {
  return (
    <FormDialog
      title={t("finance.credit.title")}
      description={t("finance.credit.hint", { amount: formatMoney(credit) })}
      submitLabel={t("finance.credit.submit")}
      action={allocateCreditAction.bind(null, clinicId)}
      onClose={onClose}
      onSuccess={onDone}
    >
      {() => <CreditFields jobs={jobs} credit={credit} />}
    </FormDialog>
  );
}

/** "Storniraj": takes a payment back. It stays in the history, marked. */
export function ReversePaymentButton({
  paymentId,
  paidOn,
  amount,
  onDone,
}: {
  paymentId: string;
  paidOn: string;
  amount: number;
  onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const names = { date: formatDate(paidOn), amount: formatMoney(amount) };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<Undo2 aria-hidden="true" className="size-4" />}
        onClick={() => setOpen(true)}
      >
        {t("finance.history.reverse")}
        <span className="sr-only">{` ${t("finance.history.paymentOf", names)}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("finance.history.reverseTitle")}
          description={t("finance.history.reverseHint", names)}
          submitLabel={t("finance.history.reverseSubmit")}
          action={reversePaymentAction.bind(null, paymentId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
            onDone();
          }}
        >
          {(state) => (
            <Textarea
              label={t("finance.history.reason")}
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

/** The number of the invoice issued elsewhere for a cash payment (SRS 18.5). */
export function InvoiceNumberButton({
  paymentId,
  paidOn,
  amount,
  onDone,
}: {
  paymentId: string;
  paidOn: string;
  amount: number;
  onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const names = { date: formatDate(paidOn), amount: formatMoney(amount) };

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("finance.history.enterInvoice")}
        <span className="sr-only">{` ${t("finance.history.paymentOf", names)}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("finance.history.invoiceTitle")}
          description={t("finance.history.invoiceHint", names)}
          submitLabel={t("common.save")}
          action={setPaymentInvoiceAction.bind(null, paymentId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
            onDone();
          }}
        >
          {(state) => (
            <Input
              label={t("finance.pay.invoiceNumber")}
              name="invoiceNumber"
              autoComplete="off"
              maxLength={INVOICE_NUMBER_MAX}
              defaultValue={state.values?.invoiceNumber ?? ""}
              error={state.fieldErrors?.invoiceNumber}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
