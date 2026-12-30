import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { InvoiceList, readInvoiceList } from "@/features/invoices/components/invoice-list";
import { parseInvoiceFilters } from "@/features/invoices/filters";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.title") };

// The accountant's whole application (SRS 2.4, D27): the invoices the laboratory has
// uploaded, filtered by number, clinic and date, each with its PDF to download. Nothing
// else of the laboratory is reachable from here, and the database gives nothing else.
export default async function AccountantHomePage({ searchParams }: PageProps<"/racunovodstvo">) {
  const filters = parseInvoiceFilters(await searchParams);
  const reading = readInvoiceList(filters, "accountant");
  await requireRole("accountant");

  return (
    <Wide>
      <PageHeader title={t("invoices.title")} />
      <p className="-mt-2 mb-6 text-slate-700">{t("invoices.accountantDescription")}</p>
      <InvoiceList base="/racunovodstvo" filters={filters} reader="accountant" reading={reading} />
    </Wide>
  );
}
