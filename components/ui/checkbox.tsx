import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Every control has a visible label. */
  label: string;
  /** Short help shown under the label. */
  hint?: string;
}

/**
 * One yes-or-no choice. The whole row is the touch target (48 px or more). A form receives
 * `on` under `name` when it is ticked, and nothing when it is not. A screen reader says
 * the label as the name and the hint as the description.
 */
export function Checkbox({ label, hint, className, ...props }: CheckboxProps) {
  const id = useId();
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900",
        "has-checked:border-brand-700 has-checked:bg-brand-50 has-disabled:cursor-not-allowed has-disabled:bg-slate-100 has-disabled:text-slate-500",
        className,
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-brand-700"
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
      />
      <span className="flex min-w-0 flex-col">
        <span id={`${id}-label`} className="break-words">
          {label}
        </span>
        {hint ? (
          <span id={`${id}-hint`} className="text-sm text-slate-600">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}
