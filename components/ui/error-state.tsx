import { RotateCw, TriangleAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { Button } from "./button";

export interface ErrorStateProps {
  /** What happened. Defaults to "Podaci se nisu učitali". */
  title?: string;
  /** What to do about it. Defaults to checking the connection and trying again. */
  description?: string;
  /** Shows a "Pokušaj ponovno" button when given. */
  onRetry?: () => void;
  className?: string;
}

/** The error state of a list or a page section (BUILD_PHASES 3.4). */
export function ErrorState({ title, description, onRetry, className }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-4 py-12 text-center",
        className,
      )}
    >
      <div
        className="mb-2 flex size-14 items-center justify-center rounded-full bg-red-50 text-red-700"
        aria-hidden="true"
      >
        <TriangleAlert className="size-7" />
      </div>
      <p className="text-lg font-semibold text-slate-900">{title ?? t("states.errorTitle")}</p>
      <p className="max-w-sm text-slate-600">{description ?? t("states.errorDescription")}</p>
      {onRetry ? (
        <Button
          variant="secondary"
          className="mt-4"
          onClick={onRetry}
          icon={<RotateCw className="size-5" aria-hidden="true" />}
        >
          {t("common.retry")}
        </Button>
      ) : null}
    </div>
  );
}
