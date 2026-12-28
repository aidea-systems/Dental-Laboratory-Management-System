import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isExpired,
  MATERIAL_UNITS,
  MAX_PURCHASE_DOCUMENT_BYTES,
  PURCHASE_DOCUMENT_EXTENSIONS,
  purchaseDocumentProblem,
  unitName,
} from "./rules";

const migrations = path.resolve(__dirname, "..", "..", "supabase", "migrations");
const sql = readdirSync(migrations)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(path.join(migrations, name), "utf8"))
  .join("\n");

function quoted(list: string): string[] {
  return [...list.matchAll(/'([^']+)'/g)].map((match) => match[1] ?? "");
}

describe("the rules of the materials module", () => {
  // The database has the last word; the lists here only tell a person sooner.
  it("names the units the database accepts", () => {
    const constraint = /constraint materials_unit_known\s+check \(unit in \(([^)]+)\)\)/.exec(sql);
    expect(constraint, "the check on materials.unit").toBeTruthy();
    expect([...MATERIAL_UNITS].sort()).toEqual(quoted(constraint?.[1] ?? "").sort());

    // The functions repeat the list; each copy must be the same.
    const copies = [...sql.matchAll(/p_unit not in \(([^)]+)\)/g)];
    expect(copies.length).toBeGreaterThan(0);
    for (const copy of copies) {
      expect(quoted(copy[1] ?? "").sort()).toEqual([...MATERIAL_UNITS].sort());
    }
  });

  it("accepts the documents the database accepts", () => {
    const body =
      /function private\.purchase_document_extension_allowed[\s\S]*?p_extension in \(([^)]+)\)/.exec(
        sql,
      );
    expect(body, "the function in the migrations").toBeTruthy();
    expect([...PURCHASE_DOCUMENT_EXTENSIONS].sort()).toEqual(quoted(body?.[1] ?? "").sort());
  });

  it("has the size limit of the bucket and of the function", () => {
    expect(sql).toContain(
      `values ('documents', 'documents', false, ${MAX_PURCHASE_DOCUMENT_BYTES})`,
    );
    expect(sql).toContain(`p_size_bytes > ${MAX_PURCHASE_DOCUMENT_BYTES}`);
  });

  it("has a name for every unit", () => {
    for (const unit of MATERIAL_UNITS) expect(unitName(unit)).toContain(unit);
    expect(unitName("nepoznato")).toBe("nepoznato");
  });
});

describe("a document of a purchase", () => {
  it("is a PDF or a picture, not empty and not too large", () => {
    expect(purchaseDocumentProblem({ name: "racun.pdf", size: 1000 })).toBeNull();
    expect(purchaseDocumentProblem({ name: "Otpremnica.JPG", size: 1000 })).toBeNull();
    expect(purchaseDocumentProblem({ name: "racun.docx", size: 1000 })).toBe("type");
    expect(purchaseDocumentProblem({ name: "racun", size: 1000 })).toBe("type");
    expect(purchaseDocumentProblem({ name: "racun.pdf", size: 0 })).toBe("empty");
    expect(
      purchaseDocumentProblem({ name: "racun.pdf", size: MAX_PURCHASE_DOCUMENT_BYTES + 1 }),
    ).toBe("tooLarge");
    expect(purchaseDocumentProblem({ name: `${"a".repeat(250)}.pdf`, size: 10 })).toBe("name");
  });
});

describe("the expiry of a LOT", () => {
  it("is good through the day written on it (D25)", () => {
    expect(isExpired("2026-12-27", "2026-12-27")).toBe(false);
    expect(isExpired("2026-12-26", "2026-12-27")).toBe(true);
    expect(isExpired("2027-01-01", "2026-12-27")).toBe(false);
    expect(isExpired(null, "2026-12-27")).toBe(false);
  });
});
