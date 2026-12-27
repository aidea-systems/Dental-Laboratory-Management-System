import { ChevronDown } from "lucide-react";
import { useId, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";
import {
  controlClasses,
  controlErrorClasses,
  fieldIds,
  FieldShell,
  type FieldProps,
} from "./field";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldProps {
  /** Shown as the first, unselectable choice, for example "Odaberite ordinaciju". */
  placeholder?: string;
  wrapperClassName?: string;
}

/**
 * The native <select>: on a phone it opens the system picker, which everyone already knows
 * how to use. Pass <option> elements as children.
 */
export function Select({
  label,
  hint,
  error,
  optional,
  placeholder,
  id: idProp,
  className,
  wrapperClassName,
  children,
  ...props
}: SelectProps) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  const { describedBy } = fieldIds(id, { hint, error });

  return (
    <FieldShell
      id={id}
      label={label}
      hint={hint}
      error={error}
      optional={optional}
      className={wrapperClassName}
    >
      <div className="relative">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            controlClasses,
            "appearance-none pr-11",
            error && controlErrorClasses,
            className,
          )}
          {...props}
        >
          {placeholder ? (
            <option value="" disabled>
              {placeholder}
            </option>
          ) : null}
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3.5 size-5 -translate-y-1/2 text-slate-500"
          aria-hidden="true"
        />
      </div>
    </FieldShell>
  );
}
