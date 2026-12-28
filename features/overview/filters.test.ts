import { describe, expect, it } from "vitest";
import {
  MAX_QUERY_LENGTH,
  NO_FILTERS,
  PAGE_SIZE,
  isFiltered,
  jobFiltersQuery,
  jobListPath,
  nextSort,
  pageCount,
  parseJobFilters,
  scopeOf,
  statusesOf,
  type JobFilters,
} from "./filters";

const CLINIC = "11111111-2222-3333-4444-555555555555";
const PERSON = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("parseJobFilters", () => {
  it("reads nothing from an empty address", () => {
    expect(parseJobFilters({})).toEqual(NO_FILTERS);
  });

  it("reads every filter", () => {
    expect(
      parseJobFilters({
        q: "  Zivkovic ",
        status: "u-izradi",
        ordinacija: CLINIC,
        vrsta: CLINIC,
        zaposlenik: PERSON.toUpperCase(),
        prioritet: "hitno",
        rok: "kasni",
        faza: "glazura",
        isporuka: "ceka",
        zavrseno: "mjesec",
        poredak: "rok",
        smjer: "silazno",
        str: "3",
      }),
    ).toEqual({
      query: "Zivkovic",
      status: "production",
      clinicId: CLINIC,
      workTypeId: CLINIC,
      assigneeId: PERSON,
      priority: "urgent",
      due: "overdue",
      stageKey: "glazura",
      delivery: "waiting",
      completedThisMonth: true,
      sort: "deadline",
      descending: true,
      page: 3,
    } satisfies JobFilters);
  });

  it("ignores what it does not understand", () => {
    expect(
      parseJobFilters({
        status: "started",
        ordinacija: "1 or 1=1",
        prioritet: "urgent",
        rok: "sutra",
        isporuka: "da",
        zavrseno: "godina",
        poredak: "cijena",
        smjer: "gore",
        str: "-2",
      }),
    ).toEqual(NO_FILTERS);
  });

  it("takes the first value when a parameter is repeated", () => {
    expect(parseJobFilters({ status: ["gotovo", "korekcija"] }).status).toBe("done");
  });

  it("cuts a search that is too long", () => {
    expect(parseJobFilters({ q: "a".repeat(500) }).query).toHaveLength(MAX_QUERY_LENGTH);
  });

  it.each(["0", "1.5", "abc", "100001", ""])("starts at page 1 for %j", (str) => {
    expect(parseJobFilters({ str }).page).toBe(1);
  });
});

describe("jobFiltersQuery", () => {
  it("is empty when nothing is set", () => {
    expect(jobFiltersQuery(NO_FILTERS)).toBe("");
    expect(jobListPath("/vlasnik/poslovi")).toBe("/vlasnik/poslovi");
  });

  it("writes an address that reads back the same", () => {
    const filters: JobFilters = {
      query: "Živković 27.12.2026.",
      status: "correction",
      clinicId: CLINIC,
      workTypeId: null,
      assigneeId: PERSON,
      priority: "high",
      due: "soon",
      stageKey: "nanošenje keramike",
      delivery: "delivered",
      completedThisMonth: true,
      sort: "clinic",
      descending: true,
      page: 4,
    };
    const params = Object.fromEntries(new URLSearchParams(jobFiltersQuery(filters)));
    expect(parseJobFilters(params)).toEqual(filters);
  });

  it("leaves out the direction without an order, and the first page", () => {
    expect(jobFiltersQuery({ descending: true, page: 1 })).toBe("");
  });

  it("makes the addresses the dashboard links to", () => {
    expect(jobListPath("/vlasnik/poslovi", { due: "overdue" })).toBe("/vlasnik/poslovi?rok=kasni");
    expect(jobListPath("/vlasnik/poslovi", { status: "production" })).toBe(
      "/vlasnik/poslovi?status=u-izradi",
    );
    expect(jobListPath("/vlasnik/poslovi", { completedThisMonth: true })).toBe(
      "/vlasnik/poslovi?zavrseno=mjesec",
    );
  });
});

describe("isFiltered", () => {
  it("does not count the order or the page", () => {
    expect(isFiltered({ ...NO_FILTERS, sort: "deadline", descending: true, page: 2 })).toBe(false);
  });

  it.each<Partial<JobFilters>>([
    { query: "a" },
    { status: "done" },
    { clinicId: CLINIC },
    { workTypeId: CLINIC },
    { assigneeId: PERSON },
    { priority: "normal" },
    { due: "none" },
    { stageKey: "glazura" },
    { delivery: "waiting" },
    { completedThisMonth: true },
  ])("counts %j", (part) => {
    expect(isFiltered({ ...NO_FILTERS, ...part })).toBe(true);
  });
});

describe("statusesOf", () => {
  it("takes production as both statuses of a job being made", () => {
    expect(statusesOf("production")).toEqual(["started", "correction"]);
    expect(statusesOf("done")).toEqual(["done"]);
    expect(statusesOf(null)).toBeNull();
  });
});

describe("scopeOf", () => {
  it("keeps a plain list to the active jobs", () => {
    expect(scopeOf(NO_FILTERS, "active")).toBe("active");
    expect(scopeOf({ ...NO_FILTERS, status: "done" }, "active")).toBe("active");
  });

  it("searches everywhere, the archive included (D10)", () => {
    expect(scopeOf({ ...NO_FILTERS, query: "Zivkovic" }, "active")).toBe("all");
    expect(scopeOf({ ...NO_FILTERS, completedThisMonth: true }, "active")).toBe("all");
  });

  it("keeps the archive to the archive", () => {
    expect(scopeOf({ ...NO_FILTERS, query: "Zivkovic" }, "archived")).toBe("archived");
  });
});

describe("nextSort", () => {
  it("starts a new column ascending, on the first page", () => {
    expect(
      nextSort({ ...NO_FILTERS, sort: "clinic", descending: true, page: 5 }, "deadline"),
    ).toEqual({ sort: "deadline", descending: false, page: 1 });
  });

  it("turns the same column around", () => {
    expect(nextSort({ ...NO_FILTERS, sort: "deadline" }, "deadline").descending).toBe(true);
    expect(
      nextSort({ ...NO_FILTERS, sort: "deadline", descending: true }, "deadline").descending,
    ).toBe(false);
  });
});

describe("pageCount", () => {
  it("is at least one", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(PAGE_SIZE)).toBe(1);
    expect(pageCount(PAGE_SIZE + 1)).toBe(2);
    expect(pageCount(5000)).toBe(100);
  });
});
