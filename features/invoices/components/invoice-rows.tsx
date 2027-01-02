"use client";

import {
  Ban,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Mail,
  Pencil,
  Wallet,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useLayoutEffect, useState, useTransition } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { DeclarationButton } from "@/features/declarations/components/declaration-button";
import { PaymentStatusBadge } from "@/features/finance/components/parts";
import { PaymentDialog } from "@/features/finance/components/payment-dialogs";
import { fromCents, toCents } from "@/features/finance/money";
import { JobPhaseBadge } from "@/features/jobs/components/job-badges";
import { jobNamed } from "@/features/jobs/labels";
import { formatDate, formatFileSize, formatMoney } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import {
  getInvoiceAmountsAction,
  getInvoiceDetailsAction,
  getInvoiceDocumentAction,
  getInvoiceLinesAction,
  getInvoiceUrlAction,
  openInvoicePaymentAction,
  updateInvoiceAction,
  voidInvoiceAction,
} from "../actions";
import { invoiceListPath, type InvoiceFilters } from "../filters";
import type { InvoiceRow } from "../queries";
import {
  INVOICE_NOTE_MAX,
  INVOICE_NUMBER_MAX,
  INVOICES_PER_PAGE,
  MAX_EMAIL_INVOICES,
} from "../rules";
import type {
  InvoiceAmounts,
  InvoiceDetails,
  InvoiceEmailing,
  InvoiceLines,
  InvoiceSending,
  InvoiceLink,
  InvoicePayment,
} from "../schemas";
import { storeInvoicePdf } from "../store-pdf";
import { startDownload } from "./download";
import { canBeEmailed, SendInvoicesDialog, SentLine } from "./invoice-email";

// One page of invoices. The same rows serve both readers: the accountant's carry their
// amounts; the owner's do not, and the owner asks for them with a button (BUILD_PHASES
// 3.4: financial figures are not part of a page as it loads, and are closed every time).
// What an invoice has been paid is the owner's alone, and comes with the amounts.

function DownloadInvoiceButton({ invoice }: { invoice: InvoiceRow }) {
  return (
    <ActionButton<InvoiceLink>
      action={getInvoiceUrlAction.bind(null, invoice.id)}
      onSuccess={(state) => {
        if (state.data) startDownload(state.data.url);
      }}
      variant="secondary"
      icon={<Download aria-hidden="true" className="size-5" />}
    >
      {/* "Preuzmi račun" (the owner, 2027-01-02), read out with the number: "Preuzmi
          račun 5/2027". A record of cash from before is not an invoice, so its button
          keeps the old words. */}
      {invoice.kind === "cash" ? (
        <>
          {t("invoices.list.download")}
          <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
        </>
      ) : (
        <>
          {t("invoices.list.downloadInvoice")}
          <span className="sr-only">{` ${invoice.number}`}</span>
        </>
      )}
    </ActionButton>
  );
}

/** `1250.4` as it is typed into the field: `1250,40`. */
function amountAsTyped(amount: string): string {
  const number = Number(amount);
  return Number.isFinite(number) ? number.toFixed(2).replace(".", ",") : "";
}

