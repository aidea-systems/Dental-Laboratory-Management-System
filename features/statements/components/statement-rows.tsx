"use client";

import { Ban, ChevronDown, ChevronUp, FilePlus2, Plus, Wallet, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useLayoutEffect, useState, useTransition } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { FiguresError } from "@/features/finance/components/parts";
import { PaymentDialog } from "@/features/finance/components/payment-dialogs";
import { useFigures } from "@/features/finance/components/use-figures";
import { fromCents, toCents } from "@/features/finance/money";
import { INVOICE_NOTE_MAX } from "@/features/invoices/rules";
import type { InvoiceDocument } from "@/features/invoices/schemas";
import { storeInvoicePdf } from "@/features/invoices/store-pdf";
import { JobPhaseBadge } from "@/features/jobs/components/job-badges";
import { jobNamed } from "@/features/jobs/labels";
import { formatDate, formatMoney } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import {
  addStatementJobsAction,
  cancelStatementAction,
  createStatementInvoiceAction,
  openStatementAction,
  openStatementPaymentAction,
  removeStatementJobAction,
} from "../actions";
import type {
  CandidateJob,
  StatementDetail,
  StatementJob,
  StatementPayment,
  StatementRow,
} from "../schemas";

// The owner's obračuni on "Računi". A row holds no amount and nothing but the patient's
// name: what each job costs and what is paid of it comes when the owner opens the row or
// one of its forms, and is dropped when the row is closed or the page is left
// (BUILD_PHASES 3.4).

/** `1250.4` as it is typed into the field: `1250,40`. */
function amountAsTyped(amount: string): string {
  const number = Number(amount);
  return Number.isFinite(number) ? number.toFixed(2).replace(".", ",") : "";
}

const named = (statement: StatementRow) =>
  ` ${t("statements.list.ofStatement", { number: statement.number })}`;

/**
 * A job an invoice can be made for: with a price, nothing paid, on no invoice. Finished
 * or still in production (the owner, 2027-01-01).
 */
function invoiceable(job: StatementJob): boolean {
  return job.price !== null && job.invoiceNumber === null && toCents(job.paid) === 0;
}

/**
 * The ticked rows of a dialog and their sum. A row is a job, or a kind of work of a job
 * (it then has a `key` of its own). The form gets the jobs in the field `jobs` and the
 * rows themselves in `parts`.
 */
