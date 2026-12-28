import { Card, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { AssignmentItem } from "../queries";

function Line({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 text-slate-600">{`${label}:`}</dt>
      <dd className="min-w-0 break-words whitespace-pre-line text-slate-900">{children}</dd>
    </div>
  );
}

/**
 * "Povijest dodjela" (SRS 7.5: "The complete reassignment history must remain available"):
 * for every change of hands who made it, from whom the stage went, to whom, when and why.
 * Entries are never changed or removed; the newest is first.
 */
export function AssignmentHistory({ assignments }: { assignments: AssignmentItem[] }) {
  const unknown = t("production.assignments.unknown");

  return (
    <Card role="region" aria-label={t("production.assignments.title")}>
      <CardTitle>{t("production.assignments.title")}</CardTitle>
      {assignments.length === 0 ? (
        <p className="mt-4 text-slate-700">{t("production.assignments.empty")}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-4">
          {assignments.map((entry) => (
            <li key={entry.id} className="border-l-2 border-slate-200 pl-3">
              <p className="font-medium break-words text-slate-900">
                {`${t(`production.assignments.kind.${entry.kind}`)} · ${t(
                  "production.assignments.stage",
                  { stage: entry.stageName },
                )}`}
              </p>
              <dl className="mt-1 flex flex-col gap-0.5">
                <Line label={t("production.assignments.by")}>{entry.byName ?? unknown}</Line>
                {entry.fromName ? (
                  <Line label={t("production.assignments.from")}>{entry.fromName}</Line>
                ) : null}
                <Line label={t("production.assignments.to")}>
                  {entry.kind === "released"
                    ? t("production.assignments.nobody")
                    : (entry.toName ?? unknown)}
                </Line>
                <Line label={t("production.assignments.when")}>
                  {formatDateTime(entry.createdAt)}
                </Line>
                {entry.reason ? (
                  <Line label={t("production.assignments.reason")}>{entry.reason}</Line>
                ) : null}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
