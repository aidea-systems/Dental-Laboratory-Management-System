"use client";

import { Download, FilePlus2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { PaymentStatusBadge } from "@/features/finance/components/parts";
import { formatDate, formatMoney } from "@/lib/format";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk } from "@/lib/i18n";
import { useToast } from "@/components/ui/toast";
import {
  createClinicOrderAction,
  getClinicInvoiceUrlAction,
  getClinicOrderAction,
} from "../actions";
import { saveOrderPdf } from "../order-pdf";
import type { ClinicInvoice, ClinicOrder, InvoiceLink } from "../schemas";
import { startDownload } from "./download";

/**
 * The clinic's purchase order for an invoice (the owner's words of 2026-12-29): made with
 * one press, then downloadable for good. Its PDF is drawn here, in the browser.
 */
function OrderButton({ invoice }: { invoice: ClinicInvoice }) {
  const toast = useToast();
  const made = invoice.orderNumber !== null;
  if (!made && !invoice.canOrder) return null;

  async function save(order: ClinicOrder | undefined) {
    if (!order || !(await saveOrderPdf(order))) toast.error(t("invoices.order.notDrawn"));
  }
  return (
    <ActionButton<ClinicOrder>
      key={made ? "download" : "create"}
      action={(made ? getClinicOrderAction : createClinicOrderAction).bind(null, invoice.id)}
      onSuccess={(state) => void save(state.data)}
      variant={made ? "secondary" : "primary"}
      icon={
        made ? (
          <Download aria-hidden="true" className="size-5" />
        ) : (
          <FilePlus2 aria-hidden="true" className="size-5" />
        )
      }
    >
      {t(made ? "invoices.order.download" : "invoices.order.create")}
      <span className="sr-only">{` ${t("invoices.order.forInvoice", { number: invoice.number })}`}</span>
    </ActionButton>
  );
}

/**
 * The invoices of the dentist's own clinic, shown only when the laboratory switched that
 * on, and its records of cash, which are always shown. Each with its amount, its day of
 * payment and what has been paid of it (the owner's words of 2026-12-29); nothing of the
 * payments themselves.
 */
export function ClinicInvoices({
  invoices,
  kind,
  several = false,
}: {
  invoices: ClinicInvoice[];
  /**
   * The clinic works with more than one laboratory: each numbers its invoices by itself,
   * so a row says whose it is.
   */
  several?: boolean;
  /** Who reads this: a clinic, or a partner laboratory (other words, the same list). */
  kind?: ClinicKind | null;
}) {
  if (invoices.length === 0) {
    return <p className="text-slate-700">{tk(kind, "invoices.clinic.empty")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {invoices.map((invoice) => (
        <li
          key={invoice.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold break-words text-slate-900">
                {t(
                  invoice.kind === "cash" ? "invoices.list.headingCash" : "invoices.list.heading",
                  { number: invoice.number },
                )}
              </span>
              {invoice.kind === "cash" ? (
                <Badge tone="info">{t("invoices.kind.badgeCash")}</Badge>
              ) : null}
              {invoice.voided ? <Badge tone="danger">{t("invoices.void.badge")}</Badge> : null}
            </p>
            {several ? (
              <p className="break-words text-slate-700">
                {t("connections.from", { name: invoice.laboratoryName })}
              </p>
            ) : null}
            <p className="text-slate-700">
              {invoice.dueDate
                ? t("invoices.clinic.dates", {
                    issued: formatDate(invoice.issueDate),
                    due: formatDate(invoice.dueDate),
                  })
                : t("invoices.clinic.issued", { issued: formatDate(invoice.issueDate) })}
            </p>
            <p className="font-medium text-slate-900">
              {t("invoices.clinic.amount", { amount: formatMoney(invoice.amount) })}
            </p>
            {invoice.payment ? (
              <p className="flex flex-wrap items-center gap-2 text-slate-900">
                <span>
                  {t("invoices.paid.summary", {
                    paid: formatMoney(invoice.payment.paid),
                    outstanding: formatMoney(invoice.payment.outstanding),
                  })}
                </span>
                <PaymentStatusBadge
                  status={invoice.payment.status}
                  overdue={invoice.payment.overdue}
                />
              </p>
            ) : null}
            {invoice.orderNumber ? (
              <p className="text-slate-700">
                {t("invoices.order.made", { number: invoice.orderNumber })}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionButton<InvoiceLink>
              action={getClinicInvoiceUrlAction.bind(null, invoice.id)}
              onSuccess={(state) => {
                if (state.data) startDownload(state.data.url);
              }}
              variant="secondary"
              icon={<Download aria-hidden="true" className="size-5" />}
            >
              {t("invoices.list.download")}
              <span className="sr-only">{` ${t("invoices.list.ofInvoice", { number: invoice.number })}`}</span>
            </ActionButton>
            <OrderButton invoice={invoice} />
          </div>
        </li>
      ))}
    </ul>
  );
}
