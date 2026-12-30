// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_PARTNER, DEMO_PASSWORD } from "../../scripts/lite/config.mjs";
import { DEMO_SWITCH_ACCOUNTS, isDemoEmail } from "./accounts";

describe("the accounts of the role menu", () => {
  it("are the demo's owner, employee, dentist and partner laboratory", () => {
    expect(
      DEMO_SWITCH_ACCOUNTS.map((account) => [account.role, account.email, account.name]),
    ).toEqual([
      ["owner", DEMO_ACCOUNTS.owner.email, DEMO_ACCOUNTS.owner.fullName],
      ["employee", DEMO_ACCOUNTS.employee.email, DEMO_ACCOUNTS.employee.fullName],
      ["dentist", DEMO_ACCOUNTS.dentist.email, DEMO_ACCOUNTS.dentist.fullName],
      ["dentist", DEMO_PARTNER.contact.email, DEMO_PARTNER.contact.fullName],
    ]);
    expect(DEMO_SWITCH_ACCOUNTS.map((account) => account.kind)).toEqual([
      undefined,
      undefined,
      undefined,
      "laboratory",
    ]);
  });

  it("are all demo addresses", () => {
    for (const account of DEMO_SWITCH_ACCOUNTS) expect(isDemoEmail(account.email)).toBe(true);
    expect(isDemoEmail("vlasnik@laboratorij.hr")).toBe(false);
    expect(isDemoEmail("")).toBe(false);
  });

  it("use the demo's password", () => {
    const source = readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
    expect(source).toContain(`const DEMO_PASSWORD = "${DEMO_PASSWORD}";`);
  });
});
