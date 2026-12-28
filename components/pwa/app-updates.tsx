"use client";

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { watchInstallOffer } from "./install";
import { APP_VERSION } from "./version";

/** How often an open application asks whether a newer build is running. */
const CHECK_EVERY_MS = 15 * 60 * 1000;

/**
 * What an installed application needs around every page (BUILD_PHASES Phase 9):
 *
 *   - the service worker, which only shows a Croatian page when there is no connection
 *     (`public/sw.js`; it stores no data);
 *   - the notice "Dostupna je nova verzija": an application left open for days still runs
 *     the code it was opened with. When the server runs a newer build, the person is told
 *     and refreshes when it suits them; nothing is reloaded under a half-filled form.
 */
export function AppUpdates() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    watchInstallOffer();
    // Not while developing: a service worker in the way of a development server only confuses.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Without it the application works as before; only the offline page is missing.
    });
  }, []);

  useEffect(() => {
    if (!APP_VERSION) return;
    let stopped = false;
    let last = 0;

    async function check() {
      if (document.visibilityState !== "visible" || Date.now() - last < CHECK_EVERY_MS) return;
      last = Date.now();
      try {
        const response = await fetch("/api/verzija", { cache: "no-store" });
        if (!response.ok) return;
        const body: unknown = await response.json();
        const version = (body as { version?: unknown } | null)?.version;
        if (!stopped && typeof version === "string" && version !== "" && version !== APP_VERSION) {
          setStale(true);
        }
      } catch {
        // No connection, or not signed in: ask again later.
      }
    }

    void check();
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, []);

  if (!stale) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-amber-950"
    >
      <p>
        <span className="font-semibold">{t("pwa.update.text")}</span>
        {` ${t("pwa.update.hint")}`}
      </p>
      <Button
        size="sm"
        icon={<RefreshCw aria-hidden="true" className="size-4" />}
        onClick={() => window.location.reload()}
      >
        {t("pwa.update.button")}
      </Button>
    </div>
  );
}
