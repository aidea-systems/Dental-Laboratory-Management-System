import { FileText, SearchX } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { t } from "@/lib/i18n";
import { hasInvoiceFilters, type InvoiceFilters as Filters } from "../filters";
import { listInvoiceClinics, listInvoices } from "../queries";
import { InvoiceFilters } from "./invoice-filters";
import { InvoiceRows } from "./invoice-rows";

/**
 * The list of uploaded invoices with its filters (SRS 2.4), for the owner and for the
 * accountant. What each of them sees is decided by the database; the only difference made
 * here is that the owner's list is read without the amounts.
 */
export async function InvoiceList({
  base,
  filters,
  reader,
  emptyAction,
}: {
  /** The address of the page the list is on. */
  base: string;
  filters: Filters;
  reader: "owner" | "accountant";
  /** What to do when there is no invoice at all (the owner's "Učitaj račun"). */
  emptyAction?: ReactNode;
}) {
  const [{ invoices, total }, clinics] = await Promise.all([
    listInvoices(filters, { withAmounts: reader === "accountant" }),
    listInvoiceClinics(),
  ]);
  const filtered = hasInvoiceFilters(filters);

  return (
    <>
      {total > 0 || filtered || filters.page > 1 ? (
        <InvoiceFilters
          key={`${filters.number}|${filters.clinicId}|${filters.from}|${filters.to}`}
          base={base}
          filters={filters}
          clinics={clinics}
        />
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
          filters={filters}
          reader={reader}
        />
      )}
    </>
  );
}
