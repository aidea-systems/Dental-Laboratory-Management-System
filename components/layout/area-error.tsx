"use client";

import { useEffect } from "react";
import { reportClientError } from "@/components/monitoring/report-client-error";
import { ErrorState } from "@/components/ui/error-state";

/**
 * Shown inside a role's area when a page fails to load. The navigation stays, so the user
 * can go somewhere else or try again.
 */
export function AreaError({ error, retry }: { error: unknown; retry: () => void }) {
  // An error of the server has been reported by the server; one of the browser is
  // reported from here (Phase 10), without anything of the data.
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  return <ErrorState onRetry={retry} />;
}
