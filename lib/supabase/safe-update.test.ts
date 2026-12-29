// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Supabase runs every API request with pg-safeupdate: an UPDATE or a DELETE without a WHERE
// clause is refused, also inside a security definer function. The local stack has no such
// extension, so only this test sees the mistake before the hosted project does.

const migrations = path.resolve(__dirname, "..", "..", "supabase", "migrations");

/**
 * Statements that were wrong in an applied migration (which is never edited) and that a later
 * migration replaced. Each names the file and the function that holds the statement.
 */
const REPLACED_LATER = [
  { file: "20270107100000_job_invoices.sql", statement: "update public.invoice_settings" },
];

function statementsWithoutWhere(file: string, sql: string): string[] {
  // Comments are blanked, line breaks kept.
  const text = sql.replace(/--[^\n]*/g, "");
  const found: string[] = [];
  for (const match of text.matchAll(
    /\b(update\s+(?:only\s+)?[a-z_.]+|delete\s+from\s+[a-z_.]+)/gi,
  )) {
    const index = match.index;
    const before = text.slice(Math.max(0, index - 12), index).toLowerCase();
    // Triggers, grants and `on conflict ... do update set`.
    if (/(for|on|before|after|or|grant|instead of|,)\s*$/.test(before)) continue;
    const head = match[0].toLowerCase();
    if (/^update\s+(on|of|set)\b/.test(head)) continue;
    const end = text.indexOf(";", index);
    const statement = text.slice(index, end === -1 ? undefined : end);
    if (/\bwhere\b/i.test(statement)) continue;
    const known = REPLACED_LATER.some(
      (entry) => entry.file === file && head.replace(/\s+/g, " ").startsWith(entry.statement),
    );
    if (!known) found.push(`${file}: ${statement.replace(/\s+/g, " ").slice(0, 80)}`);
  }
  return found;
}

describe("migrations and pg-safeupdate", () => {
  it("has no UPDATE or DELETE without a WHERE clause", () => {
    const found = readdirSync(migrations)
      .filter((name) => name.endsWith(".sql"))
      .flatMap((name) =>
        statementsWithoutWhere(name, readFileSync(path.join(migrations, name), "utf8")),
      );
    expect(found).toEqual([]);
  });

  it("finds such a statement", () => {
    expect(statementsWithoutWhere("x.sql", "update public.t set a = 1;")).toHaveLength(1);
    expect(statementsWithoutWhere("x.sql", "delete from public.t;")).toHaveLength(1);
    expect(statementsWithoutWhere("x.sql", "update public.t set a = 1 where id = 2;")).toEqual([]);
    expect(
      statementsWithoutWhere(
        "x.sql",
        "insert into t values (1) on conflict (id) do update set a = 1;",
      ),
    ).toEqual([]);
  });
});
