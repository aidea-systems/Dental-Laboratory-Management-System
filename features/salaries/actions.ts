"use server";

import { isUuid } from "@/features/clinics/queries";
import type { ExportBook } from "@/features/export/xlsx";
import { toCents } from "@/features/finance/money";
import { requireRole } from "@/lib/auth/session";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { optionalNumberField, text } from "@/lib/validation/fields";
import { errorState, formValues, successState, type FormState } from "@/lib/validation/form-state";
import { yearResultBook } from "./book";
import { firstDay, isUsableMonth, isUsableYear } from "./months";
import { getSalaryMonth, getYearResult, getYearSalaries } from "./queries";
import {
  fieldName,
  MAX_AMOUNT_CENTS,
  MAX_MONTH_HOURS,
  type SalaryMonthData,
  type YearResultData,
} from "./schemas";

// Salaries and the monthly result (BUILD_PHASES Phase 14). Everything here is the owner's.
//
// The actions that begin with "open" are how a figure reaches the screen: the section is
// closed when its page loads, and its button calls one of them (BUILD_PHASES 3.4). The
// database checks the owner again for every call.

const NOTE_MAX = 500;

/** What is entered for a month, for the section "Plaće i radno vrijeme". */
export async function openSalaryMonthAction(month: string): Promise<FormState<SalaryMonthData>> {
  await requireRole("owner");
  if (!isUsableMonth(month, todayInZagreb())) return errorState(t("salaries.errors.monthInvalid"));
  try {
    return successState(undefined, await getSalaryMonth(month));
  } catch (error) {
    console.error(error);
    return errorState(t("salaries.section.loadFailed"));
  }
}

/**
 * What the owner changed in a month. Each employee who is sent has four fields,
 * `amount:{id}`, `hours:{id}`, `paid:{id}` and `note:{id}`; an empty field means "not
 * entered", and four empty fields remove the employee's record of that month. The form
 * sends only the employees whose fields were touched, and the database leaves everybody
 * else as they were.
 */
export async function saveSalaryMonthAction(
  month: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole("owner");
  const values = formValues(formData);
  if (!isUsableMonth(month, todayInZagreb())) {
    return errorState(t("salaries.errors.monthInvalid"), values);
  }

  const money = optionalNumberField({ maxDecimals: 2 });
  const hours = optionalNumberField({ maxDecimals: 1 });
  const problems: Record<string, string> = {};
  const rows: {
    employee_id: string;
    amount: string | null;
    working_hours: string | null;
    paid_out: string | null;
    note: string | null;
  }[] = [];

  /** An amount as its exact text, or null; a problem is written beside its field. */
  function amountOf(name: string): string | null {
    const parsed = money.safeParse(text(formData, name));
    if (!parsed.success) {
      problems[name] = parsed.error.issues[0]?.message ?? t("validation.number.invalid");
      return null;
    }
    if (parsed.data !== null && toCents(parsed.data) > MAX_AMOUNT_CENTS) {
      problems[name] = t("salaries.errors.amountTooLarge");
      return null;
    }
    return parsed.data;
  }

  for (const key of formData.keys()) {
    if (!key.startsWith("amount:")) continue;
    const employeeId = key.slice("amount:".length);
    if (!isUuid(employeeId)) return errorState(t("salaries.errors.rowsInvalid"), values);

    const hoursName = fieldName("hours", employeeId);
    const parsedHours = hours.safeParse(text(formData, hoursName));
    if (!parsedHours.success) {
      problems[hoursName] = parsedHours.error.issues[0]?.message ?? t("validation.number.invalid");
    } else if (parsedHours.data !== null && Number(parsedHours.data) > MAX_MONTH_HOURS) {
      problems[hoursName] = t("salaries.errors.hoursInvalid");
    }

    const noteName = fieldName("note", employeeId);
    const note = text(formData, noteName).trim();
    if (note.length > NOTE_MAX) problems[noteName] = t("validation.tooLong");

    rows.push({
      employee_id: employeeId,
      amount: amountOf(key),
      working_hours: parsedHours.success ? parsedHours.data : null,
      paid_out: amountOf(fieldName("paid", employeeId)),
      note: note === "" ? null : note,
    });
  }
  if (Object.keys(problems).length > 0) {
    return { status: "error", message: t("errors.formInvalid"), fieldErrors: problems, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_salary_month", {
    p_month: firstDay(month),
    p_rows: rows,
  });
  if (error) return errorState(databaseErrorMessage(error), values);

  return successState(data > 0 ? t("salaries.saved") : t("salaries.unchanged"));
}

/** The months of a year, for the section "Rezultat po mjesecima". */
export async function openYearResultAction(year: number): Promise<FormState<YearResultData>> {
  await requireRole("owner");
  const today = todayInZagreb();
  if (!isUsableYear(year, today)) return errorState(t("salaries.errors.yearInvalid"));
  try {
    return successState(undefined, await getYearResult(year, today));
  } catch (error) {
    console.error(error);
    return errorState(t("salaries.result.loadFailed"));
  }
}

/**
 * The rows of the Excel file of a year. The export is written to the audit log before
 * anything is handed over: which year and how many rows, never a figure.
 */
export async function exportYearResultAction(year: number): Promise<FormState<ExportBook>> {
  await requireRole("owner");
  const today = todayInZagreb();
  if (!isUsableYear(year, today)) return errorState(t("salaries.errors.yearInvalid"));
  try {
    const [result, salaries] = await Promise.all([
      getYearResult(year, today),
      getYearSalaries(year),
    ]);
    const supabase = await createClient();
    const { error } = await supabase.rpc("record_export", {
      p_kind: "monthly_result",
      p_details: { year, rows: result.months.length + salaries.length },
    });
    if (error) return errorState(t("salaries.result.export.failed"));
    return successState(undefined, yearResultBook({ result, salaries, today }));
  } catch (error) {
    console.error(error);
    return errorState(t("salaries.result.export.failed"));
  }
}
