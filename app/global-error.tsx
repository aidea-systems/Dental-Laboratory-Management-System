"use client";

import { useEffect } from "react";
import { reportClientError } from "@/components/monitoring/report-client-error";
import { t } from "@/lib/i18n";

// Replaces the root layout when the layout itself fails, so it brings its own <html> and
// <body> and cannot rely on globals.css. Styles are inline for that reason.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportClientError(error);
  }, [error]);

  return (
    <html lang="hr">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          fontFamily: "system-ui, sans-serif",
          background: "#f8fafc",
          color: "#0f172a",
          textAlign: "center",
        }}
      >
        <title>{t("errors.unexpectedTitle")}</title>
        <main style={{ maxWidth: 384 }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>{t("errors.unexpectedTitle")}</h1>
          <p style={{ color: "#475569" }}>{t("errors.unexpectedDescription")}</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              minHeight: 48,
              padding: "0 16px",
              border: 0,
              borderRadius: 12,
              background: "#0f766e",
              color: "#ffffff",
              fontSize: 16,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {t("common.retry")}
          </button>
        </main>
      </body>
    </html>
  );
}
