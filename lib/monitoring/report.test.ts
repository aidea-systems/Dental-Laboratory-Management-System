import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequestError } from "@/instrumentation";

// BUILD_PHASES Phase 10: "error monitoring without patient data". What the server sends
// when a request fails, given an error and a request that are full of things it must not
// send.

const PATIENT = "Ivana Probna";
const JOB_ID = "3f2b8c1e-1111-4222-8333-444455556666";

const request = {
  path: `/vlasnik/poslovi/${JOB_ID}?trazi=${encodeURIComponent(PATIENT)}`,
  method: "POST",
  headers: {
    cookie: "sb-access-token=secret-session-token",
    authorization: "Bearer secret-session-token",
    "x-forwarded-for": "203.0.113.7",
  },
};
const context = {
  routerKind: "App Router",
  routePath: "/vlasnik/poslovi/[id]",
  routeType: "action",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

describe("a server error report", () => {
  const sent: { url: string; init: RequestInit }[] = [];
  let logged: string[] = [];

  beforeEach(() => {
    sent.length = 0;
    logged = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      logged.push(String(line));
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        sent.push({ url, init });
        return new Response(null, { status: 204 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const failure = () =>
    Object.assign(
      new TypeError(`Patient "${PATIENT}" of job ${JOB_ID} (ivana@example.test) has no name`),
      { digest: "2946719358" },
    );

  it("says which page, what kind of code and what failed, and nothing of the data", async () => {
    vi.stubEnv("ERROR_REPORT_URL", "https://monitoring.example/report");
    vi.stubEnv("ERROR_REPORT_TOKEN", "report-token");
    await onRequestError(failure(), request, context);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("https://monitoring.example/report");
    expect(new Headers(sent[0]?.init.headers).get("authorization")).toBe("Bearer report-token");
    const body = String(sent[0]?.init.body);
    const report = JSON.parse(body) as Record<string, unknown>;
    expect(report).toMatchObject({
      source: "server",
      name: "TypeError",
      message: 'Patient "[…]" of job [id] ([email]) has no name',
      digest: "2946719358",
      route: "/vlasnik/poslovi/[id]",
      kind: "action",
      method: "POST",
    });
    for (const secret of [
      PATIENT,
      "Ivana",
      JOB_ID,
      "ivana@",
      "secret-session-token",
      "203.0.113.7",
      "trazi",
    ]) {
      expect(body, secret).not.toContain(secret);
      expect(logged.join("\n"), secret).not.toContain(secret);
    }
    // The same report, as one line, is in the server's own log.
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatch(/^\[error-report\] \{/);
  });

  it("stays in the server's log when no monitoring service is configured", async () => {
    vi.stubEnv("ERROR_REPORT_URL", "");
    await onRequestError(failure(), request, context);
    expect(sent).toHaveLength(0);
    expect(logged).toHaveLength(1);
  });

  it("never fails the request when the monitoring service does", async () => {
    vi.stubEnv("ERROR_REPORT_URL", "https://monitoring.example/report");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("down");
      }),
    );
    await expect(onRequestError(failure(), request, context)).resolves.toBeUndefined();
  });
});
