import type { Route } from "next";
import { t } from "@/lib/i18n";
import { SectionTabs } from "./section-tabs";

type FinancePage = "/vlasnik/financije" | "/vlasnik/racuni";
type CataloguePage = "/vlasnik/vrste-radova" | "/vlasnik/predlosci";

/** "Financije" in the owner's navigation: the overview of money, and the invoices. */
export function FinanceTabs({ current }: { current: FinancePage }) {
  return (
    <SectionTabs
      label={t("finance.tabs.label")}
      current={current as Route}
      tabs={[
        { href: "/vlasnik/financije", label: t("finance.tabs.overview") },
        { href: "/vlasnik/racuni", label: t("nav.invoices") },
      ]}
    />
  );
}

/** "Vrste radova i predlošci": what the laboratory makes, and the stages it is made in. */
export function CatalogueTabs({
  current,
  free = false,
}: {
  current: CataloguePage;
  /** A free laboratory keeps its work types; the templates are the full tier's. */
  free?: boolean;
}) {
  return (
    <SectionTabs
      label={t("nav.catalogue")}
      current={current as Route}
      tabs={[
        { href: "/vlasnik/vrste-radova", label: t("nav.workTypes") },
        { href: "/vlasnik/predlosci", label: t("nav.templates"), locked: free },
      ]}
    />
  );
}
