"use client";

import { useEffect } from "react";
import { reportClientError } from "./report-client-error";

/**
 * Reports errors nobody caught in the browser (BUILD_PHASES Phase 10). Shows nothing.
 * Errors that a page's error screen catches are reported by that screen.
 */
export function ClientErrors() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportClientError(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => reportClientError(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
