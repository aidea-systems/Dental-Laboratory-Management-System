import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";
import {
  controlClasses,
  controlErrorClasses,
  fieldIds,
  FieldShell,
  type FieldProps,
} from "./field";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement>, FieldProps {
  /** Classes for the wrapper around label, control and messages. */
  wrapperClassName?: string;
}

/**
 * Text input with its label, help and error.
 * For amounts and quantities use `inputMode="decimal"` so phones show a comma key, and read
 * the value with `parseDecimal` from `@/lib/format`.
 */
export function Input({
  label,
  hint,
  error,
  optional,
  id: idProp,
  className,
  wrapperClassName,
  ...props
}: InputProps) {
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
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(controlClasses, error && controlErrorClasses, className)}
        {...props}
      />
    </FieldShell>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldProps {
  wrapperClassName?: string;
}

/** Multi-line text, used for notes and descriptions. */
export function Textarea({
  label,
  hint,
  error,
  optional,
  id: idProp,
  className,
  wrapperClassName,
  rows = 3,
  ...props
}: TextareaProps) {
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
      <textarea
        id={id}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(controlClasses, "py-3", error && controlErrorClasses, className)}
        {...props}
      />
    </FieldShell>
  );
}
