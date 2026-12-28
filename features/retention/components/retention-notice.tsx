import { Hourglass } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { t, tPlural } from "@/lib/i18n";
import type { RetentionState } from "../schemas";

const RETENTION_PATH: Route = "/vlasnik/postavke/cuvanje-podataka";

/**
 * The notice on the owner's first page (BUILD_PHASES Phase 10: "notice before expiry"):
 * how many jobs have passed a retention period and how many will within thirty days.
 * Nothing while no job waits, which is always the case until a period is entered.
 */
export function RetentionNotice({ states }: { states: RetentionState[] }) {
  // A job counts once per category it still holds data of: these are things to do.
  const expired = states.reduce((sum, state) => sum + state.expired, 0);
  const soon = states.reduce((sum, state) => sum + state.soon, 0);
  if (expired === 0 && soon === 0) return null;

  return (
    <section
      aria-label={t("retention.notice.title")}
      className="flex gap-3 rounded-2xl border border-amber-400 bg-amber-50 p-4 text-amber-950"
    >
      <Hourglass aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{t("retention.notice.title")}</p>
        {expired > 0 ? (
          <p className="text-sm">{tPlural("retention.notice.expired", expired)}</p>
        ) : null}
        {soon > 0 ? <p className="text-sm">{tPlural("retention.notice.soon", soon)}</p> : null}
        <Link
          href={RETENTION_PATH}
          className="mt-2 inline-flex min-h-12 items-center font-medium underline underline-offset-2"
        >
          {t("retention.notice.link")}
        </Link>
      </div>
    </section>
  );
}
