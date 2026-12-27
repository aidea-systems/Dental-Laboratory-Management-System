import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { MAX_STAGES, parseStageList, uniqueStageNames } from "./stage-list";

const list = (stages: unknown) => JSON.stringify(stages);

describe("parseStageList", () => {
  it("reads the editor's list, in order, trimming names and emptying blank descriptions", () => {
    const result = parseStageList(
      list([
        { name: "  Priprema ", description: "  ", kind: "production" },
        { name: "Odobrenje", description: " Šalje se doktoru ", kind: "prototype_approval" },
      ]),
      1,
    );
    expect(result).toEqual({
      ok: true,
      stages: [
        { name: "Priprema", description: null, kind: "production" },
        { name: "Odobrenje", description: "Šalje se doktoru", kind: "prototype_approval" },
      ],
    });
  });

  it("treats a stage without a kind or a description as a plain production stage", () => {
    expect(parseStageList(list([{ name: "Izrada" }]), 1)).toEqual({
      ok: true,
      stages: [{ name: "Izrada", description: null, kind: "production" }],
    });
  });

  it("needs at least one stage for a template, and none for a job", () => {
    expect(parseStageList("[]", 1)).toEqual({ ok: false, message: t("stages.required") });
    expect(parseStageList("[]", 0)).toEqual({ ok: true, stages: [] });
  });

  it("says which rule was broken when a stage has no usable name", () => {
    for (const name of ["", "   ", "x".repeat(121), 7, null]) {
      expect(parseStageList(list([{ name: "Prva" }, { name }]), 1)).toEqual({
        ok: false,
        message: t("stages.nameRequired"),
      });
    }
  });

  it("refuses more stages than the database allows", () => {
    const many = Array.from({ length: MAX_STAGES + 1 }, (_, index) => ({ name: `Faza ${index}` }));
    expect(parseStageList(list(many), 1)).toEqual({ ok: false, message: t("stages.tooMany") });
    expect(parseStageList(list(many.slice(0, MAX_STAGES)), 1).ok).toBe(true);
  });

  it("refuses anything that is not a list of stages", () => {
    for (const raw of [
      "",
      "nije json",
      "null",
      '{"name": "Jedna"}',
      list(["Samo tekst"]),
      list([{ name: "Kriva vrsta", kind: "magic" }]),
      list([{ name: "Predug opis", description: "x".repeat(501) }]),
    ]) {
      expect(parseStageList(raw, 0), raw.slice(0, 30)).toEqual({
        ok: false,
        message: t("stages.invalid"),
      });
    }
  });
});

describe("uniqueStageNames", () => {
  it("keeps one spelling of each name, whatever its capitals and spaces", () => {
    expect(uniqueStageNames(["Dizajn", "dizajn ", "DIZAJN", "Završna  obrada", "Izrada"])).toEqual([
      "Dizajn",
      "Izrada",
      "Završna obrada",
    ]);
  });

  it("sorts the Croatian way and drops empty names", () => {
    expect(uniqueStageNames(["Zaprimanje", "Čišćenje", "Cementiranje", " ", "Šablona"])).toEqual([
      "Cementiranje",
      "Čišćenje",
      "Šablona",
      "Zaprimanje",
    ]);
  });
});
