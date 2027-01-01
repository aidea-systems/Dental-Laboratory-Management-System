// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OWNER_SECOND_STEP, SECOND_STEP_ROLES } from "./second-step-switch";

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

  it("names the same roles in the application and in the database", () => {
    const sql = readdirSync(migrations)
      .filter((name) => name.endsWith(".sql"))
      .sort()
      .map((name) => readFileSync(path.join(migrations, name), "utf8"))
      .join("\n");
    // The last private.active_role(): "p.role not in ('owner', 'admin', 'dentist')".
    const definitions = [
      ...sql.matchAll(
        /function private\.active_role\(\)[\s\S]*?p\.role (?:not in \(([^)]*)\)|<> ('[a-z]+'))/g,
      ),
    ];
    expect(definitions.length, "private.active_role() in the migrations").toBeGreaterThan(0);
    const last = definitions.at(-1);
    const roles = (last?.[1] ?? last?.[2] ?? "")
      .split(",")
      .map((role) => role.trim().replace(/'/g, ""));
    expect(roles.sort()).toEqual([...SECOND_STEP_ROLES].sort());
  });
});
