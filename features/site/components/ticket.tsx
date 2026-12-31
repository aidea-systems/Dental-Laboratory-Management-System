import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

// What the website shows instead of a screenshot: one job as the application keeps it,
// with invented values (a number, a work type, stages, a LOT; never a patient). The
// words of the states are the application's own.

type StageState = "done" | "active" | "waiting";

const STAGES: {
  key: "preparation" | "design" | "making" | "finishing" | "control";
  state: StageState;
  day?: string;
}[] = [
  { key: "preparation", state: "done", day: t("site.ticket.preparationDay") },
  { key: "design", state: "done", day: t("site.ticket.designDay") },
  { key: "making", state: "active" },
  { key: "finishing", state: "waiting" },
  { key: "control", state: "waiting" },
];

const ordinal = (index: number) => String(index + 1).padStart(2, "0");

export function Ticket() {
  return (
    <figure aria-label={t("site.ticket.label")}>
      <div className="rounded-lg border border-slate-300 bg-white">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-600 tabular-nums">
              {t("site.ticket.number")}
            </p>
            <p className="mt-1 font-display text-2xl leading-tight font-medium text-slate-950">
              {t("site.ticket.work")}
            </p>
            <p className="mt-1 text-sm text-slate-600">{t("site.ticket.clinic")}</p>
          </div>
          <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 text-sm font-medium text-brand-900 ring-1 ring-brand-300 ring-inset">
            {t("site.ticket.status")}
          </span>
        </div>

        <dl className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-5 py-3 text-sm">
          <dt className="text-slate-600">{t("site.ticket.due")}</dt>
          <dd className="font-medium text-slate-900 tabular-nums">{t("site.ticket.dueDate")}</dd>
        </dl>

        <ol aria-label={t("site.ticket.stagesLabel")} className="divide-y divide-slate-200">
          {STAGES.map((stage, index) => (
            <li
              key={stage.key}
              className={cn(
                "flex items-baseline gap-3 py-3 pr-5 pl-4",
                // The stage in work is marked by its words, its weight and the bar, never
                // by colour alone.
                stage.state === "active"
                  ? "border-l-4 border-l-brand-700 bg-brand-50"
                  : "border-l-4 border-l-transparent",
              )}
            >
              <span className="w-6 shrink-0 text-sm text-slate-500 tabular-nums">
                {ordinal(index)}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1",
                  stage.state === "active" && "font-semibold text-slate-950",
                  stage.state === "done" && "text-slate-800",
                  stage.state === "waiting" && "text-slate-500",
                )}
              >
                {t(`site.ticket.stages.${stage.key}`)}
              </span>
              <span
                className={cn(
                  "shrink-0 text-right text-sm tabular-nums",
                  stage.state === "active" ? "font-semibold text-brand-900" : "text-slate-600",
                )}
              >
                {stage.state === "done"
                  ? t("site.ticket.doneOn", { day: stage.day ?? "" })
                  : stage.state === "active"
                    ? t("site.ticket.active")
                    : t("site.ticket.waiting")}
              </span>
            </li>
          ))}
        </ol>

        <dl className="border-t border-slate-200 px-5 py-4 text-sm">
          <dt className="text-slate-600">{t("site.ticket.material")}</dt>
          <dd className="mt-1 font-medium text-slate-900">{t("site.ticket.materialName")}</dd>
          <dd className="text-slate-600 tabular-nums">{t("site.ticket.lotLine")}</dd>
        </dl>
      </div>
      <figcaption className="mt-3 text-sm text-slate-500">{t("site.ticket.caption")}</figcaption>
    </figure>
  );
}
