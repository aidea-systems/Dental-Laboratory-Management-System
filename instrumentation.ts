import type { Instrumentation } from "next";
import { sendReport } from "@/lib/monitoring/report";
import { describeError, scrubPath } from "@/lib/monitoring/scrub";

// Error monitoring without patient data (BUILD_PHASES Phase 10). Next.js calls this for
// every error the server catches: in a page, a route handler, a Server Action or the
// proxy. The report says which page (as a pattern, `/vlasnik/poslovi/[id]`), what kind of
// code and what failed. It never holds the address that was asked for, a header, a
// cookie, or a value from the data: see `lib/monitoring/scrub.ts`.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  await sendReport({
    source: "server",
    ...describeError(error),
    route: scrubPath(context.routePath),
    kind: context.routeType,
    method: request.method,
    release: process.env.NEXT_PUBLIC_APP_VERSION ?? "",
    at: new Date().toISOString(),
  });
};
