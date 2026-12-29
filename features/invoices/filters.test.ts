import { describe, expect, it } from "vitest";
import {
  hasInvoiceFilters,
  invoiceListPath,
  monthOf,
  monthRange,
  NO_INVOICE_FILTERS,
  numberPattern,
  parseInvoiceFilters,
  readFilterDate,
  recentMonths,
} from "./filters";

const CLINIC = "11111111-2222-3333-4444-555555555555";

describe("the filters of the list of invoices", () => {
  it("reads nothing as no filter", () => {
    expect(parseInvoiceFilters({})).toEqual(NO_INVOICE_FILTERS);
    expect(hasInvoiceFilters(parseInvoiceFilters({}))).toBe(false);
  });

  it("reads the number, the clinic, the dates and the page", () => {
    expect(
      parseInvoiceFilters({
        broj: " 12/2026 ",
        ordinacija: CLINIC.toUpperCase(),
        od: "2026-12-01",
        do: "31.12.2026.",
        stranica: "3",
      }),
    ).toEqual({
      number: "12/2026",
      clinicId: CLINIC,
      from: "2026-12-01",
      to: "2026-12-31",
      overdue: false,
      page: 3,
    });
  });

  it("reads the word for overdue invoices and nothing else as that filter", () => {
    expect(parseInvoiceFilters({ stanje: "dospjeli" }).overdue).toBe(true);
    expect(parseInvoiceFilters({ stanje: "placeni" }).overdue).toBe(false);
    expect(hasInvoiceFilters(parseInvoiceFilters({ stanje: "dospjeli" }))).toBe(true);
    expect(invoiceListPath("/vlasnik/racuni", { overdue: true })).toBe(
      "/vlasnik/racuni?stanje=dospjeli",
    );
  });

  it("knows the first and the last day of a month", () => {
    expect(monthRange("2027-01")).toEqual({ from: "2027-01-01", to: "2027-01-31" });
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2027-13")).toBeNull();
    expect(monthRange("sijecanj")).toBeNull();
  });

  it("recognises two dates that are exactly a month", () => {
    expect(monthOf({ from: "2027-01-01", to: "2027-01-31" })).toBe("2027-01");
    expect(monthOf({ from: "2027-01-01", to: "2027-01-30" })).toBeNull();
    expect(monthOf({ from: "2027-01-02", to: "2027-01-31" })).toBeNull();
    expect(monthOf({ from: "2027-01-01", to: null })).toBeNull();
  });

  it("offers the last months, newest first, across the turn of a year", () => {
    expect(recentMonths("2027-02-14", 4)).toEqual(["2027-02", "2027-01", "2026-12", "2026-11"]);
  });

  it("ignores what it does not understand", () => {
    expect(
      parseInvoiceFilters({
        ordinacija: "nije-id",
        od: "2026-02-31",
        do: "sutra",
        stranica: "-2",
        nepoznato: "x",
      }),
    ).toEqual(NO_INVOICE_FILTERS);
    expect(parseInvoiceFilters({ broj: ["prvi", "drugi"] }).number).toBe("prvi");
    expect(parseInvoiceFilters({ stranica: "1.5" }).page).toBe(1);
  });

  it("cuts a number that is longer than a number can be", () => {
    expect(parseInvoiceFilters({ broj: "9".repeat(60) }).number).toHaveLength(40);
  });

  it("reads a date in both forms and refuses a day that does not exist", () => {
    expect(readFilterDate("2026-12-27")).toBe("2026-12-27");
    expect(readFilterDate("27.12.2026.")).toBe("2026-12-27");
    expect(readFilterDate("2026-13-01")).toBeNull();
    expect(readFilterDate("31.02.2026.")).toBeNull();
    expect(readFilterDate("")).toBeNull();
  });

  it("writes only what narrows the list into the address", () => {
    expect(invoiceListPath("/racunovodstvo")).toBe("/racunovodstvo");
    expect(invoiceListPath("/racunovodstvo", NO_INVOICE_FILTERS)).toBe("/racunovodstvo");
    expect(
      invoiceListPath("/vlasnik/racuni", {
        number: "12/2026",
        clinicId: CLINIC,
        from: "2026-12-01",
        to: "2026-12-31",
        page: 2,
      }),
    ).toBe(
      `/vlasnik/racuni?broj=12%2F2026&ordinacija=${CLINIC}&od=2026-12-01&do=2026-12-31&stranica=2`,
    );
  });

  it("gives back the filters it wrote", () => {
    const filters = {
      number: "R-7",
      clinicId: CLINIC,
      from: "2026-01-01",
      to: null,
      overdue: true,
      page: 4,
    };
    const address = invoiceListPath("/racunovodstvo", filters);
    const params = Object.fromEntries(new URLSearchParams(address.split("?")[1]));
    expect(parseInvoiceFilters(params)).toEqual(filters);
  });

  it("takes the wildcards a person typed literally", () => {
    expect(numberPattern(" 12/2026 ")).toBe("%12/2026%");
    expect(numberPattern("100%")).toBe("%100\\%%");
    expect(numberPattern("a_b")).toBe("%a\\_b%");
    expect(numberPattern("a*b\\c")).toBe("%ab\\\\c%");
  });
});
