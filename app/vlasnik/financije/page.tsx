import type { Metadata } from "next";
import Link from "next/link";
import { FinanceTabs } from "@/components/layout/owner-sections";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClasses } from "@/components/ui/button";
import { FinanceOverview } from "@/features/finance/components/finance-overview";
import { requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("finance.title") };

/**
 * The owner's finances (SRS 18): what the clinics owe, the cash that waits for an invoice
 * and the jobs without a price. The page itself holds no figure: they are asked for when
 * the owner opens the section (BUILD_PHASES 3.4).
 */
export default async function FinancePage() {
  requireFullTier(await requireRole("owner"));

  return (
    <>
      <FinanceTabs current="/vlasnik/financije" />
      <PageHeader
        title={t("finance.title")}
        action={
          <Link
            href="/vlasnik/financije/rezultat"
            className={buttonClasses({ variant: "secondary" })}
          >
            {t("salaries.result.title")}
          </Link>
        }
      />
      <FinanceOverview variant="page" />
    </>
  );
}
