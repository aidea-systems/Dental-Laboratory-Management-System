import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The login limit (BUILD_PHASES Phase 10): what leaves the server for the counter, and
// what happens when the counter cannot be reached.

const sent: { fn: string; args: Record<string, unknown> }[] = [];
let answer: { data: unknown; error: { message: string } | null } = { data: 0, error: null };
let requestHeaders: Record<string, string> = {};
let adminBroken = false;

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestHeaders),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (adminBroken) throw new Error("SUPABASE_SECRET_KEY is missing for ana@lab.test");
    return {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        sent.push({ fn, args });
        return answer;
      },
    };
  },
}));

const { loginGate, tooManyAttemptsMessage } = await import("./login-limit");

describe("the login limit", () => {
  let logged: string[] = [];
  beforeEach(() => {
    sent.length = 0;
    answer = { data: 0, error: null };
    requestHeaders = { "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
    adminBroken = false;
    logged = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("sends hashes only: neither the e-mail nor the network address leaves as typed", async () => {
    const gate = await loginGate("password", "Ana.Horvat@Lab.Test ");
    await gate.record(false);
    expect(sent.map((call) => call.fn)).toEqual(["login_wait", "record_login_attempt"]);
    for (const call of sent) {
      expect(call.args.p_kind).toBe("password");
      expect(call.args.p_subject).toMatch(/^[0-9a-f]{64}$/);
      expect(call.args.p_origin).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(call.args).toLowerCase()).not.toContain("ana");
      expect(JSON.stringify(call.args)).not.toContain("203.0.113");
    }
    expect(sent[1]?.args.p_succeeded).toBe(false);
  });

  it("knows an account whatever its capitals, and tells a password from a code", async () => {
    await loginGate("password", "ana@lab.test");
    await loginGate("password", " ANA@LAB.TEST");
    await loginGate("code", "ana@lab.test");
    expect(sent[0]?.args.p_subject).toBe(sent[1]?.args.p_subject);
    expect(sent[2]?.args.p_subject).not.toBe(sent[0]?.args.p_subject);
  });

  it("counts by the visitor's address as the platform reports it", async () => {
    await loginGate("password", "ana@lab.test");
    requestHeaders = { "x-forwarded-for": "203.0.113.7" };
    await loginGate("password", "ana@lab.test");
    requestHeaders = { "x-forwarded-for": "198.51.100.9" };
    await loginGate("password", "ana@lab.test");
    // The platform's own header wins over one a visitor could have sent.
    requestHeaders = { "x-forwarded-for": "198.51.100.9", "x-vercel-forwarded-for": "203.0.113.7" };
    await loginGate("password", "ana@lab.test");
    const origins = sent.map((call) => call.args.p_origin);
    expect(origins[0]).toBe(origins[1]);
    expect(origins[2]).not.toBe(origins[0]);
    expect(origins[3]).toBe(origins[0]);
  });

  it("passes the wait on", async () => {
    answer = { data: 540, error: null };
    expect((await loginGate("password", "ana@lab.test")).waitSeconds).toBe(540);
  });

  it("lets people in when the counter cannot be reached, and reports it without the address", async () => {
    answer = { data: null, error: { message: 'function "login_wait" not found for ana@lab.test' } };
    const gate = await loginGate("password", "ana@lab.test");
    expect(gate.waitSeconds).toBe(0);
    await expect(gate.record(true)).resolves.toBeUndefined();

    adminBroken = true;
    expect((await loginGate("password", "ana@lab.test")).waitSeconds).toBe(0);
    expect(logged).toHaveLength(2);
    for (const line of logged) {
      expect(line).toContain("LoginLimitUnavailable");
      expect(line).not.toContain("ana@lab.test");
    }
  });

  it("says how long to wait, in whole minutes", () => {
    expect(tooManyAttemptsMessage(1)).toBe(
      "Previše pokušaja. Pričekajte 1 minutu pa pokušajte ponovno.",
    );
    expect(tooManyAttemptsMessage(61)).toBe(
      "Previše pokušaja. Pričekajte 2 minute pa pokušajte ponovno.",
    );
    expect(tooManyAttemptsMessage(900)).toBe(
      "Previše pokušaja. Pričekajte 15 minuta pa pokušajte ponovno.",
    );
  });
});
