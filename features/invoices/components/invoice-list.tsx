import { FileText, SearchX } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { begin } from "@/lib/auth/session";
import { emailReady } from "@/lib/email/send";
import { t } from "@/lib/i18n";
import { hasInvoiceFilters, invoiceListPath, type InvoiceFilters as Filters } from "../filters";
import { getInvoiceEmailing, listInvoiceClinics, listInvoices } from "../queries";
import { InvoiceFilters } from "./invoice-filters";
import { InvoiceMonth } from "./invoice-month";
import { InvoiceRows } from "./invoice-rows";

/**
 * Starts reading what the list shows. The page calls it beside its role check and gives
 * the result to `InvoiceList` as `reading`.
 */
export function readInvoiceList(filters: Filters, reader: "owner" | "accountant") {
  return begin(() =>
    Promise.all([
      listInvoices(filters, { reader }).then(async (list) => ({
        ...list,
        // "Pošalji e-poštom" is the owner's, and exists only where e-mail can be sent:
        // where it cannot, nothing of it is read or shown. It needs the page's invoices,
        // so it is the one read here that waits for another.
        emailing:
          reader === "owner" && emailReady()
            ? await getInvoiceEmailing(list.invoices.map((invoice) => invoice.id))
            : null,
      })),
      listInvoiceClinics(),
    ]),
  );
}

/**
 * The list of invoices with its filters (SRS 2.4), for the owner and for the accountant.
 * What each of them sees is decided by the database; the differences made here are that
 * the owner's list is read without the amounts, and that it also holds an invoice that
 * was made and still waits for its PDF.
 */
export async function InvoiceList({
  base,
  filters,
  reader,
  reading,
  emptyAction,
}: {
  /** The address of the page the list is on. */
  base: string;
  filters: Filters;
  reader: "owner" | "accountant";
  /** The list's reads, already on their way: `readInvoiceList(filters, reader)`. */
  reading: ReturnType<typeof readInvoiceList>;
  /** What to do when there is no invoice at all (the owner's "Izradi račun"). */
  emptyAction?: ReactNode;
}) {
  const [{ invoices, total, emailing }, clinics] = await reading;
  // "Overdue" is the owner's filter; on the accountant's list the word in the address
  // changes nothing.
  const shown: Filters = reader === "owner" ? filters : { ...filters, overdue: false };
  const filtered = hasInvoiceFilters(shown);

  return (
    <>
      {total > 0 || filtered || filters.page > 1 ? (
        <>
          <InvoiceFilters
            key={`${filters.number}|${filters.clinicId}|${filters.from}|${filters.to}`}
            base={base}
            filters={shown}
            clinics={clinics}
          />
          <InvoiceMonth
            key={`${shown.from}|${shown.to}|${shown.overdue}`}
            base={base}
            filters={shown}
          />
        </>
      ) : null}
      {shown.overdue ? (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <span>{t("invoices.overdue.only")}</span>
          <Link
            href={invoiceListPath(base, { ...shown, overdue: false, page: 1 }) as Route}
            className="inline-flex min-h-12 items-center font-medium text-brand-800 hover:underline"
          >
            {t("invoices.overdue.showAll")}
          </Link>
        </p>
      ) : null}
      {invoices.length === 0 ? (
        <Card>
          {filtered || filters.page > 1 ? (
            <EmptyState
              icon={<SearchX />}
              title={t("invoices.list.nothingFound")}
              description={t("invoices.list.nothingFoundHint")}
            />
          ) : (
            <EmptyState
              icon={<FileText />}
              title={t("invoices.list.empty")}
              description={t(
                reader === "owner" ? "invoices.list.emptyOwner" : "invoices.list.emptyAccountant",
              )}
              action={emptyAction}
            />
          )}
        </Card>
      ) : (
        <InvoiceRows
          invoices={invoices}
          total={total}
          base={base}
          filters={shown}
          reader={reader}
          emailing={emailing}
        />
      )}
    </>
  );
}
