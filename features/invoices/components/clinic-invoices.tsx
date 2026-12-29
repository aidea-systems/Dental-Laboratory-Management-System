"use client";

import { Download } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { getClinicInvoiceUrlAction } from "../actions";
import type { ClinicInvoice, InvoiceLink } from "../schemas";
import { startDownload } from "./download";

/**
 * The invoices of the dentist's own clinic, shown only when the laboratory switched that
 * on, and its records of cash, which are always shown. The number, the dates and the PDF: nothing of payments, and no amount on the page.
 */
export function ClinicInvoices({ invoices }: { invoices: ClinicInvoice[] }) {
  if (invoices.length === 0) {
    return <p className="text-slate-700">{t("invoices.clinic.empty")}</p>;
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
            <p className="text-slate-700">
              {invoice.dueDate
                ? t("invoices.clinic.dates", {
                    issued: formatDate(invoice.issueDate),
                    due: formatDate(invoice.dueDate),
                  })
                : t("invoices.clinic.issued", { issued: formatDate(invoice.issueDate) })}
            </p>
          </div>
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
        </li>
      ))}
    </ul>
  );
}
