"use client";

import { useEffect } from "react";
import { reportClientError } from "@/components/monitoring/report-client-error";
import { ErrorState } from "@/components/ui/error-state";
import { t } from "@/lib/i18n";

// Shown when a page fails unexpectedly. The technical detail goes to the console and,
// from Phase 10, to error monitoring. The user only sees what to do next.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportClientError(error);
  }, [error]);

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <ErrorState
        title={t("errors.unexpectedTitle")}
        description={t("errors.unexpectedDescription")}
        onRetry={retry}
      />
    </main>
  );
}
