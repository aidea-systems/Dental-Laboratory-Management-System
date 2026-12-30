// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEMO_ACCOUNTS,
  DEMO_PARTNER,
  DEMO_PASSWORD,
  DEMO_VIEWER,
} from "../../scripts/lite/config.mjs";
import { DEMO_SWITCH_ACCOUNTS } from "../demo-switch/accounts";
import { DEMO_VIEWER_EMAIL } from "./account";

describe("the demo's visitor", () => {
  it("is the account the demo seed makes view-only", () => {
    expect(DEMO_VIEWER_EMAIL).toBe(DEMO_VIEWER.email);
  });

  it("is no other demo account", () => {
    const others = [
      ...Object.values(DEMO_ACCOUNTS).map((account) => account.email),
      DEMO_PARTNER.contact.email,
    ];
    expect(others).not.toContain(DEMO_VIEWER_EMAIL);
  });

  it("is not in the menu of roles, and the menu refuses to lead out of it", () => {
    expect(DEMO_SWITCH_ACCOUNTS.map((account) => account.email)).not.toContain(DEMO_VIEWER_EMAIL);
    const source = readFileSync(new URL("../demo-switch/actions.ts", import.meta.url), "utf8");
    expect(source).toContain("if (current.viewOnly) return errorState(");
  });

  it("signs in with the demo's password, and is checked before anybody is let in", () => {
    const source = readFileSync(new URL("./actions.ts", import.meta.url), "utf8");
    expect(source).toContain(`const DEMO_PASSWORD = "${DEMO_PASSWORD}";`);
    expect(source).toContain("if (!demoViewerOn()) return errorState(");
    expect(source).toContain("profile.data?.view_only === true");
    expect(source).toContain("readOnly.data === true");
    expect(source.indexOf("readOnly.data === true")).toBeLessThan(
      source.indexOf("return successState()"),
    );
  });
});
