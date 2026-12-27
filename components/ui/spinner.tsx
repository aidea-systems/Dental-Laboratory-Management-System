import { LoaderCircle } from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

/** A small spinner with a label for screen readers. */
export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex">
      <LoaderCircle
        className={cn("size-6 animate-spin text-brand-700", className)}
        aria-hidden="true"
      />
      <span className="sr-only">{label ?? t("common.loading")}</span>
    </span>
  );
}

/** The loading state of a list or a page section (BUILD_PHASES 3.4). */
export function LoadingState({ className, label }: { className?: string; label?: string }) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-4 py-12 text-slate-600",
        className,
      )}
    >
      <LoaderCircle className="size-8 animate-spin text-brand-700" aria-hidden="true" />
      <p>{label ?? t("common.loading")}</p>
    </div>
  );
}
