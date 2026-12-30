import { ClipboardList } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { SectionTitle } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { begin } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { ALL_STATEMENTS_WORD, listStatements, type StatementScope } from "../queries";
import { StatementRows } from "./statement-rows";

/**
 * Starts reading the owner's obračuni. The page calls it beside its role check and gives
 * the result to `StatementList` as `reading`.
 */
export function readStatementList(scope: StatementScope, clinicId: string | null) {
  return begin(() => listStatements(scope, clinicId));
}

/** The address of the page with the other scope: `?obracuni=svi`, or without it. */
function scopePath(base: string, query: URLSearchParams, scope: StatementScope): string {
  const next = new URLSearchParams(query);
  if (scope === "all") next.set("obracuni", ALL_STATEMENTS_WORD);
  else next.delete("obracuni");
  const text = next.toString();
  return text === "" ? base : `${base}?${text}`;
}

/**
 * The owner's obračuni, above the invoices on "Računi": the open ones as the page loads,
 * every one when the owner asks. A row holds no amount; the jobs and their money come when
 * a row is opened. The clinic chosen among the filters of the invoices narrows this list
 * too.
 */
export async function StatementList({
  base,
  scope,
  narrowed,
  query,
  reading,
}: {
  /** The address of the page the list is on. */
  base: string;
  scope: StatementScope;
  /** The list holds one clinic's obračuni only. */
  narrowed: boolean;
  /** What else the address holds (the filters of the invoices), kept by the scope's link. */
  query: URLSearchParams;
  /** The list's read, already on its way: `readStatementList(scope, clinicId)`. */
  reading: ReturnType<typeof readStatementList>;
}) {
  const statements = await reading;
  const other: StatementScope = scope === "open" ? "all" : "open";

  return (
    <section aria-label={t("statements.list.title")} className="mb-10">
      <SectionTitle>{t("statements.list.title")}</SectionTitle>
      <p className="-mt-1 mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
        <span>
          {t(scope === "open" ? "statements.list.openHint" : "statements.list.allHint")}
          {narrowed ? ` ${t("statements.list.narrowed")}` : null}
        </span>
        <Link
          href={scopePath(base, query, other) as Route}
          className="inline-flex min-h-12 items-center font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          {t(other === "all" ? "statements.list.showAll" : "statements.list.showOpen")}
        </Link>
      </p>
      {statements.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title={t(
              narrowed
                ? "statements.list.emptyClinic"
                : scope === "open"
                  ? "statements.list.empty"
                  : "statements.list.emptyAll",
            )}
            description={t("statements.list.emptyHint")}
          />
        </Card>
      ) : (
        <StatementRows statements={statements} />
      )}
    </section>
  );
}