/** "Ispravi podatke": the data typed beside the PDF. They are read when the form opens. */
function EditInvoiceButton({ invoice, onSaved }: { invoice: InvoiceRow; onSaved: () => void }) {
  const toast = useToast();
  const [details, setDetails] = useState<InvoiceDetails | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: no open form on return.
  useLayoutEffect(() => () => setDetails(null), []);

  function open() {
    startTransition(async () => {
      const result = await getInvoiceDetailsAction(invoice.id);
      if (result.status === "success" && result.data) setDetails(result.data);
      else toast.error(result.message ?? t("invoices.errors.notFound"));
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        loading={pending}
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={open}
      >
        {t("invoices.edit.button")}
        <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
      </Button>
      {details ? (
        <FormDialog
          title={t("invoices.edit.title", { number: invoice.number })}
          description={t("invoices.edit.hint")}
          submitLabel={t("common.save")}
          action={updateInvoiceAction.bind(null, invoice.id)}
          onClose={() => setDetails(null)}
          onSuccess={(state) => {
            setDetails(null);
            onSaved();
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <Input
                label={t("invoices.fields.number")}
                name="number"
                autoComplete="off"
                maxLength={INVOICE_NUMBER_MAX}
                defaultValue={state.values?.number ?? details.number}
                error={state.fieldErrors?.number}
              />
              <DateInput
                label={t("invoices.fields.issueDate")}
                name="issueDate"
                defaultValue={state.values?.issueDate ?? details.issueDate}
                error={state.fieldErrors?.issueDate}
              />
              <DateInput
                label={t("invoices.fields.dueDate")}
                name="dueDate"
                optional
                defaultValue={state.values?.dueDate ?? details.dueDate}
                error={state.fieldErrors?.dueDate}
              />
              <Input
                label={t("invoices.fields.amount")}
                name="amount"
                hint={t("invoices.form.amountHint")}
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.amount ?? amountAsTyped(details.amount)}
                error={state.fieldErrors?.amount}
              />
              <Textarea
                label={t("invoices.fields.note")}
                name="note"
                optional
                rows={2}
                maxLength={INVOICE_NOTE_MAX}
                defaultValue={state.values?.note ?? details.note}
                error={state.fieldErrors?.note}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * "Storniraj": the invoice stays in every list, marked. For an invoice made here it is
 * the only correction there is.
 */
function VoidInvoiceButton({ invoice, onDone }: { invoice: InvoiceRow; onDone: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  // The page is hidden, not removed, when the owner goes elsewhere: no open form on return.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <>
      <Button
        variant="secondary"
        icon={<Ban aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("invoices.void.button")}
        <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("invoices.void.title", { number: invoice.number })}
          description={t("invoices.void.hint")}
          submitLabel={t("invoices.void.submit")}
          action={voidInvoiceAction.bind(null, invoice.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            onDone();
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Textarea
              label={t("invoices.void.reason")}
              name="reason"
              rows={2}
              maxLength={500}
              defaultValue={state.values?.reason ?? ""}
              error={state.fieldErrors?.reason}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * "Upiši uplatu" on an invoice or a record of cash made from jobs: the form of a
 * payment, opened with what the document says (its jobs, what they still owe, its number;
 * "Gotovina" for a record of cash). What is owed is read when the button is pressed.
 */
function RecordPaymentButton({ invoice, onDone }: { invoice: InvoiceRow; onDone: () => void }) {
  const toast = useToast();
  const [payment, setPayment] = useState<InvoicePayment | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: no open form, and no
  // figures, on return.
  useLayoutEffect(() => () => setPayment(null), []);

  function open() {
    startTransition(async () => {
      const result = await openInvoicePaymentAction(invoice.id);
      if (result.status !== "success" || !result.data) {
        toast.error(result.message ?? t("invoices.errors.notFound"));
      } else if (result.data.jobs.length === 0) {
        toast.info(t("invoices.list.paidInFull"));
      } else {
        setPayment(result.data);
      }
    });
  }

  const owed = payment
    ? fromCents(payment.jobs.reduce((sum, job) => sum + toCents(job.outstanding), 0))
    : "";

  return (
    <>
      <Button
        variant="secondary"
        loading={pending}
        icon={<Wallet aria-hidden="true" className="size-5" />}
        onClick={open}
      >
        {t("invoices.list.pay")}
        <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
      </Button>
      {payment ? (
        <PaymentDialog
          clinicId={payment.clinicId}
          jobs={payment.jobs}
          today={payment.today}
          title={t("invoices.pay.title", { number: payment.number })}
          description={t("invoices.pay.hint")}
          start={{
            amount: amountAsTyped(owed),
            method: payment.kind === "cash" ? "cash" : "",
            invoiceNumber: payment.number,
            jobIds: payment.jobs.map((job) => job.jobId),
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

/**
 * "Dovrši": an invoice that was made but whose PDF did not arrive. The same PDF is drawn
 * again from what the invoice says, and sent.
 */
function FinishInvoiceButton({ invoice }: { invoice: InvoiceRow }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  function finish() {
    startTransition(async () => {
      const document = await getInvoiceDocumentAction(invoice.id);
      if (document.status !== "success" || !document.data) {
        toast.error(document.message ?? t("invoices.errors.notFound"));
        return;
      }
      const outcome = await storeInvoicePdf(document.data);
      if (outcome === "stored") toast.success(t("invoices.pending.finished"));
      else
        toast.error(
          t(outcome === "noFont" ? "invoices.errors.fontFailed" : "invoices.pending.failed"),
        );
    });
  }

  return (
    <Button
      loading={pending}
      icon={<FileCheck2 aria-hidden="true" className="size-5" />}
      onClick={finish}
    >
      {t("invoices.pending.finish")}
      <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
    </Button>
  );
}

/**
 * "Poslovi na računu": the jobs of a made document, the price of each and the total, and
 * whose they are. Closed on every row as the page loads; the figures are read when the
 * owner opens it and dropped when it is closed or the page is left.
 */
function InvoiceJobs({ invoice }: { invoice: InvoiceRow }) {
  const [lines, setLines] = useState<InvoiceLines | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useLayoutEffect(
    () => () => {
      setLines(null);
      setError(null);
    },
    [],
  );

  function toggle() {
    if (lines) {
      setLines(null);
      return;
    }
    startTransition(async () => {
      const result = await getInvoiceLinesAction(invoice.id);
      if (result.status === "success" && result.data) {
        setLines(result.data);
        setError(null);
      } else {
        setError(result.message ?? t("invoices.lines.failed"));
      }
    });
  }

  return (
    <div className="mt-3">
      <Button
        variant="secondary"
        loading={pending}
        aria-expanded={lines !== null}
        icon={
          lines ? (
            <ChevronUp aria-hidden="true" className="size-5" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-5" />
          )
        }
        onClick={toggle}
      >
        {t(lines ? "invoices.lines.hide" : "invoices.lines.show")}
        <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
      </Button>
      {error ? (
        <p role="alert" className="mt-2 font-medium text-red-800">
          {error}
        </p>
      ) : null}
      {lines ? (
        <section
          aria-label={`${t("invoices.lines.title")} ${invoice.number}`}
          className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
        >
          <p className="font-medium break-words text-slate-900">
            {lines.patient
              ? t("invoices.lines.patient", { name: lines.patient })
              : t("invoices.lines.noPatient")}
          </p>
          <ul className="mt-2 flex flex-col divide-y divide-slate-200">
            {lines.lines.map((line) => (
              <li
                key={line.jobId}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-3">
                  <Link
                    href={`/vlasnik/poslovi/${line.jobId}` as Route}
                    className="inline-flex min-h-12 items-center font-medium break-words text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                  >
                    {t("invoices.lines.job", {
                      number: jobNamed({ number: line.jobNumber, patientName: lines.patient }),
                      description: line.dentistName
                        ? `${line.description}, ${line.dentistName}`
                        : line.description,
                    })}
                  </Link>
                  {line.phase ? <JobPhaseBadge phase={line.phase} /> : null}
                </span>
                <span className="font-semibold text-slate-900">{formatMoney(line.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-slate-300 pt-2 text-right text-lg font-semibold text-slate-900">
            {t("invoices.lines.total", { total: formatMoney(lines.total) })}
          </p>
        </section>
      ) : null}
    </div>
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

const pageLink =
  "inline-flex min-h-12 items-center rounded-lg px-3 font-medium text-brand-800 hover:underline " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700";

function Pages({ base, filters, total }: { base: string; filters: InvoiceFilters; total: number }) {
  const pages = Math.max(1, Math.ceil(total / INVOICES_PER_PAGE));
  if (pages <= 1) return null;
  const page = Math.min(filters.page, pages);

  return (
    <nav
      aria-label={t("invoices.list.pages")}
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
    >
      {page > 1 ? (
        <Link
          href={invoiceListPath(base, { ...filters, page: page - 1 }) as Route}
          className={pageLink}
        >
          {t("invoices.list.previous")}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-slate-700">{t("invoices.list.page", { page, pages })}</p>
      {page < pages ? (
        <Link
          href={invoiceListPath(base, { ...filters, page: page + 1 }) as Route}
          className={pageLink}
        >
          {t("invoices.list.next")}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function InvoiceRows({
  invoices,
  total,
  base,
  filters,
  reader,
  emailing = null,
}: {
  invoices: InvoiceRow[];
  total: number;
  /** The address of the list these rows belong to: the pages link to it. */
  base: string;
  filters: InvoiceFilters;
  /** The owner may correct the data, and sees the amounts only on request. */
  reader: "owner" | "accountant";
  /**
   * The owner's "Pošalji e-poštom": the saved addresses and where each invoice has gone.
   * Null where e-mail cannot be sent, and for the accountant: nothing of it is shown then.
   */
  emailing?: InvoiceEmailing | null;
}) {
  const [amounts, setAmounts] = useState<InvoiceAmounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The invoices ticked for an e-mail, and whether its form is open.
  const [chosen, setChosen] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [full, setFull] = useState(false);

  // The page is hidden, not removed, when the owner goes elsewhere: the amounts must not
  // still be open on the way back, nor a form, nor a choice made for it.
  useLayoutEffect(
    () => () => {
      setAmounts(null);
      setError(null);
      setChosen([]);
      setSending(false);
      setFull(false);
    },
    [],
  );

  // Only what is still on the list and can still be sent, in the order of the list.
  const toSend = emailing
    ? invoices.filter((invoice) => chosen.includes(invoice.id) && canBeEmailed(invoice))
    : [];

  function choose(invoiceId: string, on: boolean) {
    if (on && toSend.length >= MAX_EMAIL_INVOICES) {
      setFull(true);
      return;
    }
    setFull(false);
    setChosen((ids) => (on ? [...ids, invoiceId] : ids.filter((id) => id !== invoiceId)));
  }

  function showAmounts() {
    startTransition(async () => {
      const result = await getInvoiceAmountsAction(invoices.map((invoice) => invoice.id));
      if (result.status === "success" && result.data) {
        setAmounts(result.data);
        setError(null);
      } else {
        setError(result.message ?? t("invoices.amounts.failed"));
      }
    });
  }

  const amountOf = (invoice: InvoiceRow) =>
    reader === "accountant" ? invoice.amount : (amounts?.amounts[invoice.id] ?? null);
  // An uploaded invoice is not tied to jobs, so nothing says what it has been paid.
  const someNotTied =
    amounts !== null &&
    invoices.some((invoice) => invoice.source === "uploaded" && invoice.voidedAt === null);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-slate-700">{tPlural("invoices.list.count", total)}</p>
        {reader === "owner" ? (
          amounts ? (
            <Button
              variant="secondary"
              icon={<EyeOff aria-hidden="true" className="size-5" />}
              onClick={() => setAmounts(null)}
            >
              {t("invoices.amounts.hide")}
            </Button>
          ) : (
            <Button
              variant="secondary"
              loading={pending}
              icon={<Eye aria-hidden="true" className="size-5" />}
              onClick={showAmounts}
            >
              {t("invoices.amounts.show")}
            </Button>
          )
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mb-3 font-medium text-red-800">
          {error}
        </p>
      ) : null}
      {emailing ? (
        // Once something is ticked the button stays in view under the header of the page:
        // the invoices are chosen down a long list, and the button is above it.
        <div
          className={
            toSend.length > 0
              ? "sticky top-16 z-[5] mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2 shadow-md"
              : "mb-3 flex flex-wrap items-center gap-3"
          }
        >
          {toSend.length > 0 ? (
            <>
              <Button
                icon={<Mail aria-hidden="true" className="size-5" />}
                onClick={() => setSending(true)}
              >
                {tPlural("invoices.email.buttonCount", toSend.length)}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setChosen([]);
                  setFull(false);
                }}
              >
                {t("invoices.email.clear")}
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-2 text-slate-700">
              <Mail aria-hidden="true" className="size-5 shrink-0" />
              {t("invoices.email.pickFirst")}
            </p>
          )}
          {full ? (
            <p role="alert" className="font-medium text-red-800">
              {t("invoices.email.tooMany", { max: MAX_EMAIL_INVOICES })}
            </p>
          ) : null}
        </div>
      ) : null}
      {sending && emailing && toSend.length > 0 ? (
        <SendInvoicesDialog
          invoices={toSend}
          emailing={emailing}
          onClose={() => setSending(false)}
          onSent={() => {
            setSending(false);
            setChosen([]);
            setFull(false);
          }}
        />
      ) : null}
      {someNotTied ? (
        <p className="mb-3 text-sm text-slate-600">{t("invoices.paid.notTied")}</p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {invoices.map((invoice) => {
          const amount = amountOf(invoice);
          const paid = amounts?.states[invoice.id] ?? null;
          const voided = invoice.voidedAt !== null;
          return (
            <li
              key={invoice.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold break-words text-slate-900">
                      {t(
                        invoice.kind === "cash"
                          ? "invoices.list.headingCash"
                          : "invoices.list.heading",
                        { number: invoice.number },
                      )}
                    </h3>
                    {/* The accountant's list holds invoices only, so there is nothing to tell apart. */}
                    {reader === "owner" && invoice.source === "created" ? (
                      <Badge tone={invoice.kind === "cash" ? "info" : "neutral"}>
                        {t(
                          invoice.kind === "cash"
                            ? "invoices.kind.badgeCash"
                            : "invoices.kind.badgeR1",
                        )}
                      </Badge>
                    ) : null}
                    {voided ? <Badge tone="danger">{t("invoices.void.badge")}</Badge> : null}
                    {invoice.pending ? (
                      <Badge tone="warning">{t("invoices.pending.badge")}</Badge>
                    ) : null}
                  </div>
                  <p className="break-words text-slate-800">{invoice.clinicName}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {invoice.pending ? (
                    <FinishInvoiceButton invoice={invoice} />
                  ) : (
                    <DownloadInvoiceButton invoice={invoice} />
                  )}
                  {/* The declaration of the products on it: for an invoice made from
                      jobs that stands, and the owner's alone (it names the patient). */}
                  {reader === "owner" &&
                  !invoice.pending &&
                  !voided &&
                  invoice.source === "created" &&
                  invoice.kind === "r1" ? (
                    <DeclarationButton invoice={invoice} />
                  ) : null}
                  {reader === "owner" && !invoice.pending && !voided ? (
                    <>
                      {invoice.source === "uploaded" ? (
                        <EditInvoiceButton
                          invoice={invoice}
                          // A corrected amount must not stay on the screen as it was.
                          onSaved={() => setAmounts(null)}
                        />
                      ) : null}
                      <VoidInvoiceButton invoice={invoice} onDone={() => setAmounts(null)} />
                      {invoice.source === "created" ? (
                        <RecordPaymentButton invoice={invoice} onDone={() => setAmounts(null)} />
                      ) : null}
                      {/* Every payment of the clinic, and where one is taken back. */}
                      <Link
                        href={`/vlasnik/ordinacije/${invoice.clinicId}/financije` as Route}
                        className={buttonClasses({ variant: "secondary" })}
                      >
                        <Wallet aria-hidden="true" className="size-5" />
                        {t("invoices.list.payments")}
                        <span className="sr-only">{` ${invoice.clinicName}`}</span>
                      </Link>
                    </>
                  ) : null}
                </div>
              </div>
              {invoice.pending ? (
                <p className="mt-2 text-slate-700">{t("invoices.pending.hint")}</p>
              ) : null}
              {emailing && canBeEmailed(invoice) ? (
                <label className="mt-3 flex min-h-12 w-fit cursor-pointer items-center gap-3 rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 has-checked:border-brand-700 has-checked:bg-brand-50">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-brand-700"
                    checked={chosen.includes(invoice.id)}
                    onChange={(event) => choose(invoice.id, event.target.checked)}
                  />
                  <span>
                    {t("invoices.email.select")}
                    <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
                  </span>
                </label>
              ) : null}
              {emailing?.sent[invoice.id] ? (
                <SentLine sending={emailing.sent[invoice.id] as InvoiceSending} />
              ) : null}
              {reader === "owner" && invoice.source === "created" ? (
                <InvoiceJobs invoice={invoice} />
              ) : null}
              <dl className="mt-3 flex flex-col gap-1 xl:flex-row xl:gap-10">
                <Detail label={t("invoices.fields.issueDate")}>
                  {formatDate(invoice.issueDate)}
                </Detail>
                <Detail label={t("invoices.fields.dueDate")}>{formatDate(invoice.dueDate)}</Detail>
                {amount !== null ? (
                  <Detail label={t("invoices.fields.amountShort")}>{formatMoney(amount)}</Detail>
                ) : null}
                <Detail label={t("invoices.month.columns.source")}>
                  {t(`invoices.source.${invoice.source}`)}
                </Detail>
                {invoice.pending ? null : (
                  <Detail label={t("invoices.list.file")}>
                    {`${invoice.fileName} (${formatFileSize(invoice.sizeBytes)})`}
                  </Detail>
                )}
              </dl>
              {paid ? (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-slate-900">
                  <span>
                    {t("invoices.paid.summary", {
                      paid: formatMoney(paid.paid),
                      outstanding: formatMoney(paid.outstanding),
                    })}
                  </span>
                  <PaymentStatusBadge status={paid.status} overdue={paid.overdue} />
                </p>
              ) : null}
              {voided && invoice.voidReason ? (
                <p className="mt-2 break-words text-slate-700">
                  {t("invoices.void.because", {
                    date: formatDate(invoice.voidedAt),
                    reason: invoice.voidReason,
                  })}
                </p>
              ) : null}
              {invoice.note ? (
                <p className="mt-2 break-words whitespace-pre-line text-slate-700">
                  {invoice.note}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Pages base={base} filters={filters} total={total} />
    </>
  );
}
