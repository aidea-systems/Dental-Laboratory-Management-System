import { APP_VERSION } from "@/components/pwa/version";
import { describeError, scrubPath } from "@/lib/monitoring/scrub";

// An error that happened in the browser, sent to the application's own server, which
// passes it on (`/api/greska`). Scrubbed here and again there. A handful per page load
// at most, and the same error once: a loop must not become a flood.

const MOST_PER_LOAD = 5;
const seen = new Set<string>();

export function reportClientError(error: unknown): void {
  if (typeof window === "undefined") return;
  const described = describeError(error);
  // An error with a digest was thrown on the server, which has reported it already.
  if (described.digest) return;
  const key = `${described.name}:${described.message}`;
  if (seen.size >= MOST_PER_LOAD || seen.has(key)) return;
  seen.add(key);

  void fetch("/api/greska", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...described,
      route: scrubPath(window.location.pathname),
      release: APP_VERSION,
    }),
    keepalive: true,
  }).catch(() => {
    // No connection: nothing to do, and nothing to show.
  });
}
