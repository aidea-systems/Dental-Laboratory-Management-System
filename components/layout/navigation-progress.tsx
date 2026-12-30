"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** A move that has not happened after this long is given up on: the bar goes away. */
const GIVE_UP_MS = 10_000;

const STARTED = "app:navigating";

/** Whether an address is another page than the one on screen. */
function isElsewhere(address: string): boolean {
  const to = new URL(address, window.location.href);
  if (to.origin !== window.location.origin) return false;
  return to.pathname !== window.location.pathname || to.search !== window.location.search;
}

/**
 * Moves to another page with the bar shown from the first moment. A click on a link is
 * noticed without it; code that moves with `router.push` (a filter of a list) passes
 * the push through here.
 */
export function navigateWithProgress(push: (address: string) => void, address: string) {
  if (isElsewhere(address)) window.dispatchEvent(new Event(STARTED));
  push(address);
}

/** Whether a click is a plain move to another page of the application. */
function leadsElsewhere(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  if (!(event.target instanceof Element)) return false;
  const link = event.target.closest("a[href]");
  if (!(link instanceof HTMLAnchorElement)) return false;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return false;
  return isElsewhere(link.href);
}

/**
 * Shows at once that a click on a link worked: a thin bar at the top, and the page that
 * is still on screen fades a little (`html[data-navigating]` in globals.css), until the
 * new page is there.
 *
 * A page of this application is drawn by the server from the person's own data, so a
 * click cannot show it immediately; without this, nothing at all changes on screen until
 * the answer has arrived. The old page stays in place instead of being replaced by a
 * spinner: React keeps a spinner up for at least 300 ms, which is longer than a page
 * usually takes.
 *
 * It sits in the root layout, inside a `<Suspense>` (it reads the address).
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const here = `${pathname}?${search}`;
  const current = useRef(here);
  useEffect(() => {
    current.current = here;
  }, [here]);

  // The address the move began on. It is over as soon as the address is another one.
  const [startedOn, setStartedOn] = useState<string | null>(null);
  // Forgotten once the address has changed: coming back to the same address later is
  // not that move any more.
  if (startedOn !== null && startedOn !== here) setStartedOn(null);
  const moving = startedOn === here;

  useEffect(() => {
    const begin = () => setStartedOn(current.current);
    const onClick = (event: MouseEvent) => {
      if (leadsElsewhere(event)) begin();
    };
    // In the capture phase: before the link's own handler starts the move.
    document.addEventListener("click", onClick, true);
    window.addEventListener(STARTED, begin);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(STARTED, begin);
    };
  }, []);

  useEffect(() => {
    if (!moving) return;
    document.documentElement.dataset.navigating = "true";
    const timer = window.setTimeout(() => setStartedOn(null), GIVE_UP_MS);
    return () => {
      window.clearTimeout(timer);
      delete document.documentElement.dataset.navigating;
    };
  }, [moving]);

  if (!moving) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="navigation-progress"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden"
    >
      <div className="h-full w-1/3 animate-nav-progress rounded-full bg-brand-600 motion-reduce:w-full motion-reduce:animate-none" />
    </div>
  );
}
