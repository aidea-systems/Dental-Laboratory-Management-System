"use client";

import { CalendarDays } from "lucide-react";
import { useId, useRef, useState } from "react";
import { formatDate, parseDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import {
  controlClasses,
  controlErrorClasses,
  fieldIds,
  FieldShell,
  type FieldProps,
} from "./field";

export interface DateInputProps extends FieldProps {
  name: string;
  /** What the field starts with: a database date (`2026-12-27`) or text typed earlier. */
  defaultValue?: string | null;
  /** Told the text of the field whenever it changes, for a form that keeps a draft. */
  onTextChange?: (text: string) => void;
  disabled?: boolean;
  wrapperClassName?: string;
}

const DATABASE_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A database date is shown as `27.12.2026.`; anything else stays as it was typed. */
function asTyped(value: string | null | undefined): string {
  if (!value) return "";
  return DATABASE_DATE.test(value) ? formatDate(value) : value;
}

/**
 * A date written the Croatian way, `27.12.2026.`, with a button that opens the device's
 * calendar for those who would rather pick a day.
 *
 * The browser's own date field is not used for the text: it writes the date in the
 * browser's language, so the same deadline would read `02/01/2027` in one browser and
 * `01.02.2027.` in another. The form sends what is typed; the server reads it with
 * `optionalDateField`.
 */
export function DateInput({
  label,
  hint,
  error,
  optional,
  name,
  defaultValue,
  onTextChange,
  disabled,
  wrapperClassName,
}: DateInputProps) {
  const id = useId();
  const { describedBy } = fieldIds(id, { hint, error });
  const [text, setTextState] = useState(() => asTyped(defaultValue));
  const setText = (value: string) => {
    setTextState(value);
    onTextChange?.(value);
  };
  const calendar = useRef<HTMLInputElement>(null);
  const parsed = parseDate(text);

  function openCalendar() {
    const node = calendar.current;
    if (!node) return;
    try {
      node.showPicker();
    } catch {
      // An older browser: focusing a date field opens its calendar on a phone, and the
      // date can always be typed.
      node.focus();
    }
  }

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
        <input
          id={id}
          name={name}
          type="text"
          autoComplete="off"
          placeholder={t("common.datePlaceholder")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          // `1.2.2027` becomes `01.02.2027.` on leaving the field: a sign it was understood.
          onBlur={() => {
            if (parsed.ok) setText(formatDate(parsed.value));
          }}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(controlClasses, "pr-14", error && controlErrorClasses)}
        />
        {/* Only the calendar of this field is used. It has no name, so it is not sent. */}
        <input
          ref={calendar}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          value={parsed.ok ? parsed.value : ""}
          onChange={(event) => setText(event.target.value ? formatDate(event.target.value) : "")}
          className="pointer-events-none absolute right-0 bottom-0 size-12 opacity-0"
        />
        <button
          type="button"
          onClick={openCalendar}
          disabled={disabled}
          aria-label={t("common.openCalendar", { label })}
          className="absolute top-0 right-0 flex size-12 items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:text-slate-400"
        >
          <CalendarDays aria-hidden="true" className="size-5" />
        </button>
      </div>
    </FieldShell>
  );
}
