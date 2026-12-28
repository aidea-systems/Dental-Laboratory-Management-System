"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import type { FormState } from "@/lib/validation/form-state";

/**
 * How long an open financial section stays open while nobody touches the application.
 * The dashboard is on a monitor in a shared office (SRS 16.2), so it closes soonest.
 */
export const DASHBOARD_CLOSE_SECONDS = 60;
export const SECTION_CLOSE_SECONDS = 300;

const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchmove"] as const;

/**
 * Calls `close` when `seconds` have passed without a press, a key or a scroll
 * (BUILD_PHASES Phase 11: "automatic closing after inactivity"). Moving the mouse does not
 * count: a mouse that is bumped must not keep the figures on the screen.
 */
export function useAutoClose(open: boolean, close: () => void, seconds: number) {
  useEffect(() => {
    if (!open) return;
    let timer = window.setTimeout(close, seconds * 1000);
    const again = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(close, seconds * 1000);
    };
    for (const name of ACTIVITY) window.addEventListener(name, again, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of ACTIVITY) window.removeEventListener(name, again);
    };
  }, [open, close, seconds]);
}

/**
 * The figures of a financial section. They are not part of the page: `open` asks the
 * server for them, `close` forgets them, and they are forgotten as well when the page is
 * left (it is hidden, not removed) and after a while without activity (BUILD_PHASES 3.4).
 */
export function useFigures<Data>(
  load: () => Promise<FormState<Data>>,
  failed: string,
  seconds: number = SECTION_CLOSE_SECONDS,
) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // An answer that arrives after the section was closed must not open it again.
  const wanted = useRef(false);

  const close = useCallback(() => {
    wanted.current = false;
    setData(null);
    setError(null);
  }, []);

  useLayoutEffect(() => close, [close]);
  useAutoClose(data !== null, close, seconds);

  function read() {
    startTransition(async () => {
      const result = await load();
      if (!wanted.current) return;
      if (result.status === "success" && result.data) {
        setData(result.data);
        setError(null);
      } else {
        setError(result.message ?? failed);
      }
    });
  }

  return {
    data,
    error,
    pending,
    open: () => {
      wanted.current = true;
      read();
    },
    /** Reads the figures again after a change, if the section is still open. */
    reload: () => {
      if (wanted.current) read();
    },
    close,
  };
}
