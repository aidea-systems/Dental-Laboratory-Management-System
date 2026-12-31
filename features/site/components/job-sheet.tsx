import { Check, Circle, CircleDot } from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

// What the website shows in place of a screenshot: one job as the application keeps it,
// with invented values (a number, a work type, stages, a LOT; no patient). The words of
// the states are the application's own.

type StageState = "done" | "active" | "waiting";

const STAGES: {
  key: "preparation" | "design" | "making" | "finishing" | "control";
  state: StageState;
  day?: string;
}[] = [
  { key: "preparation", state: "done", day: t("site.job.preparationDay") },
  { key: "design", state: "done", day: t("site.job.designDay") },
  { key: "making", state: "active" },
  { key: "finishing", state: "waiting" },
  { key: "control", state: "waiting" },
];

const MARK = { done: Check, active: CircleDot, waiting: Circle } as const;

export function JobSheet({ className }: { className?: string }) {
  return (
    <figure
      aria-label={t("site.job.label")}
      className={cn(
        "rounded-md bg-white text-site-ink shadow-[0_32px_70px_-26px_rgb(2_20_19/0.65)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 p-5 sm:p-6">
        <div className="min-w-0">
          <p className="text-sm font-medium text-site-muted tabular-nums">{t("site.job.number")}</p>
          <p className="mt-1 text-xl leading-tight font-semibold">{t("site.job.work")}</p>
          <p className="mt-1 text-[0.9375rem] text-site-body">{t("site.job.clinic")}</p>
        </div>
        <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-semibold text-brand-900 ring-1 ring-brand-200 ring-inset">
          {t("site.job.status")}
        </span>
      </div>

      <dl className="flex items-baseline justify-between gap-3 border-y border-site-line px-5 py-3 text-[0.9375rem] sm:px-6">
        <dt className="text-site-body">{t("site.job.due")}</dt>
        <dd className="font-semibold tabular-nums">{t("site.job.dueDate")}</dd>
      </dl>

      <ol aria-label={t("site.job.stagesLabel")} className="py-1.5">
        {STAGES.map((stage) => {
          const Mark = MARK[stage.state];
          return (
            <li
              key={stage.key}
              className={cn(
                "flex items-center gap-3 px-5 py-2.5 sm:px-6",
                // The stage in work is told by its words, its weight and its ground,
                // never by colour alone.
                stage.state === "active" && "bg-brand-50",
              )}
            >
              <Mark
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0",
                  stage.state === "waiting" ? "text-site-line" : "text-brand-700",
                )}
              />
              <span
                className={cn(
                  "min-w-0 flex-1",
                  stage.state === "active" && "font-semibold",
                  stage.state === "waiting" && "text-site-muted",
                )}
              >
                {t(`site.job.stages.${stage.key}`)}
              </span>
              <span
                className={cn(
                  "shrink-0 text-right text-sm tabular-nums",
                  stage.state === "active" ? "font-semibold text-brand-900" : "text-site-muted",
                )}
              >
                {stage.state === "done"
                  ? t("site.job.doneOn", { day: stage.day ?? "" })
                  : stage.state === "active"
                    ? t("site.job.active")
                    : t("site.job.waiting")}
              </span>
            </li>
          );
        })}
      </ol>

      <dl className="border-t border-site-line px-5 py-4 text-[0.9375rem] sm:px-6">
        <dt className="text-site-body">{t("site.job.material")}</dt>
        <dd className="mt-0.5 font-semibold">{t("site.job.materialName")}</dd>
        <dd className="text-site-body tabular-nums">{t("site.job.lotLine")}</dd>
      </dl>

      <figcaption className="border-t border-site-line px-5 py-3 text-sm text-site-muted sm:px-6">
        {t("site.job.caption")}
      </figcaption>
    </figure>
  );
}
