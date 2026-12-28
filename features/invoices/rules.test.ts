import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  INVOICE_EXTENSIONS,
  INVOICE_NOTE_MAX,
  INVOICE_NUMBER_MAX,
  invoiceFileProblem,
  MAX_INVOICE_BYTES,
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

describe("the rules of an uploaded invoice", () => {
  // The database has the last word; the rules here only tell a person sooner.
  it("accepts the file types the database accepts", () => {
    const body =
      /function private\.invoice_extension_allowed[\s\S]*?p_extension in \(([^)]+)\)/.exec(sql);
    expect(body, "the function in the migrations").toBeTruthy();
    expect([...INVOICE_EXTENSIONS].sort()).toEqual(quoted(body?.[1] ?? "").sort());
  });

  it("has the size limit of the bucket and of the function", () => {
    expect(sql).toContain(`values ('documents', 'documents', false, ${MAX_INVOICE_BYTES})`);
    const start = sql.slice(sql.indexOf("create function public.start_invoice("));
    expect(start.slice(0, start.indexOf("$$;"))).toContain(`p_size_bytes > ${MAX_INVOICE_BYTES}`);
  });

  it("has the lengths of the table's constraints", () => {
    expect(sql).toContain(
      `constraint invoices_number_length check (char_length(number) between 1 and ${INVOICE_NUMBER_MAX})`,
    );
    expect(sql).toContain(
      `constraint invoices_note_length check (note is null or char_length(note) <= ${INVOICE_NOTE_MAX})`,
    );
  });

  it("names the first problem of a file", () => {
    expect(invoiceFileProblem(null)).toBe("missing");
    expect(invoiceFileProblem({ name: "", size: 10 })).toBe("name");
    expect(invoiceFileProblem({ name: `${"a".repeat(200)}.pdf`, size: 10 })).toBe("name");
    expect(invoiceFileProblem({ name: "racun.jpg", size: 10 })).toBe("type");
    expect(invoiceFileProblem({ name: "racun", size: 10 })).toBe("type");
    expect(invoiceFileProblem({ name: "racun.pdf", size: 0 })).toBe("empty");
    expect(invoiceFileProblem({ name: "racun.pdf", size: MAX_INVOICE_BYTES + 1 })).toBe("tooLarge");
  });

  it("accepts a PDF, whatever the capitals of its extension", () => {
    expect(invoiceFileProblem({ name: "Racun 12-2026.PDF", size: MAX_INVOICE_BYTES })).toBeNull();
    expect(invoiceFileProblem({ name: "racun.pdf", size: 1 })).toBeNull();
  });
});
