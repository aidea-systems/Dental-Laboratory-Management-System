import { ClipboardList, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FinanceTabs } from "@/components/layout/owner-sections";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Wide } from "@/components/layout/wide";
import { buttonClasses } from "@/components/ui/button";
import { InvoiceList, readInvoiceList } from "@/features/invoices/components/invoice-list";
import { parseInvoiceFilters } from "@/features/invoices/filters";
import { readStatementList, StatementList } from "@/features/statements/components/statement-list";
import { parseStatementScope } from "@/features/statements/queries";
import { requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("invoices.title") };

/**
 * "Novi obračun" (the jobs of one patient, from which an R1 is then made), or "Učitaj
 * račun" made elsewhere (D27).
 */
function InvoiceLinks() {
  return (
    <div className="flex flex-wrap gap-3">
      <Link href="/vlasnik/racuni/izradi" className={buttonClasses()}>
        <ClipboardList aria-hidden="true" className="size-5" />
        {t("statements.new.button")}
      </Link>
      <Link href="/vlasnik/racuni/novi" className={buttonClasses({ variant: "secondary" })}>
        <Upload aria-hidden="true" className="size-5" />
        {t("invoices.upload.button")}
      </Link>
    </div>
  );
}

/** What the address holds, as text: the scope's link keeps the filters of the invoices. */
function queryOf(params: Record<string, string | string[] | undefined>): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    const text = Array.isArray(value) ? value[0] : value;
    if (text) query.set(name, text);
  }
  return query;
}

// The laboratory's obračuni and invoices. An obračun is the jobs of one patient put
// together before they are invoiced or paid (the owner, 2026-12-30); an invoice is made
// from one, or uploaded as a PDF. The accountant sees the invoices only. No amount is part
// of the page: the owner asks for them with a button (BUILD_PHASES 3.4).
export default async function OwnerInvoicesPage({ searchParams }: PageProps<"/vlasnik/racuni">) {
  const params = await searchParams;
  const filters = parseInvoiceFilters(params);
  const scope = parseStatementScope(params.obracuni);
  const reading = readInvoiceList(filters, "owner");
  const statements = readStatementList(scope, filters.clinicId);
  requireFullTier(await requireRole("owner"));

  return (
    <Wide>
      <FinanceTabs current="/vlasnik/racuni" />
      <PageHeader title={t("invoices.title")} action={<InvoiceLinks />} />
      <p className="-mt-2 mb-6 text-slate-700">{t("invoices.ownerDescription")}</p>
      <StatementList
        base="/vlasnik/racuni"
        scope={scope}
        narrowed={filters.clinicId !== null}
        query={queryOf(params)}
        reading={statements}
      />
      <section aria-label={t("invoices.list.title")}>
        <SectionTitle>{t("invoices.list.title")}</SectionTitle>
        <InvoiceList base="/vlasnik/racuni" filters={filters} reader="owner" reading={reading} />
      </section>
    </Wide>
  );
}
