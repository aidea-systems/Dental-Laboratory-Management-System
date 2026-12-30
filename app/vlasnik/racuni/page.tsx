import { FilePlus2, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FinanceTabs } from "@/components/layout/owner-sections";
import { PageHeader } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { buttonClasses } from "@/components/ui/button";
import { InvoiceList, readInvoiceList } from "@/features/invoices/components/invoice-list";
import { parseInvoiceFilters } from "@/features/invoices/filters";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.title") };

/** "Izradi račun" from finished jobs (Phase 12), or "Učitaj račun" made elsewhere (D27). */
function InvoiceLinks() {
  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/vlasnik/racuni/izradi" className={buttonClasses()}>
        <FilePlus2 aria-hidden="true" className="size-5" />
        {t("invoices.make.button")}
      </Link>
      <Link href="/vlasnik/racuni/novi" className={buttonClasses({ variant: "secondary" })}>
        <Upload aria-hidden="true" className="size-5" />
        {t("invoices.upload.button")}
      </Link>
    </div>
  );
}

// The laboratory's invoices: made here from finished jobs, or uploaded as a PDF. The
// accountant sees the same list. The amounts are not part of the page: the owner asks for
// them with a button (BUILD_PHASES 3.4).
export default async function OwnerInvoicesPage({ searchParams }: PageProps<"/vlasnik/racuni">) {
  const filters = parseInvoiceFilters(await searchParams);
  const reading = readInvoiceList(filters, "owner");
  await requireRole("owner");

  return (
    <Wide>
      <FinanceTabs current="/vlasnik/racuni" />
      <PageHeader title={t("invoices.title")} action={<InvoiceLinks />} />
      <p className="-mt-2 mb-6 text-slate-700">{t("invoices.ownerDescription")}</p>
      <InvoiceList base="/vlasnik/racuni" filters={filters} reader="owner" reading={reading} />
    </Wide>
  );
}
