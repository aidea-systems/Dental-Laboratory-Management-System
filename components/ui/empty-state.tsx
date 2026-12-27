import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps {
  /** A lucide icon element, for example `<Inbox />`. */
  icon?: ReactNode;
  /** What is missing, for example "Nemate dodijeljenih poslova". */
  title?: string;
  /** What the user can do next, in one sentence. */
  description?: string;
  /** Usually one button. */
  action?: ReactNode;
  className?: string;
}

/** The empty state of a list or a page section (BUILD_PHASES 3.4). */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-4 py-12 text-center",
        className,
      )}
    >
      {icon ? (
        <div
          className="mb-2 flex size-14 items-center justify-center rounded-full bg-slate-100 text-slate-500 [&>svg]:size-7"
          aria-hidden="true"
        >
          {icon}
        </div>
      ) : null}
      <p className="text-lg font-semibold text-slate-900">{title ?? t("states.emptyTitle")}</p>
      {description ? <p className="max-w-sm text-slate-600">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
