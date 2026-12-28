import type { ErrorReport } from "./scrub";

// Where an error report goes (BUILD_PHASES Phase 10). Always into the server's own log, as
// one line, and to a monitoring service when its address is configured. The report has
// been through `scrub.ts` before it gets here: this file adds nothing to it.

const SEND_TIMEOUT_MS = 3000;

export async function sendReport(report: ErrorReport): Promise<void> {
  console.error(`[error-report] ${JSON.stringify(report)}`);

  const address = process.env.ERROR_REPORT_URL;
  if (!address) return;
  const token = process.env.ERROR_REPORT_TOKEN;
  try {
    await fetch(address, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(report),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // A monitoring service that is slow or down must never break the request it reports.
  }
}
