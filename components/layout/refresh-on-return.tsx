"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Not more often than this: a phone can fire all three events at once. */
const MIN_INTERVAL_MS = 5000;

/**
 * Reads the page's data again when the app comes back to the foreground (BUILD_PHASES
 * Phase 5): the person unlocks the phone, switches back to the tab, or the connection
 * returns. Lists of jobs change while nobody is looking, and a stale "Preuzmi" is a wasted
 * tap.
 *
 * `router.refresh()` asks the server for the page again and keeps what is on the screen:
 * a half-written note is not lost.
 */
export function RefreshOnReturn() {
  const router = useRouter();

  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < MIN_INTERVAL_MS) return;
      last = now;
      router.refresh();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      // Restored from the browser's back-forward cache: the page is exactly as it was left.
      if (event.persisted) refresh();
    };

    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);

  return null;
}
