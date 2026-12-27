import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

/** Shared look for text inputs, textareas and selects. 16 px text stops iOS zooming in. */
export const controlClasses =
  "block w-full min-h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base " +
  "text-slate-900 placeholder:text-slate-400 focus-visible:border-brand-700 " +
  "focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-700 " +
  "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";

export const controlErrorClasses =
  "border-red-600 focus-visible:border-red-700 focus-visible:outline-red-700";

export interface FieldProps {
  /** Every control has a visible label. Placeholders are not labels. */
  label: string;
  /** Short help shown under the label. */
  hint?: string;
  /** What is wrong and what to do about it, in plain Croatian. */
  error?: string;
  /** Adds "(neobavezno)" after the label. */
  optional?: boolean;
}

export function fieldIds(id: string, { hint, error }: Pick<FieldProps, "hint" | "error">) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return { hintId, errorId, describedBy };
}

interface FieldShellProps extends FieldProps {
  id: string;
  className?: string;
  children: ReactNode;
}

/** Label, help text and error message around a single form control. */
export function FieldShell({
  id,
  label,
  hint,
  error,
  optional,
  className,
  children,
}: FieldShellProps) {
  const { hintId, errorId } = fieldIds(id, { hint, error });

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {label}
        {/* A real space, not a margin: a screen reader reads the label as one piece of text. */}
        {optional ? " " : null}
        {optional ? (
          <span className="font-normal text-slate-500">{t("common.optional")}</span>
        ) : null}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        // The icon means the error is never shown by colour alone.
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
