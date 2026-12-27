"use client";

import { ErrorState } from "@/components/ui/error-state";

/**
 * Shown inside a role's area when a page fails to load. The navigation stays, so the user
 * can go somewhere else or try again.
 */
export function AreaError({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorState onRetry={retry} />;
}
