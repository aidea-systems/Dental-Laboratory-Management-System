"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { EMPTY_KIND_ROW, KINDS_FIELD, MAX_JOB_KINDS, type KindRow } from "../job-kinds";

/**
 * The kinds of work of a job: one row per kind with its quantity, and a button for
 * another one (the owner, 2027-01-02: one patient can need several). A job has one row
 * from the start, so a job of one kind is filled in as it always was.
 *
 * The rows are sent as one hidden field. Whoever uses this keeps the value: a form is
 * reset after its action, and a list kept here would be lost with it.
 */
export function WorkTypesField({
  value,
  onChange,
  options,
  error,
  placeholder,
}: {
  value: KindRow[];
  onChange: (value: KindRow[]) => void;
  /** The kinds that can be chosen. A kind the job already has is among them. */
  options: { id: string; name: string }[];
  error?: string;
  placeholder?: string;
}) {
  const setRow = (index: number, row: KindRow) =>
    onChange(value.map((current, position) => (position === index ? row : current)));
  const several = value.length > 1;
  // Nothing more to add once every kind is on the list.
  const canAdd = value.length < Math.min(MAX_JOB_KINDS, options.length);

  return (
    <fieldset className="flex flex-col gap-3 sm:col-span-2">
      <legend className="mb-2 text-sm font-medium text-slate-800">{t("jobs.kinds.title")}</legend>
      <input type="hidden" name={KINDS_FIELD} value={JSON.stringify(value)} />

      {value.map((row, index) => {
        const number = index + 1;
        // A kind is on a job once: what another row has is not offered here.
        const taken = new Set(
          value.filter((_, position) => position !== index).map((other) => other.workTypeId),
        );
        return (
          <div
            key={index}
            role="group"
            aria-label={t("jobs.kinds.row", { number })}
            className="grid gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end"
          >
            <Select
              label={t("jobs.fields.workType")}
              placeholder={placeholder ?? t("jobs.form.selectWorkType")}
              value={row.workTypeId}
              onChange={(event) => setRow(index, { ...row, workTypeId: event.target.value })}
            >
              {options
                .filter((option) => !taken.has(option.id))
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
            </Select>
            <Input
              label={t("jobs.kinds.quantity")}
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={row.quantity}
              onChange={(event) => setRow(index, { ...row, quantity: event.target.value })}
            />
            {several ? (
              <Button
                variant="ghost"
                icon={<Trash2 aria-hidden="true" className="size-5" />}
                onClick={() => onChange(value.filter((_, position) => position !== index))}
              >
                {t("jobs.kinds.remove")}
                <span className="sr-only">{` ${t("jobs.kinds.row", { number })}`}</span>
              </Button>
            ) : null}
          </div>
        );
      })}

      {error ? <p className="text-sm font-medium text-red-700">{error}</p> : null}

      {canAdd ? (
        <div>
          <Button
            variant="secondary"
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={() => onChange([...value, EMPTY_KIND_ROW])}
          >
            {t("jobs.kinds.add")}
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}
