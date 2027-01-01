import { Check } from "lucide-react";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { SIMPLE_STATUSES, type SimpleStatus } from "../status";
import { FinishWorkButton, StartWorkButton } from "./simple-work-buttons";

/**
 * The work on a job of a free laboratory, in place of the stages: the four statuses in
 * a row, the one the job is at said in a sentence, and the button that takes it to the
 * next. "Delivered" is marked on the delivery card, as in every laboratory.
 */
export function SimpleWork({
  jobId,
  status,
  canAct,
}: {
  jobId: string;
  /** Null while the job is in correction: the card of the correction says what to do. */
  status: SimpleStatus | null;
  canAct: boolean;
}) {
  const at = status === null ? -1 : SIMPLE_STATUSES.indexOf(status);

  return (
    <Card role="region" aria-label={t("simpleWork.title")}>
      <CardTitle>{t("simpleWork.title")}</CardTitle>
      <CardDescription className="mt-1">
        {status === null ? t("simpleWork.now.correction") : t(`simpleWork.now.${status}`)}
      </CardDescription>
      <ol className="mt-4 grid gap-2 sm:grid-cols-4">
        {SIMPLE_STATUSES.map((step, index) => {
          const passed = index < at;
          const current = index === at;
          return (
            <li
              key={step}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 font-medium",
                current
                  ? "border-brand-600 bg-brand-50 text-brand-900"
                  : passed
                    ? "border-slate-200 bg-slate-50 text-slate-700"
                    : "border-dashed border-slate-300 text-slate-500",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                  current
                    ? "bg-brand-700 text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-300",
                )}
              >
                {passed ? <Check className="size-4" /> : index + 1}
              </span>
              <span className="min-w-0 break-words">{t(`simpleWork.status.${step}`)}</span>
              {passed ? <span className="sr-only">{t("simpleWork.passed")}</span> : null}
              {current ? <span className="sr-only">{t("simpleWork.current")}</span> : null}
            </li>
          );
        })}
      </ol>
      {canAct && status === "accepted" ? (
        <div className="mt-4">
          <StartWorkButton jobId={jobId} />
        </div>
      ) : null}
      {canAct && status === "in_work" ? (
        <div className="mt-4">
          <FinishWorkButton jobId={jobId} />
        </div>
      ) : null}
    </Card>
  );
}
