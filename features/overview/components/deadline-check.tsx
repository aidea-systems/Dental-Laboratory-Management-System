"use client";

import { useEffect } from "react";
import { runDeadlineCheckAction } from "../actions";

/** Not more often than once an hour while the application stays open. */
const MIN_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Runs the deadline check (SRS 15.4) when the owner opens the application, and again when
 * it comes back to the foreground after an hour or more. The database keeps track of what
 * it has already announced, so running it often adds nothing: a job is announced once when
 * its deadline is near and once when it has passed.
 *
 * The notices are shown inside the application only, so checking when the owner looks is
 * as good as checking at midnight. Nothing is kept in the browser.
 */
export function DeadlineCheck() {
  useEffect(() => {
    let last = 0;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < MIN_INTERVAL_MS) return;
      last = now;
      // A check that fails is tried again the next time; there is nothing to tell the owner.
      runDeadlineCheckAction().catch(() => {
        last = 0;
      });
    };

    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  return null;
}