function JobTicks({
  jobs,
  chosen,
  onToggle,
  legend,
  patient,
}: {
  /** Whose the jobs are: each is called by the patient, with its number beside. */
  patient: string | null;
  jobs: {
    key?: string;
    id: string;
    workTypeId?: string | null;
    number: string;
    workType: string;
    price: string | null;
    inProduction: boolean;
  }[];
  chosen: ReadonlySet<string>;
  onToggle: (key: string, on: boolean) => void;
  legend: string;
}) {
  const ticked = jobs.filter((job) => chosen.has(job.key ?? job.id));
  const total = fromCents(ticked.reduce((sum, job) => sum + toCents(job.price ?? 0), 0));
  return (
    <fieldset>
      <legend className="font-semibold text-slate-900">{legend}</legend>
      <ul className="mt-2 flex flex-col gap-2">
        {jobs.map((job) => (
          <li key={job.key ?? job.id}>
            <Checkbox
              label={t(
                job.inProduction
                  ? "statements.new.jobOptionInProduction"
                  : "statements.new.jobOption",
                {
                  number: jobNamed({ number: job.number, patientName: patient }),
                  workType: job.workType,
                },
              )}
              hint={formatMoney(job.price)}
              checked={chosen.has(job.key ?? job.id)}
              onChange={(event) => onToggle(job.key ?? job.id, event.target.checked)}
            />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-lg font-semibold text-slate-900" aria-live="polite">
        {t("statements.new.total", { total: formatMoney(total) })}
      </p>
      <input
        type="hidden"
        name="jobs"
        value={JSON.stringify([...new Set(ticked.map((job) => job.id))])}
      />
      <input
        type="hidden"
        name="parts"
        value={JSON.stringify(
          ticked.map((job) => ({ jobId: job.id, workTypeId: job.workTypeId ?? null })),
        )}
      />
    </fieldset>
  );
}

function useTicks(initial: string[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set(initial));
  function toggle(key: string, on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }
  return [chosen, toggle] as const;
}

/** The fields of "Izradi R1 račun": which jobs, the two dates, the note. */
function InvoiceFields({
  state,
  detail,
  jobs,
}: {
  state: FormState<InvoiceDocument>;
  detail: StatementDetail;
  jobs: StatementJob[];
}) {
  // One key for this form: sent twice, it makes one invoice.
  const [requestKey] = useState(() => crypto.randomUUID());
  // The invoice is for what the clinic ordered (the owner, 2027-01-02): where a purchase
  // order holds some of the lines, those start ticked. Without any order, and with one
  // job, there is nothing to choose between jobs: its lines start ticked (all of it goes
  // on the invoice unless the owner takes a kind off). With several jobs the owner says
  // which. The ticks are a suggestion either way.
  const ordered = jobs.filter((job) => job.orderNumbers !== null);
  const [chosen, toggle] = useTicks(
    ordered.length > 0
      ? ordered.map((job) => job.key)
      : new Set(jobs.map((job) => job.id)).size === 1
        ? jobs.map((job) => job.key)
        : [],
  );
  const others = detail.jobs.length - jobs.length;

  return (
    <>
      <input type="hidden" name="statementId" value={detail.id} />
      <input type="hidden" name="requestKey" value={requestKey} />
      <JobTicks
        jobs={jobs}
        chosen={chosen}
        onToggle={toggle}
        legend={t("statements.invoice.jobs")}
        patient={detail.patient}
      />
      {ordered.length > 0 ? (
        <p className="text-sm text-slate-600">{t("statements.invoice.orderedHint")}</p>
      ) : null}
      {others > 0 ? (
        <p className="text-sm text-slate-600">{t("statements.invoice.notOffered")}</p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <DateInput
          label={t("invoices.make.dueDate")}
          hint={t("invoices.make.dueDateHint")}
          name="dueDate"
          optional
          defaultValue={state.values?.dueDate ?? detail.suggestedDueDate}
          error={state.fieldErrors?.dueDate}
        />
        <DateInput
          label={t("invoices.make.deliveryDate")}
          name="deliveryDate"
          defaultValue={state.values?.deliveryDate ?? detail.today}
          error={state.fieldErrors?.deliveryDate}
        />
      </div>
      <Textarea
        label={t("invoices.make.note")}
        hint={t("invoices.make.noteHint")}
        name="note"
        optional
        rows={2}
        maxLength={INVOICE_NOTE_MAX}
        defaultValue={state.values?.note ?? ""}
        error={state.fieldErrors?.note}
      />
    </>
  );
}

/**
 * "Izradi R1": an invoice for some of the jobs of the obračun. The jobs and their prices
 * are read when the button is pressed. Once the invoice exists its PDF is drawn in this
 * browser and sent, as for every made invoice; if that fails the invoice is on the list
 * below with "Dovrši".
 */
function MakeInvoiceButton({ statement, onDone }: { statement: StatementRow; onDone: () => void }) {
  const toast = useToast();
  const [detail, setDetail] = useState<StatementDetail | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: no open form, and no
  // figures, on return.
  useLayoutEffect(() => () => setDetail(null), []);

  function open() {
    startTransition(async () => {
      const result = await openStatementAction(statement.id);
      if (result.status !== "success" || !result.data) {
        toast.error(result.message ?? t("statements.list.failed"));
      } else if (!result.data.jobs.some(invoiceable)) {
        toast.info(t("statements.invoice.none"));
      } else {
        setDetail(result.data);
      }
    });
  }

  async function store(invoice: InvoiceDocument) {
    toast.info(t("invoices.make.drawing"));
    const outcome = await storeInvoicePdf(invoice);
    if (outcome === "stored") {
      toast.success(t("statements.invoice.done", { number: invoice.number }));
    } else {
      toast.error(
        outcome === "noFont"
          ? t("invoices.errors.fontFailed")
          : t("invoices.make.pdfFailed", { number: invoice.number }),
      );
    }
  }

  return (
    <>
      <Button
        loading={pending}
        icon={<FilePlus2 aria-hidden="true" className="size-5" />}
        onClick={open}
      >
        {t("statements.list.makeInvoice")}
        <span className="sr-only">{named(statement)}</span>
      </Button>
      {detail ? (
        <FormDialog<InvoiceDocument>
          title={t("statements.invoice.title", { number: statement.number })}
          description={t("statements.invoice.hint")}
          submitLabel={t("statements.invoice.submit")}
          action={createStatementInvoiceAction}
          onClose={() => setDetail(null)}
          onSuccess={(state) => {
            setDetail(null);
            onDone();
            if (state.data) void store(state.data);
          }}
        >
          {(state) => (
            <InvoiceFields state={state} detail={detail} jobs={detail.jobs.filter(invoiceable)} />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * "Upiši uplatu": the ordinary form of a payment, opened with the jobs of the obračun that
 * are on no invoice, what they still owe, the obračun's number and "Gotovina".
 */
function RecordPaymentButton({
  statement,
  onDone,
}: {
  statement: StatementRow;
  onDone: () => void;
}) {
  const toast = useToast();
  const [payment, setPayment] = useState<StatementPayment | null>(null);
  const [pending, startTransition] = useTransition();

  useLayoutEffect(() => () => setPayment(null), []);

  function open() {
    startTransition(async () => {
      const result = await openStatementPaymentAction(statement.id);
      if (result.status !== "success" || !result.data) {
        toast.error(result.message ?? t("statements.list.failed"));
      } else if (result.data.jobs.length === 0) {
        toast.info(t("statements.pay.nothing"));
      } else {
        setPayment(result.data);
      }
    });
  }

  // The amount the form starts with: what is left of the lines that start ticked.
  const owed = payment
    ? fromCents(
        payment.jobs
          .filter((job) => payment.ticked.includes(job.key))
          .reduce((sum, job) => sum + toCents(job.outstanding), 0),
      )
    : "";

  return (
    <>
      <Button
        variant="secondary"
        loading={pending}
        icon={<Wallet aria-hidden="true" className="size-5" />}
        onClick={open}
      >
        {t("statements.list.pay")}
        <span className="sr-only">{named(statement)}</span>
      </Button>
      {payment ? (
        <PaymentDialog
          clinicId={payment.clinicId}
          jobs={payment.jobs}
          today={payment.today}
          title={t("statements.pay.title", { number: payment.number })}
          description={t(
            payment.orderedLeftOut ? "statements.pay.unorderedHint" : "statements.pay.hint",
          )}
          start={{
            amount: amountAsTyped(owed),
            method: "cash",
            invoiceNumber: payment.number,
            ticked: payment.ticked,
          }}
          onClose={() => setPayment(null)}
          onDone={(state) => {
            setPayment(null);
            onDone();
            if (state.message) toast.success(state.message);
          }}
        />
      ) : null}
    </>
  );
}

/** "Dodaj posao": other jobs of the same patient and dentist. */
function AddJobsButton({
  statement,
  addable,
  onDone,
}: {
  statement: StatementRow;
  addable: CandidateJob[];
  onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <>
      <Button
        variant="secondary"
        icon={<Plus aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("statements.detail.add")}
        <span className="sr-only">{named(statement)}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("statements.detail.addTitle", { number: statement.number })}
          description={t("statements.detail.addHint")}
          submitLabel={t("statements.detail.addSubmit")}
          action={addStatementJobsAction.bind(null, statement.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            onDone();
            if (state.message) toast.success(state.message);
          }}
        >
          {() => <AddJobsFields addable={addable} />}
        </FormDialog>
      ) : null}
    </>
  );
}

function AddJobsFields({ addable }: { addable: CandidateJob[] }) {
  const [chosen, toggle] = useTicks(addable.length === 1 && addable[0] ? [addable[0].id] : []);
  return (
    <JobTicks
      jobs={addable}
      chosen={chosen}
      onToggle={toggle}
      legend={t("statements.new.jobsTitle")}
      patient={addable[0]?.patient ?? null}
    />
  );
}

/** Where a job of the obračun stands, in words. */
function JobState({ job }: { job: StatementJob }) {
  const settled = job.price !== null && toCents(job.paid) >= toCents(job.price);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <JobPhaseBadge phase={job.phase} />
      {job.invoiceNumber ? (
        <Badge tone="neutral">
          {t("statements.detail.onInvoice", { number: job.invoiceNumber })}
        </Badge>
      ) : (
        <Badge tone="neutral">{t("statements.detail.noInvoice")}</Badge>
      )}
      {job.orderNumbers ? (
        <Badge tone="info">{t("orders.onOrder", { numbers: job.orderNumbers })}</Badge>
      ) : null}
      {settled ? <Badge tone="success">{t("statements.detail.settled")}</Badge> : null}
    </span>
  );
}

/** The jobs of an obračun with their money, once the owner has opened the row. */
function StatementJobs({
  statement,
  detail,
  onChanged,
}: {
  statement: StatementRow;
  detail: StatementDetail;
  onChanged: () => void;
}) {
  const total = detail.jobs.reduce((sum, job) => sum + toCents(job.price ?? 0), 0);
  const paid = detail.jobs.reduce((sum, job) => sum + toCents(job.paid), 0);
  // Nothing was made of it yet: no invoice, no payment.
  const untouched = detail.jobs.every(
    (job) => job.invoiceNumber === null && toCents(job.paid) === 0,
  );

  return (
    <section
      aria-label={`${t("statements.detail.title")} ${statement.number}`}
      className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
    >
      <ul className="flex flex-col divide-y divide-slate-200">
        {detail.jobs.map((job, index) => {
          // A job is taken off as a whole: the button is on its first line, while none of
          // its lines is on an invoice or paid and the obračun has another job.
          const ofJob = detail.jobs.filter((line) => line.id === job.id);
          const removable =
            !statement.cancelled &&
            detail.jobs.findIndex((line) => line.id === job.id) === index &&
            detail.jobs.some((line) => line.id !== job.id) &&
            ofJob.every((line) => line.invoiceNumber === null && toCents(line.paid) === 0);
          return (
            <li
              key={job.key}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2"
            >
              <div className="min-w-0">
                <Link
                  href={`/vlasnik/poslovi/${job.id}` as Route}
                  className="inline-flex min-h-12 items-center font-medium break-words text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                >
                  {t("statements.detail.job", {
                    number: jobNamed({ number: job.number, patientName: detail.patient }),
                    workType: job.workType,
                  })}
                </Link>
                <JobState job={job} />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-slate-900">
                  <span className="font-semibold">
                    {job.price === null
                      ? t("statements.detail.noPrice")
                      : t("statements.detail.price", { price: formatMoney(job.price) })}
                  </span>
                  {toCents(job.paid) > 0 ? (
                    <span className="text-slate-700">
                      {`, ${t("statements.detail.paid", { paid: formatMoney(job.paid) })}`}
                    </span>
                  ) : null}
                </p>
                {removable ? (
                  <ActionButton
                    action={removeStatementJobAction.bind(null, statement.id, job.id)}
                    onSuccess={onChanged}
                    successMessage={t("statements.detail.removed")}
                    icon={<X aria-hidden="true" className="size-5" />}
                  >
                    {t("statements.detail.remove")}
                    <span className="sr-only">
                      {` ${t("statements.detail.removeOf", { number: job.number })}`}
                    </span>
                  </ActionButton>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <dl className="mt-2 flex flex-wrap justify-end gap-x-8 gap-y-1 border-t border-slate-300 pt-2 text-lg font-semibold text-slate-900">
        <div>{t("statements.detail.total", { total: formatMoney(fromCents(total)) })}</div>
        <div>{t("statements.detail.paidTotal", { paid: formatMoney(fromCents(paid)) })}</div>
        <div>
          {t("statements.detail.leftTotal", {
            left: formatMoney(fromCents(Math.max(total - paid, 0))),
          })}
        </div>
      </dl>
      {statement.cancelled ? null : (
        <div className="mt-3 flex flex-wrap gap-3">
          {detail.addable.length > 0 ? (
            <AddJobsButton statement={statement} addable={detail.addable} onDone={onChanged} />
          ) : null}
          {untouched ? (
            <ActionButton
              action={cancelStatementAction.bind(null, statement.id)}
              successMessage={t("statements.cancel.done")}
              confirm={{
                title: t("statements.cancel.title", { number: statement.number }),
                description: t("statements.cancel.text"),
                confirmLabel: t("statements.cancel.confirm"),
                tone: "danger",
              }}
              icon={<Ban aria-hidden="true" className="size-5" />}
            >
              {t("statements.cancel.button")}
              <span className="sr-only">{named(statement)}</span>
            </ActionButton>
          ) : null}
        </div>
      )}
    </section>
  );
}

function Detail({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex gap-1.5 xl:flex-col xl:gap-0">
      <dt className="text-slate-600 xl:text-sm">{`${label}:`}</dt>
      <dd className="font-medium text-slate-900">{children}</dd>
    </div>
  );
}

function StatementCard({ statement }: { statement: StatementRow }) {
  const figures = useFigures(() => openStatementAction(statement.id), t("statements.list.failed"));
  const closed = !statement.cancelled && statement.openCount === 0;

  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold break-words text-slate-900">
              {t("statements.list.heading", { number: statement.number })}
            </h3>
            {statement.cancelled ? (
              <Badge tone="danger">{t("statements.status.cancelled")}</Badge>
            ) : closed ? (
              <Badge tone="success">{t("statements.status.closed")}</Badge>
            ) : (
              <Badge tone="warning">{t("statements.status.open")}</Badge>
            )}
          </div>
          <p className="font-medium break-words text-slate-900">
            {statement.clinicKind === "laboratory"
              ? t("clinics.kind.laboratory")
              : statement.patient
                ? t("statements.list.patient", { name: statement.patient })
                : t("statements.list.noPatient")}
          </p>
          <p className="break-words text-slate-800">
            {`${statement.clinicName} · ${statement.dentistName}`}
          </p>
        </div>
        {statement.cancelled ? null : (
          <div className="flex flex-wrap gap-3">
            {statement.invoiceableCount > 0 ? (
              <MakeInvoiceButton statement={statement} onDone={figures.reload} />
            ) : null}
            {statement.payableCount > 0 ? (
              <RecordPaymentButton statement={statement} onDone={figures.reload} />
            ) : null}
          </div>
        )}
      </div>
      <dl className="mt-3 flex flex-col gap-1 xl:flex-row xl:gap-10">
        <Detail label={t("statements.list.created")}>{formatDate(statement.createdOn)}</Detail>
        <Detail label={t("statements.list.jobsLabel")}>
          {statement.openCount > 0
            ? `${tPlural("statements.list.jobs", statement.jobCount)}, ${tPlural("statements.list.openJobs", statement.openCount)}`
            : tPlural("statements.list.jobs", statement.jobCount)}
        </Detail>
      </dl>
      {statement.cancelled ? null : (
        <div className="mt-3">
          <Button
            variant="secondary"
            loading={figures.pending && figures.data === null}
            aria-expanded={figures.data !== null}
            icon={
              figures.data ? (
                <ChevronUp aria-hidden="true" className="size-5" />
              ) : (
                <ChevronDown aria-hidden="true" className="size-5" />
              )
            }
            onClick={figures.data ? figures.close : figures.open}
          >
            {t(figures.data ? "statements.list.hideJobs" : "statements.list.showJobs")}
            <span className="sr-only">{named(statement)}</span>
          </Button>
          <FiguresError message={figures.error} />
          {figures.data ? (
            <StatementJobs statement={statement} detail={figures.data} onChanged={figures.reload} />
          ) : null}
        </div>
      )}
    </li>
  );
}

export function StatementRows({ statements }: { statements: StatementRow[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {statements.map((statement) => (
        <StatementCard key={statement.id} statement={statement} />
      ))}
    </ul>
  );
}
