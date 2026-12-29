import { createClient } from "@/lib/supabase/server";
import { firstDay, monthOfDay, monthsOfYear } from "./months";
import type { MonthFigures, SalaryExportRow, SalaryMonthData, YearResultData } from "./schemas";

// Read by the owner's own session. The database refuses everybody else (the functions
// check the owner; the table has a policy for the owner alone).

/** "Zaposlenici": every employee of the laboratory with what is entered for the month. */
export async function getSalaryMonth(month: string): Promise<SalaryMonthData> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salary_month", { p_month: firstDay(month) });
  if (error) throw new Error("Could not read the salaries of the month");
  return {
    month,
    rows: data.map((row) => ({
      employeeId: row.employee_id,
      name: row.full_name,
      isActive: row.is_active,
      amount: row.amount,
      hours: row.working_hours,
      paidOut: row.paid_out,
      note: row.note,
    })),
  };
}

/** The months of a year that have begun, each with what it earned and cost. */
export async function getYearResult(year: number, today: string): Promise<YearResultData> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("monthly_results", { p_year: year });
  if (error) throw new Error("Could not read the monthly results");
  const begun = new Set(monthsOfYear(year, today));
  return {
    year,
    months: data
      .map((row): MonthFigures => ({
        month: monthOfDay(row.month),
        invoiced: row.invoiced,
        collected: row.collected,
        materials: row.materials,
        materialsIncomplete: row.materials_incomplete,
        salaries: row.salaries,
        paidOut: row.paid_out,
        externalCosts: row.external_costs,
      }))
      .filter((row) => begun.has(row.month)),
  };
}

/** Every record of a year with the employee's name, for the export. */
export async function getYearSalaries(year: number): Promise<SalaryExportRow[]> {
  const supabase = await createClient();
  const records = await supabase
    .from("salary_records")
    .select("employee_id, month, amount, working_hours, paid_out, note")
    .gte("month", `${year}-01-01`)
    .lte("month", `${year}-12-01`)
    .order("month");
  if (records.error) throw new Error("Could not read the salaries of the year");
  if (records.data.length === 0) return [];

  const ids = [...new Set(records.data.map((row) => row.employee_id))];
  const people = await supabase.from("profiles").select("id, full_name").in("id", ids);
  if (people.error) throw new Error("Could not read the names of the employees");
  const nameOf = new Map(people.data.map((person) => [person.id, person.full_name]));

  return records.data
    .map((row) => ({
      month: monthOfDay(row.month),
      name: nameOf.get(row.employee_id) ?? "",
      amount: row.amount,
      hours: row.working_hours,
      paidOut: row.paid_out,
      note: row.note,
    }))
    .sort((a, b) => a.month.localeCompare(b.month) || a.name.localeCompare(b.name, "hr"));
}
