import { describe, expect, it } from "vitest";
import messages from "@/messages/hr.json";
import { pluralCategory, t, tk, tPlural } from "./index";

describe("t", () => {
  it("returns the Croatian text for a key", () => {
    expect(t("common.save")).toBe("Spremi");
    expect(t("app.name")).toBe("Dentalni laboratorij");
  });

  it("leaves an unknown placeholder untouched", () => {
    expect(t("common.save", { name: "Ana" })).toBe("Spremi");
  });
});

describe("tk", () => {
  it("gives a partner laboratory its own words where it has some", () => {
    expect(tk("clinic", "nav.clinic")).toBe("Ordinacija");
    expect(tk(null, "nav.clinic")).toBe("Ordinacija");
    expect(tk(undefined, "nav.clinic")).toBe("Ordinacija");
    expect(tk("laboratory", "nav.clinic")).toBe("Laboratorij");
    expect(tk("laboratory", "roles.dentist")).toBe("Partnerski laboratorij");
    expect(tk("laboratory", "jobs.fields.dentist")).toBe("Kontakt osoba");
  });

  it("gives the same text to both where the words do not differ", () => {
    expect(tk("laboratory", "common.save")).toBe(t("common.save"));
    expect(tk("laboratory", "roles.owner")).toBe("Vlasnik");
  });

  it("fills in the placeholders of a partner laboratory's text", () => {
    expect(tk("laboratory", "auth.invitation.clinic", { clinic: "Laboratorij Proba" })).toBe(
      "Laboratorij: Laboratorij Proba",
    );
  });
});

describe("pluralCategory", () => {
  it.each([1, 21, 31, 101, 1001])("%d is one", (count) => {
    expect(pluralCategory(count)).toBe("one");
  });

  it.each([2, 3, 4, 22, 23, 24, 102])("%d is few", (count) => {
    expect(pluralCategory(count)).toBe("few");
  });

  it.each([0, 5, 10, 11, 12, 13, 14, 15, 20, 25, 100, 111, 112])("%d is other", (count) => {
    expect(pluralCategory(count)).toBe("other");
  });

  it("treats fractions as other", () => {
    expect(pluralCategory(1.5)).toBe("other");
  });
});

describe("tPlural", () => {
  it("picks the form and fills in the count", () => {
    expect(tPlural("validation.number.tooManyDecimals", 1)).toBe(
      "Dopuštena je najviše 1 decimala.",
    );
    expect(tPlural("validation.number.tooManyDecimals", 2)).toBe(
      "Dopuštene su najviše 2 decimale.",
    );
    expect(tPlural("validation.number.tooManyDecimals", 5)).toBe(
      "Dopušteno je najviše 5 decimala.",
    );
  });
});

describe("messages/hr.json", () => {
  type Node = string | { [key: string]: Node };

  function collect(node: Node, path: string[] = []): Array<{ path: string; text: string }> {
    if (typeof node === "string") return [{ path: path.join("."), text: node }];
    return Object.entries(node).flatMap(([key, child]) => collect(child, [...path, key]));
  }

  const entries = collect(messages as Node);

  it("has no empty messages", () => {
    const empty = entries.filter((entry) => entry.text.trim() === "").map((entry) => entry.path);
    expect(empty).toEqual([]);
  });

  it("uses only well-formed {placeholders}", () => {
    const broken = entries
      .filter((entry) => entry.text.replace(/\{\w+\}/g, "").match(/[{}]/))
      .map((entry) => entry.path);
    expect(broken).toEqual([]);
  });

  it("has a partner laboratory's version only of a text that exists, with the same blanks", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const byPath = new Map(entries.map((entry) => [entry.path, entry.text]));
    const wrong = entries
      .filter((entry) => entry.path.startsWith("partner."))
      .filter((entry) => {
        const original = byPath.get(entry.path.slice("partner.".length));
        return (
          original === undefined ||
          placeholders(original).join() !== placeholders(entry.text).join()
        );
      })
      .map((entry) => entry.path);
    expect(wrong).toEqual([]);
    // A partner laboratory never reads the words of a dental practice in its own texts.
    const leftover = entries
      .filter((entry) => entry.path.startsWith("partner."))
      .filter((entry) => /ordinacij|doktor/i.test(entry.text))
      // The owner is sent to the page "Ordinacije", which holds the laboratories too.
      .filter((entry) => entry.path !== "partner.jobs.form.noDentists")
      .map((entry) => entry.path);
    expect(leftover).toEqual([]);
  });

  it("gives every plural message all three Croatian forms", () => {
    const pluralKeys = new Set(["one", "few", "other"]);
    const incomplete: string[] = [];

    function check(node: Node, path: string[]) {
      if (typeof node === "string") return;
      const keys = Object.keys(node);
      const usesPluralKeys = keys.some((key) => pluralKeys.has(key));
      if (usesPluralKeys && !(keys.length === 3 && keys.every((key) => pluralKeys.has(key)))) {
        incomplete.push(path.join("."));
      }
      for (const [key, child] of Object.entries(node)) check(child, [...path, key]);
    }

    check(messages as Node, []);
    expect(incomplete).toEqual([]);
  });
});
