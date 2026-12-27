"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, type SelectHTMLAttributes } from "react";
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
 *
 * In a form whose values must survive an error, pass `value` and `onChange` (keep the choice
 * in state): React resets a form after its action has run, and `defaultValue` is lost then.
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

  const selectRef = useRef<HTMLSelectElement>(null);
  const chosen = useRef(props.value);
  useLayoutEffect(() => {
    chosen.current = props.value;
  });

  // A form reset puts a <select> back to the choice it was first drawn with, whatever
  // `value` says, and React does not correct it because `value` itself has not changed.
  // The "reset" event comes just before the reset, so the choice is put back right after.
  useEffect(() => {
    const node = selectRef.current;
    const form = node?.form;
    if (!node || !form) return;
    const restore = () => {
      queueMicrotask(() => {
        const value = chosen.current;
        if (typeof value === "string" || typeof value === "number") node.value = String(value);
      });
    };
    form.addEventListener("reset", restore);
    return () => form.removeEventListener("reset", restore);
  }, []);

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
          ref={selectRef}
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
