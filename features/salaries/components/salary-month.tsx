"use client";

import { useActionState, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  Figure,
  Figures,
  FiguresError,
  FiguresToggle,
  moneyInput,
} from "@/features/finance/components/parts";
import { useFigures } from "@/features/finance/components/use-figures";
import { formatMoney, formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { openSalaryMonthAction, saveSalaryMonthAction } from "../actions";
import { shiftMonth } from "../months";
import { fieldName, salaryTotals, type SalaryMonthData, type SalaryRow } from "../schemas";

/** Hours as a person would type them: `167,5`. Empty for "not entered". */
function hoursInput(value: number | null): string {
  return value === null ? "" : String(value).replace(".", ",");
}

/** What the fields hold when the month is opened: what is entered, as it would be typed. */
function typedValues(rows: SalaryRow[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of rows) {
    values[fieldName("amount", row.employeeId)] = moneyInput(row.amount);
    values[fieldName("hours", row.employeeId)] = hoursInput(row.hours);
    values[fieldName("paid", row.employeeId)] = moneyInput(row.paidOut);
    values[fieldName("note", row.employeeId)] = row.note ?? "";
  }
  return values;
}

function SalaryForm({ data, onSaved }: { data: SalaryMonthData; onSaved: () => void }) {
  const toast = useToast();
  // The fields are kept here: "Prepiši iz prošlog mjeseca" fills them, and React empties
  // a form after its action unless somebody holds the values.
  // `saved` is what the database holds, as it was typed: a field that differs from it
  // has been touched. The form is never built again while it is open, so nothing typed
  // while a save is on its way is lost.
  const [saved, setSaved] = useState(() => typedValues(data.rows));
  const [values, setValues] = useState(saved);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [copying, startCopy] = useTransition();
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await saveSalaryMonthAction(data.month, previous, formData);
      if (result.status === "success") {
        if (result.message) toast.success(result.message);
        // What was sent is now what is saved.
        const sent: Record<string, string> = {};
        for (const [name, value] of formData.entries()) {
          if (typeof value === "string") sent[name] = value;
        }
        setSaved((current) => ({ ...current, ...sent }));
        setCopyNote(null);
        onSaved();
      }
      return result;
    },
    idleState,
  );

  function set(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  /** The salary and the hours of last month go into the fields that are still empty. */
  function copyLastMonth() {
    startCopy(async () => {
      const result = await openSalaryMonthAction(shiftMonth(data.month, -1));
      if (result.status !== "success" || !result.data) {
        setCopyNote(result.message ?? t("salaries.copyFailed"));
        return;
      }
      const last = typedValues(result.data.rows);
      const shown = new Set(data.rows.map((row) => row.employeeId));
      let filled = 0;
      const next = { ...values };
      for (const row of result.data.rows) {
        if (!shown.has(row.employeeId)) continue;
        for (const field of ["amount", "hours"] as const) {
          const name = fieldName(field, row.employeeId);
          if ((next[name] ?? "").trim() === "" && last[name]) {
            next[name] = last[name];
            filled += 1;
          }
        }
      }
      setValues(next);
      setCopyNote(filled > 0 ? t("salaries.copied") : t("salaries.copyNothing"));
    });
  }

  if (data.rows.length === 0) {
    return <p className="mt-4 text-slate-700">{t("salaries.empty")}</p>;
  }

  const totals = salaryTotals(data.rows);

  return (
    <>
      <form action={formAction} noValidate className="mt-4 flex flex-col gap-4">
        <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
        {data.rows.map((row) => {
          const amount = fieldName("amount", row.employeeId);
          const hours = fieldName("hours", row.employeeId);
          const paid = fieldName("paid", row.employeeId);
          const note = fieldName("note", row.employeeId);
          // Only an employee whose fields were touched is sent: what somebody else
          // entered in the meantime (a second window) is not written over with what this
          // window read when it opened. A field without a name is not part of the form.
          const changed = [amount, hours, paid, note].some(
            (name) => (values[name] ?? "") !== (saved[name] ?? ""),
          );
          const sent = (name: string) => (changed ? name : undefined);
          return (
            <fieldset key={row.employeeId} className="rounded-2xl border border-slate-200 p-4">
              <legend className="flex flex-wrap items-center gap-2 px-1 text-lg font-semibold text-slate-900">
                {row.name}
                {row.isActive ? null : <Badge tone="neutral">{t("salaries.inactive")}</Badge>}
              </legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label={t("salaries.fields.amount")}
                  name={sent(amount)}
                  optional
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={20}
                  value={values[amount] ?? ""}
                  onChange={(event) => set(amount, event.target.value)}
                  error={state.fieldErrors?.[amount]}
                />
                <Input
                  label={t("salaries.fields.hours")}
                  name={sent(hours)}
                  optional
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={8}
                  value={values[hours] ?? ""}
                  onChange={(event) => set(hours, event.target.value)}
                  error={state.fieldErrors?.[hours]}
                />
                <Input
                  label={t("salaries.fields.paidOut")}
                  name={sent(paid)}
                  optional
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={20}
                  value={values[paid] ?? ""}
                  onChange={(event) => set(paid, event.target.value)}
                  error={state.fieldErrors?.[paid]}
                />
              </div>
              <Input
                wrapperClassName="mt-4"
                label={t("salaries.fields.note")}
                name={sent(note)}
                optional
                autoComplete="off"
                maxLength={500}
                value={values[note] ?? ""}
                onChange={(event) => set(note, event.target.value)}
                error={state.fieldErrors?.[note]}
              />
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-center gap-3">
          <Button key="save" type="submit" loading={pending}>
            {t("salaries.submit")}
          </Button>
          <Button key="copy" variant="secondary" loading={copying} onClick={copyLastMonth}>
            {t("salaries.copy")}
          </Button>
        </div>
        <p className="text-sm text-slate-600">{t("salaries.copyHint")}</p>
        {copyNote ? (
          <p role="status" className="font-medium text-slate-900">
            {copyNote}
          </p>
        ) : null}
      </form>

      <section aria-label={t("salaries.totals.title")} className="mt-6">
        <h3 className="mb-2 text-lg font-semibold text-slate-900">{t("salaries.totals.title")}</h3>
        <Figures>
          <Figure label={t("salaries.totals.amount")} value={formatMoney(totals.amount)} />
          <Figure
            label={t("salaries.totals.hours")}
            value={formatQuantity(totals.hours, t("salaries.totals.hoursUnit"))}
          />
          <Figure label={t("salaries.totals.paidOut")} value={formatMoney(totals.paidOut)} />
        </Figures>
      </section>
    </>
  );
}

/**
 * What the owner enters about each employee for one month (SRS 20.1, and the owner's
 * instruction of 2026-12-28): the salary, the working time and what was paid out. They
 * are figures like any other, so the section is closed until the owner opens it
 * (BUILD_PHASES 3.4). Nothing here is calculated from what an employee did.
 */
export function SalaryMonth({ month }: { month: string }) {
  const figures = useFigures(() => openSalaryMonthAction(month), t("salaries.section.loadFailed"));

  return (
    <Card role="region" aria-label={t("salaries.section.title")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("salaries.section.title")}</CardTitle>
        <FiguresToggle
          isOpen={figures.data !== null}
          pending={figures.pending}
          onOpen={figures.open}
          onClose={figures.close}
          showLabel={t("salaries.section.show")}
        />
      </div>
      <CardDescription className="mt-1">
        {figures.data ? t("finance.autoClose") : t("salaries.section.closedHint")}
      </CardDescription>
      <FiguresError message={figures.error} />
      {figures.data ? <SalaryForm data={figures.data} onSaved={figures.reload} /> : null}
    </Card>
  );
}
