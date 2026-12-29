"use client";

import { Download } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { saveWorkbook } from "@/features/export/download";
import { FiguresError, FiguresToggle } from "@/features/finance/components/parts";
import { useFigures } from "@/features/finance/components/use-figures";
import { EMPTY_VALUE, formatDecimal, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { exportYearResultAction, openYearResultAction } from "../actions";
import { monthWord } from "../months";
import {
  monthResult,
  yearResult,
  type Basis,
  type MonthResult,
  type YearResultData,
} from "../schemas";

const BASES: Basis[] = ["invoiced", "collected"];

/** "12,5 %", or "–" for a month without revenue (BUILD_PHASES Phase 14). */
function marginText(margin: number | null): string {
  if (margin === null) return EMPTY_VALUE;
  return t("salaries.result.percent", {
    value: formatDecimal(margin, { minDecimals: 1, maxDecimals: 1 }),
  });
}

/** What is missing from a row, in words: a status is never colour alone. */
function Missing({ row, year = false }: { row: MonthResult; year?: boolean }) {
  if (!row.incomplete) return null;
  return (
    <span className="mt-1 block text-sm font-normal text-slate-700">
      <Badge tone="warning">{t("salaries.result.incomplete.badge")}</Badge>{" "}
      {year
        ? t("salaries.result.incomplete.year")
        : [
            row.materialsIncomplete ? t("salaries.result.incomplete.materials") : null,
            row.salariesMissing ? t("salaries.result.incomplete.salaries") : null,
          ]
            .filter(Boolean)
            .join(" ")}
    </span>
  );
}

interface Line {
  key: string;
  name: string;
  row: MonthResult;
  isYear: boolean;
}

function cells(line: Line, revenueLabel: string): { label: string; value: ReactNode }[] {
  const { row } = line;
  return [
    { label: revenueLabel, value: formatMoney(row.revenue) },
    { label: t("salaries.result.columns.materials"), value: formatMoney(row.materials) },
    {
      label: t("salaries.result.columns.salaries"),
      // A month without salaries shows none, never zero (D24).
      value: row.salariesMissing ? EMPTY_VALUE : formatMoney(row.salaries),
    },
    { label: t("salaries.result.columns.external"), value: formatMoney(row.externalCosts) },
    {
      label: t("salaries.result.columns.result"),
      value: (
        <span className={cn("font-semibold", row.result < 0 ? "text-red-800" : "text-slate-900")}>
          {formatMoney(row.result)}
        </span>
      ),
    },
    { label: t("salaries.result.columns.margin"), value: marginText(row.margin) },
  ];
}

function ResultTable({ lines, revenueLabel }: { lines: Line[]; revenueLabel: string }) {
  const months = lines.filter((line) => !line.isYear);
  const total = lines.find((line) => line.isYear);
  const head = "px-3 py-2 text-right text-sm font-semibold text-slate-700";
  const cell = "px-3 py-3 text-right whitespace-nowrap text-slate-900";

  return (
    <>
      {/* A phone: each month is a card. */}
      <ul className="mt-4 flex flex-col gap-3 lg:hidden">
        {lines.map((line) => (
          <li
            key={line.key}
            className={cn(
              "rounded-2xl border p-4",
              line.isYear ? "border-slate-400 bg-slate-50" : "border-slate-200",
            )}
          >
            <p className="text-lg font-semibold text-slate-900">{line.name}</p>
            <Missing row={line.row} year={line.isYear} />
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
              {cells(line, revenueLabel).map((entry) => (
                <div key={entry.label}>
                  <dt className="text-sm text-slate-700">{entry.label}</dt>
                  <dd className="text-slate-900">{entry.value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>

      {/* A wide screen: one table. */}
      <div className="relative mt-4 hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-slate-300">
              <th scope="col" className={cn(head, "text-left")}>
                {t("salaries.result.columns.month")}
              </th>
              <th scope="col" className={head}>
                {revenueLabel}
              </th>
              <th scope="col" className={head}>
                {t("salaries.result.columns.materials")}
              </th>
              <th scope="col" className={head}>
                {t("salaries.result.columns.salaries")}
              </th>
              <th scope="col" className={head}>
                {t("salaries.result.columns.external")}
              </th>
              <th scope="col" className={head}>
                {t("salaries.result.columns.result")}
              </th>
              <th scope="col" className={head}>
                {t("salaries.result.columns.margin")}
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((line) => (
              <tr key={line.key} className="border-b border-slate-200">
                <th scope="row" className="px-3 py-3 text-left font-semibold text-slate-900">
                  {line.name}
                  <Missing row={line.row} />
                </th>
                {cells(line, revenueLabel).map((entry) => (
                  <td key={entry.label} className={cell}>
                    {entry.value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {total ? (
            <tfoot>
              <tr className="border-t-2 border-slate-400 bg-slate-50">
                <th scope="row" className="px-3 py-3 text-left font-semibold text-slate-900">
                  {total.name}
                  <Missing row={total.row} year />
                </th>
                {cells(total, revenueLabel).map((entry) => (
                  <td key={entry.label} className={cn(cell, "font-semibold")}>
                    {entry.value}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </>
  );
}

function Results({ data }: { data: YearResultData }) {
  // SRS 20.4: invoiced revenue and collected payments are two views, never added up.
  const [basis, setBasis] = useState<Basis>("invoiced");
  const [exporting, startExport] = useTransition();
  const [exportNote, setExportNote] = useState<{ ok: boolean; text: string } | null>(null);

  const lines: Line[] = [
    ...data.months.map((month) => ({
      key: month.month,
      name: monthWord(month.month),
      row: monthResult(month, basis),
      isYear: false,
    })),
    {
      key: "year",
      name: t("salaries.result.total", { year: data.year }),
      row: yearResult(data.months, basis),
      isYear: true,
    },
  ];

  function exportYear() {
    startExport(async () => {
      const result = await exportYearResultAction(data.year);
      if (result.status !== "success" || !result.data) {
        setExportNote({ ok: false, text: result.message ?? t("salaries.result.export.failed") });
        return;
      }
      const file = saveWorkbook(result.data);
      setExportNote({ ok: true, text: t("salaries.result.export.done", { file }) });
    });
  }

  return (
    <div className="mt-4">
      <fieldset>
        <legend className="mb-2 font-medium text-slate-900">
          {t("salaries.result.basis.legend")}
        </legend>
        <div className="flex flex-wrap gap-3">
          {BASES.map((value) => (
            <label
              key={value}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4",
                basis === value
                  ? "border-brand-700 bg-brand-50 font-semibold text-brand-900"
                  : "border-slate-300 bg-white text-slate-900",
              )}
            >
              <input
                type="radio"
                name="basis"
                value={value}
                checked={basis === value}
                onChange={() => setBasis(value)}
                className="size-5 shrink-0 accent-brand-700"
              />
              {t(`salaries.result.basis.${value}`)}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">
          {t(
            basis === "invoiced"
              ? "salaries.result.basis.invoicedHint"
              : "salaries.result.basis.collectedHint",
          )}
        </p>
      </fieldset>

      <ResultTable lines={lines} revenueLabel={t(`salaries.result.basis.${basis}`)} />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="secondary" loading={exporting} onClick={exportYear}>
          <Download aria-hidden="true" className="size-5" />
          {t("salaries.result.export.download")}
        </Button>
        {exportNote ? (
          <p
            role={exportNote.ok ? "status" : "alert"}
            className={cn("font-medium", exportNote.ok ? "text-slate-900" : "text-red-800")}
          >
            {exportNote.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The simplified result of each month of a year (SRS 20.4): revenue, the cost of
 * materials, salaries, external costs, the result and the margin. Closed until the owner
 * opens it (BUILD_PHASES 3.4). An internal estimate: the page says so above it.
 */
export function YearResult({ year }: { year: number }) {
  const figures = useFigures(() => openYearResultAction(year), t("salaries.result.loadFailed"));

  return (
    <Card role="region" aria-label={t("salaries.result.section")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("salaries.result.section")}</CardTitle>
        <FiguresToggle
          isOpen={figures.data !== null}
          pending={figures.pending}
          onOpen={figures.open}
          onClose={figures.close}
          showLabel={t("salaries.result.show")}
        />
      </div>
      <CardDescription className="mt-1">
        {figures.data ? t("finance.autoClose") : t("salaries.result.closedHint")}
      </CardDescription>
      <FiguresError message={figures.error} />
      {figures.data ? <Results data={figures.data} /> : null}
    </Card>
  );
}
