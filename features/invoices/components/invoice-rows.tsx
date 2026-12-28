"use client";

import { Download, Eye, EyeOff, Pencil } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useLayoutEffect, useState, useTransition } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatFileSize, formatMoney } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import {
  getInvoiceAmountsAction,
  getInvoiceDetailsAction,
  getInvoiceUrlAction,
  updateInvoiceAction,
} from "../actions";
import { invoiceListPath, type InvoiceFilters } from "../filters";
import type { InvoiceRow } from "../queries";
import { INVOICE_NOTE_MAX, INVOICE_NUMBER_MAX, INVOICES_PER_PAGE } from "../rules";
import type { InvoiceDetails, InvoiceLink } from "../schemas";

// One page of invoices. The same rows serve both readers: the accountant's carry their
// amounts; the owner's do not, and the owner asks for them with a button (BUILD_PHASES
// 3.4: financial figures are not part of a page as it loads, and are closed every time).

function startDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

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
      {t("invoices.list.download")}
      <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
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
}: {
  invoices: InvoiceRow[];
  total: number;
  /** The address of the list these rows belong to: the pages link to it. */
  base: string;
  filters: InvoiceFilters;
  /** The owner may correct the data, and sees the amounts only on request. */
  reader: "owner" | "accountant";
}) {
  const [amounts, setAmounts] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: the amounts must not
  // still be open on the way back.
  useLayoutEffect(
    () => () => {
      setAmounts(null);
      setError(null);
    },
    [],
  );

  function showAmounts() {
    startTransition(async () => {
      const result = await getInvoiceAmountsAction(invoices.map((invoice) => invoice.id));
      if (result.status === "success" && result.data) {
        setAmounts(result.data.amounts);
        setError(null);
      } else {
        setError(result.message ?? t("invoices.amounts.failed"));
      }
    });
  }

  const amountOf = (invoice: InvoiceRow) =>
    reader === "accountant" ? invoice.amount : (amounts?.[invoice.id] ?? null);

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

      <ul className="flex flex-col gap-3">
        {invoices.map((invoice) => {
          const amount = amountOf(invoice);
          return (
            <li
              key={invoice.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold break-words text-slate-900">
                    {t("invoices.list.heading", { number: invoice.number })}
                  </h3>
                  <p className="break-words text-slate-800">{invoice.clinicName}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <DownloadInvoiceButton invoice={invoice} />
                  {reader === "owner" ? (
                    <EditInvoiceButton
                      invoice={invoice}
                      // A corrected amount must not stay on the screen as it was.
                      onSaved={() => setAmounts(null)}
                    />
                  ) : null}
                </div>
              </div>
              <dl className="mt-3 flex flex-col gap-1 xl:flex-row xl:gap-10">
                <Detail label={t("invoices.fields.issueDate")}>
                  {formatDate(invoice.issueDate)}
                </Detail>
                <Detail label={t("invoices.fields.dueDate")}>{formatDate(invoice.dueDate)}</Detail>
                {amount !== null ? (
                  <Detail label={t("invoices.fields.amountShort")}>{formatMoney(amount)}</Detail>
                ) : null}
                <Detail label={t("invoices.list.file")}>
                  {`${invoice.fileName} (${formatFileSize(invoice.sizeBytes)})`}
                </Detail>
              </dl>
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
