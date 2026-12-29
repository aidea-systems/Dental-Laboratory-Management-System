// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OWNER_SECOND_STEP } from "./second-step-switch";

const migrations = path.resolve(__dirname, "..", "..", "supabase", "migrations");

describe("the switch of the owner's second step", () => {
  it("says the same in the application and in the database", () => {
    const sql = readdirSync(migrations)
      .filter((name) => name.endsWith(".sql"))
      .sort()
      .map((name) => readFileSync(path.join(migrations, name), "utf8"))
      .join("\n");
    const definitions = [
      ...sql.matchAll(
        /function private\.second_step_required\(\)[\s\S]*?\$\$\s*select\s+(true|false)\s*\$\$/g,
      ),
    ];
    expect(definitions.length, "private.second_step_required() in the migrations").toBeGreaterThan(
      0,
    );
    expect(definitions.at(-1)?.[1] === "true").toBe(OWNER_SECOND_STEP);
  });
});
